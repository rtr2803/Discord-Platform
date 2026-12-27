import { useLabels } from '../i18n/context';
import { useState, useMemo, useRef, useEffect } from 'react';
import { Cable, FileUp, RefreshCw } from 'lucide-react';
import { useEntries, useTask, number, type PrivateProps } from './ui';
import { pair, sync, importBatch, accountKey } from './sync';
import { parseReport, reconcile } from './report';
import { analyse } from './analytics';
export function ImportPanel({ vault, refresh }: PrivateProps) {
  const l = useLabels();
  const [comparison, compare] = useState<ReturnType<typeof reconcile> | null>(null),
    [token, setToken] = useState(''),
    [positions, setPositions] = useState(false),
    [days, setDays] = useState(7),
    [incremental, setInc] = useState(true),
    [auto, setAuto] = useState(false),
    [tab, setTab] = useState('Local connector');
  const { task, busy, msg, status } = useTask();
  const run = () =>
    task(async () => {
      const n = await sync(vault, token, days, positions, incremental);
      refresh();
      msg(
        `Committed ${n.deals} deals and ${n.orders} orders. Existing tickets are updated, not duplicated.`,
      );
    });
  const fn = useRef(run);
  fn.current = run;
  useEffect(() => {
    if (!auto || !token) return;
    const id = setInterval(() => {
      if (!document.hidden) fn.current();
    }, 60000);
    return () => clearInterval(id);
  }, [auto, token]);
  return (
    <section className="panel padded">
      <div className="tab-bar">
        {['Local connector', 'Manual report'].map((s) => (
          <button
            key={s}
            className={'tab-btn ' + (tab === s ? 'active' : '')}
            onClick={() => setTab(s)}
          >
            {l(s)}
          </button>
        ))}
      </div>
      {tab === 'Local connector' ? (
        <>
          <h2 className="section-lead">{l('Read-only MetaTrader 5 connection')}</h2>
          <p className="muted">
            Start the Windows connector with this exact origin: <code>{location.origin}</code>. No
            terminal passwords or trade execution.
          </p>
          {!token ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const form = e.currentTarget,
                  code = String(new FormData(form).get('code'));
                task(async () => {
                  setToken(await pair(code));
                  form.reset();
                  msg('Local connector paired for this tab.');
                });
              }}
            >
              <label className="field">
                {l('One-time pairing code')}
                <input name="code" required type="password" autoComplete="off" />
              </label>
              <button className="btn primary" disabled={busy}>
                <Cable size={14} />
                {l('Pair connector')}
              </button>
            </form>
          ) : (
            <>
              <label className="field">
                {l('Initial history window')}
                <select value={days} onChange={(e) => setDays(+e.target.value)}>
                  {[1, 7, 14, 31].map((d) => (
                    <option key={d} value={d}>
                      {d} days
                    </option>
                  ))}
                </select>
              </label>
              {[
                [positions, setPositions, 'Include current positions'],
                [incremental, setInc, 'Continue from local checkpoint'],
                [auto, setAuto, 'Check for new history every 60 seconds while visible'],
              ].map(([v, set, label]) => (
                <label key={String(label)} className="choice-row">
                  <span>{String(label)}</span>
                  <input
                    type="checkbox"
                    checked={!!v}
                    onChange={(e) => (set as (x: boolean) => void)(e.target.checked)}
                  />
                </label>
              ))}
              <div className="modal-actions">
                <button
                  className="btn"
                  onClick={() => {
                    setToken('');
                    setAuto(false);
                  }}
                >
                  {l('Disconnect')}
                </button>
                <button className="btn primary" disabled={busy} onClick={run}>
                  <RefreshCw size={14} />
                  {l('Sync history')}
                </button>
              </div>
            </>
          )}
        </>
      ) : (
        <>
          <h2 className="section-lead">{l('Import an MT5 history report')}</h2>
          <p className="muted">
            English HTML Orders/Deals tables or delimited CSV with original tickets. Use the exact
            broker server, login, currency, and report UTC offset. Originals are preserved;
            incomplete groups remain unclassified.
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              task(async () => {
                const file = f.get('file') as File;
                if (!file || file.size > 8 * 1048576) throw Error('Choose a file under 8 MiB.');
                const buf = await file.arrayBuffer(),
                  head = new Uint8Array(buf, 0, Math.min(2, buf.byteLength));
                const encoding =
                  head[0] === 255 && head[1] === 254
                    ? 'utf-16le'
                    : head[0] === 254 && head[1] === 255
                      ? 'utf-16be'
                      : 'utf-8';
                const result = parseReport(
                  new TextDecoder(encoding).decode(buf),
                  /\.html?$/i.test(file.name) ? 'html' : 'csv',
                  f.get('kind') as 'orders' | 'deals',
                  Number(f.get('offset')),
                );
                const account = {
                  server: String(f.get('server')).trim(),
                  login: String(f.get('account')).trim(),
                  currency: String(f.get('currency')).trim().toUpperCase(),
                };
                if (f.get('operation') === 'compare') {
                  const read = async (name: 'Orders' | 'Deals') =>
                    (await vault.entries(name))
                      .filter(
                        (x) =>
                          x.value.account === accountKey(account) &&
                          x.value._source === 'connector',
                      )
                      .map((x) => x.value);
                  compare(
                    reconcile(result, { orders: await read('Orders'), deals: await read('Deals') }),
                  );
                  msg('Comparison complete. No records modified.');
                  return;
                }
                const n = await importBatch(
                  vault,
                  { ...result, positions: null, account },
                  'report',
                );
                compare(null);
                msg(`Imported ${n.deals} deals and ${n.orders} orders on this device.`);
                refresh();
              });
            }}
          >
            <div className="form-grid">
              {[
                ['server', 'Broker server'],
                ['account', 'Account login'],
                ['currency', 'Account currency'],
              ].map(([k, s]) => (
                <label key={k} className="field">
                  {s}
                  <input required name={k} maxLength={k === 'currency' ? 8 : 80} />
                </label>
              ))}
              <label className="field">
                {l('Broker UTC offset (minutes)')}
                <input
                  name="offset"
                  required
                  type="number"
                  min={-840}
                  max={840}
                  placeholder="Example: 120"
                />
              </label>
            </div>
            <label className="field">
              {l('Operation')}
              <select name="operation">
                <option value="import">{l('Import / update private records')}</option>
                <option value="compare">
                  {l('Compare to imported connector history (no changes)')}
                </option>
              </select>
            </label>
            <label className="field">
              {l('CSV table type')}
              <select name="kind">
                <option value="deals">{l('Deals')}</option>
                <option value="orders">{l('Orders')}</option>
              </select>
            </label>
            <label className="field">
              {l('Local report file')}
              <input name="file" required type="file" accept=".csv,.tsv,.htm,.html" />
            </label>
            <button className="btn primary" disabled={busy}>
              <FileUp size={14} />
              {l('Process report')}
            </button>
          </form>
        </>
      )}
      {status}
      {comparison && (
        <article className="note-block">
          <h3>{l('Reconciliation result')}</h3>
          <p>
            {comparison.matched} of {comparison.count} report tickets matched.{' '}
            {comparison.missing.length} absent locally. {comparison.diff.length} differing supplied
            fields.
          </p>
          <small className="muted">
            Compares report tickets against connector records for this account, not unrelated
            history.
          </small>
          {comparison.missing.slice(0, 30).map((s) => (
            <p key={s}>Missing: {s}</p>
          ))}
          {comparison.diff.slice(0, 30).map((v, i) => (
            <p key={i}>
              {v.ticket} / {v.field}: report {v.reported}, terminal {v.terminal}
            </p>
          ))}
        </article>
      )}
    </section>
  );
}
export function Analytics({ vault, rev }: PrivateProps) {
  const l = useLabels();
  const accounts = useEntries(vault, 'Accounts', rev),
    deals = useEntries(vault, 'Deals', rev),
    notes = useEntries(vault, 'Notes', rev),
    strategies = useEntries(vault, 'Strategies', rev);
  const [selected, set] = useState(''),
    [group, setGroup] = useState('Daily');
  const a = accounts.data.find((x) => x.key === selected) || accounts.data[0];
  const filtered = useMemo(
    () => deals.data.filter((d) => d.value.account === a?.key).map((d) => d.value),
    [deals.data, a],
  );
  const s = useMemo(() => analyse(filtered), [filtered]);
  if (accounts.error || deals.error)
    return <div className="error">{accounts.error || deals.error}</div>;
  if (!a)
    return (
      <section className="panel padded">
        <div className="panel-kicker">ACCOUNT OVERVIEW</div>
        <h2 className="vault-title">{l('Your journal is ready.')}</h2>
        <p className="muted">
          {l(
            'Open Import & sync to connect a terminal or import an MT5 report. Add private notes and screenshots at any time. No account figures are estimated.',
          )}
        </p>
      </section>
    );
  const metric: [string, number | null | undefined][] = [
    ['Balance', a.value.balance],
    ['Equity', a.value.equity],
    ['Trade net', s.net],
    ['Gross profit', s.grossProfit],
    ['Gross loss', s.grossLoss],
    ['Commission', s.commission],
    ['Swap', s.swap],
    ['Fees', s.fee],
    ['Cash / other effects', s.adjustments],
    ['Win rate (%)', s.winRate],
    ['Profit factor', s.profitFactor],
    ['Expected value', s.expected],
    ['Realized drawdown', s.drawdown],
    ['Average winner', s.averageWinner],
    ['Average loser', s.averageLoser],
    ['Best group', s.best],
    ['Worst group', s.worst],
    ['Avg duration (min)', s.duration],
  ];
  const attribution: Record<string, number> = {};
  const assignments = new Map(
    notes.data
      .filter((n) => n.value.tradeRef && n.value.strategyId)
      .sort((a, b) => a.value.created_at.localeCompare(b.value.created_at))
      .map((n) => [n.value.tradeRef, n.value.strategyId]),
  );
  for (const g of s.positionGroups) {
    const key = assignments.get(JSON.stringify([a.key, g.id])),
      label = strategies.data.find((x) => x.key === key)?.value.Name || 'Unassigned';
    attribution[label] = (attribution[label] || 0) + g.net;
  }
  const split =
    group === 'Strategy'
      ? attribution
      : group === 'Daily'
        ? s.daily
        : group === 'Monthly'
          ? s.monthly
          : group === 'Symbol'
            ? s.symbols
            : group === 'UTC session'
              ? s.sessions
              : Object.fromEntries(
                  ['Long', 'Short', 'Mixed'].map((side) => [
                    side,
                    s.positionGroups.filter((g) => g.side === side).reduce((n, g) => n + g.net, 0),
                  ]),
                );
  return (
    <>
      <div className="tools-row">
        <select aria-label="Journal account" value={a.key} onChange={(e) => set(e.target.value)}>
          {accounts.data.map((x) => (
            <option key={x.key} value={x.key}>
              {x.value.server} / {x.value.login} · {x.value.currency}
            </option>
          ))}
        </select>
        <span className="subtle-label">
          {filtered.length} raw deals · {s.closed} completed position groups
        </span>
      </div>
      {s.missing > 0 && (
        <p className="fixture-note">
          Partial totals: {s.missing} deals have unreported cost fields. Missing values are not
          verified zeroes.
        </p>
      )}
      <div className="metric-grid">
        {metric.map(([k, n]) => (
          <div className="metric" key={k}>
            <small>{l(k)}</small>
            <strong>{number(n)}</strong>
          </div>
        ))}
      </div>
      <section className="panel padded section-gap">
        <h2 className="section-lead">Realized P&L curve · {a.value.currency}</h2>
        <p className="muted">
          Derived from execution effects, not historical account equity. Non-trade adjustments are
          separate.
        </p>
        <Curve values={s.curve} />
        {a.value.equity_samples?.length > 0 && (
          <>
            <h3>{l('Observed account equity')}</h3>
            <p className="muted">
              Latest connector observation per UTC day · {a.value.equity_samples.length} daily
              snapshots
            </p>
            <Curve values={a.value.equity_samples.map((p: any) => p.equity)} />
          </>
        )}
      </section>
      <PerformanceCalendar daily={s.daily} />
      <section className="panel padded">
        <div className="tools-row">
          <h2 className="section-lead">{l('Performance breakdown')}</h2>
          <select
            aria-label="Performance breakdown"
            value={group}
            onChange={(e) => setGroup(e.target.value)}
          >
            {['Daily', 'Monthly', 'Symbol', 'UTC session', 'Position side', 'Strategy'].map((k) => (
              <option key={k} value={k}>
                {l(k)}
              </option>
            ))}
          </select>
        </div>
        <div className="wide-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>{group}</th>
                <th>Realized net ({a.value.currency})</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(split).map(([k, n]) => (
                <tr key={k}>
                  <td>{k}</td>
                  <td>{number(n)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="muted section-top">
          Unlinked executions: {s.unlinked}. Win metrics use only fully observed closed position
          groups. Open and partial histories stay separate.
        </p>
      </section>
    </>
  );
}
function Curve({ values }: { values: number[] }) {
  const points = values.filter(
      (_, i) => i % Math.ceil(values.length / 650) === 0 || i === values.length - 1,
    ),
    min = Math.min(...points),
    max = Math.max(...points);
  return (
    <svg
      width="100%"
      height="115"
      viewBox="0 0 600 115"
      preserveAspectRatio="none"
      aria-label="Derived realized P&L"
    >
      <path
        d={points
          .map(
            (v, i) =>
              (i ? 'L' : 'M') +
              `${(i / (points.length - 1 || 1)) * 600},${105 - ((v - min) / (max - min || 1)) * 95}`,
          )
          .join(' ')}
        stroke="#ac86ec"
        strokeWidth="2"
        vectorEffect="non-scaling-stroke"
        fill="none"
      />
    </svg>
  );
}

function PerformanceCalendar({ daily }: { daily: Record<string, number> }) {
  const l = useLabels();
  const months = [
    ...new Set(
      Object.keys(daily)
        .filter((k) => /^\d{4}-\d\d-\d\d$/.test(k))
        .map((k) => k.slice(0, 7)),
    ),
  ].sort();
  const [chosen, set] = useState('');
  const month = months.includes(chosen) ? chosen : months.at(-1);
  if (!month) return null;
  const [y, m] = month.split('-').map(Number),
    first = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7,
    count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return (
    <section className="panel padded section-gap">
      <div className="tools-row">
        <h2 className="section-lead">{l('Performance calendar')}</h2>
        <select aria-label="Calendar month" value={month} onChange={(e) => set(e.target.value)}>
          {months.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      <div className="performance-calendar">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((s) => (
          <small key={s}>{s}</small>
        ))}
        {Array.from({ length: first }, (_, i) => (
          <i key={'blank' + i} />
        ))}
        {Array.from({ length: count }, (_, i) => {
          const key = month + '-' + String(i + 1).padStart(2, '0'),
            amount = daily[key];
          return (
            <div key={key}>
              <small>{i + 1}</small>
              <span className={amount >= 0 ? 'up' : 'down'}>
                {amount === undefined ? '—' : number(amount)}
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}
