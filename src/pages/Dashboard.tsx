import { useLabels } from '../i18n/context';
import { useState } from 'react';
import {
  SlidersHorizontal,
  CalendarDays,
  ArrowUpRight,
  Orbit,
  Radio,
  BookOpen,
  Check,
  FileText,
  Trophy,
  ChevronRight,
  Megaphone,
  Sparkles,
} from 'lucide-react';
import {
  CardHead,
  Empty,
  ErrorNote,
  Loading,
  Modal,
  PageTitle,
  navigate,
  useQuery,
  useStored,
  useT,
} from '../ui/system';
import { Markets } from '../ui/Market';
export function Hero({ credits = 0 }: { credits?: number }) {
  const t = useT();
  return (
    <section className="brief-hero">
      <div className="hero-art" />
      <div className="hero-copy">
        <div className="hero-tag">
          <Orbit size={14} />
          <span>EVA INTELLIGENCE</span>
          <i /> {t('DAILY FORECAST', 'PRÉVISION DU JOUR')}
        </div>
        <h2>{t('Your daily market briefing', 'Votre briefing de marché')}</h2>
        <p>
          {t(
            'Macro drivers, cross-asset scenarios, and the catalysts that matter.',
            'Facteurs macro, scénarios multi-actifs et catalyseurs à suivre.',
          )}
        </p>
        <div className="hero-actions">
          <button className="btn primary" onClick={() => navigate('eva')}>
            <Sparkles size={14} />
            {t('Open daily forecast', 'Ouvrir la prévision')}
            <ArrowUpRight size={14} />
          </button>
          <span className="hero-credits">
            <i />
            {credits} {t('credits available', 'crédits disponibles')}
          </span>
        </div>
      </div>
      <div className="hero-coord">
        <span>FIG. 01</span> / ORBITAL INTELLIGENCE
      </div>
    </section>
  );
}
const blocks = [
  'EVA briefing',
  'Market overview',
  'Watchlist',
  'Economic calendar',
  'Community pulse',
  'Workspace shortcuts',
];
export function Dashboard() {
  const l = useLabels();
  const t = useT();
  const { data, loading, error } = useQuery('/api/dashboard');
  const [custom, setCustom] = useState(false);
  const [hidden, setHidden] = useStored<string[]>('hidden', []);
  const on = (i: number) => !hidden.includes(blocks[i]);
  const when = new Date();
  return (
    <>
      <PageTitle
        eyebrow={t('COMMAND CENTER', 'CENTRE DE COMMANDE')}
        title={t('Workspace overview', 'Vue d’ensemble')}
        sub={t(
          'Your community, research, and performance at a glance.',
          'Votre communauté, vos recherches et vos performances en un coup d’œil.',
        )}
        action={
          <>
            <span className="date-label">
              <CalendarDays size={14} />
              {when.toLocaleDateString(t('en-GB', 'fr-FR'), {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
                timeZone: 'UTC',
              })}
            </span>
            <button className="btn quiet" onClick={() => setCustom(true)}>
              <SlidersHorizontal size={14} />
              {t('Customize', 'Personnaliser')}
            </button>
          </>
        }
      />
      <ErrorNote message={error} />
      {loading && !data ? (
        <Loading />
      ) : (
        <div className="dashboard-stack">
          {on(0) && <Hero credits={data?.credits ?? 0} />}
          <Markets quotes={data?.quotes || []} showChart={on(1)} showWatch={on(2)} />
          {(on(3) || on(4)) && (
            <div className={'lower-grid ' + (!on(3) || !on(4) ? 'single' : '')}>
              {on(3) && (
                <section className="panel">
                  <CardHead
                    icon={CalendarDays}
                    title={t('Economic calendar', 'Calendrier économique')}
                  >
                    <button className="text-link" onClick={() => navigate('macro')}>
                      {t('View calendar', 'Calendrier')}
                      <ArrowUpRight size={13} />
                    </button>
                  </CardHead>
                  <div className="mini-section-label">
                    <span className="day-dot" />
                    {t('UPCOMING RELEASES', 'PROCHAINES PUBLICATIONS')}
                    <span>UTC</span>
                  </div>
                  {data?.events?.slice(0, 3).map((x: any) => (
                    <button
                      key={x.id}
                      className="event-row"
                      onClick={() => navigate('macro?event=' + x.id)}
                    >
                      <span className="event-hour">{x.release_at.slice(11, 16)}</span>
                      <span
                        className={
                          'flag-icon ' +
                          (x.currency === 'EUR' ? 'eu' : x.currency === 'GBP' ? 'gb' : 'us')
                        }
                      >
                        {x.currency === 'EUR' ? '✦' : x.currency === 'GBP' ? '✚' : ''}
                      </span>
                      <span className="event-info">
                        <strong>{x.title}</strong>
                        <small>
                          {x.currency} <b>·</b>{' '}
                          {new Date(x.release_at).toLocaleDateString(t('en-GB', 'fr-FR'), {
                            day: 'numeric',
                            month: 'short',
                            timeZone: 'UTC',
                          })}
                        </small>
                      </span>
                      <span className={'impact ' + x.importance.toLowerCase()}>
                        <i />
                        <i />
                        <i />
                        {x.importance}
                      </span>
                    </button>
                  ))}
                  {!data?.events?.length && <Empty>No upcoming releases.</Empty>}
                </section>
              )}
              {on(4) && (
                <section className="panel">
                  <CardHead icon={Radio} title={t('Community pulse', 'Activité communautaire')}>
                    <button className="text-link" onClick={() => navigate('community')}>
                      {t('View feed', 'Voir le fil')}
                      <ArrowUpRight size={13} />
                    </button>
                  </CardHead>
                  {data?.posts?.slice(0, 3).map((p: any, i: number) => (
                    <button
                      key={p.id}
                      className="pulse-row"
                      onClick={() => navigate('community?post=' + p.id)}
                    >
                      <span className={'pulse-icon tone' + i}>
                        {i === 0 ? (
                          <Megaphone size={16} />
                        ) : i === 1 ? (
                          <BookOpen size={16} />
                        ) : (
                          <Trophy size={16} />
                        )}
                      </span>
                      <span>
                        <small className={'overline tone-text' + i}>{p.category}</small>
                        <strong>{p.title}</strong>
                        <small>{p.name}</small>
                      </span>
                      <ChevronRight size={13} />
                    </button>
                  ))}
                  {!data?.posts?.length && <Empty>No community updates yet.</Empty>}
                </section>
              )}
            </div>
          )}
          {on(5) && (
            <div className="quick-grid">
              {[
                [BookOpen, 'Trading journal', 'Encrypted on this device', 'journal'],
                [
                  Trophy,
                  'Your ranking',
                  data?.rank
                    ? '#' + data.rank + ' in this season'
                    : data?.competition?.title || 'View competition standings',
                  'leaderboard',
                ],
                [
                  FileText,
                  'Resource vault',
                  data?.resource?.title || 'Explore educational research',
                  'resources',
                ],
              ].map(([I, a, b, c]) => {
                const Icon = I as typeof BookOpen;
                return (
                  <button
                    className="quick-tile"
                    key={String(c)}
                    onClick={() => navigate(String(c))}
                  >
                    <Icon size={18} />
                    <span>
                      <strong>{String(a)}</strong>
                      <small>{String(b)}</small>
                    </span>
                    <ArrowUpRight size={13} />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
      {custom && (
        <Modal
          title={t('Customize dashboard', 'Personnaliser le tableau')}
          kicker="WORKSPACE PREFERENCES"
          onClose={() => setCustom(false)}
        >
          <p className="muted">
            {t(
              'Choose your dashboard panels. Preferences are saved on this device.',
              'Choisissez les panneaux affichés sur cet appareil.',
            )}
          </p>
          {blocks.map((b, i) => (
            <label className="choice-row" key={b}>
              <span>{b}</span>
              <input
                type="checkbox"
                checked={on(i)}
                onChange={() => setHidden(on(i) ? [...hidden, b] : hidden.filter((x) => x !== b))}
              />
            </label>
          ))}
          <div className="modal-actions">
            <button className="btn" onClick={() => setHidden([])}>
              {l('Reset layout')}
            </button>
            <button className="btn primary" onClick={() => setCustom(false)}>
              <Check size={14} />
              {l('Done')}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
