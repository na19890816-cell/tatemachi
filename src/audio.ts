// 音はすべて合成する。素材は使わない
let context: AudioContext | null = null;
let master: GainNode;
let lastBell = 0;

// 四七抜きの音階を、1階から8階へ割り当てる（半音の数）
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16];

// ブラウザの制限により、最初の一回はボタンを押したときに呼ぶ
export function setSound(on: boolean): void {
  if (context === null) {
    context = new AudioContext();
    master = context.createGain();
    master.connect(context.destination);
  }
  void context.resume();
  master.gain.setTargetAtTime(on ? 0.5 : 0, context.currentTime, 0.02);
}

function tone(type: OscillatorType, from: number, to: number, delay: number, length: number, volume: number): void {
  if (context === null) return;
  const start = context.currentTime + delay;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(from, start);
  oscillator.frequency.exponentialRampToValueAtTime(to, start + length);
  gain.gain.setValueAtTime(0, start);
  gain.gain.linearRampToValueAtTime(volume, start + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.001, start + length);
  oscillator.connect(gain).connect(master);
  oscillator.start(start);
  oscillator.stop(start + length);
}

const pitch = (floor: number) => 330 * 2 ** (SCALE[floor]! / 12);

// 混む時間にうるさくならないよう、鳴らす間隔を空ける
export function playArrival(floor: number): void {
  if (context === null || context.currentTime - lastBell < 0.25) return;
  lastBell = context.currentTime;
  tone("sine", pitch(floor), pitch(floor), 0, 0.5, 0.12);
}

export function playBuild(): void {
  tone("triangle", 180, 60, 0, 0.16, 0.5);
  tone("triangle", 240, 80, 0.14, 0.2, 0.5);
}

export function playDemolish(): void {
  tone("triangle", 160, 40, 0, 0.45, 0.5);
}

export function playWish(): void {
  [0, 2, 4, 5].forEach((step, i) => tone("sine", pitch(step), pitch(step), i * 0.13, 0.7, 0.25));
}
