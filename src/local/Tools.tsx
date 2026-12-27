import { useLabels } from '../i18n/context';
import { useState } from 'react';
import { Calculator, Plus, Flag, BookOpenText } from 'lucide-react';
import { positionSize, limits, propProgress } from './risk';
import { useEntries, useTask, number, type PrivateProps } from './ui';
function Field({
  name,
  label,
  placeholder,
  defaultValue,
  required = true,
  type = 'number',
}: {
  name: string;
  label: string;
  placeholder?: string;
  defaultValue?: string | number;
  required?: boolean;
  type?: string;
}) {
  const l = useLabels();
  return (
    <label className="field">
      {l(label)}
      <input
        name={name}
        type={type}
        required={required}
        step={type === 'number' ? 'any' : undefined}
        placeholder={placeholder}
        defaultValue={defaultValue}
      />
    </label>
  );
}
export function RiskLocal() {
  const l = useLabels(),
    translate = l;
  const [tab, setTab] = useState('Position sizing'),
    [result, setResult] = useState<[string, number][] | null>(null),
    [error, setErr] = useState('');
  const sizing = tab === 'Position sizing',
    stopOnly = tab === 'Stop from risk';
  return (
    <>
      <div className="tab-bar">
        {['Position sizing', 'Stop from risk', 'Limits & objectives'].map((s) => (
          <button
            key={s}
            className={'tab-btn ' + (s === tab ? 'active' : '')}
            onClick={() => {
              setTab(s);
              setResult(null);
              setErr('');
            }}
          >
            {l(s)}
          </button>
        ))}
      </div>
      <div className="two-cols">
        <section className="panel padded">
          <div className="panel-kicker">LOCAL CALCULATOR</div>
          <h2 className="section-lead">{l(tab)}</h2>
          <p className="muted">
            {l(
              'Use verified broker specifications in account currency. No defaults are treated as contract facts.',
            )}
          </p>
          <form
            key={tab}
            onSubmit={(e) => {
              e.preventDefault();
              setErr('');
              setResult(null);
              const data = new FormData(e.currentTarget),
                n = (k: string) => Number(data.get(k));
              try {
                if (sizing) {
                  const v = positionSize({
                    balance: n('balance'),
                    risk: n('risk'),
                    entry: n('entry'),
                    stop: n('stop'),
                    target: n('target'),
                    tickSize: n('tickSize'),
                    tickValue: n('tickValue'),
                    step: n('step'),
                    direction: data.get('direction') as 'Long' | 'Short',
                  });
                  setResult([
                    ['Position (lots)', v.lots],
                    ['Risk budget', v.budget],
                    ['At risk after lot rounding', v.atRisk],
                    ['Actual risk (%)', v.actualRisk],
                    ['Reward / risk', v.rr],
                    ['Potential reward', v.reward],
                  ]);
                } else if (stopOnly) {
                  const vals = ['balance', 'risk', 'lots', 'tickValue', 'tickSize', 'entry'].map(n);
                  if (vals.some((x) => x <= 0 || !Number.isFinite(x)) || n('risk') > 100)
                    throw Error('Use positive values and a risk percentage no greater than 100.');
                  const d =
                    ((n('balance') * n('risk')) / 100 / (n('lots') * n('tickValue'))) *
                    n('tickSize');
                  const price = n('entry') + (data.get('direction') === 'Long' ? -d : d);
                  if (price <= 0) throw Error('The input implies a non-positive stop price.');
                  setResult([
                    ['Stop distance', d],
                    ['Calculated stop price', price],
                  ]);
                } else {
                  const v = limits(
                    n('balance'),
                    n('peak'),
                    n('day_start'),
                    n('daily_pct'),
                    n('open_risk'),
                    n('exposure'),
                    n('goal'),
                    n('initial'),
                    n('realized'),
                    n('initial_risk'),
                  );
                  setResult([
                    ['Drawdown (%)', v.drawdown],
                    ['Daily loss headroom', v.dailyRoom],
                    ['Open-risk headroom', v.exposureRoom],
                    ['Realized R multiple', v.rMultiple],
                    ['Objective progress (%)', v.progress],
                  ]);
                }
              } catch (err) {
                setErr((err as Error).message);
              }
            }}
          >
            {(sizing || stopOnly) && (
              <label className="field">
                {l('Direction')}
                <select name="direction">
                  <option>Long</option>
                  <option>Short</option>
                </select>
              </label>
            )}
            <div className="form-grid">
              {(sizing
                ? [
                    ['balance', 'Account balance'],
                    ['risk', 'Risk per trade (%)'],
                    ['entry', 'Entry price'],
                    ['stop', 'Stop price'],
                    ['target', 'Target price'],
                    ['tickSize', 'Broker tick size'],
                    ['tickValue', 'Loss tick value / lot'],
                    ['step', 'Broker volume step'],
                  ]
                : stopOnly
                  ? [
                      ['balance', 'Account balance'],
                      ['risk', 'Risk budget (%)'],
                      ['lots', 'Position (lots)'],
                      ['tickValue', 'Loss tick value / lot'],
                      ['tickSize', 'Broker tick size'],
                      ['entry', 'Entry price'],
                    ]
                  : [
                      ['balance', 'Current balance'],
                      ['peak', 'Peak balance'],
                      ['day_start', 'Day opening balance'],
                      ['daily_pct', 'Daily loss limit (%)'],
                      ['open_risk', 'Existing open risk'],
                      ['exposure', 'Max total risk (%)'],
                      ['goal', 'Target balance'],
                      ['initial', 'Initial balance'],
                      ['realized', 'Realized P&L'],
                      ['initial_risk', 'Initial trade risk'],
                    ]
              ).map(([k, l]) => (
                <Field key={k} name={k} label={l} />
              ))}
            </div>
            {error && <div className="error">{error}</div>}
            <button className="btn primary full">
              <Calculator size={14} />
              {l('Calculate')}
            </button>
          </form>
        </section>
        <section className="panel padded">
          <div className="panel-kicker">CALCULATION OUTPUT</div>
          <h2 className="section-lead">
            {l(result ? 'Calculated results' : 'Transparent methodology')}
          </h2>
          {result && (
            <div className="metric-grid">
              {result.map(([l, n]) => (
                <div className="metric" key={l}>
                  <small>{translate(l)}</small>
                  <strong>{number(n, stopOnly ? 5 : 2)}</strong>
                </div>
              ))}
            </div>
          )}
          <p className="readable">
            {sizing
              ? 'Risk budget = balance × risk %. Loss per lot = |entry − stop| ÷ tick size × loss tick value. Size is rounded down to your lot step.'
              : stopOnly
                ? 'Stop distance = cash risk ÷ (lots × loss tick value) × tick size. Subtract for a long position, add for a short.'
                : 'Daily headroom is the current balance less the daily floor. Open-risk headroom is the portfolio risk allowance less existing open risk. Negative headroom means a limit has been breached.'}
          </p>
          <p className="muted section-top">
            Calculations exclude slippage, gaps, spread changes, and execution fees. Results are
            estimates, not orders or verified broker limits.
          </p>
        </section>
      </div>
    </>
  );
}
export function Playbook({ vault, rev, refresh }: PrivateProps) {
  const l = useLabels();
  const { data, error } = useEntries(vault, 'Strategies', rev),
    shots = useEntries(vault, 'Screenshots', rev);
  const [edit, setEdit] = useState<string | null>(null),
    { task, busy, status } = useTask();
  const item = data.find((x) => x.key === edit);
  return (
    <>
      <div className="tools-row">
        <button className="btn primary" onClick={() => setEdit('new')}>
          <Plus size={14} />
          {l('New private strategy')}
        </button>
        <span className="muted">{l('Personal playbooks never leave this device.')}</span>
      </div>
      {status}
      {error && <div className="error">{error}</div>}
      {edit && (
        <form
          className="panel padded section-gap"
          key={edit}
          onSubmit={(e) => {
            e.preventDefault();
            const f = Object.fromEntries(new FormData(e.currentTarget));
            task(async () => {
              await vault.save('Strategies', edit === 'new' ? crypto.randomUUID() : edit, {
                ...f,
                updated: new Date().toISOString(),
              });
              refresh();
              setEdit(null);
            });
          }}
        >
          <h2 className="section-lead">{l('Strategy editor')}</h2>
          <div className="form-grid">
            {['Name', 'Market', 'Session', 'Timeframe'].map((k) => (
              <Field
                key={k}
                name={k}
                label={k}
                type="text"
                required={k === 'Name'}
                defaultValue={item?.value[k]}
              />
            ))}
          </div>
          {[
            'Setup description',
            'Entry conditions',
            'Invalidation',
            'Stop-loss logic',
            'Target logic',
            'Historical examples',
            'Related resource titles',
            'Personal commentary',
          ].map((k) => (
            <label key={k} className="field">
              {k}
              <textarea name={k} maxLength={3000} defaultValue={item?.value[k]} />
            </label>
          ))}
          <label className="field">
            {l('Local screenshot')}
            <select name="screenshot" defaultValue={item?.value.screenshot || ''}>
              <option value="">{l('None')}</option>
              {shots.data.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.value.name}
                </option>
              ))}
            </select>
          </label>
          <div className="modal-actions">
            <button type="button" className="btn" onClick={() => setEdit(null)}>
              {l('Cancel')}
            </button>
            <button disabled={busy} className="btn primary">
              {l('Save on device')}
            </button>
          </div>
        </form>
      )}
      <div className="resource-grid">
        {data.map((x) => (
          <section key={x.key} className="panel resource-card">
            <BookOpenText size={21} />
            <span className="panel-kicker">{x.value.Market || 'PRIVATE STRATEGY'}</span>
            <h3>{x.value.Name}</h3>
            <p className="muted">{x.value['Setup description']}</p>
            <button className="btn" onClick={() => setEdit(x.key)}>
              {l('View / edit playbook')}
            </button>
          </section>
        ))}
      </div>
    </>
  );
}
const propsFields = [
  ['size', 'Account size'],
  ['initial', 'Initial balance'],
  ['balance', 'Current balance'],
  ['day_start', 'Day opening balance'],
  ['target', 'Profit target (cash)'],
  ['daily', 'Maximum daily loss (%)'],
  ['overall', 'Maximum overall loss (%)'],
  ['consistency', 'Best-day consistency limit (%)'],
  ['minimum', 'Minimum trading days'],
  ['days', 'Completed trading days'],
  ['best_day', 'Largest winning day (cash)'],
];
export function PropTracker({ vault, rev, refresh }: PrivateProps) {
  const l = useLabels();
  const { data, error } = useEntries(vault, 'JournalSettings', rev),
    items = data.filter((s) => s.value.kind === 'prop');
  const [edit, setEdit] = useState<string | null>(null),
    { task, busy, status } = useTask();
  const item = items.find((x) => x.key === edit);
  return (
    <>
      <div className="tools-row">
        <button className="btn primary" onClick={() => setEdit('new')}>
          <Flag size={14} />
          {l('Add challenge')}
        </button>
        <span className="muted">{l('Manually maintained · no prop firm integration')}</span>
      </div>
      {status}
      {error && <div className="error">{error}</div>}
      {edit && (
        <form
          key={edit}
          className="panel padded section-gap"
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            task(async () => {
              const x = {
                ...Object.fromEntries(propsFields.map(([k]) => [k, Number(f.get(k))])),
                name: String(f.get('name')),
                phase: f.get('phase'),
                currency: String(f.get('currency')),
                kind: 'prop',
                payouts: item?.value.payouts || [],
              };
              propProgress(x);
              await vault.save('JournalSettings', edit === 'new' ? crypto.randomUUID() : edit, x);
              refresh();
              setEdit(null);
            });
          }}
        >
          <div className="form-grid">
            <Field
              name="name"
              label={l('Challenge name')}
              type="text"
              defaultValue={item?.value.name}
            />
            <Field
              name="currency"
              label={l('Account currency')}
              type="text"
              defaultValue={item?.value.currency}
            />
            {propsFields.map(([k, l]) => (
              <Field key={k} name={k} label={l} defaultValue={item?.value[k]} />
            ))}
          </div>
          <label className="field">
            Phase
            <select name="phase" defaultValue={item?.value.phase}>
              {['Evaluation 1', 'Evaluation 2', 'Funded', 'Completed', 'Paused'].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          <p className="muted">
            Fixed overall floor uses initial balance. Daily floor uses day opening balance. Trailing
            or equity-based rules are not assumed.
          </p>
          <div className="modal-actions">
            <button type="button" className="btn" onClick={() => setEdit(null)}>
              {l('Cancel')}
            </button>
            <button className="btn primary" disabled={busy}>
              {l('Save challenge')}
            </button>
          </div>
        </form>
      )}
      {items.map((i) => {
        const x = i.value,
          p = propProgress(x);
        return (
          <section key={i.key} className="panel padded section-gap">
            <div className="panel-kicker">
              {x.phase} / {x.currency}
            </div>
            <h2 className="vault-title">{x.name}</h2>
            <div className="metric-grid">
              {[
                ['Profit', p.profit],
                ['Target progress (%)', p.progress],
                ['Daily headroom', p.dailyRoom],
                ['Total headroom', p.overallRoom],
                ['Days remaining', p.daysLeft],
                ['Best day share (%)', p.concentration],
              ].map(([l, n]) => (
                <div className="metric" key={String(l)}>
                  <small>{l}</small>
                  <strong>{number(n as number)}</strong>
                </div>
              ))}
            </div>
            <p className="muted">
              Consistency limit: {x.consistency}% ·{' '}
              {p.concentration === null
                ? 'No positive net profit yet'
                : p.concentration > x.consistency
                  ? 'Above entered limit'
                  : 'Within entered limit'}
            </p>
            <button className="btn section-top" onClick={() => setEdit(i.key)}>
              {l('Update challenge')}
            </button>
            <details className="note-block">
              <summary>Payout history · {x.payouts.length}</summary>
              {x.payouts.map((a: any, j: number) => (
                <p key={j}>
                  {a.date} · {number(a.amount)} {x.currency}
                </p>
              ))}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = e.currentTarget,
                    f = new FormData(form);
                  task(async () => {
                    const amount = Number(f.get('amount'));
                    if (amount <= 0) throw Error('Payout must be positive.');
                    await vault.save('JournalSettings', i.key, {
                      ...x,
                      payouts: [...x.payouts, { date: f.get('date'), amount }],
                    });
                    form.reset();
                    refresh();
                  });
                }}
              >
                <div className="form-grid">
                  <Field name="amount" label={l('Payout amount')} />
                  <Field name="date" label={l('Payout date')} type="date" />
                </div>
                <button disabled={busy} className="btn small">
                  {l('Record payout')}
                </button>
              </form>
            </details>
          </section>
        );
      })}
    </>
  );
}
