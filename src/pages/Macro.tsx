import { useLabels } from '../i18n/context';
import { useState } from 'react';
import { CalendarDays, ArrowUpRight } from 'lucide-react';
import {
  CardHead,
  Empty,
  ErrorNote,
  Loading,
  Modal,
  PageTitle,
  useT,
  useQuery,
} from '../ui/system';
export function Macro() {
  const l = useLabels();
  const t = useT(),
    [tab, setTab] = useState('Calendar'),
    [section, setSection] = useState(''),
    [currency, setCurrency] = useState(''),
    [id, setId] = useState(new URLSearchParams(location.hash.split('?')[1]).get('event') || '');
  const { data, error, loading } = useQuery(
    '/api/macro/calendar?section=' + encodeURIComponent(section) + '&currency=' + currency,
  );
  const snap = useQuery('/api/macro/snapshot'),
    news = useQuery('/api/macro/news');
  return (
    <>
      <PageTitle
        eyebrow="RESEARCH TERMINAL"
        title={t('Macro intelligence desk', 'Bureau de recherche macro')}
        sub={t(
          'Separate confirmed releases from expectations and analyst scenarios.',
          'Distinguez les publications, les attentes et les scénarios des analystes.',
        )}
      />
      <div className="tab-bar">
        {['Calendar', 'Daily brief', 'News archive'].map((x) => (
          <button
            key={x}
            className={'tab-btn ' + (x === tab ? 'active' : '')}
            onClick={() => setTab(x)}
          >
            {l(x)}
          </button>
        ))}
      </div>
      {tab === 'Calendar' ? (
        <>
          <div className="tools-row">
            <select
              aria-label="Research section"
              value={section}
              onChange={(e) => setSection(e.target.value)}
            >
              <option value="">{l('All research sections')}</option>
              {[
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
              ].map((x) => (
                <option key={x} value={x}>
                  {l(x)}
                </option>
              ))}
            </select>
            <select
              aria-label="Event currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
            >
              <option value="">{l('All currencies')}</option>
              {['USD', 'EUR', 'GBP', 'JPY'].map((x) => (
                <option key={x} value={x}>
                  {l(x)}
                </option>
              ))}
            </select>
          </div>
          <section className="panel">
            <CardHead icon={CalendarDays} title={l('Release calendar')}>
              <span className="subtle-label">ALL TIMES UTC</span>
            </CardHead>
            <ErrorNote message={error} />
            <div className="wide-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    {[
                      'Release / Period',
                      'Event',
                      'Impact',
                      'Previous',
                      'Consensus',
                      'Actual',
                      '',
                    ].map((h, i) => (
                      <th key={i}>{l(h)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data?.map((x: any) => (
                    <tr key={x.id}>
                      <td>{x.release_at?.replace('T', ' ').slice(0, 16) || x.period || '—'}</td>
                      <td>
                        <button onClick={() => setId(x.id)}>
                          <strong>{x.title}</strong>
                          <small className="table-sub">
                            {x.currency} · {x.source}
                          </small>
                        </button>
                      </td>
                      <td>
                        <span className={'impact ' + x.importance.toLowerCase()}>
                          {x.importance}
                        </span>
                      </td>
                      <td>{x.previous ?? '—'}</td>
                      <td>{x.consensus ?? '—'}</td>
                      <td>{x.actual ?? '—'}</td>
                      <td>
                        <button aria-label={'Open ' + x.title} onClick={() => setId(x.id)}>
                          <ArrowUpRight size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!data?.length &&
              (loading ? (
                <Loading />
              ) : (
                <Empty>{l('No matching official releases. Unreported readings stay blank.')}</Empty>
              ))}
          </section>
        </>
      ) : tab === 'Daily brief' ? (
        <section className="panel padded">
          <h2 className="section-lead">{l('Shared market snapshot')}</h2>
          <ErrorNote message={snap.error} />
          {snap.data ? (
            <>
              <p className="muted">
                {l('Observation date:')}
                {snap.data.as_of} · Compiled {snap.data.created_at}
              </p>
              {snap.data.facts.map((f: string) => (
                <p className="note-block" key={f}>
                  {f}
                </p>
              ))}
              <Sources links={snap.data.sources} />
            </>
          ) : (
            <Empty>{l('No sourced snapshot has been ingested.')}</Empty>
          )}
        </section>
      ) : (
        <section className="panel padded">
          <ErrorNote message={news.error} />
          {news.data?.length ? (
            news.data.map((n: any) => (
              <article key={n.id} className="note-block">
                <strong>{n.title}</strong>
                <p>{n.body}</p>
                <a className="source-link" href={n.url} target="_blank" rel="noreferrer">
                  {n.source} · {n.published_at}
                </a>
              </article>
            ))
          ) : (
            <Empty>{l('No sourced news items published.')}</Empty>
          )}
        </section>
      )}
      {id && <Event id={id} close={() => setId('')} />}
    </>
  );
}
export function Sources({ links }: { links: string[] }) {
  return (
    <div className="block-stack">
      {links
        .filter((s) => /^https:\/\//.test(s))
        .map((s) => (
          <a className="text-link" href={s} key={s} target="_blank" rel="noreferrer">
            {new URL(s).hostname} <ArrowUpRight size={12} />
          </a>
        ))}
    </div>
  );
}
function Event({ id, close }: { id: string; close: () => void }) {
  const { data: x, error } = useQuery('/api/macro/events/' + id);
  return (
    <Modal title={x?.title || 'Release details'} kicker="INTELLIGENCE / EVENT" onClose={close}>
      <ErrorNote message={error} />
      {x && (
        <>
          <span className="pill">
            {x.currency} · {x.importance} impact
          </span>
          <p className="note-block muted">
            {x.release_at?.replace('T', ' ') || x.period} UTC · {x.country}
          </p>
          <div className="metric-grid">
            {['actual', 'consensus', 'previous', 'revision', 'surprise'].map((k) => (
              <div className="metric" key={k}>
                <small>{k}</small>
                <strong>{x[k] ?? '—'}</strong>
              </div>
            ))}
          </div>
          {Object.entries(x.analysis)
            .filter(
              ([k]) =>
                ![
                  'DXY',
                  'EUR/USD',
                  'GBP/USD',
                  'USD/JPY',
                  'XAU/USD',
                  'US indices',
                  'Treasury yields',
                ].includes(k),
            )
            .map(([k, v]) => (
              <div className="note-block" key={k}>
                <strong>{k}</strong>
                <p>{String(v)}</p>
              </div>
            ))}
          <details className="note-block">
            <summary>Cross-asset impact matrix</summary>
            <p className="muted">Conditional analyst interpretation, not confirmed market moves.</p>
            {[
              'DXY',
              'EUR/USD',
              'GBP/USD',
              'USD/JPY',
              'XAU/USD',
              'US indices',
              'Treasury yields',
            ].map((k) => (
              <div className="note-block" key={k}>
                <strong>{k}</strong>
                <p>{x.analysis[k] || 'No attributed assessment available.'}</p>
              </div>
            ))}
          </details>
          <Sources links={[x.source_url]} />
          <small className="table-sub">
            Published: {x.published_at || 'not supplied'} · Recorded: {x.observed_at}
          </small>
        </>
      )}
    </Modal>
  );
}
