import { draw } from "./render/draw";
import {
  BUILD_COST,
  ELEVATOR_COST,
  MAX_ELEVATORS,
  MAX_FLOORS,
  TICKS_PER_DAY,
  addElevator,
  averageWait,
  balance,
  build,
  createState,
  dayPart,
  setElevatorRunning,
  setStop,
  step,
  type DayPart,
  type DayStats,
} from "./sim/sim";

const canvas = document.querySelector("canvas")!;
const status = document.querySelector("#status")!;
const todayCell = document.querySelector("#today")!;
const yesterdayCell = document.querySelector("#yesterday")!;
const toggle = document.querySelector<HTMLButtonElement>("#toggle")!;
const ctx = canvas.getContext("2d")!;
const state = createState(1);
for (let i = 0; i < 480; i++) step(state); // 朝8時から始める

toggle.addEventListener("click", () => {
  const running = !state.elevators[0]!.running;
  setElevatorRunning(state, running);
  toggle.textContent = running ? "昇降機を止める" : "昇降機を動かす";
});

const yen = (amount: number) => `${amount.toLocaleString("ja-JP")}円`;
const addOffice = document.querySelector<HTMLButtonElement>("#add-office")!;
const addCanteen = document.querySelector<HTMLButtonElement>("#add-canteen")!;
const addCar = document.querySelector<HTMLButtonElement>("#add-car")!;
addOffice.append(yen(BUILD_COST.仕事場));
addCanteen.append(yen(BUILD_COST.食堂));
addCar.append(yen(ELEVATOR_COST));

const carSelect = document.querySelector<HTMLSelectElement>("#car")!;
const partSelect = document.querySelector<HTMLSelectElement>("#part")!;
const stopButtons = document.querySelector("#stops")!;

function showStops(): void {
  const car = Number(carSelect.value);
  const part = partSelect.value as DayPart;
  stopButtons.replaceChildren(
    ...state.floors.map((kind, floor) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = `${floor + 1}階`;
      button.setAttribute("aria-label", `${floor + 1}階 ${kind}に止まる`);
      button.setAttribute("aria-pressed", String(state.elevators[car]!.stops[part][floor]));
      button.addEventListener("click", () => {
        const stops = !state.elevators[car]!.stops[part][floor];
        setStop(state, car, part, floor, stops);
        button.setAttribute("aria-pressed", String(stops));
      });
      return button;
    }),
  );
}
carSelect.addEventListener("change", showStops);
partSelect.addEventListener("change", showStops);
addOffice.addEventListener("click", () => {
  build(state, "仕事場");
  showStops();
});
addCanteen.addEventListener("click", () => {
  build(state, "食堂");
  showStops();
});
addCar.addEventListener("click", () => {
  if (!addElevator(state)) return;
  const index = state.elevators.length - 1;
  carSelect.add(new Option(`${index + 1}号機`, String(index)));
  carSelect.value = String(index);
  showStops();
});
partSelect.value = dayPart(state.tick);
showStops();

const summary = (day: DayStats) =>
  `平均待ち ${averageWait(day).toFixed(1)}分　収支 ${yen(balance(day))}`;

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
  status.textContent = `${Math.floor(state.tick / TICKS_PER_DAY) + 1}日目 ${clock}（${dayPart(state.tick)}） 来訪 ${state.visitorsToday}人　資金 ${yen(state.money)}`;
  const full = state.floors.length >= MAX_FLOORS;
  addOffice.disabled = full || state.money < BUILD_COST.仕事場;
  addCanteen.disabled = full || state.money < BUILD_COST.食堂;
  addCar.disabled = state.elevators.length >= MAX_ELEVATORS || state.money < ELEVATOR_COST;
  todayCell.textContent = summary(state.today);
  yesterdayCell.textContent = state.yesterday ? summary(state.yesterday) : "まだ記録がない";
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
