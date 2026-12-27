export const TICKS_PER_DAY = 1440;

export type SimState = { tick: number; rng: number; visitorsToday: number };
export type DayPart = "朝" | "昼" | "夕" | "夜";

export function createState(seed: number): SimState {
  return { tick: 0, rng: seed >>> 0, visitorsToday: 0 };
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

export function step(state: SimState): void {
  if (state.tick % TICKS_PER_DAY === 0) state.visitorsToday = 0;
  if (nextRandom(state) < ARRIVAL[dayPart(state.tick)]) state.visitorsToday++;
  state.tick++;
}
