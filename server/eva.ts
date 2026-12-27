import {
  body,
  choice,
  integer,
  rows,
  row,
  run,
  stmt,
  day,
  now,
  json,
  fail,
  audit,
  type Context,
  type Env,
} from './core';
import { latest } from './macro';
export const markets = [
  'Multi-asset',
  'Foreign exchange',
  'Equity indices',
  'Commodities',
  'Fixed income',
] as const;
export const MODEL = '@cf/meta/llama-3.2-3b-instruct';
export const cacheKey = (date: string, snapshot: string, market: string) =>
  JSON.stringify(['eva-v1', date, snapshot, market, MODEL]);
const fields = [
  'drivers',
  'cross_asset',
  'bullish',
  'bearish',
  'neutral',
  'catalysts',
  'risks',
  'invalidations',
  'confidence',
] as const;
export async function quota(e: Env, id: string) {
  const x = await row(
    e,
    "SELECT user_limit AS total,(SELECT COUNT(*) FROM eva_execution_logs WHERE user_id=? AND day=? AND status IN ('pending','success')) AS used FROM eva_config",
    id,
    day(),
  );
  return {
    total: x!.total,
    remaining: Math.max(0, x!.total - x!.used),
    day: day(),
    reset: '00:00 UTC',
  };
}
const available = (e: Env) =>
  !!e.AI && e.CLOUDFLARE_FREE_PLAN_CONFIRMED === 'true' && e.APPROVED_FREE_MODEL === MODEL;
export async function eva({ e, r, p, m, method }: Context) {
  if (method === 'GET' && p === '/api/eva/quota')
    return json({
      ...(await quota(e, m.id)),
      markets,
      archive: await rows(
        e,
        "SELECT b.market,b.created_at,b.payload FROM eva_briefings b JOIN eva_execution_logs l ON l.cache_key=b.cache_key WHERE l.user_id=? AND l.status='success' ORDER BY b.created_at DESC LIMIT 15",
        m.id,
      ),
    });
  if (p === '/api/admin/eva' && method === 'GET')
    return json({
      provider: 'Workers AI',
      allowlist: [MODEL],
      available: available(e),
      paid_enabled: false,
      config: await row(e, 'SELECT * FROM eva_config'),
      logs: await rows(e, 'SELECT * FROM eva_execution_logs ORDER BY start DESC LIMIT 100'),
      stats: await row(
        e,
        "SELECT COUNT(*) AS attempts,COALESCE(SUM(called),0) AS provider_calls,COALESCE(SUM(status='failed'),0) AS failures,COALESCE(SUM(estimated_cost),0) AS cost FROM eva_execution_logs WHERE day=?",
        day(),
      ),
    });
  if (p === '/api/admin/eva/config' && method === 'POST') {
    const b = await body(r, [
      'enabled',
      'daily_limit',
      'user_limit',
      'input_limit',
      'output_limit',
      'model',
      'monthly_budget',
      'paid_enabled',
    ]);
    if (b.paid_enabled !== false || b.monthly_budget !== 0 || typeof b.enabled !== 'boolean')
      fail(400, 'Paid mode is not supported by this deployment.');
    if (b.enabled && !available(e))
      fail(409, 'Approve the free-account model binding before enabling EVA.');
    await e.DB.batch([
      stmt(
        e,
        'UPDATE eva_config SET enabled=?,model=?,daily_limit=?,user_limit=?,input_limit=?,output_limit=? WHERE id=1',
        b.enabled ? 1 : 0,
        choice(b.model, [MODEL]),
        integer(b.daily_limit, 0, 50),
        integer(b.user_limit, 1, 3),
        integer(b.input_limit, 1000, 6000),
        integer(b.output_limit, 128, 900),
      ),
      audit(e, m, 'eva.configure', 'free-only'),
    ]);
    return json({ ok: true });
  }
  if (p !== '/api/eva/daily-forecast' || method !== 'POST') return;
  const b = await body(r, ['market'], 128),
    market = choice(b.market, markets);
  const snapshot = await latest(e);
  if (!snapshot)
    fail(503, 'No verified market snapshot is available. Your credits have not been used.');
  const today = day(),
    key = cacheKey(today, snapshot.id, market),
    cfg = (await row(e, 'SELECT * FROM eva_config'))!;
  await run(
    e,
    "UPDATE eva_execution_logs SET status='failed',finish=?,reason='expired lease' WHERE status='pending' AND start<?",
    now(),
    now() - 120,
  );
  const cached = await row(e, 'SELECT payload FROM eva_briefings WHERE cache_key=?', key);
  if (
    cached &&
    (await row(
      e,
      "SELECT id FROM eva_execution_logs WHERE cache_key=? AND user_id=? AND status='success'",
      key,
      m.id,
    ))
  )
    return json({ brief: JSON.parse(cached.payload), reused: true, quota: await quota(e, m.id) });
  const facts: string[] = JSON.parse(snapshot.facts),
    sources = JSON.parse(snapshot.sources);
  const events = (
    await rows(
      e,
      'SELECT title,release_at,actual,unit FROM macro_events WHERE release_at>=? AND release_at<? ORDER BY release_at LIMIT 6',
      today,
      today + 'Z',
    )
  ).map((v) => `${v.release_at}: ${v.title} — ${v.actual ?? 'not released'} ${v.unit || ''}`);
  const prompt = `You are EVA, an independent research assistant. Analyze ${market}. Use ONLY these timestamped facts; no external tools, journal data, company affiliation, advice, invented prices or guaranteed predictions. Separate assumptions and hypothetical scenarios from confirmed observations. Explicitly note absent data. Return a single JSON object with a brief string for each key: ${fields.join(', ')}. Confidence must explain limitations. Observation as of ${snapshot.as_of}. Trusted data: ${JSON.stringify({ facts, events })}`;
  const bound = new TextEncoder().encode(prompt).length + 128;
  if (!cached) {
    if (!cfg.enabled || !available(e) || cfg.model !== MODEL)
      fail(
        503,
        'New forecasts are unavailable. Your credits are preserved; previously opened research remains available.',
      );
    if (Date.now() - Date.parse(snapshot.as_of) > 4 * 86400000)
      fail(503, 'Market observations are stale. No credit used.');
    if (bound > cfg.input_limit)
      fail(503, 'Snapshot exceeds the approved input limit. No credit used.');
  }
  const id = crypto.randomUUID();
  try {
    await run(
      e,
      "INSERT INTO eva_execution_logs(id,user_id,day,cache_key,market,model,called,status,start,input_bound,output_cap) VALUES(?,?,?,?,?,?,?,'pending',?,?,?)",
      id,
      m.id,
      today,
      key,
      market,
      MODEL,
      cached ? 0 : 1,
      now(),
      cached ? 0 : bound,
      cached ? 0 : cfg.output_limit,
    );
  } catch (err) {
    const msg = String(err);
    if (msg.includes('user_quota'))
      fail(429, 'Your daily forecast credits are used. They reset at 00:00 UTC.');
    if (msg.includes('global_quota'))
      fail(429, 'The daily community limit has been reached. Your credit is preserved.');
    if (msg.includes('busy') || msg.includes('UNIQUE'))
      fail(409, 'A forecast is being prepared. Try again shortly.');
    throw err;
  }
  try {
    let inputTokens: number | null = cached ? 0 : null,
      outputTokens: number | null = cached ? 0 : null;
    let brief: any = cached ? JSON.parse(cached.payload) : null;
    if (!brief) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const result = await Promise.race([
          e.AI!.run(MODEL, {
            messages: [{ role: 'user', content: prompt }],
            max_tokens: cfg.output_limit,
            temperature: 0.2,
          }),
          new Promise((_, reject) => {
            timer = setTimeout(() => reject(Error('timeout')), 30000);
          }),
        ]);
        inputTokens = Number.isSafeInteger(result.usage?.prompt_tokens)
          ? result.usage.prompt_tokens
          : null;
        outputTokens = Number.isSafeInteger(result.usage?.completion_tokens)
          ? result.usage.completion_tokens
          : null;
        const data = JSON.parse(String(result.response).replace(/^```(?:json)?\s*|\s*```$/g, ''));
        if (
          fields.some(
            (k) => typeof data[k] !== 'string' || !data[k].trim() || data[k].length > 1800,
          )
        )
          throw Error('Invalid response');
        brief = {
          market,
          facts,
          events,
          analysis: Object.fromEntries(fields.map((k) => [k, data[k]])),
          sources,
          as_of: snapshot.as_of,
          updated: new Date().toISOString(),
        };
      } finally {
        clearTimeout(timer);
      }
    }
    await e.DB.batch([
      ...(cached
        ? []
        : [
            stmt(
              e,
              'INSERT INTO eva_briefings VALUES(?,?,?,?,?)',
              key,
              today,
              market,
              JSON.stringify(brief),
              brief.updated,
            ),
          ]),
      stmt(
        e,
        "UPDATE eva_execution_logs SET status='success',finish=?,input_tokens=?,output_tokens=? WHERE id=?",
        now(),
        inputTokens,
        outputTokens,
        id,
      ),
    ]);
    return json({ brief, reused: !!cached, quota: await quota(e, m.id) });
  } catch {
    await run(
      e,
      "UPDATE eva_execution_logs SET status='failed',reason='provider or validation unavailable',finish=? WHERE id=?",
      now(),
      id,
    );
    fail(
      503,
      'EVA is temporarily unavailable. No credit was spent. Open a saved briefing or try later.',
    );
  }
}
