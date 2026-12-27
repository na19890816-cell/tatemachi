export const TICKS_PER_DAY = 1440;

export type DayPart = "朝" | "昼" | "夕" | "夜";

export type Buildable = "食堂" | "仕事場" | "住まい" | "湯屋";
export type Method = "大きなかご" | "内階段";
export type Reward = "湯屋" | Method;
export type FloorKind = Buildable | "地上階" | "空き";
const GROUND = 0;

// 数値の根拠は docs/GDD.md の「M1の数値」以降に置く
export const CAPACITY = 12;
const LARGE_CAPACITY = 18;
export const MAX_FLOORS = 8;
export const MAX_ELEVATORS = 3;
export const BUILD_COST: Record<Buildable, number> = { 食堂: 240000, 仕事場: 300000, 住まい: 180000, 湯屋: 220000 };
export const ELEVATOR_COST = 400000;
export const METHOD_COST: Record<Method, number> = { 大きなかご: 300000, 内階段: 350000 };
const PATIENCE = 20;
const MEAL_MINUTES = 30;
const MEAL_PROFIT = 800 - 300;
const RENT_PER_WORKER = 400;
const RENT_PER_NIGHT = 600;
const BATH_MINUTES = 40;
const BATH_PROFIT = 700;
const BATH_COST = 35000;
const CANTEEN_COST = 80000;
const ELEVATOR_UPKEEP = 20000;

// 1日の終わりに、kind の階のどれか一つが条件を満たすと reward が開く
export type Wish = {
  reward: Reward;
  kind: Buildable;
  minArrivals: number;
  maxWait: number; // その階へ着いた人の平均待ち時間（分）
  needsGoodCharacter: boolean; // 支払いが増える性格の町内に限るか
};
export const WISHES: Wish[] = [
  { reward: "湯屋", kind: "住まい", minArrivals: 50, maxWait: 4, needsGoodCharacter: true },
  { reward: "大きなかご", kind: "仕事場", minArrivals: 250, maxWait: 1, needsGoodCharacter: false },
  { reward: "内階段", kind: "食堂", minArrivals: 450, maxWait: 5, needsGoodCharacter: false },
];

// 着いた階に stay 分以上、かつ tick が until になるまで留まる。
// 待ち時間が PATIENCE 分以内で着いたときだけ pays 円が入る
type Stop = { floor: number; stay: number; until: number; pays: number };

export type Person = {
  state: "待機" | "乗車中" | "到着済み";
  floor: number; // 今いる階。乗車中は乗った階
  car: number; // 最後に乗った昇降機
  waited: number; // 直近の移動で待った分数
  leaveAt: number; // 到着済みのとき、次の移動を始める tick
  stops: Stop[]; // 先頭は、移動中なら目的地、到着済みなら滞在先
};

export type Elevator = {
  floor: number;
  direction: 1 | -1;
  running: boolean;
  stops: Record<DayPart, boolean[]>; // 時間帯ごとに、添字の階に止まるか
};

export type DayStats = {
  waiters: number; // その日に待ち始めた人と、前日から待ち続けている人の延べ数
  waitMinutes: number;
  meals: number;
  income: number;
  cost: number;
};

export type SimState = {
  tick: number;
  rng: number;
  money: number;
  visitorsToday: number;
  floors: FloorKind[]; // 添字が階を表す
  people: Person[];
  elevators: Elevator[];
  today: DayStats;
  yesterday: DayStats | null;
  arrivals: Record<number, { count: number; waitMinutes: number }>; // 階ごとの、その日に着いた人
  unlocked: Reward[];
  methods: Method[];
};

function newElevator(floors: number, running: boolean): Elevator {
  const all = () => Array<boolean>(floors).fill(true);
  return { floor: GROUND, direction: 1, running, stops: { 朝: all(), 昼: all(), 夕: all(), 夜: all() } };
}

export function createState(seed: number): SimState {
  return {
    tick: 0,
    rng: seed >>> 0,
    money: 400000,
    visitorsToday: 0,
    floors: ["地上階", "食堂", "仕事場"],
    people: [],
    elevators: [newElevator(3, true)],
    today: { waiters: 0, waitMinutes: 0, meals: 0, income: 0, cost: 0 },
    yesterday: null,
    arrivals: {},
    unlocked: [],
    methods: [],
  };
}

export function setElevatorRunning(state: SimState, running: boolean): void {
  for (const car of state.elevators) car.running = running;
}

export function setStop(state: SimState, car: number, part: DayPart, floor: number, stops: boolean): void {
  state.elevators[car]!.stops[part][floor] = stops;
}

export function build(state: SimState, kind: Buildable): boolean {
  if (kind === "湯屋" && !state.unlocked.includes(kind)) return false;
  // 空きがあれば、一番下の空きから埋める
  const vacant = state.floors.indexOf("空き");
  const floor = vacant === -1 ? state.floors.length : vacant;
  if (floor >= MAX_FLOORS || state.money < BUILD_COST[kind]) return false;
  state.money -= BUILD_COST[kind];
  state.floors[floor] = kind;
  for (const car of state.elevators) for (const stops of Object.values(car.stops)) stops[floor] = true;
  return true;
}

export function demolish(state: SimState, floor: number): boolean {
  const kind = state.floors[floor];
  if (kind === undefined || kind === "地上階" || kind === "空き") return false;
  state.floors[floor] = "空き";
  for (const p of state.people) {
    // 中にいる人は、すぐ次の行き先へ移る
    if (p.state === "到着済み" && p.floor === floor) p.leaveAt = state.tick;
    // 向かっている人は、着いたらすぐ次の行き先へ移る
    p.stops = p.stops.map((stop) => (stop.floor === floor ? { floor, stay: 0, until: 0, pays: 0 } : stop));
  }
  return true;
}

export function addElevator(state: SimState): boolean {
  if (state.elevators.length >= MAX_ELEVATORS || state.money < ELEVATOR_COST) return false;
  state.money -= ELEVATOR_COST;
  state.elevators.push(newElevator(state.floors.length, state.elevators[0]!.running));
  return true;
}

// すぐ上と下の階で決まる町内の性格。bonus は、その階で払う1人あたりの増減額
export function character(floors: FloorKind[], floor: number): { name: string | null; bonus: number } {
  const beside = (kind: FloorKind) => floors[floor - 1] === kind || floors[floor + 1] === kind;
  if (floors[floor] === "住まい") {
    if (beside("仕事場")) return { name: "物音", bonus: -200 };
    if (beside("食堂")) return { name: "夕餉", bonus: 150 };
    if (beside("住まい")) return { name: "静か", bonus: 100 };
  }
  if (floors[floor] === "食堂") {
    if (beside("住まい")) return { name: "なじみ", bonus: 100 };
    if (beside("食堂")) return { name: "取り合い", bonus: -100 };
  }
  if (floors[floor] === "湯屋" && beside("住まい")) return { name: "湯上がり", bonus: 100 };
  return { name: null, bonus: 0 };
}

// 高さで決まる効果。中層は4階から、上層は6階から
export function height(kind: FloorKind, floor: number): { name: string | null; bonus: number } {
  const middle = floor >= 3;
  const high = floor >= 5;
  if (kind === "住まい" && middle) return { name: "日当たり", bonus: high ? 100 : 50 };
  if (kind === "食堂" && high) return { name: "眺め", bonus: 100 };
  if (kind === "湯屋" && high) return { name: "眺め", bonus: 150 };
  if (kind === "仕事場" && high) return { name: "強風", bonus: -80 };
  return { name: null, bonus: 0 };
}

function bonusAt(floors: FloorKind[], floor: number): number {
  return character(floors, floor).bonus + height(floors[floor]!, floor).bonus;
}

export function adoptMethod(state: SimState, method: Method): boolean {
  if (!state.unlocked.includes(method) || state.methods.includes(method)) return false;
  if (state.money < METHOD_COST[method]) return false;
  state.money -= METHOD_COST[method];
  state.methods.push(method);
  return true;
}

export function isWishMet(state: SimState, wish: Wish, floor: number): boolean {
  const arrived = state.arrivals[floor];
  return (
    state.floors[floor] === wish.kind &&
    arrived !== undefined &&
    arrived.count >= wish.minArrivals &&
    arrived.waitMinutes / arrived.count <= wish.maxWait &&
    (!wish.needsGoodCharacter || character(state.floors, floor).bonus > 0)
  );
}

export function averageWait(day: DayStats): number {
  return day.waiters === 0 ? 0 : day.waitMinutes / day.waiters;
}

export function balance(day: DayStats): number {
  return day.income - day.cost;
}

// mulberry32
export function nextRandom(state: SimState): number {
  state.rng = (state.rng + 0x6d2b79f5) >>> 0;
  let t = state.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function dayPart(tick: number): DayPart {
  const hour = (tick % TICKS_PER_DAY) / 60;
  if (hour >= 6 && hour < 11) return "朝";
  if (hour >= 11 && hour < 16) return "昼";
  if (hour >= 16 && hour < 20) return "夕";
  return "夜";
}

// 1分あたり、1フロアあたりの来訪確率（仮の値）
const ARRIVAL: Record<DayPart, Partial<Record<FloorKind, number>>> = {
  朝: { 仕事場: 0.5 },
  昼: { 食堂: 0.35 },
  夕: { 食堂: 0.4, 住まい: 0.3, 湯屋: 0.1 },
  夜: { 食堂: 0.03, 湯屋: 0.15 },
};

// 内階段は、地上階を除く隣どうしの階をつなぐ
function hasStairs(state: SimState, from: number, to: number): boolean {
  return state.methods.includes("内階段") && from !== GROUND && to !== GROUND && Math.abs(from - to) === 1;
}

function arrive(state: SimState, p: Person): void {
  const stop = p.stops[0]!;
  p.state = "到着済み";
  p.floor = stop.floor;
  p.leaveAt = Math.max(state.tick + stop.stay, stop.until);
  const arrived = (state.arrivals[stop.floor] ??= { count: 0, waitMinutes: 0 });
  arrived.count++;
  arrived.waitMinutes += p.waited;
  // 待たされすぎた人は、食事なら注文せず、出勤や帰宅なら賃料が値引きされて0円になる
  if (stop.pays === 0 || p.waited > PATIENCE) return;
  state.today.income += stop.pays;
  state.money += stop.pays;
  if (state.floors[stop.floor] === "食堂") state.today.meals++;
}

function enter(state: SimState, floor: number): void {
  const reachable = (from: number, to: number, part: DayPart) =>
    hasStairs(state, from, to) || state.elevators.some(({ stops }) => stops[part][from] && stops[part][to]);
  // 今の時間に行けない階へは、客が来ない
  if (!reachable(GROUND, floor, dayPart(state.tick))) return;

  const midnight = state.tick - (state.tick % TICKS_PER_DAY);
  const home: Stop = { floor: GROUND, stay: 0, until: 0, pays: 0 };
  const mealAt = (at: number): Stop => ({
    floor: at,
    stay: MEAL_MINUTES,
    until: 0,
    pays: MEAL_PROFIT + bonusAt(state.floors, at),
  });
  let stops = [mealAt(floor), home];
  if (state.floors[floor] === "湯屋") {
    stops = [{ floor, stay: BATH_MINUTES, until: 0, pays: BATH_PROFIT + bonusAt(state.floors, floor) }, home];
  }
  if (state.floors[floor] === "住まい") {
    // 翌朝の6時から9時に散らばって出かける
    const leaveAt = midnight + TICKS_PER_DAY + 360 + Math.floor(nextRandom(state) * 180);
    stops = [{ floor, stay: 0, until: leaveAt, pays: RENT_PER_NIGHT + bonusAt(state.floors, floor) }, home];
  }
  if (state.floors[floor] === "仕事場") {
    // 昼食は11時半から13時半、帰りは17時から20時に散らばる
    const lunchAt = midnight + 690 + Math.floor(nextRandom(state) * 120);
    const homeAt = midnight + 1020 + Math.floor(nextRandom(state) * 180);
    const canteens = state.floors.flatMap((kind, i) => (kind === "食堂" && reachable(floor, i, "昼") ? [i] : []));
    canteens.sort((a, b) => Math.abs(a - floor) - Math.abs(b - floor));
    const canteen = canteens[0];
    const rent = RENT_PER_WORKER + bonusAt(state.floors, floor);
    stops =
      canteen === undefined
        ? [{ floor, stay: 0, until: homeAt, pays: rent }, home]
        : [
            { floor, stay: 0, until: lunchAt, pays: rent },
            mealAt(canteen),
            { floor, stay: 0, until: homeAt, pays: 0 },
            home,
          ];
  }
  state.people.push({ state: "待機", floor: GROUND, car: 0, waited: 0, leaveAt: 0, stops });
  state.visitorsToday++;
  state.today.waiters++;
}

function moveElevator(state: SimState, index: number): void {
  const car = state.elevators[index]!;
  if (!car.running) return;

  const isRider = (p: Person) => p.state === "乗車中" && p.car === index;
  const leaving = state.people.filter((p) => isRider(p) && p.stops[0]!.floor === car.floor);
  for (const p of leaving) arrive(state, p);
  // 地上階に着いた人は建物を出る
  state.people = state.people.filter((p) => !(p.state === "到着済み" && p.floor === GROUND));

  const riders = state.people.filter(isRider);
  const stops = car.stops[dayPart(state.tick)];
  const waiting = state.people.filter((p) => p.state === "待機" && stops[p.floor] && stops[p.stops[0]!.floor]);
  const heading = (p: Person) => Math.sign(p.stops[0]!.floor - p.floor);
  const hasWork = (direction: number) =>
    riders.some((p) => heading(p) === direction) ||
    waiting.some((p) => (p.floor === car.floor ? heading(p) : Math.sign(p.floor - car.floor)) === direction);
  if (!hasWork(car.direction)) {
    if (hasWork(-car.direction)) car.direction = car.direction === 1 ? -1 : 1;
    else return;
  }

  const capacity = state.methods.includes("大きなかご") ? LARGE_CAPACITY : CAPACITY;
  const boarding = waiting
    .filter((p) => p.floor === car.floor && heading(p) === car.direction)
    .sort((a, b) => b.waited - a.waited)
    .slice(0, capacity - riders.length);
  for (const p of boarding) {
    p.state = "乗車中";
    p.car = index;
  }

  // 乗り降りがあれば、その1分は停車する
  if (leaving.length === 0 && boarding.length === 0) car.floor += car.direction;
}

export function step(state: SimState): void {
  if (state.tick % TICKS_PER_DAY === 0) {
    state.visitorsToday = 0;
    if (state.tick > 0) state.yesterday = state.today;
    for (const wish of WISHES) {
      if (state.unlocked.includes(wish.reward)) continue;
      if (state.floors.some((_, floor) => isWishMet(state, wish, floor))) state.unlocked.push(wish.reward);
    }
    state.arrivals = {};
    const waiters = state.people.filter((p) => p.state === "待機").length;
    const count = (kind: FloorKind) => state.floors.filter((k) => k === kind).length;
    const cost = count("食堂") * CANTEEN_COST + count("湯屋") * BATH_COST + state.elevators.length * ELEVATOR_UPKEEP;
    state.today = { waiters, waitMinutes: 0, meals: 0, income: 0, cost };
    state.money -= cost;
  }

  const part = dayPart(state.tick);
  state.floors.forEach((kind, floor) => {
    const chance = ARRIVAL[part][kind];
    if (chance !== undefined && nextRandom(state) < chance) enter(state, floor);
  });

  for (const p of state.people) {
    if (p.state !== "到着済み" || state.tick < p.leaveAt) continue;
    p.stops.shift();
    p.waited = 0;
    if (hasStairs(state, p.floor, p.stops[0]!.floor)) {
      arrive(state, p);
      continue;
    }
    p.state = "待機";
    state.today.waiters++;
  }

  state.elevators.forEach((_, index) => moveElevator(state, index));

  for (const p of state.people) {
    if (p.state !== "待機") continue;
    p.waited++;
    state.today.waitMinutes++;
  }
  state.tick++;
}
