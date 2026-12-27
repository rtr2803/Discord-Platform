import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture } from './helper';
import { ingest, treasuryCurve } from '../server/macro';
test('ingestion deduplicates retrieval, preserves observation date and missing consensus', async () => {
  const { e, req } = await fixture();
  let calls = 0;
  const source = async (url: any) => {
    calls++;
    return String(url).includes('bls.gov')
      ? Response.json({
          status: 'REQUEST_SUCCEEDED',
          Results: {
            series: [
              { seriesID: 'LNS14000000', data: [{ period: 'M08', year: '2026', value: '4.1' }] },
            ],
          },
        })
      : new Response(
          `<Cube time='2026-09-02'><Cube currency='USD' rate='1.12'/></Cube><Cube time='2026-09-01'><Cube currency='USD' rate='1.11'/></Cube>`,
        );
  };
  await ingest(e, source);
  await ingest(e, source);
  assert.equal(calls, 3);
  const s = (await (await req('/api/macro/snapshot')).json()) as any;
  assert.equal(s.as_of, '2026-09-02');
  assert.equal(s.facts.length, 2);
  const events = (await (await req('/api/macro/calendar')).json()) as any[];
  assert.equal(events[0].consensus, null);
  assert.equal(events[0].published_at, null);
});
test('unavailable source never produces a synthetic snapshot', async () => {
  const { e, req } = await fixture();
  await ingest(e, async () => new Response('', { status: 429 }));
  assert.equal(await (await req('/api/macro/snapshot')).json(), null);
});

test('Treasury par yield parser retains dated tenor observations', () => {
  assert.deepEqual(
    treasuryCurve(
      '<feed><entry><d:NEW_DATE m:type="Edm.DateTime">2026-09-02T00:00:00</d:NEW_DATE><d:BC_10YEAR>4.29</d:BC_10YEAR></entry></feed>',
    ),
    [{ date: '2026-09-02', term: 10, value: '4.29' }],
  );
});
