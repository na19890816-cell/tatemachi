import { playArrival, playBuild, playDemolish, playWish, setSound } from "./audio";
import { draw } from "./render/draw";
import { advice } from "./sim/advice";
import {
  BUILD_COST,
  ELEVATOR_COST,
  MAX_ELEVATORS,
  MAX_FLOORS,
  METHOD_COST,
  TICKS_PER_DAY,
  WISHES,
  addElevator,
  adoptMethod,
  averageWait,
  balance,
  build,
  character,
  createState,
  dayPart,
  demolish,
  height,
  isWishMet,
  setElevatorRunning,
  setStop,
  step,
  type Buildable,
  type DayPart,
  type DayStats,
  type Reward,
  type SimState,
} from "./sim/sim";

const canvas = document.querySelector("canvas")!;
const status = document.querySelector("#status")!;
const todayCell = document.querySelector("#today")!;
const yesterdayCell = document.querySelector("#yesterday")!;
const toggle = document.querySelector<HTMLButtonElement>("#toggle")!;
const ctx = canvas.getContext("2d")!;

// 項目を足しただけなら、古いセーブには初期値を補う。既存の項目の形を変えたら末尾の番号を上げる
const SAVE_KEY = "tatemachi-save-1";
const save = () => localStorage.setItem(SAVE_KEY, JSON.stringify(state));
function newGame(): SimState {
  const fresh = createState(1);
  for (let i = 0; i < 480; i++) step(fresh); // 朝8時から始める
  return fresh;
}
const saved = localStorage.getItem(SAVE_KEY);
let state: SimState = saved === null ? newGame() : { ...createState(1), ...JSON.parse(saved) };
setInterval(save, 10000);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden") save();
});

const yen = (amount: number) => `${amount.toLocaleString("ja-JP")}円`;
const price = (amount: number) => `${amount / 10000}万円`;
const addOffice = document.querySelector<HTMLButtonElement>("#add-office")!;
const addCanteen = document.querySelector<HTMLButtonElement>("#add-canteen")!;
const addHome = document.querySelector<HTMLButtonElement>("#add-home")!;
const addBath = document.querySelector<HTMLButtonElement>("#add-bath")!;
const addCar = document.querySelector<HTMLButtonElement>("#add-car")!;
addOffice.append(price(BUILD_COST.仕事場));
addCanteen.append(price(BUILD_COST.食堂));
addHome.append(price(BUILD_COST.住まい));
addBath.append(price(BUILD_COST.湯屋));
addCar.append(price(ELEVATOR_COST));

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
  addBath.hidden = !state.unlocked.includes("湯屋");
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
addBath.addEventListener("click", () => {
  build(state, "湯屋");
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
  seenRewards = 0;
  refresh();
  wishDialog.close();
});
const wishButton = document.querySelector<HTMLButtonElement>("#wishes")!;
const wishDialog = document.querySelector("dialog")!;
const wishList = document.querySelector("#wish-list")!;
const REWARD_TEXT: Record<Reward, string> = {
  湯屋: "湯屋：夜に客が来る施設",
  大きなかご: "大きなかご：昇降機の定員が12人から18人になる",
  内階段: "内階段：2階から上で、隣の階へ歩いて行ける",
};
const WISH_TEXT: Record<Reward, string> = {
  湯屋: "寝る前に、さっぱりしたい",
  大きなかご: "行き来の列をなくしてほしい",
  内階段: "混む日も、すぐ席に着きたい",
};
let seenRewards = state.unlocked.length;

// 手引きは、計算に使う関数から作る。数値を変えても説明とずれない
const guideList = document.querySelector("#guide")!;
function showGuide(): void {
  const signed = (bonus: number) => `${bonus > 0 ? "+" : ""}${bonus}円`;
  const kinds = (Object.keys(BUILD_COST) as Buildable[]).filter(
    (kind) => kind !== "湯屋" || state.unlocked.includes(kind),
  );
  const lines = kinds.flatMap((kind) => [
    ...kinds.flatMap((neighbor) => {
      const { name, bonus } = character(["地上階", kind, neighbor], 1);
      return name === null ? [] : [`${kind}の隣に${neighbor}：${name} ${signed(bonus)}`];
    }),
    ...Array.from({ length: MAX_FLOORS }, (_, floor) => floor).flatMap((floor) => {
      const { name, bonus } = height(kind, floor);
      return name === null || bonus === height(kind, floor - 1).bonus
        ? []
        : [`${kind}を${floor + 1}階から上に：${name} ${signed(bonus)}`];
    }),
  ]);
  guideList.replaceChildren(
    ...lines.map((text) => {
      const item = document.createElement("li");
      item.textContent = text;
      return item;
    }),
  );
}

// 願いごとの条件と、今日の町内ごとの進み具合
function showWishes(): void {
  wishList.replaceChildren(
    ...WISHES.map((wish) => {
      const item = document.createElement("li");
      const line = (tag: string, text: string) => {
        const element = document.createElement(tag);
        element.textContent = text;
        item.append(element);
      };
      const { reward } = wish;
      line("h3", `${wish.kind}「${WISH_TEXT[reward]}」`);
      if (state.unlocked.includes(reward)) {
        line("p", `かなった。${REWARD_TEXT[reward]}`);
        if (reward === "湯屋") return item;
        const adopted = state.methods.includes(reward);
        const adopt = document.createElement("button");
        adopt.type = "button";
        adopt.textContent = adopted ? "取り入れた" : `取り入れる ${yen(METHOD_COST[reward])}`;
        adopt.disabled = adopted || state.money < METHOD_COST[reward];
        adopt.addEventListener("click", () => {
          adoptMethod(state, reward);
          refresh();
          showWishes();
        });
        item.append(adopt);
        return item;
      }
      const character = wish.needsGoodCharacter ? "支払いが増える性格の町内で、" : "";
      line("p", `${character}1日に${wish.minArrivals}人以上が着き、待ちが平均${wish.maxWait}分以内`);
      line("p", `かなうと開く ${REWARD_TEXT[reward]}`);
      const floors = state.floors.flatMap((kind, floor) => (kind === wish.kind ? [floor] : []));
      if (floors.length === 0) line("p", `今日 ${wish.kind}がまだない`);
      for (const floor of floors) {
        const { count, waitMinutes } = state.arrivals[floor] ?? { count: 0, waitMinutes: 0 };
        const wait = count === 0 ? "" : `、待ち平均${(waitMinutes / count).toFixed(1)}分`;
        const met = isWishMet(state, wish, floor) ? "。このまま0時を迎えるとかなう" : "";
        line("p", `今日 ${floor + 1}階 ${count}人${wait}${met}`);
      }
      return item;
    }),
  );
}
wishButton.addEventListener("click", () => {
  seenRewards = state.unlocked.length;
  showWishes();
  showGuide();
  wishDialog.showModal();
});
document.querySelector("#close-wishes")!.addEventListener("click", () => wishDialog.close());
partSelect.value = dayPart(state.tick);
refresh();

const summary = (day: DayStats) =>
  `平均待ち ${averageWait(day).toFixed(1)}分 収支 ${yen(balance(day))}`;

const TICK_MS = 100;
const adviceLine = document.querySelector<HTMLElement>("#advice")!;
let last = performance.now();
let elapsed = 0;
let speed = 1;
const speedButton = document.querySelector<HTMLButtonElement>("#speed")!;
speedButton.addEventListener("click", () => {
  speed = speed === 1 ? 4 : 1;
  speedButton.textContent = `×${speed}`;
});
const soundButton = document.querySelector<HTMLButtonElement>("#sound")!;
soundButton.addEventListener("click", () => {
  const on = soundButton.getAttribute("aria-pressed") !== "true";
  soundButton.setAttribute("aria-pressed", String(on));
  setSound(on);
});

const UNFOLD_MS = 350;
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
let carFrom = state.elevators.map((car) => car.floor); // 直前の tick での位置
let shownFloors = [...state.floors];
let changedAt = state.floors.map(() => -UNFOLD_MS);
let shownRewards = state.unlocked.length;

// 前のコマから変わった階を開き直し、音を鳴らす
function noticeChanges(now: number): void {
  state.floors.forEach((kind, floor) => {
    if (kind === shownFloors[floor]) return;
    changedAt[floor] = now;
    if (kind === "空き") playDemolish();
    else playBuild();
  });
  shownFloors = [...state.floors];
  if (state.unlocked.length > shownRewards) playWish();
  shownRewards = state.unlocked.length;
}

function frame(now: number): void {
  elapsed += Math.min(now - last, 250) * speed;
  last = now;
  for (; elapsed >= TICK_MS; elapsed -= TICK_MS) {
    carFrom = state.elevators.map((car) => car.floor);
    const arrivedBefore = state.floors.map((_, floor) => state.arrivals[floor]?.count ?? 0);
    step(state);
    arrivedBefore.forEach((count, floor) => {
      if ((state.arrivals[floor]?.count ?? 0) > count) playArrival(floor);
    });
  }
  noticeChanges(now);

  // 案内の行数で断面図の高さが変わるので、大きさを測る前に書く
  const text = advice(state)?.text ?? "";
  if (adviceLine.textContent !== text) adviceLine.textContent = text;
  adviceLine.hidden = text === "";

  const dpr = devicePixelRatio;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  // 1 tick 遅れで描き、直前の位置から今の位置までをつなぐ
  draw(ctx, w, h, state, {
    carFloors: state.elevators.map((car, i) => {
      const from = carFrom[i] ?? car.floor;
      return from + (car.floor - from) * (elapsed / TICK_MS);
    }),
    unfolded: state.floors.map((_, floor) => {
      const progress = Math.min((now - changedAt[floor]!) / UNFOLD_MS, 1);
      return reducedMotion.matches ? 1 : 1 - (1 - progress) ** 3;
    }),
  });

  const minute = state.tick % TICKS_PER_DAY;
  const clock = `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
  status.textContent = `${Math.floor(state.tick / TICKS_PER_DAY) + 1}日目 ${clock}（${dayPart(state.tick)}） 来訪 ${state.visitorsToday}人 資金 ${yen(state.money)}`;
  const full = state.floors.length >= MAX_FLOORS && !state.floors.includes("空き");
  addOffice.disabled = full || state.money < BUILD_COST.仕事場;
  addCanteen.disabled = full || state.money < BUILD_COST.食堂;
  addHome.disabled = full || state.money < BUILD_COST.住まい;
  addBath.disabled = full || state.money < BUILD_COST.湯屋;
  if (state.unlocked.includes("湯屋") === addBath.hidden) refresh();
  wishButton.textContent = `願い ${state.unlocked.length}/${WISHES.length}`;
  wishButton.classList.toggle("news", state.unlocked.length > seenRewards);
  addCar.disabled = state.elevators.length >= MAX_ELEVATORS || state.money < ELEVATOR_COST;
  todayCell.textContent = summary(state.today);
  yesterdayCell.textContent = state.yesterday ? summary(state.yesterday) : "まだ記録がない";
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
