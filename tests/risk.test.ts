import { test } from 'node:test';
import assert from 'node:assert/strict';
import { positionSize, limits, propProgress } from '../src/local/risk';
test('size floors to broker step, invalid side rejected, limits transparent', () => {
  const v = {
    balance: 10000,
    risk: 1,
    entry: 100,
    stop: 97,
    target: 106,
    tickSize: 1,
    tickValue: 10,
    step: 0.1,
    direction: 'Long' as const,
  };
  const r = positionSize(v);
  assert.ok(Math.abs(r.lots - 3.3) < 1e-10);
  assert.equal(r.rr, 2);
  assert.ok(r.atRisk <= 100);
  assert.throws(() => positionSize({ ...v, stop: 104 }));
  const l = limits(9500, 10000, 10000, 4, 500, 4, 11000, 9000, 120, 100);
  assert.equal(l.dailyRoom, -100);
  assert.equal(l.drawdown, 5);
  assert.equal(l.rMultiple, 1.2);
});
test('manual prop metrics use entered static and daily floors', () => {
  const s = propProgress({
    size: 10000,
    initial: 10000,
    balance: 10100,
    day_start: 10200,
    target: 1000,
    daily: 5,
    overall: 10,
    minimum: 5,
    days: 2,
    consistency: 30,
    best_day: 80,
  });
  assert.equal(s.profit, 100);
  assert.equal(s.progress, 10);
  assert.equal(s.overallRoom, 1100);
  assert.equal(s.daysLeft, 3);
  assert.equal(s.concentration, 80);
});
