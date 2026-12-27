import { expect, test } from "vitest";
import {
  CAPACITY,
  TICKS_PER_DAY,
  addElevator,
  averageWait,
  balance,
  adoptMethod,
  build,
  character,
  createState,
  demolish,
  height,
  setElevatorRunning,
  setStop,
  step,
  type Buildable,
  type SimState,
} from "../src/sim/sim";

function run(state: SimState, ticks: number): SimState {
  for (let i = 0; i < ticks; i++) step(state);
  return state;
}

test("同じシードからは同じ結果になり、違うシードでは変わる", () => {
  const a = run(createState(1), TICKS_PER_DAY);
  expect(run(createState(1), TICKS_PER_DAY)).toEqual(a);
  expect(run(createState(2), TICKS_PER_DAY)).not.toEqual(a);
});

test("途中で保存して再開しても結果が変わらない", () => {
  const straight = run(createState(7), 2000);
  const saved = JSON.stringify(run(createState(7), 900));
  expect(run(JSON.parse(saved), 1100)).toEqual(straight);
});

test("朝は深夜より来訪が多い", () => {
  const s = run(createState(3), 300);
  const night = s.visitorsToday;
  run(s, 60);
  const before = s.visitorsToday;
  run(s, 300);
  expect(s.visitorsToday - before).toBeGreaterThan(night * 3);
});

// 指定した時間帯だけ昇降機を止めて7日間実行し、日ごとの集計を返す
function week(seed: number, isStopped: (tick: number) => boolean) {
  const s = createState(seed);
  const days = [];
  for (let d = 0; d < 7; d++) {
    for (let i = 0; i < TICKS_PER_DAY; i++) {
      setElevatorRunning(s, !isStopped(s.tick));
      step(s);
    }
    days.push(structuredClone(s.today));
  }
  return days;
}
const meals = (days: { meals: number }[]) => days.reduce((sum, d) => sum + d.meals, 0);

test.each([1, 2, 3])("7日間止め続けると、毎日の待ち時間が悪化し、食堂の客と収支が減る（シード%i）", (seed) => {
  const normal = week(seed, () => false);
  const stopped = week(seed, () => true);
  normal.forEach((day, i) => {
    expect(day.meals).toBeGreaterThan(0);
    expect(averageWait(stopped[i]!)).toBeGreaterThan(averageWait(day) * 10);
    expect(stopped[i]!.meals).toBe(0);
    expect(balance(stopped[i]!)).toBeLessThan(balance(day));
  });
});

test("昼だけ止めた場合も、再開後に売上を取り戻しきれない", () => {
  const noon = (tick: number) => tick % TICKS_PER_DAY >= 660 && tick % TICKS_PER_DAY < 780;
  const normal = week(1, () => false);
  const stopped = week(1, noon);
  expect(meals(stopped)).toBeGreaterThan(0);
  expect(meals(stopped)).toBeLessThan(meals(normal) * 0.9);
});

test("昼と夕は、来訪も食堂の客も深夜より多い", () => {
  const s = run(createState(1), 360);
  const night = s.today.meals;
  run(s, 300);
  const morningVisitors = s.visitorsToday;
  const beforeNoon = s.today.meals;
  run(s, 300);
  const beforeEvening = s.today.meals;
  expect(s.visitorsToday - morningVisitors).toBeGreaterThan(night * 3);
  run(s, 240);
  expect(beforeEvening - beforeNoon).toBeGreaterThan(night * 3);
  expect(s.today.meals - beforeEvening).toBeGreaterThan(night * 3);
});

test("待ち時間は、まだ乗れていない人の分も数える", () => {
  const s = createState(1);
  setElevatorRunning(s, false);
  run(s, 480);
  const waited = s.people.reduce((sum, p) => sum + p.waited, 0);
  expect(waited).toBeGreaterThan(0);
  expect(averageWait(s.today)).toBe(waited / s.people.length);
});

test("前日から待ち続けている人も、翌日の待ち人数に数える", () => {
  const s = createState(1);
  setElevatorRunning(s, false);
  run(s, TICKS_PER_DAY * 2);
  expect(s.today.waiters).toBe(s.people.length);
  expect(averageWait(s.today)).toBeLessThanOrEqual(TICKS_PER_DAY);
});

test("1日の収支は、時間どおりに着いた人の支払いから固定費を引いた額で、資金の増減と一致する", () => {
  const s = createState(1);
  const before = s.money;
  run(s, TICKS_PER_DAY);
  const morning = s.today.income - s.today.meals * 500;
  expect(morning).toBeGreaterThan(0);
  expect(morning % 400).toBe(0);
  expect(balance(s.today)).toBe(s.today.income - 100000);
  expect(s.money - before).toBe(balance(s.today));
});

test("日付が変わると、集計を前日分に移して数え直す", () => {
  const s = run(createState(1), TICKS_PER_DAY);
  const first = structuredClone(s.today);
  step(s);
  expect(s.yesterday).toEqual(first);
  expect(s.today.meals).toBe(0);
});

test.each([1, 2, 3])("昇降機は定員を守り、誰も取り残さない（シード%i）", (seed) => {
  const s = createState(seed);
  const travelling = new Map<object, number>();
  let mostRiders = 0;
  let longest = 0;
  for (let i = 0; i < TICKS_PER_DAY * 7; i++) {
    step(s);
    mostRiders = Math.max(mostRiders, s.people.filter((p) => p.state === "乗車中").length);
    for (const p of s.people) {
      const minutes = p.state === "到着済み" ? 0 : (travelling.get(p) ?? 0) + 1;
      travelling.set(p, minutes);
      longest = Math.max(longest, minutes);
    }
  }
  expect(mostRiders).toBe(CAPACITY); // 混雑時に満員になり、それを超えない
  expect(longest).toBeLessThan(120);
});

test("停止中は乗っている人ごと止まり、再開すると全員が目的階に着く", () => {
  const s = createState(1);
  while (!s.people.some((p) => p.state === "乗車中")) step(s);
  const riders = s.people.filter((p) => p.state === "乗車中");
  const floor = s.elevators[0]!.floor;
  setElevatorRunning(s, false);
  run(s, 60);
  expect(s.elevators[0]!.floor).toBe(floor);
  expect(riders.every((p) => p.state === "乗車中")).toBe(true);
  setElevatorRunning(s, true);
  run(s, 20);
  expect(riders.every((p) => p.state === "到着済み")).toBe(true);
});

test("停止と再開を含む操作列でも、保存と再開で結果が変わらない", () => {
  const play = (reload: boolean) => {
    let s = run(createState(5), 700);
    setElevatorRunning(s, false);
    run(s, 50);
    if (reload) s = JSON.parse(JSON.stringify(s));
    setElevatorRunning(s, true);
    return run(s, 2000);
  };
  expect(play(true)).toEqual(play(false));
});

// 食堂1階と仕事場4階を積み、昇降機を2基にした建物
function tower(seed: number): SimState {
  const s = createState(seed);
  s.money = 10_000_000;
  for (let i = 0; i < 3; i++) build(s, "仕事場");
  addElevator(s);
  return s;
}
const PARTS = ["朝", "昼", "夕", "夜"] as const;

test("階を積むと資金が減り、一番上に加わって昇降機が止まる", () => {
  const s = createState(1);
  s.money = 300000;
  expect(build(s, "仕事場")).toBe(true);
  expect(s.floors).toEqual(["地上階", "食堂", "仕事場", "仕事場"]);
  expect(s.money).toBe(0);
  run(s, 600);
  expect(s.people.some((p) => p.state === "到着済み" && p.floor === 3)).toBe(true);
});

test("資金が足りないときと上限に達したときは、増やせない", () => {
  const poor = createState(1);
  poor.money = 239999;
  const before = structuredClone(poor);
  expect(build(poor, "食堂")).toBe(false);
  expect(addElevator(poor)).toBe(false);
  expect(poor).toEqual(before);

  const rich = createState(1);
  rich.money = 100_000_000;
  while (build(rich, "食堂"));
  while (addElevator(rich));
  expect(rich.floors).toHaveLength(8);
  expect(rich.elevators).toHaveLength(3);
});

test("仕事場を積みすぎると混み、昇降機を増やすと待ち時間が減る", () => {
  const one = createState(1);
  one.money = 10_000_000;
  for (let i = 0; i < 3; i++) build(one, "仕事場");
  run(one, TICKS_PER_DAY);
  const small = run(createState(1), TICKS_PER_DAY);
  const two = run(tower(1), TICKS_PER_DAY);
  expect(averageWait(one.today)).toBeGreaterThan(averageWait(small.today) * 2);
  expect(averageWait(two.today)).toBeLessThan(averageWait(one.today) / 2);
});

test.each([1, 2, 3])("朝の停止階を昇降機ごとに分けると、朝の待ち時間が減る（シード%i）", (seed) => {
  const all = tower(seed);
  const split = tower(seed);
  for (const floor of [4, 5]) setStop(split, 0, "朝", floor, false);
  for (const floor of [1, 2, 3]) setStop(split, 1, "朝", floor, false);
  run(all, 660);
  run(split, 660);
  expect(averageWait(split.today)).toBeLessThan(averageWait(all.today));
});

test("止まらない階へは、その昇降機では誰も行かない", () => {
  const s = tower(1);
  for (const part of PARTS) setStop(s, 1, part, 5, false);
  let rodeFirst = false;
  for (let i = 0; i < TICKS_PER_DAY; i++) {
    step(s);
    for (const p of s.people) {
      if (p.state !== "乗車中" || (p.floor !== 5 && p.stops[0]!.floor !== 5)) continue;
      if (p.car === 1) throw new Error("止まらない階の客が乗った");
      rodeFirst = true;
    }
  }
  expect(rodeFirst).toBe(true);
});

test("どの昇降機も止まらない階には、客が来ない", () => {
  const s = createState(1);
  for (const part of PARTS) setStop(s, 0, part, 1, false);
  run(s, TICKS_PER_DAY);
  expect(s.visitorsToday).toBeGreaterThan(0);
  expect(s.today.meals).toBe(0); // 働く人も、行けない食堂へは向かわない
  expect(s.people.every((p) => p.stops.every((stop) => stop.floor !== 1))).toBe(true);
});

test("働く人は、乗り換えなしで行ける一番近い食堂を選ぶ", () => {
  const s = createState(1);
  s.money = 10_000_000;
  build(s, "仕事場");
  build(s, "食堂"); // 添字4。添字3の仕事場からは、添字1の食堂より近い
  run(s, 600);
  const lunchFloor = (office: number) =>
    new Set(s.people.filter((p) => p.floor === office && p.state === "到着済み").map((p) => p.stops[1]!.floor));
  expect(lunchFloor(3)).toEqual(new Set([4]));
  expect(lunchFloor(2)).toEqual(new Set([1]));
});

test("乗車中に停止階から外しても、乗っている人は目的階で降りる", () => {
  const s = createState(1);
  while (!s.people.some((p) => p.state === "乗車中" && p.stops[0]!.floor === 2)) step(s);
  const riders = s.people.filter((p) => p.state === "乗車中");
  for (const part of PARTS) setStop(s, 0, part, 2, false);
  run(s, 20);
  expect(riders.every((p) => p.state === "到着済み")).toBe(true);
});

test("複数の昇降機でも、それぞれ定員を守り、保存と再開で結果が変わらない", () => {
  const s = tower(4);
  let most = 0;
  for (let i = 0; i < TICKS_PER_DAY; i++) {
    step(s);
    for (const car of [0, 1]) most = Math.max(most, s.people.filter((p) => p.state === "乗車中" && p.car === car).length);
  }
  expect(most).toBe(CAPACITY);
  const saved = JSON.parse(JSON.stringify(s));
  expect(run(saved, 1000)).toEqual(run(s, 1000));
});

test("昇降機を増やすと、費用が資金から引かれる", () => {
  const s = createState(1);
  s.money = 400000;
  expect(addElevator(s)).toBe(true);
  expect(s.elevators).toHaveLength(2);
  expect(s.money).toBe(0);
});

test("20分を超えて待った人は、出勤しても賃料を払わない", () => {
  const s = createState(1);
  setElevatorRunning(s, false);
  while (s.people.filter((p) => p.stops[0]!.floor === 2).length < 5) step(s);
  run(s, 30);
  const late = s.people.filter((p) => p.waited > 20 && p.stops[0]!.floor === 2);
  expect(late.length).toBeGreaterThanOrEqual(5);
  // 遅れた人だけを残して運ぶ
  s.people = late;
  setElevatorRunning(s, true);
  while (late.some((p) => p.state !== "到着済み")) {
    s.people = s.people.filter((p) => late.includes(p));
    step(s);
  }
  expect(s.today.income).toBe(0);
});

test("取り壊すと空きになり、資金が赤字でも実行できて、翌日から固定費が減る", () => {
  const s = createState(1);
  s.money = 240000;
  build(s, "食堂");
  s.money = -500000;
  run(s, 1);
  expect(s.today.cost).toBe(180000);
  expect(demolish(s, 3)).toBe(true);
  expect(s.floors).toEqual(["地上階", "食堂", "仕事場", "空き"]);
  expect(s.money).toBe(-680000); // 費用も返金もない
  run(s, TICKS_PER_DAY);
  expect(s.today.cost).toBe(100000);
});

test("地上階と空きの階は取り壊せない", () => {
  const s = createState(1);
  demolish(s, 1);
  const before = structuredClone(s);
  expect(demolish(s, 0)).toBe(false);
  expect(demolish(s, 1)).toBe(false);
  expect(s).toEqual(before);
});

test("次に積む階は空きに入り、上限の8階でも建て替えられ、すべての昇降機が止まる", () => {
  const s = createState(1);
  s.money = 100_000_000;
  while (build(s, "仕事場"));
  addElevator(s);
  setStop(s, 1, "朝", 1, false);
  demolish(s, 1);
  expect(build(s, "仕事場")).toBe(true);
  expect(s.floors).toHaveLength(8);
  expect(s.floors[1]).toBe("仕事場");
  expect(s.elevators[1]!.stops.朝[1]).toBe(true);
  expect(build(s, "仕事場")).toBe(false);
});

// 朝、昼、夕の、滞在中、待機中、乗車中の人がいる時刻に取り壊す
test.each([
  [1, 500], [1, 740], [1, 1100],
  [2, 500], [2, 740], [2, 1100],
])("階%iを%i分に取り壊しても、関わる人は全員外へ出られ、その階からの収入は止まる", (floor, minute) => {
  const s = run(createState(1), minute);
  const inside = [...s.people];
  expect(inside.length).toBeGreaterThan(0);
  demolish(s, floor);
  const staying = inside.filter((p) => p.state === "到着済み" && p.floor === floor);
  const income = s.today.income;
  step(s);
  expect(staying.every((p) => p.state !== "到着済み")).toBe(true);
  run(s, TICKS_PER_DAY - minute - 1);
  if (floor === 1 && minute >= 720) expect(s.today.income).toBe(income); // 出勤が済んだ後の収入は食堂だけ
  expect(inside.filter((p) => s.people.includes(p))).toEqual([]);
  const next = run(s, TICKS_PER_DAY).today;
  if (floor === 1) expect(next.meals).toBe(0);
  else expect(next.income).toBe(next.meals * 500);
});

test("積みすぎた建物も、取り壊せば黒字に戻る", () => {
  const s = createState(1);
  s.money = 10_000_000;
  for (const kind of ["仕事場", "食堂", "食堂"] as const) build(s, kind);
  run(s, TICKS_PER_DAY * 3);
  expect(balance(s.today)).toBeLessThan(0);
  for (const floor of [3, 4, 5]) demolish(s, floor);
  run(s, TICKS_PER_DAY * 3);
  expect(balance(s.today)).toBeGreaterThan(100000);
});

// 食堂の上に住まいがある建物
function home(seed: number): SimState {
  const s = createState(seed);
  s.money = 1_000_000;
  demolish(s, 2);
  build(s, "住まい");
  return s;
}
const at = (s: SimState, floor: number) => s.people.filter((p) => p.floor === floor && p.state === "到着済み").length;

test("住まいの人は夕方に帰り、夜を過ごして、翌朝に出かける", () => {
  const s = run(home(1), 960);
  expect(at(s, 2)).toBe(0);
  run(s, 270); // 20時30分
  const residents = at(s, 2);
  expect(residents).toBeGreaterThan(40);
  run(s, 510); // 翌朝5時
  expect(at(s, 2)).toBe(residents);
  run(s, 270); // 翌朝9時30分
  expect(at(s, 2)).toBe(0);
});

test.each([
  [["地上階", "住まい"], 1, null, 0],
  [["地上階", "住まい", "住まい"], 1, "静か", 100],
  [["地上階", "住まい", "食堂"], 1, "夕餉", 150],
  [["地上階", "食堂", "住まい", "住まい"], 2, "夕餉", 150],
  [["地上階", "食堂", "住まい", "仕事場"], 2, "物音", -200],
  [["地上階", "食堂", "仕事場"], 1, null, 0],
  [["地上階", "住まい", "食堂", "食堂"], 2, "なじみ", 100],
  [["地上階", "食堂", "食堂"], 2, "取り合い", -100],
  [["地上階", "食堂", "空き", "食堂"], 1, null, 0],
  [["地上階", "食堂", "仕事場", "住まい"], 2, null, 0],
] as const)("%jの添字%iの性格は%s（%i円）", (floors, floor, name, bonus) => {
  expect(character([...floors], floor)).toEqual({ name, bonus });
});

test("性格の分だけ、食事と住まいの支払いが変わる", () => {
  const s = run(home(1), TICKS_PER_DAY);
  expect(s.today.meals).toBeGreaterThan(0);
  expect(s.people.every((p) => p.waited <= 20)).toBe(true);
  // なじみの食堂は500+100円、夕餉の住まいは600+150円
  expect(s.today.income).toBe(s.today.meals * 600 + at(s, 2) * 750);
});

test("住まいを取り壊すと、夜でも全員が外へ出る", () => {
  const s = run(home(1), 1300);
  expect(at(s, 2)).toBeGreaterThan(0);
  expect(demolish(s, 2)).toBe(true);
  run(s, 120);
  expect(s.people.filter((p) => p.floor === 2)).toEqual([]);
});

test.each([1, 2, 3])("住まいは仕事場と流れが逆なので、仕事場を足すより混雑しにくい（シード%i）", (seed) => {
  const wait = (kind: "仕事場" | "住まい") => {
    const s = createState(seed);
    s.money = 1_000_000;
    build(s, kind);
    run(s, TICKS_PER_DAY * 2);
    return averageWait(s.today);
  };
  expect(wait("住まい")).toBeLessThan(wait("仕事場") / 2);
});

// 下から順に施設を並べた建物
function town(seed: number, kinds: Buildable[], cars: number): SimState {
  const s = createState(seed);
  s.money = 100_000_000;
  s.unlocked = ["湯屋"];
  demolish(s, 1);
  demolish(s, 2);
  for (const kind of kinds) build(s, kind);
  for (let i = 1; i < cars; i++) addElevator(s);
  s.unlocked = [];
  return s;
}

test.each([1, 2, 3])("最初の建物のままでは、7日たっても願いはかなわない（シード%i）", (seed) => {
  expect(run(createState(seed), TICKS_PER_DAY * 7 + 1).unlocked).toEqual([]);
});

test.each([
  ["湯屋", ["仕事場", "食堂", "住まい"], 1],
  ["内階段", ["仕事場", "仕事場", "食堂", "住まい"], 3],
  ["大きなかご", ["食堂", "仕事場"], 2],
] as const)("願いがかなって%sが開く", (reward, kinds, cars) => {
  const s = town(1, [...kinds], cars);
  run(s, TICKS_PER_DAY * 3 + 1);
  expect(s.unlocked).toContain(reward);
  expect(new Set(s.unlocked).size).toBe(s.unlocked.length);
});

test("物音のする住まいでは、待ち時間が短くても湯屋の願いはかなわない", () => {
  const s = town(1, ["食堂", "仕事場", "住まい"], 3);
  run(s, TICKS_PER_DAY * 3 + 1);
  expect(s.unlocked).not.toContain("湯屋");
});

test("願いは1日の終わりに判定し、一度開いたものは待ち時間が悪化しても閉じない", () => {
  const s = town(1, ["食堂", "仕事場"], 2);
  run(s, TICKS_PER_DAY);
  expect(s.unlocked).toEqual([]);
  run(s, 1);
  expect(s.unlocked).toEqual(["大きなかご"]);
  setElevatorRunning(s, false);
  run(s, TICKS_PER_DAY * 2);
  expect(s.unlocked).toEqual(["大きなかご"]);
});

test("開いていない施設と工法は使えず、開くと一度だけ費用を払って取り入れる", () => {
  const s = createState(1);
  s.money = 1_000_000;
  const before = structuredClone(s);
  expect(build(s, "湯屋")).toBe(false);
  expect(adoptMethod(s, "内階段")).toBe(false);
  expect(s).toEqual(before);

  s.unlocked = ["湯屋", "内階段", "大きなかご"];
  expect(build(s, "湯屋")).toBe(true);
  expect(s.money).toBe(780000);
  expect(adoptMethod(s, "内階段")).toBe(true);
  expect(s.money).toBe(430000);
  expect(adoptMethod(s, "内階段")).toBe(false);
  expect(s.money).toBe(430000);
  expect(adoptMethod(s, "大きなかご")).toBe(true);
  expect(s.money).toBe(130000);
});

test("湯屋には主に夜に客が来て、住まいの隣では支払いが増える", () => {
  const alone = run(town(1, ["湯屋"], 1), 360);
  const night = alone.visitorsToday;
  expect(night).toBeGreaterThan(20);
  run(alone, 600); // 16時まで
  expect(alone.visitorsToday).toBe(night);
  run(alone, 480);
  expect(alone.visitorsToday).toBeGreaterThan(night);
  expect(alone.today.income % 700).toBe(0);
  expect(alone.today.income).toBeGreaterThan(0);
  expect(alone.today.meals).toBe(0);
  expect(character(["地上階", "湯屋", "住まい"], 1)).toEqual({ name: "湯上がり", bonus: 100 });
  run(alone, 1);
  expect(alone.today.cost).toBe(55000);
});

test("大きなかごにすると、18人まで乗れる", () => {
  const s = town(1, ["食堂", "仕事場", "仕事場", "仕事場"], 1);
  s.unlocked = ["大きなかご"];
  adoptMethod(s, "大きなかご");
  let most = 0;
  for (let i = 0; i < TICKS_PER_DAY; i++) {
    step(s);
    most = Math.max(most, s.people.filter((p) => p.state === "乗車中").length);
  }
  expect(most).toBe(18);
});

test("内階段があると、隣の階の食堂へは昇降機を使わずに行ける", () => {
  const s = town(1, ["食堂", "仕事場"], 1);
  s.unlocked = ["内階段"];
  adoptMethod(s, "内階段");
  run(s, 680); // 出勤が済むまで
  setElevatorRunning(s, false);
  const before = s.today.meals;
  run(s, 200);
  expect(s.today.meals - before).toBeGreaterThan(100);
  expect(s.people.filter((p) => p.state === "到着済み" && p.floor === 2).length).toBeGreaterThan(100);
  run(s, 400); // 地上階へは内階段で降りられない
  expect(s.people.filter((p) => p.state === "待機" && p.floor === 2).length).toBeGreaterThan(100);
});

test("内階段があっても、離れた階へは歩いて行けない", () => {
  const s = town(1, ["食堂", "住まい", "仕事場"], 1);
  s.unlocked = ["内階段"];
  adoptMethod(s, "内階段");
  run(s, 680);
  setElevatorRunning(s, false);
  const before = s.today.meals;
  run(s, 200);
  expect(s.today.meals).toBe(before);
});

test("住まいの隣の湯屋では、1人あたり800円が入る", () => {
  const s = run(town(1, ["湯屋", "住まい"], 1), 300);
  expect(s.today.income).toBeGreaterThan(0);
  expect(s.today.income % 800).toBe(0);
});

test.each([
  ["住まい", 2, null, 0],
  ["住まい", 3, "日当たり", 50],
  ["住まい", 4, "日当たり", 50],
  ["住まい", 5, "日当たり", 100],
  ["食堂", 4, null, 0],
  ["食堂", 5, "眺め", 100],
  ["湯屋", 4, null, 0],
  ["湯屋", 7, "眺め", 150],
  ["仕事場", 4, null, 0],
  ["仕事場", 5, "強風", -80],
  ["空き", 7, null, 0],
  ["地上階", 0, null, 0],
] as const)("%sを添字%iに置くと、高さの効果は%s（%i円）", (kind, floor, name, bonus) => {
  expect(height(kind, floor)).toEqual({ name, bonus });
});

// 指定した階だけに止まる昇降機で1日動かすと、収入は着いた人数と1人あたりの支払いの積になる
test.each([
  ["6階の食堂は眺めで600円", ["仕事場", "仕事場", "仕事場", "仕事場", "食堂"], 5, 600],
  ["6階の湯屋は眺めで850円", ["仕事場", "仕事場", "仕事場", "仕事場", "湯屋"], 5, 850],
  ["6階の仕事場は強風で320円", ["食堂", "食堂", "食堂", "食堂", "仕事場"], 5, 320],
  ["仕事場の隣で4階の住まいは、物音と日当たりで450円", ["仕事場", "仕事場", "住まい"], 3, 450],
] as [string, Buildable[], number, number][])("%s", (_, kinds, floor, pays) => {
  const s = town(1, kinds, 1);
  for (const part of PARTS) for (let f = 1; f <= kinds.length; f++) setStop(s, 0, part, f, f === floor);
  run(s, TICKS_PER_DAY);
  expect(s.today.income).toBeGreaterThan(0);
  expect(s.today.income).toBe(s.arrivals[floor]!.count * pays);
});
