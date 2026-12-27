export type RiskInput = {
  balance: number;
  risk: number;
  entry: number;
  stop: number;
  target: number;
  tickSize: number;
  tickValue: number;
  step: number;
  direction: 'Long' | 'Short';
};
export function positionSize(v: RiskInput) {
  for (const [k, n] of Object.entries(v))
    if (k !== 'direction' && (typeof n !== 'number' || !Number.isFinite(n) || n <= 0))
      throw Error('Complete all fields with positive values.');
  if (v.risk > 100) throw Error('Risk cannot exceed account balance.');
  const side = v.direction === 'Long' ? 1 : -1,
    loss = (v.entry - v.stop) * side,
    reward = (v.target - v.entry) * side;
  if (loss <= 0 || reward <= 0)
    throw Error('Stop and target must be on the correct sides of entry.');
  const budget = (v.balance * v.risk) / 100,
    perLot = (loss / v.tickSize) * v.tickValue,
    lots = Math.floor(budget / perLot / v.step) * v.step,
    atRisk = lots * perLot;
  return {
    budget,
    perLot,
    lots,
    atRisk,
    actualRisk: (atRisk / v.balance) * 100,
    rr: reward / loss,
    reward: ((lots * reward) / v.tickSize) * v.tickValue,
    stopDistance: loss,
  };
}
export function limits(
  balance: number,
  peak: number,
  dailyStart: number,
  dailyPct: number,
  openRisk: number,
  exposureCap: number,
  goal: number,
  initial: number,
  realized: number,
  initialRisk: number,
) {
  if (
    [balance, peak, dailyStart, dailyPct, exposureCap, goal, initial, initialRisk].some(
      (n) => !Number.isFinite(n) || n <= 0,
    ) ||
    !Number.isFinite(openRisk) ||
    openRisk < 0 ||
    !Number.isFinite(realized) ||
    Math.max(dailyPct, exposureCap) > 100 ||
    goal <= initial ||
    peak < balance
  )
    throw Error('Check balances, percentage limits, and a goal above the initial balance.');
  return {
    drawdown: ((peak - balance) / peak) * 100,
    dailyRoom: balance - dailyStart * (1 - dailyPct / 100),
    exposureRoom: (balance * exposureCap) / 100 - openRisk,
    rMultiple: realized / initialRisk,
    progress: ((balance - initial) / (goal - initial)) * 100,
  };
}
export function propProgress(x: Record<string, any>) {
  for (const k of [
    'size',
    'initial',
    'balance',
    'day_start',
    'target',
    'daily',
    'overall',
    'minimum',
    'days',
    'consistency',
    'best_day',
  ])
    if (typeof x[k] !== 'number' || !Number.isFinite(x[k]) || x[k] < 0)
      throw Error('Challenge inputs must be non-negative numbers.');
  if (
    !x.size ||
    !x.initial ||
    !x.day_start ||
    !x.target ||
    x.daily > 100 ||
    x.overall > 100 ||
    x.consistency > 100 ||
    !Number.isInteger(x.days) ||
    !Number.isInteger(x.minimum)
  )
    throw Error('Check the account size, balances, target, percentages, and trading days.');
  const profit = x.balance - x.initial;
  return {
    profit,
    progress: (profit / x.target) * 100,
    overallRoom: x.balance - x.initial * (1 - x.overall / 100),
    dailyRoom: x.balance - x.day_start * (1 - x.daily / 100),
    daysLeft: Math.max(0, x.minimum - x.days),
    concentration: profit > 0 ? (x.best_day / profit) * 100 : null,
  };
}
