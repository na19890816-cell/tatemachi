import { draw } from "./render/draw";
import { TICKS_PER_DAY, averageWait, balance, createState, dayPart, setElevatorRunning, step, type DayStats } from "./sim/sim";

const canvas = document.querySelector("canvas")!;
const status = document.querySelector("#status")!;
const todayCell = document.querySelector("#today")!;
const yesterdayCell = document.querySelector("#yesterday")!;
const toggle = document.querySelector("button")!;
const ctx = canvas.getContext("2d")!;
const state = createState(1);
for (let i = 0; i < 480; i++) step(state); // 朝8時から始める

toggle.addEventListener("click", () => {
  setElevatorRunning(state, !state.elevator.running);
  toggle.textContent = state.elevator.running ? "昇降機を止める" : "昇降機を動かす";
});

const summary = (day: DayStats) =>
  `平均待ち ${averageWait(day).toFixed(1)}分　収支 ${balance(day).toLocaleString("ja-JP")}円`;

const TICK_MS = 100;
let last = performance.now();
let elapsed = 0;

function frame(now: number): void {
  elapsed += Math.min(now - last, 250);
  last = now;
  for (; elapsed >= TICK_MS; elapsed -= TICK_MS) step(state);

  const dpr = devicePixelRatio;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  draw(ctx, w, h, state);

  const minute = state.tick % TICKS_PER_DAY;
  const clock = `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
  status.textContent = `${Math.floor(state.tick / TICKS_PER_DAY) + 1}日目 ${clock}（${dayPart(state.tick)}） 来訪 ${state.visitorsToday}人`;
  todayCell.textContent = summary(state.today);
  yesterdayCell.textContent = state.yesterday ? summary(state.yesterday) : "まだ記録がない";
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
