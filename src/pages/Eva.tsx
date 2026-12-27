import { useLabels } from '../i18n/context';
import { useState } from 'react';
import { Orbit, Sparkles, BookOpenText, ArrowRight } from 'lucide-react';
import { api, demo } from '../api';
import { ErrorNote, PageTitle, useAction, useQuery, useT } from '../ui/system';
import { Sources } from './Macro';
export function Eva() {
  const l = useLabels();
  const t = useT(),
    [market, setMarket] = useState('Multi-asset'),
    [v, setV] = useState(0),
    [brief, setBrief] = useState<any>(null);
  const { data, error } = useQuery('/api/eva/quota', v),
    { act, busy, err } = useAction();
  return (
    <>
      <PageTitle
        eyebrow="EVA / RESEARCH ENGINE"
        title={t('Daily forecast', 'Prévision quotidienne')}
        sub={t(
          'A bounded, source-led cross-asset research workflow. No unrestricted chat.',
          'Un processus de recherche multi-actifs encadré et sourcé.',
        )}
      />
      <section className="brief-hero eva-banner section-gap">
        <div className="hero-art" />
        <div className="hero-copy">
          <div className="hero-tag">
            <Orbit size={15} /> EVA INTELLIGENCE
          </div>
          <h2>{l('One desk. Multiple scenarios.')}</h2>
          <p>
            {l(
              'Review the evidence, consider the alternatives, and understand what would invalidate the outlook.',
            )}
          </p>
        </div>
      </section>
      <div className="two-cols section-gap">
        <section className="panel padded">
          <div className="panel-kicker">{l('Forecast configuration')}</div>
          <label className="field">
            {l('Market group')}
            <select value={market} onChange={(e) => setMarket(e.target.value)}>
              {(data?.markets || ['Multi-asset']).map((x: string) => (
                <option key={x} value={x}>
                  {l(x)}
                </option>
              ))}
            </select>
          </label>
          <p className="muted">
            {data?.remaining ?? '—'} / {data?.total ?? 3} daily credits · Resets 00:00 UTC
          </p>
          <button
            className="btn primary full"
            disabled={busy || !data}
            onClick={() =>
              act(async () => {
                const res = await api('/api/eva/daily-forecast', { market });
                setBrief(res.brief);
                setV(v + 1);
              })
            }
          >
            <Sparkles size={14} />
            {l(busy ? 'Preparing research…' : 'Open daily forecast')}
          </button>
          <ErrorNote message={error || err} />
        </section>
        <section className="panel padded">
          <div className="panel-kicker">{l('Research archive')}</div>
          <h3 className="section-lead">{l('Previously opened briefs')}</h3>
          {data?.archive?.length ? (
            data.archive.map((x: any, i: number) => (
              <button
                key={i}
                className="list-button"
                onClick={() => setBrief(JSON.parse(x.payload))}
              >
                <BookOpenText size={15} />
                {x.market}
                <small>{x.created_at.slice(0, 10)}</small>
                <ArrowRight size={14} />
              </button>
            ))
          ) : (
            <p className="muted">
              {l(
                'Your successful forecasts will be available here. Reopening a briefing does not use another credit.',
              )}
            </p>
          )}
        </section>
      </div>
      {demo && (
        <p className="fixture-note">
          {l(
            'Demo workspace · Forecasts are prewritten illustrative scenarios, not current market research. No model calls.',
          )}
        </p>
      )}
      {brief && (
        <section className="panel padded">
          <div className="panel-kicker">EVA INTELLIGENCE / {brief.market}</div>
          <h2 className="section-lead">{l('Daily research briefing')}</h2>
          <small className="table-sub">
            Observation: {brief.as_of} · Updated {brief.updated}
          </small>
          <div className="note-block">
            <strong>{l('Confirmed inputs')}</strong>
            {brief.facts.map((s: string) => (
              <p key={s}>{s}</p>
            ))}
          </div>
          <div className="note-block">
            <strong>{l('Session events')}</strong>
            {brief.events.length ? (
              brief.events.map((s: string) => <p key={s}>{s}</p>)
            ) : (
              <p>{l('No verified events in the snapshot.')}</p>
            )}
          </div>
          {Object.entries(brief.analysis).map(([name, s]) => (
            <article key={name} className="note-block">
              <span className="panel-kicker">{l(name.replace('_', ' '))}</span>
              <p>{String(s)}</p>
            </article>
          ))}
          <Sources links={brief.sources} />
          <p className="muted">
            {l('Scenarios are conditional research, not guaranteed outcomes.')}
          </p>
        </section>
      )}
    </>
  );
}
