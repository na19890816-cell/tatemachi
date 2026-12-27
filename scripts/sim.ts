import { TICKS_PER_DAY, createState, step } from "../src/sim/sim";

const days = Number(process.argv[2] ?? 1);
const state = createState(Number(process.argv[3] ?? 1));
for (let day = 1; day <= days; day++) {
  for (let i = 0; i < TICKS_PER_DAY; i++) step(state);
  console.log(`${day}日目 来訪 ${state.visitorsToday}人`);
}
console.log(JSON.stringify(state));
