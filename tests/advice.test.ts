import { expect, test } from "vitest";
import { advice } from "../src/sim/advice";
import { TICKS_PER_DAY, addElevator, balance, build, createState, demolish, setElevatorRunning, step, type SimState } from "../src/sim/sim";

function run(state: SimState, ticks: number): SimState {
  for (let i = 0; i < ticks; i++) step(state);
  return state;
}

test.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])("案内のとおりに進めると、7日以内に最初の願いがかない、赤字にならない（シード%i）", (seed) => {
  const s = run(createState(seed), 480);
  while (!s.unlocked.includes("湯屋")) {
    expect(s.tick).toBeLessThan(TICKS_PER_DAY * 7);
    const id = advice(s)?.id;
    if (id === "昇降機") addElevator(s);
    else if (id === "食堂" || id === "住まい") build(s, id);
    step(s);
    expect(s.money).toBeGreaterThanOrEqual(-s.today.cost); // 0時に引かれる固定費の分を除き、借金をしない
    if (s.yesterday !== null) expect(balance(s.yesterday)).toBeGreaterThan(0);
  }
  expect(advice(s)?.id).toBe("湯屋");
  while (!build(s, "湯屋")) step(s);
  expect(advice(s)).toBeNull();
});

test("昇降機が止まっているときは、ほかの案内より先に知らせる", () => {
  const s = createState(1);
  setElevatorRunning(s, false);
  expect(advice(s)?.id).toBe("停止中");
});

test("資金が足りない間は、あといくら必要かを示す", () => {
  const s = createState(1);
  s.money = 150000;
  expect(advice(s)?.text).toContain("あと250,000円");
  s.money = 400000;
  expect(advice(s)?.text).not.toContain("あと");
});

test("昇降機が1基でも、前日が赤字なら、買えない昇降機より取り壊しを勧める", () => {
  const s = createState(1);
  s.money = -300000;
  s.yesterday = { waiters: 100, waitMinutes: 5000, meals: 0, income: 0, cost: 100000 };
  expect(advice(s)?.id).toBe("赤字");
});

test("前日の赤字を知らせ、赤字でなければ混雑を知らせる", () => {
  const s = createState(1);
  addElevator(s);
  s.money = 0;
  s.unlocked = ["湯屋"];
  s.floors.push("湯屋");
  s.yesterday = { waiters: 100, waitMinutes: 1100, meals: 0, income: 0, cost: 100000 };
  expect(advice(s)?.id).toBe("赤字");
  s.yesterday.income = 200000;
  expect(advice(s)?.id).toBe("混雑");
  s.yesterday.waitMinutes = 500;
  expect(advice(s)).toBeNull();
});

test("次に積む階の隣が仕事場なら食堂を挟み、食堂なら住まいを勧める", () => {
  const s = createState(1);
  s.money = 10_000_000;
  addElevator(s);
  expect(advice(s)?.id).toBe("食堂");
  build(s, "食堂");
  expect(advice(s)?.id).toBe("住まい");
  build(s, "住まい");
  expect(advice(s)?.id).toBe("願い待ち");
});

test("住まいの隣が仕事場なら、離すように勧める", () => {
  const s = createState(1);
  s.money = 10_000_000;
  addElevator(s);
  build(s, "住まい");
  expect(advice(s)?.id).toBe("物音");
});

test("8階まで埋まっていて住まいがなければ、建て替えを勧める", () => {
  const s = createState(1);
  s.money = 10_000_000;
  addElevator(s);
  while (build(s, "仕事場"));
  expect(advice(s)?.id).toBe("満杯");
  demolish(s, 7);
  expect(advice(s)?.id).toBe("食堂");
});

test("昇降機が上限なら、混雑しても増設を勧めない", () => {
  const s = createState(1);
  s.money = 10_000_000;
  addElevator(s);
  s.yesterday = { waiters: 100, waitMinutes: 1100, meals: 0, income: 200000, cost: 100000 };
  expect(advice(s)?.text).toContain("増やす");
  addElevator(s);
  expect(advice(s)?.id).toBe("混雑");
  expect(advice(s)?.text).not.toContain("増やす");
});
