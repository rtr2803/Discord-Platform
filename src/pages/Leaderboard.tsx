import { useLabels } from '../i18n/context';
import { useState, useEffect } from 'react';
import { Trophy, Flag, ArrowUpRight } from 'lucide-react';
import { api } from '../api';
import {
  PageTitle,
  CardHead,
  Empty,
  ErrorNote,
  Modal,
  useQuery,
  useAction,
  useT,
} from '../ui/system';
export function Leaderboard() {
  const l = useLabels();
  const t = useT(),
    [period, setPeriod] = useState('All time'),
    [mode, setMode] = useState('Individuals'),
    [v, tick] = useState(0),
    [id, setId] = useState('');
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') tick((x) => x + 1);
    }, 60000);
    return () => clearInterval(timer);
  }, []);
  const scores = useQuery(
      '/api/leaderboard?period=' + encodeURIComponent(period) + '&mode=' + mode,
      v,
    ),
    comps = useQuery('/api/competitions', v);
  return (
    <>
      <PageTitle
        eyebrow="COMMUNITY PERFORMANCE"
        title={t('Leaderboard', 'Classement')}
        sub={l('Verified challenge results. Community points only — never private trading PnL.')}
      />
      <div className="resource-grid section-gap">
        {comps.data?.map((c: any) => (
          <section className="panel resource-card" key={c.id}>
            <span className="panel-kicker">
              <Flag size={12} style={{ display: 'inline' }} />{' '}
              {c.published ? 'FINAL RANKINGS' : 'CHAMPIONSHIP'}
            </span>
            <h3>{c.title}</h3>
            <p className="muted">{c.description}</p>
            <small className="table-sub">
              {c.opens.slice(0, 10)} — {c.closes.slice(0, 10)} UTC · {c.challenges} challenges
            </small>
            <button className="btn" onClick={() => setId(c.id)}>
              {l('View championship')}
              <ArrowUpRight size={13} />
            </button>
          </section>
        ))}
      </div>
      <section className="panel">
        <CardHead icon={Trophy} title={l('Community standings')}>
          <span className="subtle-label">
            <i className="signal-dot" />
            60s refresh
          </span>
        </CardHead>
        <div className="tools-row padded" style={{ marginBottom: 0 }}>
          <div className="segments">
            {['Individuals', 'Clans'].map((x) => (
              <button key={x} className={x === mode ? 'sel' : ''} onClick={() => setMode(x)}>
                {l(x)}
              </button>
            ))}
          </div>
          <select
            aria-label="Ranking period"
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
          >
            {['Daily', 'Weekly', 'Monthly', 'All time'].map((x) => (
              <option key={x} value={x}>
                {l(x)}
              </option>
            ))}
          </select>
        </div>
        <ErrorNote message={scores.error || comps.error} />
        <div className="wide-scroll">
          <table className="data-table">
            <thead>
              <tr>
                {[
                  'Rank',
                  mode === 'Clans' ? 'Clan' : 'Member',
                  'Championships',
                  'Best streak',
                  'Verified points',
                ].map((x) => (
                  <th key={x}>{l(x)}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {scores.data?.map((x: any) => (
                <tr key={x.id}>
                  <td>
                    <span className="pill">#{x.rank}</span>
                  </td>
                  <td>
                    {x.name}
                    <small className="table-sub">{x.badge}</small>
                  </td>
                  <td>{x.seasons}</td>
                  <td>{x.streak} days</td>
                  <td className="points">{x.points}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!scores.data?.length && <Empty>{l('No published results for this period.')}</Empty>}
      </section>
      {id && <Competition id={id} close={() => setId('')} />}
    </>
  );
}
function Competition({ id, close }: { id: string; close: () => void }) {
  const l = useLabels();
  const [v, setV] = useState(0),
    { data: c, error } = useQuery('/api/competitions/' + id, v),
    { act, busy, err } = useAction();
  return (
    <Modal title={c?.title || 'Competition'} kicker="OPHANIM CHAMPIONSHIP" onClose={close}>
      <ErrorNote message={error || err} />
      {c?.questions.map((q: any) => {
        const start = Date.parse(c.opens) + (q.day - 1) * 86400000,
          open =
            Date.now() >= start &&
            Date.now() < Math.min(Date.parse(c.closes), start + 86400000) &&
            !c.published;
        return (
          <article key={q.id} className="note-block">
            <div className="panel-kicker">
              DAY 0{q.day} / {q.points} POINTS
            </div>
            <h3>{q.prompt}</h3>
            {q.answer ? (
              <>
                <p>Your submission: {q.answer}</p>
                <span className="pill">
                  {q.awarded === null ? 'Under review' : q.awarded + ' points awarded'}
                </span>
                {q.review_note && <p>{q.review_note}</p>}
                {q.awarded !== null && !q.dispute && (
                  <form
                    onSubmit={(ev) => {
                      ev.preventDefault();
                      const reason = new FormData(ev.currentTarget).get('reason');
                      act(async () => {
                        await api('/api/competitions/' + id + '/dispute', {
                          submissionId: q.submission_id,
                          reason,
                        });
                        setV(v + 1);
                      });
                    }}
                  >
                    <label className="field">
                      {l('Request score review')}
                      <input name="reason" required maxLength={400} />
                    </label>
                    <button disabled={busy} className="btn small">
                      {l('Submit dispute')}
                    </button>
                  </form>
                )}
              </>
            ) : open ? (
              <form
                onSubmit={(ev) => {
                  ev.preventDefault();
                  const answer = new FormData(ev.currentTarget).get('answer');
                  act(async () => {
                    await api('/api/competitions/' + id + '/submit', { questionId: q.id, answer });
                    setV(v + 1);
                  });
                }}
              >
                <label className="field">
                  {l('Your research answer')}
                  <textarea name="answer" required maxLength={1500} />
                </label>
                <button disabled={busy} className="btn primary">
                  {l('Submit answer')}
                </button>
              </form>
            ) : (
              <p>
                {Date.now() < start
                  ? 'Opens ' + new Date(start).toISOString().slice(0, 16) + ' UTC'
                  : 'Submissions closed'}
              </p>
            )}
          </article>
        );
      })}
    </Modal>
  );
}
