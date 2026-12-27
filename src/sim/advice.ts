import {
  BUILD_COST,
  ELEVATOR_COST,
  MAX_ELEVATORS,
  MAX_FLOORS,
  averageWait,
  balance,
  character,
  type SimState,
} from "./sim";

export type Advice = {
  id: "停止中" | "混雑" | "赤字" | "昇降機" | "食堂" | "住まい" | "物音" | "満杯" | "願い待ち" | "湯屋";
  text: string;
};

// 今の町で次にできることを一つ返す。最初の願いをかなえて湯屋を建てた後は、困りごとだけを知らせる
export function advice(state: SimState): Advice | null {
  const saveFor = (cost: number, text: string) =>
    state.money >= cost ? text : `${text}（あと${(cost - state.money).toLocaleString("ja-JP")}円）`;

  if (!state.elevators[0]!.running) {
    return { id: "停止中", text: "昇降機が止まっている。動かすまで、誰も上の階へ行けない。" };
  }
  if (state.yesterday !== null && balance(state.yesterday) < 0) {
    return { id: "赤字", text: "前日は赤字だった。積みすぎなら、取り壊すと固定費と混雑を減らせる。" };
  }
  if (state.elevators.length === 1) {
    return { id: "昇降機", text: saveFor(ELEVATOR_COST, "階を増やす前に、昇降機を2基にすると混まない。") };
  }
  if (state.yesterday !== null && averageWait(state.yesterday) > 10) {
    const remedy = state.elevators.length < MAX_ELEVATORS ? "昇降機を増やすか、" : "";
    return {
      id: "混雑",
      text: `前日は平均${averageWait(state.yesterday).toFixed(0)}分待たせた。${remedy}号機ごとに止まる階を分けよう。`,
    };
  }

  if (state.floors.includes("湯屋")) return null;
  if (state.unlocked.includes("湯屋")) {
    return { id: "湯屋", text: saveFor(BUILD_COST.湯屋, "住まいの願いがかない、湯屋が開いた。夜の客を呼べる。") };
  }
  const homes = state.floors.flatMap((kind, floor) => (kind === "住まい" ? [floor] : []));
  if (homes.some((floor) => character(state.floors, floor).bonus > 0)) {
    return { id: "願い待ち", text: "住まいが整った。50人以上が平均4分以内で帰れた日の終わりに、願いがかなう。" };
  }
  if (homes.length > 0) {
    return { id: "物音", text: "住まいの隣を、仕事場ではなく食堂か住まいにすると、かなう願いがある。" };
  }
  const vacant = state.floors.indexOf("空き");
  const next = vacant === -1 ? state.floors.length : vacant;
  if (next >= MAX_FLOORS) {
    return { id: "満杯", text: "8階まで埋まった。食堂の隣を取り壊すと、住まいに建て替えられる。" };
  }
  const planned = [...state.floors];
  planned[next] = "住まい";
  return character(planned, next).bonus > 0
    ? { id: "住まい", text: saveFor(BUILD_COST.住まい, "次は食堂の隣に住まいを積もう。仕事場とは人の流れが逆になる。") }
    : { id: "食堂", text: saveFor(BUILD_COST.食堂, "住まいは仕事場の隣だと落ち着かない。先に食堂を挟もう。") };
}
