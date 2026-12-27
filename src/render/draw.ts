import { FLOORS, TICKS_PER_DAY, dayPart, type Person, type SimState } from "../sim/sim";

const SKY = { 朝: "#a9d3cf", 昼: "#7fc0d6", 夕: "#d98a6a", 夜: "#24324f" };
const HILL = { 朝: "#7fb0a4", 昼: "#5b9f9c", 夕: "#a95f58", 夜: "#1a2540" };
const ROOM = ["#d9dcc0", "#efc978", "#b9d0d3"]; // 地上階、食堂、仕事場
const INK = "#22303a";
const WAITING = "#b8452f";

export function draw(ctx: CanvasRenderingContext2D, w: number, h: number, state: SimState): void {
  const part = dayPart(state.tick);
  const ground = h * 0.86;
  const floorH = Math.min((ground - 40) / FLOORS.length, 150);
  const bw = Math.min(w - 40, 760);
  const left = (w - bw) / 2;
  const top = ground - floorH * FLOORS.length;
  const shaftW = 60;
  const roomX = left + shaftW;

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
  ctx.font = "14px system-ui, sans-serif";
  FLOORS.forEach((name, floor) => {
    const base = ground - floorH * floor;
    ctx.fillStyle = ROOM[floor]!;
    ctx.fillRect(roomX, base - floorH + 4, bw - shaftW - 4, floorH - 8);
    const here = state.people.filter((p) => p.state !== "乗車中" && p.floor === floor);
    const waiting = here.filter((p) => p.state === "待機");
    const staying = here.filter((p) => p.state === "到着済み");
    ctx.fillStyle = INK;
    const stayText = floor === 0 ? "" : `　滞在 ${staying.length}人`;
    ctx.fillText(`${name}${stayText}　待ち ${waiting.length}人`, roomX + 10, base - floorH + 23);

    // 待つ人は昇降機の側から、滞在する人は奥の側から並べる。入りきらない人数は上の文字で読む
    const columns = Math.floor((bw - shaftW - 24) / 2 / 9);
    const rows = Math.floor((floorH - 38) / 19);
    const row = (people: Person[], x: number, step: number) =>
      people.slice(0, columns * rows).forEach((_, i) => {
        person(ctx, x + step * (i % columns), base - 5 - 19 * Math.floor(i / columns));
      });
    ctx.fillStyle = WAITING;
    row(waiting, roomX + 10, 9);
    ctx.fillStyle = INK;
    row(staying, left + bw - 14, -9);
  });

  const car = state.elevator;
  const carBase = ground - floorH * car.floor - 4;
  ctx.fillStyle = car.running ? "#f3ead7" : "#8b8f8c";
  ctx.fillRect(left + 6, carBase - floorH + 8, shaftW - 12, floorH - 8);
  ctx.fillStyle = INK;
  ctx.textAlign = "center";
  ctx.fillText(car.running ? (car.direction === 1 ? "上り" : "下り") : "停止", left + shaftW / 2, carBase - floorH + 27);
  state.people
    .filter((p) => p.state === "乗車中")
    .forEach((_, i) => person(ctx, left + 15 + 10 * (i % 4), carBase - 1 - 19 * Math.floor(i / 4)));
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
