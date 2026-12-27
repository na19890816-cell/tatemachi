import { expect, test } from "vitest";
import { TICKS_PER_DAY, createState, step, type SimState } from "../src/sim/sim";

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
