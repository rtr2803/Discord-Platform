export type Raw = Record<string, any>;
const val = (x: any) =>
  x !== null && x !== '' && x !== undefined && Number.isFinite(Number(x)) ? Number(x) : 0;
export const realized = (d: Raw) =>
  ['profit', 'commission', 'swap', 'fee'].reduce((s, k) => s + val(d[k]), 0);
export function analyse(deals: Raw[]) {
  const chronological = deals
    .slice()
    .sort((a, b) => val(a.time_msc ?? a.time * 1000) - val(b.time_msc ?? b.time * 1000));
  let grossProfit = 0,
    grossLoss = 0,
    commission = 0,
    swap = 0,
    fee = 0,
    net = 0,
    adjustments = 0,
    peak = 0,
    drawdown = 0,
    unlinked = 0,
    missing = 0;
  const groups = new Map<string, Raw>(),
    daily: Record<string, number> = {},
    monthly: Record<string, number> = {},
    symbols: Record<string, number> = {},
    sessions: Record<string, number> = {},
    curve: number[] = [0];
  for (const d of chronological) {
    if (![0, 1].includes(d.type)) {
      adjustments += realized(d);
      continue;
    }
    const money = realized(d),
      ms = val(d.time_msc ?? d.time * 1000),
      volume = val(d.volume);
    if (
      ['profit', 'commission', 'swap', 'fee'].some(
        (k) => d[k] === undefined || d[k] === null || d[k] === '',
      )
    )
      missing++;
    const profit = val(d.profit);
    grossProfit += Math.max(profit, 0);
    grossLoss += Math.min(profit, 0);
    commission += val(d.commission);
    swap += val(d.swap);
    fee += val(d.fee);
    net += money;
    curve.push(net);
    peak = Math.max(peak, net);
    drawdown = Math.max(drawdown, peak - net);
    const date = ms > 0 ? new Date(ms).toISOString() : '',
      ymd = date.slice(0, 10) || 'Unknown',
      month = date.slice(0, 7) || 'Unknown',
      hour = ms > 0 ? new Date(ms).getUTCHours() : -1,
      session =
        hour < 0
          ? 'Unknown'
          : hour < 7
            ? '00–07 UTC'
            : hour < 13
              ? '07–13 UTC'
              : hour < 21
                ? '13–21 UTC'
                : '21–24 UTC';
    for (const [table, key] of [
      [daily, ymd],
      [monthly, month],
      [symbols, d.symbol || 'Unknown'],
      [sessions, session],
    ] as [Record<string, number>, string][])
      table[key] = (table[key] || 0) + money;
    if (!d.position_id || String(d.position_id) === '0') {
      unlinked++;
      continue;
    }
    const id = String(d.position_id);
    let g = groups.get(id);
    if (!g) {
      g = {
        id,
        symbol: d.symbol || 'Unknown',
        first: ms,
        last: ms,
        signed_volume: 0,
        net: 0,
        executions: 0,
        partial_closes: 0,
        reversals: 0,
        side: d.type === 0 ? 'Long' : 'Short',
        complete: d.entry === 0,
        tickets: [],
      };
      groups.set(id, g);
    }
    const before = g.signed_volume;
    g.signed_volume += volume * (d.type === 0 ? 1 : -1);
    g.signed_volume = Math.abs(g.signed_volume) < 1e-8 ? 0 : g.signed_volume;
    g.executions++;
    g.net += money;
    g.last = ms;
    g.tickets.push(d.ticket);
    if (d.entry === 2) {
      g.reversals++;
      g.side = 'Mixed';
    }
    if (d.entry === 1 || d.entry === 3) {
      if (Math.abs(g.signed_volume) > 0 && Math.abs(g.signed_volume) < Math.abs(before))
        g.partial_closes++;
    }
    if (d.entry === null || d.entry === undefined || !volume) g.complete = false;
  }
  const positionGroups = [...groups.values()].map(
      (g) =>
        ({
          ...g,
          closed: g.complete && g.signed_volume === 0,
          duration: g.last && g.first ? g.last - g.first : null,
        }) as Raw,
    ),
    closed = positionGroups.filter((g) => g.closed),
    wins = closed.filter((g) => g.net > 0),
    losses = closed.filter((g) => g.net < 0),
    sum = (a: Raw[]) => a.reduce((n, g) => n + g.net, 0);
  const amounts = closed.map((g) => g.net),
    durations = closed.map((g) => g.duration).filter((n) => n !== null);
  return {
    grossProfit,
    grossLoss,
    commission,
    swap,
    fee,
    net,
    adjustments,
    drawdown,
    daily,
    monthly,
    symbols,
    sessions,
    curve,
    unlinked,
    missing,
    positionGroups,
    closed: closed.length,
    winRate: closed.length ? (wins.length / closed.length) * 100 : null,
    profitFactor: losses.length ? sum(wins) / -sum(losses) : null,
    expected: closed.length ? sum(closed) / closed.length : null,
    averageWinner: wins.length ? sum(wins) / wins.length : null,
    averageLoser: losses.length ? sum(losses) / losses.length : null,
    best: amounts.length ? Math.max(...amounts) : null,
    worst: amounts.length ? Math.min(...amounts) : null,
    duration: durations.length
      ? durations.reduce((a, b) => a + b, 0) / durations.length / 60000
      : null,
  };
}
