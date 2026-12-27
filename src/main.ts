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
  demolish,
  setElevatorRunning,
  setStop,
  step,
  type DayPart,
  type DayStats,
  type SimState,
} from "./sim/sim";

const canvas = document.querySelector("canvas")!;
const status = document.querySelector("#status")!;
const todayCell = document.querySelector("#today")!;
const yesterdayCell = document.querySelector("#yesterday")!;
const toggle = document.querySelector<HTMLButtonElement>("#toggle")!;
const ctx = canvas.getContext("2d")!;

// SimState の形を変えたら末尾の番号を上げる。古いセーブは読まずに最初から始まる
const SAVE_KEY = "tatemachi-save-1";
const save = () => localStorage.setItem(SAVE_KEY, JSON.stringify(state));
function newGame(): SimState {
  const fresh = createState(1);
  for (let i = 0; i < 480; i++) step(fresh); // 朝8時から始める
  return fresh;
}
const saved = localStorage.getItem(SAVE_KEY);
let state: SimState = saved === null ? newGame() : JSON.parse(saved);
setInterval(save, 10000);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") save();
});

const yen = (amount: number) => `${amount.toLocaleString("ja-JP")}円`;
const addOffice = document.querySelector<HTMLButtonElement>("#add-office")!;
const addCanteen = document.querySelector<HTMLButtonElement>("#add-canteen")!;
const addHome = document.querySelector<HTMLButtonElement>("#add-home")!;
const addCar = document.querySelector<HTMLButtonElement>("#add-car")!;
addOffice.append(yen(BUILD_COST.仕事場));
addCanteen.append(yen(BUILD_COST.食堂));
addHome.append(yen(BUILD_COST.住まい));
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
      button.textContent = String(floor + 1);
      button.setAttribute("aria-label", `${floor + 1}階 ${kind}に止まる`);
      button.setAttribute("aria-pressed", String(state.elevators[car]!.stops[part][floor]));
      button.addEventListener("click", () => {
        const stops = !state.elevators[car]!.stops[part][floor];
        setStop(state, car, part, floor, stops);
        button.setAttribute("aria-pressed", String(stops));
        save();
      });
      return button;
    }),
  );
}

const target = document.querySelector<HTMLSelectElement>("#target")!;
const demolishButton = document.querySelector<HTMLButtonElement>("#demolish")!;

// 建物の構成に合わせて操作欄を作り直し、保存する
function refresh(): void {
  const car = Math.min(carSelect.selectedIndex, state.elevators.length - 1);
  carSelect.replaceChildren(...state.elevators.map((_, i) => new Option(`${i + 1}号機`, String(i))));
  carSelect.selectedIndex = Math.max(car, 0);
  const chosen = target.value;
  target.replaceChildren(
    ...state.floors.flatMap((kind, floor) =>
      kind !== "地上階" && kind !== "空き" ? [new Option(`${floor + 1}階 ${kind}`, String(floor))] : [],
    ),
  );
  if ([...target.options].some((option) => option.value === chosen)) target.value = chosen;
  target.disabled = demolishButton.disabled = target.options.length === 0;
  toggle.textContent = state.elevators[0]!.running ? "昇降機を止める" : "昇降機を動かす";
  showStops();
  save();
}
carSelect.addEventListener("change", showStops);
partSelect.addEventListener("change", showStops);
addOffice.addEventListener("click", () => {
  build(state, "仕事場");
  refresh();
});
addCanteen.addEventListener("click", () => {
  build(state, "食堂");
  refresh();
});
addHome.addEventListener("click", () => {
  build(state, "住まい");
  refresh();
});
addCar.addEventListener("click", () => {
  addElevator(state);
  refresh();
});
demolishButton.addEventListener("click", () => {
  if (!confirm(`${target.selectedOptions[0]!.text}を取り壊しますか？建設費は戻りません。`)) return;
  demolish(state, Number(target.value));
  refresh();
});
toggle.addEventListener("click", () => {
  setElevatorRunning(state, !state.elevators[0]!.running);
  refresh();
});
document.querySelector("#restart")!.addEventListener("click", () => {
  if (!confirm("今の建物を消して、最初から始めますか？")) return;
  state = newGame();
  refresh();
});
partSelect.value = dayPart(state.tick);
refresh();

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
  status.textContent = `${Math.floor(state.tick / TICKS_PER_DAY) + 1}日目 ${clock}（${dayPart(state.tick)}） 来訪 ${state.visitorsToday}人 資金 ${yen(state.money)}`;
  const full = state.floors.length >= MAX_FLOORS && !state.floors.includes("空き");
  addOffice.disabled = full || state.money < BUILD_COST.仕事場;
  addCanteen.disabled = full || state.money < BUILD_COST.食堂;
  addHome.disabled = full || state.money < BUILD_COST.住まい;
  addCar.disabled = state.elevators.length >= MAX_ELEVATORS || state.money < ELEVATOR_COST;
  todayCell.textContent = summary(state.today);
  yesterdayCell.textContent = state.yesterday ? summary(state.yesterday) : "まだ記録がない";
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
