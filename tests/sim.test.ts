import { expect, test } from "vitest";
import {
  CAPACITY,
  TICKS_PER_DAY,
  averageWait,
  balance,
  createState,
  setElevatorRunning,
  step,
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

test("収支は、賃料と食堂の粗利から固定費を引いた整数になる", () => {
  expect(balance({ waiters: 0, waitMinutes: 0, meals: 0 })).toBe(-40000);
  expect(balance({ waiters: 0, waitMinutes: 0, meals: 100 })).toBe(10000);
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
  const floor = s.elevator.floor;
  setElevatorRunning(s, false);
  run(s, 60);
  expect(s.elevator.floor).toBe(floor);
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
