import { LanguageContext } from './i18n/context';
import { useLabels } from './i18n/context';
import { createRoot } from 'react-dom/client';
import { useState, useEffect } from 'react';
import {
  PanelLeft,
  ChevronRight,
  Search,
  Bell,
  Menu,
  ArrowUpRight,
  Check,
  ChevronsUpDown,
  Clock3,
  LockKeyhole,
  LogIn,
  LayoutGrid,
} from 'lucide-react';
import { api, demo, setCSRF } from './api';
import {
  Logo,
  Workspace,
  Modal,
  PageTitle,
  Empty,
  ErrorNote,
  Loading,
  useRoute,
  useStored,
  useQuery,
  navigate,
  useT,
  useWorkspace,
  labelRole,
  type Language,
  type User,
} from './ui/system';
import { nav } from './ui/nav';
import { Dashboard } from './pages/Dashboard';
import './styles.css';
import { Community } from './pages/Community';
import { Resources } from './pages/Resources';
import { Macro } from './pages/Macro';
import { Eva } from './pages/Eva';
import { Leaderboard } from './pages/Leaderboard';
import { Admin } from './pages/Admin';
function App() {
  const l = useLabels();
  const [user, setUser] = useState<User | null>(null),
    [ready, setReady] = useState(false),
    [err, setErr] = useState('');
  const [lang, setLang] = useStored<Language>('language', 'en');
  const [toast, notify] = useState('');
  const route = useRoute();
  useEffect(() => {
    api<User>('/api/me')
      .then((u) => {
        setCSRF(u.csrf);
        setUser(u);
      })
      .catch((e) => setErr(e.message))
      .finally(() => setReady(true));
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  useEffect(() => {
    if (toast) {
      const id = setTimeout(() => notify(''), 3600);
      return () => clearTimeout(id);
    }
  }, [toast]);
  const local = ['journal', 'risk', 'playbook', 'prop'].includes(route);
  return (
    <LanguageContext.Provider value={lang}>
      <Workspace value={{ user, lang, setLang, notify }}>
        {!ready ? (
          <div className="splash">
            <Logo />
            <Loading />
          </div>
        ) : !user && !local ? (
          <div className="login">
            <div className="login-card">
              <Logo />
              <div className="eyebrow">
                <i /> PRIVATE RESEARCH WORKSPACE
              </div>
              <h1>Welcome to OPHANIM.</h1>
              <p>Community. Research. Intelligence. Performance.</p>
              <ErrorNote message={err} />
              <a className="btn primary full" href="/auth/discord">
                <LogIn size={16} />
                {l('Continue with Discord')}
              </a>
              <a className="text-link" href="/device.html#journal">
                <LockKeyhole size={14} />
                {l('Open your local journal')}
              </a>
            </div>
          </div>
        ) : (
          <Shell route={route} />
        )}{' '}
        {toast && (
          <div role="status" className="toast">
            <Check size={15} />
            {toast}
          </div>
        )}
      </Workspace>
    </LanguageContext.Provider>
  );
}
function Shell({ route }: { route: string }) {
  const { user, lang } = useWorkspace(),
    t = useT();
  const [mobile, setMobile] = useState(false),
    [search, setSearch] = useState(false),
    [query, setQuery] = useState(''),
    [bell, setBell] = useState(false);
  const [clock, setClock] = useState(new Date());
  const current = nav.find((n) => n.id === route);
  const items = nav.filter((n) => n.id !== 'admin' || user?.role === 'administrator');
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobile(false);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearch((s) => !s);
      }
    };
    window.addEventListener('keydown', f);
    const timer = setInterval(() => setClock(new Date()), 30000);
    return () => {
      window.removeEventListener('keydown', f);
      clearInterval(timer);
    };
  }, []);
  useEffect(() => {
    setMobile(false);
    setSearch(false);
    setBell(false);
    window.scrollTo(0, 0);
    document.title = `${current?.[lang] || 'Workspace'} · OPHANIM HUB`;
  }, [route, lang, current]);
  return (
    <div className="app">
      {mobile && (
        <button
          className="mobile-scrim"
          aria-label="Close navigation"
          onClick={() => setMobile(false)}
        />
      )}
      <aside className={'sidebar ' + (mobile ? 'open' : '')}>
        <a href="#/dashboard" className="brand">
          <Logo />
        </a>
        <div className="workspace-id">
          <span className="workspace-emblem">
            <LayoutGrid size={15} />
          </span>
          <span>
            <strong>{t('Member workspace', 'Espace membre')}</strong>
            <small>
              <i />
              {demo
                ? t('Demo environment', 'Environnement démo')
                : t('Private workspace', 'Espace privé')}
            </small>
          </span>
        </div>
        <nav aria-label="Workspace navigation">
          {['WORKSPACE', 'INTELLIGENCE', 'TRADING TOOLS', 'SYSTEM'].map((g, idx) => (
            <div className={'nav-group group' + idx} key={g}>
              <div className="group-label">
                {lang === 'en'
                  ? g
                  : ['ESPACE DE TRAVAIL', 'INTELLIGENCE', 'OUTILS DE TRADING', 'SYSTÈME'][idx]}
              </div>
              {items
                .filter((n) => n.group === g)
                .map((n) => (
                  <a
                    key={n.id}
                    className={'nav-item ' + (route === n.id ? 'active' : '')}
                    aria-current={route === n.id ? 'page' : undefined}
                    href={'#/' + n.id}
                  >
                    <n.icon size={16.5} />
                    <span>{n[lang]}</span>
                    {n.id === 'eva' && <em className="ai-badge">AI</em>}
                    {route === n.id && <i className="active-dot" />}
                  </a>
                ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-foot">
          <button className="profile" onClick={() => navigate('settings')}>
            <span className="avatar">
              {(user?.name || 'Local User')
                .split(' ')
                .slice(0, 2)
                .map((s) => s[0])
                .join('')}
            </span>
            <span>
              <strong>{user?.name || 'Local workspace'}</strong>
              <small>
                {user ? labelRole(user.role) : 'Offline'} <b>·</b> OPHANIM
              </small>
            </span>
            <ChevronsUpDown size={13} />
          </button>
        </div>
      </aside>
      <main className="main">
        <header className="topbar">
          <button
            className="mobile-toggle icon-flat"
            aria-label="Open navigation"
            onClick={() => setMobile(true)}
          >
            <Menu size={20} />
          </button>
          <div className="crumb">
            <PanelLeft size={15} />
            <i />
            <span>{t('Workspace', 'Espace de travail')}</span>
            <ChevronRight size={12} />
            <strong>{current?.[lang] || 'Not found'}</strong>
          </div>
          <div className="bar-actions">
            <button
              className="search-trigger"
              onClick={() => {
                setQuery('');
                setSearch(true);
              }}
            >
              <Search size={14} />
              <span>{t('Search workspace…', 'Rechercher…')}</span>
              <kbd>⌘ K</kbd>
            </button>
            <div className="top-clock">
              <Clock3 size={13} />
              {clock.toISOString().slice(11, 16)} UTC
            </div>
            <button
              className="bell icon-flat"
              aria-label="Notifications"
              onClick={() => setBell(true)}
            >
              <Bell size={17} />
            </button>
          </div>
        </header>
        <div className="page-content">
          {route === 'dashboard' ? (
            <Dashboard />
          ) : route === 'settings' ? (
            <Settings />
          ) : (
            <ModulePage route={route} />
          )}
        </div>
        <footer className="foot-line">
          <span>
            <span className="signal-dot" /> OPHANIM HUB <b>/</b>{' '}
            {demo ? 'DEMO WORKSPACE' : 'MEMBER WORKSPACE'}
          </span>
          <span>COMMUNITY. RESEARCH. INTELLIGENCE. PERFORMANCE.</span>
        </footer>
      </main>
      {search && (
        <Modal
          title={t('Search workspace', 'Rechercher')}
          kicker="COMMAND MENU"
          onClose={() => setSearch(false)}
        >
          <div className="search-field">
            <Search size={16} />
            <input
              autoFocus
              placeholder={t('Find a tool or workspace…', 'Rechercher un outil…')}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <div className="command-results">
            {items
              .filter((n) => n[lang].toLowerCase().includes(query.toLowerCase()))
              .map((n) => (
                <button
                  key={n.id}
                  onClick={() => {
                    navigate(n.id);
                    setSearch(false);
                  }}
                >
                  <n.icon size={16} />
                  {n[lang]}
                  <ArrowUpRight size={13} />
                </button>
              ))}
            {!items.some((n) => n[lang].toLowerCase().includes(query.toLowerCase())) && (
              <Empty>No matching tools.</Empty>
            )}
          </div>
        </Modal>
      )}
      {bell && <Notifications close={() => setBell(false)} />}
    </div>
  );
}
function Notifications({ close }: { close: () => void }) {
  const l = useLabels();
  const { data, error } = useQuery('/api/notifications');
  return (
    <Modal title={l('Notifications')} kicker="WORKSPACE INBOX" onClose={close}>
      <ErrorNote message={error} />
      {data?.length ? (
        data.map((x: any) => (
          <article className="note-block" key={x.id}>
            <strong>{x.title}</strong>
            <p>{x.body}</p>
          </article>
        ))
      ) : (
        <Empty>{l("You're all caught up.")}</Empty>
      )}
    </Modal>
  );
}
function Settings() {
  const l = useLabels();
  const { lang, setLang, user, notify } = useWorkspace(),
    t = useT();
  return (
    <>
      <PageTitle
        eyebrow="PREFERENCES"
        title={t('Workspace settings', 'Paramètres')}
        sub={t(
          'Manage your language, identity, and local preferences.',
          'Gérez votre langue, votre identité et vos préférences.',
        )}
      />
      <section className="panel settings-panel">
        <h2>{t('Member profile', 'Profil membre')}</h2>
        <p>
          {user?.name} <span className="pill">{user?.role}</span>
        </p>
        <p className="muted">
          {demo
            ? 'Illustrative member in an isolated development environment.'
            : 'Roles are verified by the OPHANIM Discord server.'}
        </p>
        <label className="field">
          {t('Interface language', 'Langue')}
          <select
            value={lang}
            onChange={(e) => {
              setLang(e.target.value as Language);
              notify(t('Language saved', 'Langue enregistrée'));
            }}
          >
            <option value="en">English</option>
            <option value="fr">Français</option>
          </select>
        </label>
        <hr />
        <h3>{l('Data privacy')}</h3>
        <p className="muted">
          Your trading journal, screenshots, risk tools, and backups stay on your device. No
          analytics or trade-data synchronization.
        </p>
        <a className="btn" href="/device.html#journal">
          <LockKeyhole size={14} />
          {l('Open local workspace')}
        </a>
        {!demo && user && (
          <button
            className="btn"
            onClick={async () => {
              try {
                await api('/auth/logout', {});
                location.reload();
              } catch (e) {
                notify(String(e));
              }
            }}
          >
            {l('Sign out')}
          </button>
        )}
      </section>
    </>
  );
}
function ModulePage({ route }: { route: string }) {
  if (route === 'community') return <Community />;
  if (route === 'resources') return <Resources />;
  if (route === 'macro') return <Macro />;
  if (route === 'eva') return <Eva />;
  if (route === 'leaderboard') return <Leaderboard />;
  if (['journal', 'risk', 'playbook', 'prop'].includes(route)) return <LocalPage route={route} />;
  if (route === 'admin') return <Admin />;
  return (
    <>
      <PageTitle
        eyebrow="WORKSPACE"
        title={nav.find((n) => n.id === route)?.en || 'Page not found'}
        sub="This route is not part of the workspace."
      />
      <a className="btn" href="#/dashboard">
        Return to dashboard
      </a>
    </>
  );
}
createRoot(document.getElementById('root')!).render(<App />);

function LocalPage({ route }: { route: string }) {
  const l = useLabels();
  const { lang } = useWorkspace(),
    t = useT();
  return (
    <>
      <PageTitle
        eyebrow={t('LOCAL TRADING TOOLS', 'OUTILS LOCAUX')}
        title={nav.find((n) => n.id === route)![lang]}
        sub={t(
          'A private workspace on your device. No cloud sync or remote analytics.',
          'Un espace privé sur votre appareil. Aucune synchronisation distante.',
        )}
        action={
          <a
            className="btn"
            href={'/device.html#' + route + '?lang=' + lang}
            target="_blank"
            rel="noreferrer"
          >
            <ArrowUpRight size={13} />
            {l('Open standalone')}
          </a>
        }
      />
      <iframe
        key={route}
        className="local-frame"
        src={'/device.html#' + route + '?lang=' + lang}
        title="Private device workspace"
        sandbox="allow-same-origin allow-scripts allow-downloads"
      />
    </>
  );
}
