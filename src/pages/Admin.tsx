import { useLabels } from '../i18n/context';
import { useState, type FormEvent } from 'react';
import { api } from '../api';
import {
  PageTitle,
  Empty,
  ErrorNote,
  Loading,
  useAction,
  useQuery,
  useWorkspace,
} from '../ui/system';
const fd = (ev: FormEvent<HTMLFormElement>) => {
  ev.preventDefault();
  return new FormData(ev.currentTarget);
};
function Field({
  label,
  name,
  type = 'text',
  max,
  required = true,
  value,
}: {
  label: string;
  name: string;
  type?: string;
  max?: number;
  required?: boolean;
  value?: string | number;
}) {
  return (
    <label className="field">
      {label}
      <input name={name} type={type} maxLength={max} required={required} defaultValue={value} />
    </label>
  );
}
function Select({ name, label, options }: { name: string; label: string; options: string[] }) {
  return (
    <label className="field">
      {label}
      <select name={name}>
        {options.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
    </label>
  );
}
export function Admin() {
  const { user } = useWorkspace();
  if (user?.role !== 'administrator')
    return <Empty>Administrator authorization is required.</Empty>;
  return <AdminDesk />;
}
function AdminDesk() {
  const [tab, setTab] = useState('Overview'),
    [v, refresh] = useState(0);
  const { data, error } = useQuery('/api/admin/overview', v),
    { act, busy, err } = useAction(),
    { notify } = useWorkspace();
  const submit = (p: string, b: Record<string, unknown>) =>
    act(async () => {
      await api(p, b);
      refresh((x) => x + 1);
      notify('Administrative change saved and audited.');
    });
  return (
    <>
      <PageTitle
        eyebrow="RESTRICTED OPERATIONS"
        title="Administration"
        sub="Manage community access, research operations, and audited changes."
      />
      <div className="tab-bar">
        {[
          'Overview',
          'Resources',
          'EVA controls',
          'Macro sources',
          'Championships',
          'Audit trail',
        ].map((s) => (
          <button
            key={s}
            className={'tab-btn ' + (s === tab ? 'active' : '')}
            onClick={() => setTab(s)}
          >
            {s}
          </button>
        ))}
      </div>
      <ErrorNote message={error || err} />
      {tab === 'Overview' ? (
        <>
          <div className="metric-grid">
            {['members', 'posts', 'resources'].map((k) => (
              <div key={k} className="metric">
                <small>{k}</small>
                <strong>{data?.[k] ?? '—'}</strong>
              </div>
            ))}
          </div>
          <section className="panel padded section-gap">
            <h2 className="section-lead">Member controls</h2>
            <p className="muted">
              Verified Discord roles are the maximum permissions. Local ceilings can only reduce
              them; owner privileges cannot be assigned here.
            </p>
            {data?.users.map((x: any) => (
              <div className="choice-row" key={x.id}>
                <span>
                  {x.name}
                  <small>
                    {x.role}
                    {x.suspended ? ' · suspended' : ''}
                  </small>
                </span>
                {x.role !== 'administrator' && (
                  <div className="panel-tools">
                    <select
                      aria-label={'Permission ceiling for ' + x.name}
                      value={x.role_ceiling || 'administrator'}
                      onChange={(e) =>
                        submit('/api/admin/members/' + x.id + '/control', {
                          action: 'limit-role',
                          ceiling: e.target.value,
                        })
                      }
                    >
                      {['member', 'mentor', 'moderator', 'administrator'].map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                    <button
                      className="btn small"
                      disabled={busy}
                      onClick={() =>
                        submit('/api/admin/members/' + x.id + '/control', {
                          action: x.suspended ? 'restore' : 'suspend',
                        })
                      }
                    >
                      {x.suspended ? 'Restore' : 'Suspend'}
                    </button>
                  </div>
                )}
              </div>
            ))}
          </section>
          <Flags v={v} submit={submit} />
        </>
      ) : tab === 'Resources' ? (
        <ResourceAdmin v={v} pending={data?.requests || []} submit={submit} />
      ) : tab === 'EVA controls' ? (
        <EvaAdmin v={v} submit={submit} />
      ) : tab === 'Macro sources' ? (
        <MacroAdmin v={v} submit={submit} />
      ) : tab === 'Championships' ? (
        <LeagueAdmin v={v} submit={submit} members={data?.users || []} />
      ) : (
        <Audit v={v} />
      )}
    </>
  );
}
type Ops = { v: number; submit: (p: string, b: Record<string, unknown>) => Promise<void> };
function Flags({ v, submit }: Ops) {
  const { data, error } = useQuery('/api/admin/flags', v);
  return (
    <section className="panel padded">
      <h2 className="section-lead">Feature switches</h2>
      <ErrorNote message={error} />
      {data?.map((x: any) => (
        <label className="choice-row" key={x.key}>
          {x.key.replaceAll('_', ' ')}
          <input
            type="checkbox"
            checked={x.value === 'on'}
            onChange={(e) =>
              submit('/api/admin/flags', { flag: x.key, value: e.target.checked ? 'on' : 'off' })
            }
          />
        </label>
      ))}
    </section>
  );
}
function ResourceAdmin({ pending, v, submit }: Ops & { pending: any[] }) {
  const l = useLabels();
  const cats = useQuery('/api/resource-categories', v),
    list = useQuery('/api/resources', v);
  const [resource, setResource] = useState('');
  return (
    <div className="block-stack">
      <section className="panel padded">
        <h2 className="section-lead">Download requests</h2>
        {pending.length ? (
          pending.map((x) => (
            <div className="choice-row" key={x.id}>
              <span>
                {x.name} · {x.title}
              </span>
              <div className="panel-tools">
                {['approved', 'rejected'].map((a) => (
                  <button
                    key={a}
                    className="btn small"
                    onClick={() =>
                      submit(`/api/admin/resources/${x.resource_id}/approve-download`, {
                        decision: a,
                        requestId: x.id,
                      })
                    }
                  >
                    {a === 'approved' ? 'Approve 30 min' : 'Reject'}
                  </button>
                ))}
              </div>
            </div>
          ))
        ) : (
          <p className="muted">No pending requests.</p>
        )}
      </section>
      <section className="panel padded">
        <h2 className="section-lead">Publish a resource</h2>
        <form
          onSubmit={(e) => {
            const f = fd(e);
            submit('/api/admin/resources', { ...Object.fromEntries(f), roles: f.getAll('roles') });
          }}
        >
          <Field name="title" label={l('Title')} max={140} />
          <Field name="description" label="Description" max={500} />
          <div className="form-grid">
            <Select
              name="kind"
              label="Format"
              options={['Document', 'Course', 'Template', 'Playbook', 'PDF', 'Video', 'Image']}
            />
            <Select
              name="category"
              label={l('Category')}
              options={(cats.data || []).map((x: any) => x.name)}
            />
          </div>
          <label className="field">
            Educational text (or use a private object key)
            <textarea name="body" maxLength={5500} />
          </label>
          <Field
            name="objectKey"
            label="Existing private R2 object key (optional)"
            required={false}
          />
          <Select
            name="mime"
            label="Object MIME type"
            options={['text/plain', 'application/pdf', 'image/png', 'image/jpeg', 'video/mp4']}
          />
          <Roles />
          <button className="btn primary full">Publish resource</button>
        </form>
      </section>
      <section className="panel padded">
        <h2 className="section-lead">Resource permissions</h2>
        <form
          onSubmit={(e) => {
            const f = fd(e);
            submit(`/api/admin/resources/${resource}/permissions`, { roles: f.getAll('roles') });
          }}
        >
          <label className="field">
            Resource
            <select required value={resource} onChange={(e) => setResource(e.target.value)}>
              <option value="">Select a resource</option>
              {list.data?.map((x: any) => (
                <option key={x.id} value={x.id}>
                  {x.title}
                </option>
              ))}
            </select>
          </label>
          <p className="muted">
            Replace the full role allowlist. No selection restricts access to administrators.
          </p>
          <Roles />
          <button className="btn">Replace permissions</button>
        </form>
        <hr />
        <form
          onSubmit={(e) => {
            const f = fd(e);
            submit('/api/admin/resource-categories', { name: f.get('name') });
          }}
        >
          <Field name="name" label="New category" />
          <button className="btn">Add category</button>
        </form>
      </section>
    </div>
  );
}
function Roles() {
  return (
    <div className="tools-row">
      {['member', 'mentor', 'moderator'].map((s) => (
        <label key={s} className="check-inline">
          <input type="checkbox" name="roles" value={s} />
          {s}
        </label>
      ))}
    </div>
  );
}
function EvaAdmin({ v, submit }: Ops) {
  const { data, error } = useQuery('/api/admin/eva', v);
  if (!data) return error ? <ErrorNote message={error} /> : <Loading />;
  const cfg = data.config;
  return (
    <div className="block-stack">
      <section className="panel padded">
        <h2 className="section-lead">Provider policy · {data.provider}</h2>
        <p className="muted">
          Binding {data.available ? 'approved' : 'unavailable'} · Paid mode disabled · Monthly
          spending ceiling $0
        </p>
        <form
          key={v}
          onSubmit={(e) => {
            const f = fd(e);
            submit('/api/admin/eva/config', {
              model: f.get('model'),
              enabled: f.has('enabled'),
              paid_enabled: false,
              monthly_budget: 0,
              ...Object.fromEntries(
                ['user_limit', 'daily_limit', 'input_limit', 'output_limit'].map((k) => [
                  k,
                  Number(f.get(k)),
                ]),
              ),
            });
          }}
        >
          <Select name="model" label="Approved model allowlist" options={data.allowlist} />
          <div className="form-grid">
            {[
              ['user_limit', 'Credits per user (1–3)'],
              ['daily_limit', 'Global calls per UTC day (0–50)'],
              ['input_limit', 'Maximum input token bound'],
              ['output_limit', 'Maximum output tokens'],
            ].map(([k, s]) => (
              <Field key={k} name={k} label={s} type="number" value={cfg[k]} />
            ))}
          </div>
          <label className="choice-row">
            Allow new free-provider calls
            <input name="enabled" type="checkbox" defaultChecked={!!cfg.enabled} />
          </label>
          <button className="btn primary full">Save cost controls</button>
        </form>
      </section>
      <div className="metric-grid">
        {[
          ['Provider calls', data.stats.provider_calls],
          ['Errors', data.stats.failures],
          [
            'Provider error rate',
            data.stats.provider_calls
              ? ((data.stats.failures / data.stats.provider_calls) * 100).toFixed(1) + '%'
              : '—',
          ],
          ['Estimated cost', '$' + data.stats.cost],
        ].map(([s, n]) => (
          <div key={s} className="metric">
            <small>{s}</small>
            <strong>{n}</strong>
          </div>
        ))}
      </div>
      <AuditTable
        data={data.logs}
        keys={[
          'day',
          'market',
          'status',
          'called',
          'input_bound',
          'output_cap',
          'input_tokens',
          'output_tokens',
          'estimated_cost',
        ]}
      />
    </div>
  );
}
function MacroAdmin({ v, submit }: Ops) {
  const { data, error } = useQuery('/api/admin/macro/sources', v);
  return (
    <div className="block-stack">
      <section className="panel padded">
        <h2 className="section-lead">Scheduled source allowlist</h2>
        <ErrorNote message={error} />
        {data?.map((x: any) => (
          <label className="choice-row" key={x.id}>
            <span>
              {x.name}
              <small>{x.last_success || 'Not ingested'}</small>
            </span>
            <input
              type="checkbox"
              checked={!!x.enabled}
              disabled={!['bls', 'ecb', 'treasury'].includes(x.id)}
              onChange={(e) =>
                submit('/api/admin/macro/sources', { id: x.id, enabled: e.target.checked })
              }
            />
          </label>
        ))}
      </section>
      <section className="panel padded">
        <h2 className="section-lead">Publish sourced calendar event</h2>
        <form
          onSubmit={(e) => {
            const f = fd(e);
            const b = Object.fromEntries(f);
            const analysis = Object.fromEntries(
              [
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
              ]
                .filter((k) => b[k])
                .map((k) => [k, b[k]]),
            );
            for (const k of [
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
            ])
              delete b[k];
            submit('/api/admin/macro/events', {
              ...b,
              release_at: new Date(String(b.release_at) + 'Z').toISOString(),
              analysis,
            });
          }}
        >
          <Field name="title" label="Event title" />
          <div className="form-grid">
            {[
              ['country', 'Country'],
              ['currency', 'Currency (ISO)'],
              ['unit', 'Unit'],
            ].map(([k, s]) => (
              <Field key={k} name={k} label={s} />
            ))}
            <Field name="source_link" label="Official release link" type="url" />
            <Field name="release_at" label="Release time (UTC)" type="datetime-local" />
            <Select name="importance" label="Importance" options={['High', 'Medium', 'Low']} />
            <Select
              name="source_id"
              label="Official source"
              options={['bls', 'ecb', 'treasury', 'fed', 'bea']}
            />
            <Select
              name="section"
              label="Research section"
              options={[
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
              ]}
            />
            {[
              'previous',
              'consensus',
              'actual',
              'revision',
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
            ].map((k) => (
              <Field key={k} name={k} label={k} required={false} />
            ))}
          </div>
          <button className="btn primary">Publish event</button>
        </form>
      </section>
      <section className="panel padded">
        <h2 className="section-lead">Publish official news summary</h2>
        <form
          onSubmit={(e) => {
            const f = fd(e);
            submit('/api/admin/macro/news', {
              ...Object.fromEntries(f),
              published_at: new Date(String(f.get('published_at')) + 'Z').toISOString(),
            });
          }}
        >
          <Field name="title" label="Headline" />
          <label className="field">
            Original summary
            <textarea name="body" required maxLength={2000} />
          </label>
          <Select
            name="source_id"
            label="Publisher"
            options={['fed', 'bea', 'bls', 'ecb', 'treasury']}
          />
          <Field name="source_link" label="Official publication URL" type="url" />
          <Field name="published_at" label="Publication time (UTC)" type="datetime-local" />
          <button className="btn">Publish news item</button>
        </form>
      </section>
    </div>
  );
}
function LeagueAdmin({ v, submit, members }: Ops & { members: any[] }) {
  const l = useLabels();
  const [id, setId] = useState('');
  const { data } = useQuery('/api/competitions', v);
  return (
    <div className="block-stack">
      <section className="panel padded">
        <h2 className="section-lead">Create championship</h2>
        <form
          onSubmit={(e) => {
            const f = fd(e);
            submit('/api/admin/competitions', {
              title: f.get('title'),
              description: f.get('description'),
              opens: new Date(String(f.get('opens')) + 'Z').toISOString(),
              closes: new Date(String(f.get('closes')) + 'Z').toISOString(),
              participants: f
                .getAll('members')
                .map((id) => ({ id, clan: String(f.get('clan-' + id) || '') })),
            });
          }}
        >
          <Field name="title" label={l('Title')} />
          <Field name="description" label="Description" />
          <div className="form-grid">
            <Field name="opens" label="Opening (UTC)" type="datetime-local" />
            <Field name="closes" label="Closing (UTC, up to 5 days)" type="datetime-local" />
          </div>
          <details className="note-block">
            <summary>Participant roster (empty = open to members)</summary>
            {members.slice(0, 50).map((m) => (
              <div className="choice-row" key={m.id}>
                <label className="check-inline">
                  <input type="checkbox" name="members" value={m.id} />
                  {m.name}
                </label>
                <input name={'clan-' + m.id} placeholder="Clan (optional)" />
              </div>
            ))}
          </details>
          <button className="btn primary">Create championship</button>
        </form>
      </section>
      <section className="panel padded">
        <label className="field">
          Manage championship
          <select value={id} onChange={(e) => setId(e.target.value)}>
            <option value="">Select championship</option>
            {data?.map((c: any) => (
              <option key={c.id} value={c.id}>
                {c.title}
              </option>
            ))}
          </select>
        </label>
        {id && <Review key={id} id={id} v={v} submit={submit} />}
      </section>
    </div>
  );
}
function Review({ id, v, submit }: Ops & { id: string }) {
  const sub = useQuery(`/api/admin/competitions/${id}/submissions`, v),
    c = useQuery('/api/competitions/' + id, v);
  const [qId, setQ] = useState('');
  const q = c.data?.questions.find((q: any) => q.id === qId);
  return (
    <>
      <ErrorNote message={sub.error || c.error} />
      <h3>Challenge editor</h3>
      <select aria-label="Challenge to edit" value={qId} onChange={(e) => setQ(e.target.value)}>
        <option value="">New question</option>
        {c.data?.questions.map((q: any) => (
          <option key={q.id} value={q.id}>
            {q.prompt}
          </option>
        ))}
      </select>
      <form
        key={qId}
        onSubmit={(e) => {
          const f = fd(e);
          submit(`/api/admin/competitions/${id}/questions`, {
            id: qId || undefined,
            day: Number(f.get('day')),
            prompt: f.get('prompt'),
            points: Number(f.get('points')),
          });
        }}
      >
        <Field name="prompt" label="Question" value={q?.prompt} />
        <div className="form-grid">
          <Field name="day" type="number" label="Championship day (1–5)" value={q?.day} />
          <Field name="points" type="number" label="Maximum points" value={q?.points} />
        </div>
        <button className="btn">Save question</button>
      </form>
      <hr />
      <h3>Score review and disputes</h3>
      {sub.data?.map((s: any) => (
        <form
          key={s.id}
          className="note-block"
          onSubmit={(e) => {
            const f = fd(e);
            submit(`/api/admin/competitions/${id}/review`, {
              submissionId: s.id,
              points: Number(f.get('points')),
              note: f.get('note'),
            });
          }}
        >
          <strong>
            {s.name} · {s.prompt}
          </strong>
          <p>{s.answer}</p>
          {s.dispute && <p>Dispute: {s.dispute}</p>}
          <Field
            name="points"
            type="number"
            label={'Award (max ' + s.points + ')'}
            value={s.awarded ?? 0}
          />
          <Field name="note" label="Review / resolution note" />
          <button className="btn">Verify score</button>
        </form>
      ))}
      <button
        className="btn primary full"
        onClick={() => submit(`/api/admin/competitions/${id}/publish`, {})}
      >
        Publish finalized rankings
      </button>
    </>
  );
}
function Audit({ v }: { v: number }) {
  const { data, error } = useQuery('/api/admin/audit', v),
    a = useQuery('/api/admin/access', v);
  return (
    <div className="block-stack">
      <ErrorNote message={error || a.error} />
      <h3>Administrative actions</h3>
      <AuditTable data={data || []} keys={['created_at', 'actor', 'action', 'object_id']} />
      <h3>Protected resource accesses</h3>
      <AuditTable data={a.data || []} keys={['created_at', 'user_id', 'resource_id', 'action']} />
    </div>
  );
}
function AuditTable({ data, keys }: { data: any[]; keys: string[] }) {
  return (
    <div className="panel wide-scroll">
      <table className="data-table">
        <thead>
          <tr>
            {keys.map((k) => (
              <th key={k}>{k}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map((x, i) => (
            <tr key={i}>
              {keys.map((k) => (
                <td key={k}>{String(x[k] ?? '—')}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {!data.length && <Empty>No records.</Empty>}
    </div>
  );
}
