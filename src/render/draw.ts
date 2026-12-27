import { TICKS_PER_DAY, character, dayPart, height, type FloorKind, type Person, type SimState } from "../sim/sim";

const SKY = { 朝: "#a9d3cf", 昼: "#7fc0d6", 夕: "#d98a6a", 夜: "#24324f" };
const HILL = { 朝: "#7fb0a4", 昼: "#5b9f9c", 夕: "#a95f58", 夜: "#1a2540" };
const ROOM: Record<FloorKind, string> = { 地上階: "#d9dcc0", 食堂: "#efc978", 仕事場: "#b9d0d3", 住まい: "#e3bfc0", 湯屋: "#c6bfe0", 空き: "#a9aea6" };
const INK = "#22303a";
const WAITING = "#b8452f";

export type Motion = {
  carFloors: number[]; // 昇降機ごとの、階の途中も含む位置
  unfolded: number[]; // 階ごとの、紙が開いた割合（0から1）
};

export function draw(ctx: CanvasRenderingContext2D, w: number, h: number, state: SimState, motion: Motion): void {
  const part = dayPart(state.tick);
  const ground = h * 0.92;
  const floorH = Math.min((ground - 16) / state.floors.length, 150);
  const bw = Math.min(w - 40, 760);
  const left = (w - bw) / 2;
  const top = ground - floorH * state.floors.length;
  const carW = 44;
  const shaftW = carW * state.elevators.length;
  const roomX = left + shaftW;
  const rows = Math.max(1, Math.floor((floorH - 38) / 19));

  ctx.fillStyle = SKY[part];
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = HILL[part];
  ctx.beginPath();
  ctx.moveTo(0, ground);
  ctx.lineTo(0, ground - h * 0.3);
  ctx.lineTo(w * 0.3, ground - h * 0.42);
  ctx.lineTo(w * 0.62, ground - h * 0.22);
  ctx.lineTo(w, ground - h * 0.36);
  ctx.lineTo(w, ground);
  ctx.fill();

  // 紙の影は、朝は左、夕方は右へ伸びる
  const noonOffset = (state.tick % TICKS_PER_DAY) / 60 - 12;
  ctx.fillStyle = "rgba(20, 28, 40, 0.35)";
  ctx.fillRect(left + Math.max(-6, Math.min(6, noonOffset)) * 2, top + 8, bw, ground - top);
  ctx.fillStyle = "#3d4a3a";
  ctx.fillRect(0, ground, w, h - ground);

  ctx.fillStyle = INK;
  ctx.fillRect(left, top, bw, ground - top);

  ctx.textAlign = "left";
  const narrow = bw - shaftW < 280;
  ctx.font = `${narrow ? 12 : 14}px system-ui, sans-serif`;
  state.floors.forEach((kind, floor) => {
    const base = ground - floorH * floor;
    // 変わったばかりの階は、床を折り目にして紙を起こす
    ctx.save();
    ctx.translate(0, base);
    ctx.scale(1, motion.unfolded[floor]!);
    ctx.translate(0, -base);
    ctx.fillStyle = ROOM[kind];
    ctx.fillRect(roomX, base - floorH + 4, bw - shaftW - 4, floorH - 8);
    const here = state.people.filter((p) => p.state !== "乗車中" && p.floor === floor);
    const waiting = here.filter((p) => p.state === "待機");
    const staying = here.filter((p) => p.state === "到着済み");
    ctx.fillStyle = INK;
    const stayText = floor === 0 || kind === "空き" ? "" : ` 滞在${staying.length}`;
    ctx.fillText(`${floor + 1}階 ${kind}${stayText} 待ち${waiting.length}`, roomX + 10, base - floorH + 23);
    const effects = [character(state.floors, floor), height(kind, floor)];
    const names = effects.flatMap(({ name }) => (name === null ? [] : [name])).join(" ");
    const bonus = effects.reduce((sum, effect) => sum + effect.bonus, 0);
    if (names !== "") {
      ctx.textAlign = "right";
      ctx.fillStyle = bonus > 0 ? "#23583f" : "#8f2f1e";
      const amount = `${bonus > 0 ? "+" : ""}${bonus}円`;
      ctx.fillText(bw - shaftW < 400 ? amount : `${names} ${amount}`, left + bw - 12, base - floorH + 23);
      ctx.textAlign = "left";
    }

    // 待つ人は昇降機の側から、滞在する人は奥の側から並べる。入りきらない人数は上の文字で読む
    const columns = Math.floor((bw - shaftW - 24) / 2 / 9);
    const row = (people: Person[], x: number, step: number) =>
      people.slice(0, columns * rows).forEach((_, i) => {
        person(ctx, x + step * (i % columns), base - 5 - 19 * Math.floor(i / columns));
      });
    ctx.fillStyle = WAITING;
    row(waiting, roomX + 10, 9);
    ctx.fillStyle = INK;
    row(staying, left + bw - 14, -9);
    ctx.restore();
  });

  ctx.textAlign = "center";
  ctx.font = "14px system-ui, sans-serif";
  state.elevators.forEach((car, index) => {
    const x = left + carW * index;
    const base = ground - floorH * motion.carFloors[index]! - 4;
    ctx.fillStyle = car.running ? "#f3ead7" : "#8b8f8c";
    ctx.fillRect(x + 4, base - floorH + 8, carW - 6, floorH - 8);
    ctx.fillStyle = INK;
    const sign = !car.running ? "停止" : car.direction === 1 ? `${index + 1} ▲` : `${index + 1} ▼`;
    ctx.fillText(sign, x + carW / 2 + 1, base - floorH + 27);
    const riders = state.people.filter((p) => p.state === "乗車中" && p.car === index);
    if (riders.length > rows * 3) ctx.fillText(`${riders.length}人`, x + carW / 2 + 1, base - 5);
    else riders.forEach((_, i) => person(ctx, x + 13 + 10 * (i % 3), base - 1 - 19 * Math.floor(i / 3)));
  });
}

// 切り紙の人形。x は中心、y は足元
function person(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.beginPath();
  ctx.moveTo(x - 3.5, y);
  ctx.lineTo(x - 1.5, y - 11);
  ctx.lineTo(x + 1.5, y - 11);
  ctx.lineTo(x + 3.5, y);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(x, y - 13, 2.8, 0, Math.PI * 2);
  ctx.fill();
}
