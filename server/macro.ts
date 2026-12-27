import {
  body,
  choice,
  text,
  rows,
  row,
  json,
  run,
  stmt,
  day,
  fail,
  audit,
  type Context,
  type Env,
} from './core';
export const sections = [
  'Economic calendar',
  'Central banks',
  'Inflation & employment',
  'GDP & growth',
  'Interest rates',
  'Bond yields',
  'Policy expectations',
  'Geopolitics',
  'Market sentiment',
  'Currencies',
  'Equity indices',
  'Commodities',
  'Daily brief',
  'Historical analysis',
] as const;
export const eventSQL =
  'SELECT v.*,s.name AS source,COALESCE(v.source_link,s.url) AS source_url FROM macro_events v JOIN macro_sources s ON s.id=v.source_id';
export const latest = (e: Env) =>
  row(e, 'SELECT * FROM market_snapshots ORDER BY created_at DESC LIMIT 1');
const dateTime = (s: any) => {
  if (
    typeof s !== 'string' ||
    !/^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(s) ||
    !Number.isFinite(Date.parse(s))
  )
    fail(400, 'Provide an ISO timestamp including timezone.');
  return new Date(s).toISOString();
};
export async function macro({ e, m, r, p, u, method }: Context) {
  if (method === 'GET' && p === '/api/macro/calendar') {
    const section = u.searchParams.get('section') || '',
      currency = u.searchParams.get('currency') || '';
    return json(
      await rows(
        e,
        eventSQL +
          " WHERE (?='' OR v.section=?) AND (?='' OR v.currency=?) ORDER BY COALESCE(v.release_at,v.observed_at) DESC LIMIT 150",
        section,
        section,
        currency,
        currency,
      ),
    );
  }
  if (method === 'GET' && p === '/api/macro/news')
    return json(
      await rows(
        e,
        'SELECT n.*,COALESCE(n.source_link,s.url) AS url,s.name AS source FROM macro_news_items n JOIN macro_sources s ON s.id=n.source_id ORDER BY published_at DESC LIMIT 50',
      ),
    );
  if (method === 'GET' && p === '/api/macro/snapshot') {
    const s = await latest(e);
    return json(
      s
        ? {
            id: s.id,
            as_of: s.as_of,
            created_at: s.created_at,
            facts: JSON.parse(s.facts),
            sources: JSON.parse(s.sources),
            quotes: JSON.parse(s.quotes),
          }
        : null,
    );
  }
  const match = p.match(/^\/api\/macro\/events\/([\w-]+)$/);
  if (match && method === 'GET') {
    const v = await row(e, eventSQL + ' WHERE v.id=?', match[1]);
    if (!v) fail(404, 'Event not found.');
    return json({
      ...v,
      analysis: JSON.parse(v.analysis),
      surprise:
        v.actual !== null && v.consensus !== null && Number.isFinite(+v.actual - +v.consensus)
          ? +(+v.actual - +v.consensus).toFixed(5)
          : null,
    });
  }
  if (p === '/api/admin/macro/sources' && method === 'GET')
    return json(await rows(e, 'SELECT * FROM macro_sources'));
  if (p === '/api/admin/macro/sources' && method === 'POST') {
    const b = await body(r, ['id', 'enabled']),
      id = choice(b.id, ['bls', 'ecb', 'treasury']);
    if (typeof b.enabled !== 'boolean') fail(400, 'Expected enabled flag.');
    await e.DB.batch([
      stmt(e, 'UPDATE macro_sources SET enabled=? WHERE id=?', b.enabled ? 1 : 0, id),
      audit(e, m, 'source.configure', id),
    ]);
    return json({ ok: true });
  }
  if (p === '/api/admin/macro/news' && method === 'POST') {
    const b = await body(r, ['title', 'body', 'source_id', 'source_link', 'published_at']),
      id = crypto.randomUUID();
    await e.DB.batch([
      stmt(
        e,
        'INSERT INTO macro_news_items(id,title,body,source_id,published_at,source_link) VALUES(?,?,?,?,?,?)',
        id,
        text(b.title, 140),
        text(b.body, 2000),
        choice(b.source_id, Object.keys(official)),
        dateTime(b.published_at),
        sourceLink(b.source_id, b.source_link),
      ),
      audit(e, m, 'news.publish', id),
    ]);
    return json({ id }, 201);
  }
  if (p === '/api/admin/macro/events' && method === 'POST') {
    const b = await body(r, [
      'title',
      'country',
      'currency',
      'section',
      'release_at',
      'published_at',
      'previous',
      'consensus',
      'actual',
      'revision',
      'unit',
      'importance',
      'source_id',
      'source_link',
      'analysis',
    ]);
    const analysis = b.analysis || {};
    const keys = [
      'context',
      'expectations',
      'interpretation',
      'scenarios',
      'invalidations',
      'DXY',
      'EUR/USD',
      'GBP/USD',
      'USD/JPY',
      'XAU/USD',
      'US indices',
      'Treasury yields',
    ];
    if (
      typeof analysis !== 'object' ||
      Array.isArray(analysis) ||
      Object.entries(analysis).some(
        ([k, v]) => !keys.includes(k) || typeof v !== 'string' || v.length > 500,
      )
    )
      fail(400, 'Invalid research fields.');
    const id = crypto.randomUUID();
    await e.DB.batch([
      stmt(
        e,
        'INSERT INTO macro_events(id,title,country,currency,section,release_at,published_at,observed_at,previous,consensus,actual,revision,unit,importance,source_id,analysis,source_link) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        id,
        text(b.title, 160),
        text(b.country, 60),
        text(b.currency, 3),
        choice(b.section, sections),
        dateTime(b.release_at),
        b.published_at ? dateTime(b.published_at) : null,
        new Date().toISOString(),
        ...['previous', 'consensus', 'actual', 'revision', 'unit'].map((k) =>
          b[k] ? text(b[k], 60) : null,
        ),
        choice(b.importance, ['High', 'Medium', 'Low']),
        choice(b.source_id, Object.keys(official)),
        JSON.stringify(analysis),
        b.source_link ? sourceLink(b.source_id, b.source_link) : null,
      ),
      audit(e, m, 'event.publish', id),
    ]);
    return json({ id }, 201);
  }
}
const blsURL = 'https://api.bls.gov/publicAPI/v2/timeseries/data/',
  ecbURL = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-hist-90d.xml';
export function ecbQuotes(xml: string) {
  const byDate: { date: string; usd: number }[] = [];
  for (const match of xml.matchAll(
    /<Cube\s+time=['"](\d{4}-\d\d-\d\d)['"]\s*>([\s\S]*?)<\/Cube>/g,
  )) {
    const v = match[2].match(/<Cube\s+currency=['"]USD['"]\s+rate=['"]([\d.]+)['"]/);
    if (v && +v[1] > 0 && Number.isFinite(+v[1])) byDate.push({ date: match[1], usd: +v[1] });
  }
  byDate.sort((a, b) => a.date.localeCompare(b.date));
  if (byDate.length < 2) throw Error('Insufficient observations');
  const a = byDate.at(-1)!,
    prev = byDate.at(-2)!;
  return [
    {
      symbol: 'EUR/USD',
      name: 'Euro / US Dollar',
      price: a.usd,
      digits: 4,
      change: (a.usd / prev.usd - 1) * 100,
      history: { '1M': byDate.slice(-22).map((p) => p.usd) },
      dates: byDate.slice(-22).map((p) => p.date),
      time: a.date,
      source: ecbURL,
    },
  ];
}
export async function ingest(e: Env, fetcher: typeof fetch = fetch) {
  const taken = new Date().toISOString(),
    today = day();
  for (const src of await rows(
    e,
    "SELECT id FROM macro_sources WHERE enabled=1 ORDER BY CASE WHEN id='ecb' THEN 2 ELSE 1 END",
  )) {
    if (!['bls', 'ecb', 'treasury'].includes(src.id)) continue;
    const lock = await row(
      e,
      "INSERT INTO ingestion_runs VALUES(?,?,'running') ON CONFLICT DO NOTHING RETURNING source_id",
      src.id,
      today,
    );
    if (!lock) continue;
    try {
      if (src.id === 'bls') {
        const series: Record<string, [string, string]> = {
          LNS14000000: ['US unemployment rate', '%'],
          CUUR0000SA0: ['Consumer Price Index (all urban consumers)', 'index'],
        };
        const res = await fetcher(blsURL, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ seriesid: Object.keys(series) }),
          signal: AbortSignal.timeout(9000),
        });
        if (!res.ok) throw Error('Unavailable');
        const v: any = await res.json();
        if (v.status !== 'REQUEST_SUCCEEDED' || !v.Results?.series?.length)
          throw Error('Invalid BLS response');
        const obs = [];
        for (const s of v.Results.series) {
          if (!series[s.seriesID]) continue;
          const monthly = (s.data || []).filter(
            (x: any) =>
              /^M(0[1-9]|1[012])$/.test(x.period) &&
              /^\d{4}$/.test(x.year) &&
              Number.isFinite(Number(x.value)),
          );
          for (const [i, x] of monthly.slice(0, 2).entries())
            obs.push(
              stmt(
                e,
                "INSERT INTO macro_events(id,title,country,currency,section,period,observed_at,previous,actual,unit,importance,source_id) VALUES(?,?,'United States','USD','Inflation & employment',?,?,?,?,?,'High','bls') ON CONFLICT(id) DO UPDATE SET revision=CASE WHEN actual<>excluded.actual THEN actual ELSE revision END,actual=excluded.actual,observed_at=excluded.observed_at",
                s.seriesID + '-' + x.year + x.period,
                series[s.seriesID][0],
                x.year + '-' + x.period.slice(1),
                taken,
                monthly[i + 1]?.value ?? null,
                x.value,
                series[s.seriesID][1],
              ),
            );
        }
        if (!obs.length) throw Error('Empty BLS response');
        await e.DB.batch(obs);
      } else if (src.id === 'treasury') {
        const link = treasuryURL(today),
          res = await fetcher(link, { signal: AbortSignal.timeout(9000) });
        if (!res.ok) throw Error('Treasury unavailable');
        const curve = treasuryCurve(await res.text());
        if (!curve.length) throw Error('No official yield observations');
        await e.DB.batch(
          curve.map((v) =>
            stmt(
              e,
              "INSERT INTO macro_events(id,title,country,currency,section,period,observed_at,actual,unit,importance,source_id,source_link) VALUES(?,?,'United States','USD','Bond yields',?,?,?,'%','Medium','treasury',?) ON CONFLICT(id) DO UPDATE SET revision=CASE WHEN actual<>excluded.actual THEN actual ELSE revision END,actual=excluded.actual,observed_at=excluded.observed_at",
              'treasury-' + v.date + '-' + v.term,
              'US Treasury ' + v.term + '-year par yield',
              v.date,
              taken,
              v.value,
              link,
            ),
          ),
        );
      } else {
        const res = await fetcher(ecbURL, { signal: AbortSignal.timeout(9000) });
        if (!res.ok) throw Error('Unavailable');
        const quotes = ecbQuotes(await res.text()),
          obs = await rows(
            e,
            "SELECT title,period,actual,unit FROM macro_events WHERE source_id='bls' ORDER BY period DESC LIMIT 4",
          );
        const yields = await rows(
          e,
          "SELECT title,period,actual,source_link FROM macro_events WHERE source_id='treasury' ORDER BY period DESC LIMIT 3",
        );
        const facts = [
          ...yields.map((v) => `${v.title}: ${v.actual}% (${v.period}).`),
          `ECB EUR/USD reference rate: ${quotes[0].price} on ${quotes[0].time}.`,
          ...obs.map((v) => `${v.title}: ${v.actual} ${v.unit} (${v.period}).`),
        ];
        await run(
          e,
          'INSERT OR REPLACE INTO market_snapshots VALUES(?,?,?,?,?,?,?)',
          'official-' + today,
          today,
          taken,
          quotes[0].time,
          JSON.stringify(quotes),
          JSON.stringify(facts),
          JSON.stringify([
            ecbURL,
            ...(yields.length ? [yields[0].source_link] : []),
            ...(obs.length ? ['https://www.bls.gov/'] : []),
          ]),
        );
      }
      await e.DB.batch([
        stmt(
          e,
          'UPDATE macro_sources SET last_success=?,last_error=NULL WHERE id=?',
          taken,
          src.id,
        ),
        stmt(
          e,
          "UPDATE ingestion_runs SET status='success' WHERE source_id=? AND day=?",
          src.id,
          today,
        ),
      ]);
    } catch {
      await e.DB.batch([
        stmt(
          e,
          "UPDATE macro_sources SET last_error='Retrieval failed; previous observations retained.' WHERE id=?",
          src.id,
        ),
        stmt(
          e,
          "UPDATE ingestion_runs SET status='failed' WHERE source_id=? AND day=?",
          src.id,
          today,
        ),
      ]);
    }
  }
}

const official: Record<string, string> = {
  bls: 'bls.gov',
  ecb: 'ecb.europa.eu',
  treasury: 'treasury.gov',
  fed: 'federalreserve.gov',
  bea: 'bea.gov',
};
function sourceLink(id: string, link: unknown) {
  let u: URL;
  try {
    u = new URL(text(link, 650));
  } catch {
    fail(400, 'Invalid official source URL.');
  }
  const root = official[id];
  if (
    !root ||
    u.protocol !== 'https:' ||
    u.username ||
    u.password ||
    !(u.hostname === root || u.hostname.endsWith('.' + root))
  )
    fail(400, 'Use an HTTPS link from the selected official publisher.');
  return u.href;
}
const treasuryURL = (date: string) =>
  'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/pages/xml?data=daily_treasury_yield_curve&field_tdr_date_value_month=' +
  date.slice(0, 7).replace('-', '');
export function treasuryCurve(xml: string) {
  const points: { date: string; term: number; value: string }[] = [];
  for (const m of xml.matchAll(/<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/g)) {
    const date = m[1].match(/<d:NEW_DATE[^>]*>(\d{4}-\d\d-\d\d)/)?.[1];
    if (!date) continue;
    for (const term of [2, 10, 30]) {
      const v = m[1].match(new RegExp(`<d:BC_${term}YEAR[^>]*>(-?[\\d.]+)</d:BC_${term}YEAR>`));
      if (v && Number.isFinite(+v[1])) points.push({ date, term, value: v[1] });
    }
  }
  return points.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
}
