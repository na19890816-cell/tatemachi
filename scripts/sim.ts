import { TICKS_PER_DAY, averageWait, balance, createState, setElevatorRunning, step } from "../src/sim/sim";

const days = Number(process.argv[2] ?? 1);
const state = createState(Number(process.argv[3] ?? 1));
if (process.argv[4] === "stop") setElevatorRunning(state, false);
for (let day = 1; day <= days; day++) {
  for (let i = 0; i < TICKS_PER_DAY; i++) step(state);
  console.log(`${day}日目 来訪 ${state.visitorsToday}人 平均待ち ${averageWait(state.today).toFixed(1)}分 食事 ${state.today.meals}食 収支 ${balance(state.today)}円`);
}
console.log(JSON.stringify({ ...state, people: state.people.length }));
