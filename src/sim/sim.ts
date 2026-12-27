export const TICKS_PER_DAY = 1440;

export type DayPart = "朝" | "昼" | "夕" | "夜";

// 配列の添字が階を表す
export const FLOORS = ["地上階", "食堂", "仕事場"] as const;
const GROUND = 0;
const CANTEEN = 1;
const OFFICE = 2;

// 数値の根拠は docs/GDD.md の「M1の数値」に置く
export const CAPACITY = 12;
const MEAL_MINUTES = 30;
const MEAL_PATIENCE = 20;
const MEAL_PROFIT = 800 - 300;
const RENT_PER_DAY = 60000;
const FIXED_COST_PER_DAY = 80000 + 20000;

// 着いた階に stay 分以上、かつ tick が until になるまで留まる
type Stop = { floor: number; stay: number; until: number };

export type Person = {
  state: "待機" | "乗車中" | "到着済み";
  floor: number; // 今いる階。乗車中は乗った階
  waited: number; // 直近の移動で待った分数
  leaveAt: number; // 到着済みのとき、次の移動を始める tick
  stops: Stop[]; // 先頭は、移動中なら目的地、到着済みなら滞在先
};

export type DayStats = {
  waiters: number; // その日に待ち始めた人と、前日から待ち続けている人の延べ数
  waitMinutes: number;
  meals: number;
};

export type SimState = {
  tick: number;
  rng: number;
  visitorsToday: number;
  people: Person[];
  elevator: { floor: number; direction: 1 | -1; running: boolean };
  today: DayStats;
  yesterday: DayStats | null;
};

export function createState(seed: number): SimState {
  return {
    tick: 0,
    rng: seed >>> 0,
    visitorsToday: 0,
    people: [],
    elevator: { floor: GROUND, direction: 1, running: true },
    today: { waiters: 0, waitMinutes: 0, meals: 0 },
    yesterday: null,
  };
}

export function setElevatorRunning(state: SimState, running: boolean): void {
  state.elevator.running = running;
}

export function averageWait(day: DayStats): number {
  return day.waiters === 0 ? 0 : day.waitMinutes / day.waiters;
}

export function balance(day: DayStats): number {
  return RENT_PER_DAY + day.meals * MEAL_PROFIT - FIXED_COST_PER_DAY;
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

// 1分あたりの来訪確率（仮の値）
const ARRIVAL: Record<DayPart, number> = { 朝: 0.5, 昼: 0.35, 夕: 0.4, 夜: 0.03 };

function enter(state: SimState): void {
  const midnight = state.tick - (state.tick % TICKS_PER_DAY);
  const home: Stop = { floor: GROUND, stay: 0, until: 0 };
  const meal: Stop = { floor: CANTEEN, stay: MEAL_MINUTES, until: 0 };
  let stops = [meal, home];
  if (dayPart(state.tick) === "朝") {
    // 朝に来るのは仕事場で働く人。昼食は11時半から13時半、帰りは17時から20時に散らばる
    const lunchAt = midnight + 690 + Math.floor(nextRandom(state) * 120);
    const homeAt = midnight + 1020 + Math.floor(nextRandom(state) * 180);
    stops = [{ floor: OFFICE, stay: 0, until: lunchAt }, meal, { floor: OFFICE, stay: 0, until: homeAt }, home];
  }
  state.people.push({ state: "待機", floor: GROUND, waited: 0, leaveAt: 0, stops });
  state.visitorsToday++;
  state.today.waiters++;
}

function moveElevator(state: SimState): void {
  const car = state.elevator;
  if (!car.running) return;

  const leaving = state.people.filter((p) => p.state === "乗車中" && p.stops[0]!.floor === car.floor);
  for (const p of leaving) {
    const stop = p.stops[0]!;
    p.state = "到着済み";
    p.floor = car.floor;
    p.leaveAt = Math.max(state.tick + stop.stay, stop.until);
    // 待たされすぎた人は、食事の時間がなくなり注文しない
    if (car.floor === CANTEEN && p.waited <= MEAL_PATIENCE) state.today.meals++;
  }
  // 地上階に着いた人は建物を出る
  state.people = state.people.filter((p) => !(p.state === "到着済み" && p.floor === GROUND));

  const riders = state.people.filter((p) => p.state === "乗車中");
  const waiting = state.people.filter((p) => p.state === "待機");
  const heading = (p: Person) => Math.sign(p.stops[0]!.floor - p.floor);
  const hasWork = (direction: number) =>
    riders.some((p) => heading(p) === direction) ||
    waiting.some((p) => (p.floor === car.floor ? heading(p) : Math.sign(p.floor - car.floor)) === direction);
  if (!hasWork(car.direction)) {
    if (hasWork(-car.direction)) car.direction = car.direction === 1 ? -1 : 1;
    else return;
  }

  const boarding = waiting
    .filter((p) => p.floor === car.floor && heading(p) === car.direction)
    .sort((a, b) => b.waited - a.waited)
    .slice(0, CAPACITY - riders.length);
  for (const p of boarding) p.state = "乗車中";

  // 乗り降りがあれば、その1分は停車する
  if (leaving.length === 0 && boarding.length === 0) car.floor += car.direction;
}

export function step(state: SimState): void {
  if (state.tick % TICKS_PER_DAY === 0) {
    state.visitorsToday = 0;
    if (state.tick > 0) state.yesterday = state.today;
    const waiters = state.people.filter((p) => p.state === "待機").length;
    state.today = { waiters, waitMinutes: 0, meals: 0 };
  }

  if (nextRandom(state) < ARRIVAL[dayPart(state.tick)]) enter(state);

  for (const p of state.people) {
    if (p.state !== "到着済み" || state.tick < p.leaveAt) continue;
    p.stops.shift();
    p.state = "待機";
    p.waited = 0;
    state.today.waiters++;
  }

  moveElevator(state);

  for (const p of state.people) {
    if (p.state !== "待機") continue;
    p.waited++;
    state.today.waitMinutes++;
  }
  state.tick++;
}
