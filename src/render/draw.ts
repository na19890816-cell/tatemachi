import { dayPart, type SimState } from "../sim/sim";

const SKY = { 朝: "#a9d3cf", 昼: "#7fc0d6", 夕: "#d98a6a", 夜: "#24324f" };

export function draw(ctx: CanvasRenderingContext2D, w: number, h: number, state: SimState): void {
  const part = dayPart(state.tick);
  ctx.fillStyle = SKY[part];
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = "#3d4a3a";
  ctx.fillRect(0, h * 0.82, w, h * 0.18);
  ctx.strokeStyle = part === "夜" ? "#f3ead7" : "#22303a";
  ctx.setLineDash([8, 6]);
  ctx.lineWidth = 2;
  const bw = Math.min(w * 0.6, 420);
  ctx.strokeRect((w - bw) / 2, h * 0.3, bw, h * 0.52);
  ctx.setLineDash([]);
  ctx.fillStyle = ctx.strokeStyle;
  ctx.textAlign = "center";
  ctx.font = "16px system-ui, sans-serif";
  ctx.fillText("建設予定地", w / 2, h * 0.56);
}
