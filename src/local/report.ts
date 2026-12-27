import Papa from 'papaparse';
import { parse } from 'parse5';
export type RecordMap = Record<string, any>;
export type Report = { orders: RecordMap[]; deals: RecordMap[] };
const normalized = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/^(deal_|order_)/, '')
    .replace(/\s+/g, '_');
function numeric(s: string) {
  const val = s.replace(/[\u00a0 ]/g, '');
  if (!/^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(val) || !Number.isFinite(Number(val)))
    throw Error('Unsupported numeric format. Use an English export with decimal points.');
  return Number(val);
}
function timeMS(s: string, offset: number) {
  if (/^\d{10}$/.test(s)) return Number(s) * 1000;
  const m = s.match(/^(\d{4})[.-](\d\d)[.-](\d\d)[ T](\d\d):(\d\d)(?::(\d\d)(?:\.(\d{1,3}))?)?$/);
  if (!m) throw Error('Unsupported report time. Use YYYY.MM.DD HH:MM:SS or the raw epoch time.');
  const n = Date.UTC(
    +m[1],
    +m[2] - 1,
    +m[3],
    +m[4],
    +m[5],
    +(m[6] || 0),
    +(m[7] || '0').padEnd(3, '0'),
  );
  if (new Date(n).getUTCDate() !== +m[3] || +m[4] > 23 || +m[5] > 59 || +(m[6] || 0) > 59)
    throw Error('Invalid report date.');
  return n - offset * 60000;
}
function makeRecord(heads: string[], cells: string[], type: 'orders' | 'deals', offset: number) {
  const raw: RecordMap = {};
  heads.forEach((h, i) => {
    if (!h) return;
    let key = normalized(h);
    if (Object.hasOwn(raw, key)) key += '_' + i;
    raw[key] = cells[i]?.trim() || '';
  });
  const ticket = raw.ticket || raw[type === 'deals' ? 'deal' : 'order'];
  if (!/^\d+$/.test(ticket || ''))
    throw Error(
      'Missing an exact ticket identifier. Import a raw Orders or Deals table, not summarized positions.',
    );
  const out: RecordMap = { ...raw, ticket, report: { headers: heads, cells }, _source: 'report' };
  for (const f of [
    'volume',
    'price',
    'profit',
    'commission',
    'swap',
    'fee',
    'sl',
    'tp',
    's/l',
    't/p',
  ])
    if (raw[f] !== undefined && raw[f] !== '') out[f] = numeric(raw[f]);
    else if (Object.hasOwn(raw, f)) out[f] = null;
  if (raw.time_msc) {
    if (!/^\d{1,15}$/.test(raw.time_msc)) throw Error('Invalid millisecond timestamp.');
    out.time_msc = Number(raw.time_msc);
  } else if (raw.time || raw.open_time) {
    out.time_msc = timeMS(raw.time || raw.open_time, offset);
    out._time_derived = true;
  }
  if (type === 'deals') {
    if (!raw.type) throw Error('Deal type is required for reconciliation.');
    const entry = String(raw.entry || raw.direction || '')
      .toLowerCase()
      .replace(/^deal_entry_/, '')
      .replace('inout', 'in/out')
      .replace('out_by', 'out by');
    out.entry =
      ({ in: 0, out: 1, 'in/out': 2, 'out by': 3 } as Record<string, number>)[entry] ??
      (/^[0-3]$/.test(entry) ? Number(entry) : null);
    const t = String(raw.type)
      .toLowerCase()
      .replace(/^deal_type_/, '');
    out.type =
      (
        {
          buy: 0,
          sell: 1,
          balance: 2,
          credit: 3,
          charge: 4,
          correction: 5,
          bonus: 6,
          commission: 7,
        } as Record<string, number>
      )[t] ?? (/^\d+$/.test(t) ? Number(t) : t);
    out.position_id = raw.position_id || raw.position || null;
  }
  return out;
}
function tables(html: string) {
  const root: any = parse(html),
    rows: string[][] = [];
  function content(n: any): string {
    return n.nodeName === '#text' ? n.value : (n.childNodes || []).map(content).join('');
  }
  function visit(n: any) {
    if (n.tagName === 'tr') {
      const cells = (n.childNodes || []).filter((c: any) => ['td', 'th'].includes(c.tagName));
      if (cells.length) rows.push(cells.map((c: any) => content(c).trim()));
    } else if (!['script', 'style'].includes(n.tagName)) {
      for (const child of n.childNodes || []) visit(child);
    }
  }
  visit(root);
  return rows;
}
export function parseReport(
  input: string,
  format: 'html' | 'csv',
  kind: 'deals' | 'orders',
  offset: number,
): Report {
  if (!Number.isInteger(offset) || Math.abs(offset) > 14 * 60)
    throw Error('Specify the broker UTC offset in minutes.');
  const result: Report = { orders: [], deals: [] };
  if (input.length > 8 * 1024 * 1024) throw Error('Split reports larger than 8 MiB.');
  let headers: string[] | null = null,
    section: 'orders' | 'deals' | null = format === 'csv' ? kind : null;
  let lines: string[][];
  if (format === 'html') lines = tables(input);
  else {
    const parsed = Papa.parse<string[]>(input.replace(/^\uFEFF/, ''), {
      skipEmptyLines: 'greedy',
      delimitersToGuess: [',', ';', '\t'],
    });
    if (parsed.errors.length) throw Error('Invalid delimited report.');
    lines = parsed.data;
  }
  for (const cells of lines) {
    const populated = cells.filter((x) => x.trim());
    if (!populated.length) continue;
    const label = populated.join(' ').trim().toLowerCase();
    if (format === 'html' && populated.length === 1) {
      if (
        [
          'orders',
          'deals',
          'positions',
          'closed positions',
          'open positions',
          'working orders',
          'results',
        ].includes(label)
      ) {
        section = label === 'deals' || label === 'orders' ? label : null;
        headers = null;
      }
      continue;
    }
    if (!section) continue;
    if (!headers) {
      const cols = cells.map(normalized);
      if (cols.some((x) => ['ticket', 'deal', 'order'].includes(x))) {
        headers = cells;
      }
      continue;
    }
    if (format === 'html' && /^(total|balance:|credit:)/i.test(label)) continue;
    if (
      format === 'html' &&
      cells.length !== headers.length &&
      !/^\d{4}[.-]\d\d|^\d+$/.test(populated[0])
    )
      continue;
    if (cells.length !== headers.length)
      throw Error('Report column count changed. No records imported.');
    result[section].push(makeRecord(headers, cells, section, offset));
  }
  if (!result.deals.length && !result.orders.length)
    throw Error('No supported English Orders or Deals rows found. No records imported.');
  return result;
}
/** Compare only reported fields; extra terminal records outside the report interval are not discrepancies. */
export function reconcile(report: Report, terminal: Report) {
  const diff: {
      table: string;
      ticket: string;
      field: string;
      reported: string;
      terminal: string;
    }[] = [],
    missing: string[] = [];
  let matched = 0,
    count = 0;
  for (const name of ['orders', 'deals'] as const) {
    const by = new Map(terminal[name].map((v) => [String(v.ticket), v]));
    for (const r of report[name]) {
      count++;
      const current = by.get(String(r.ticket));
      if (!current) {
        missing.push(name + ':' + r.ticket);
        continue;
      }
      matched++;
      for (const f of [
        'order',
        'position_id',
        'symbol',
        'profit',
        'commission',
        'swap',
        'fee',
        'volume',
        'price',
        'time_msc',
      ]) {
        if (r[f] == null || r[f] === '' || current[f] == null) continue;
        const same = ['order', 'position_id', 'symbol', 'time_msc'].includes(f)
          ? String(current[f]) === String(r[f])
          : Math.abs(Number(r[f]) - Number(current[f])) < 1e-7;
        if (!same)
          diff.push({
            table: name,
            ticket: r.ticket,
            field: f,
            reported: String(r[f]),
            terminal: String(current[f]),
          });
      }
    }
  }
  return { count, matched, missing, diff };
}
