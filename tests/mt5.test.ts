import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseReport } from '../src/local/report';
import { analyse } from '../src/local/analytics';
const headings =
  'ticket,order,position_id,time_msc,type,entry,volume,profit,commission,swap,fee,symbol,comment';
const csv =
  headings +
  '\n9007199254740993,11,27,1700000000001,0,0,1,0,-2,0,0,EURUSD.a,"open, initial"\n2,12,27,1700000000500,1,1,.4,40,-1,-.25,-.1,EURUSD.a,partial\n3,13,27,1700000000999,1,1,.6,24,-1,0,-.1,EURUSD.a,close';
test('CSV preserves exact tickets/times, partial closes, commissions, fees and swaps', () => {
  const { deals } = parseReport(csv, 'csv', 'deals', 0);
  assert.equal(deals[0].ticket, '9007199254740993');
  assert.equal(deals[0].comment, 'open, initial');
  assert.equal(deals[2].time_msc, 1700000000999);
  const s = analyse(deals);
  assert.equal(s.closed, 1);
  assert.equal(s.positionGroups[0].executions, 3);
  assert.equal(s.positionGroups[0].partial_closes, 1);
  assert.ok(Math.abs(s.net - 59.55) < 1e-8);
  assert.equal(s.winRate, 100);
});
test('reversal stays in its original position; partial history not called a closed trade', () => {
  const { deals } = parseReport(csv, 'csv', 'deals', 0);
  const s = analyse([
    deals[0],
    { ...deals[1], entry: 2, volume: 1.4 },
    { ...deals[2], type: 0, volume: 0.4 },
  ]);
  assert.equal(s.positionGroups[0].side, 'Mixed');
  assert.equal(s.closed, 1);
  assert.equal(analyse(deals.slice(1)).closed, 0);
});
test('inert English HTML import; timezone explicit, raw cells preserved', () => {
  const html =
    '<table><tr><td>Deals</td></tr><tr><td>Time</td><td>Deal</td><td>Type</td><td>Profit</td></tr><tr><td>2026.12.01 14:30:01.123</td><td>400</td><td>buy</td><td>2.5</td></tr></table>';
  const d = parseReport(html, 'html', 'deals', 120).deals[0];
  assert.equal(d.time_msc, Date.parse('2026-12-01T12:30:01.123Z'));
  assert.equal(d.report.cells[1], '400');
  assert.equal(d.position_id, null);
  assert.throws(() => parseReport('date,summary\nunknown,abc', 'csv', 'deals', 0));
});
import { reconcile } from '../src/local/report';
test('reconciliation reports individual cost differences and missing tickets', () => {
  const r = parseReport(csv, 'csv', 'deals', 0);
  const v = reconcile(r, { orders: [], deals: r.deals.slice(0, 2).map((d) => ({ ...d, fee: 0 })) });
  assert.equal(v.matched, 2);
  assert.equal(v.missing[0], 'deals:3');
  assert.equal(v.diff[0].field, 'fee');
});
