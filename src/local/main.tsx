import { LanguageContext } from '../i18n/context';
import { useLabels } from '../i18n/context';
import { createRoot } from 'react-dom/client';
import { useState, useEffect, useRef } from 'react';
import {
  ShieldCheck,
  LockKeyhole,
  HardDrive,
  Download,
  KeyRound,
  Database,
  CloudOff,
  ArrowUpRight,
  Plus,
} from 'lucide-react';
import { DeviceVault, hasVault, to64, type Store } from './vault';
import { useTask, useEntries, saveFile, type PrivateProps } from './ui';
import '../styles.css';
import { ImportPanel, Analytics } from './Journal';
import { RiskLocal, Playbook, PropTracker } from './Tools';
const area = () => location.hash.replace(/^#\/?/, '').split('?')[0] || 'journal';
const french = () => location.hash.includes('lang=fr');
function DeviceApp() {
  const l = useLabels();
  const [v, setV] = useState<DeviceVault | null>(null),
    [exists, setExists] = useState<boolean | null>(null),
    [fatal, setFatal] = useState(''),
    [route, setRoute] = useState(area);
  const instance = useRef<DeviceVault | null>(null);
  const lock = () => {
    instance.current?.lock();
    instance.current = null;
    setV(null);
  };
  useEffect(() => {
    document.documentElement.lang = french() ? 'fr' : 'en';
    hasVault()
      .then(setExists)
      .catch(() =>
        setFatal('IndexedDB is unavailable. Use a secure browser context and allow local storage.'),
      );
    const hash = () => setRoute(area());
    window.addEventListener('hashchange', hash);
    if ('serviceWorker' in navigator)
      navigator.serviceWorker
        .register('/device-sw.js')
        .catch(() => setFatal('Offline caching is unavailable in this browser.'));
    return () => {
      window.removeEventListener('hashchange', hash);
      instance.current?.lock();
    };
  }, []);
  useEffect(() => {
    if (!v) return;
    let deadline = Date.now() + 600000;
    const active = () => {
      if (Date.now() > deadline) lock();
      else deadline = Date.now() + 600000;
    };
    const timer = setInterval(() => {
      if (Date.now() > deadline) lock();
    }, 1000);
    window.addEventListener('pointerdown', active);
    window.addEventListener('keydown', active);
    const hide = () => {
      if (document.hidden) lock();
    };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', lock);
    return () => {
      clearInterval(timer);
      window.removeEventListener('pointerdown', active);
      window.removeEventListener('keydown', active);
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', lock);
    };
  }, [v]);
  function unlocked(val: DeviceVault) {
    instance.current = val;
    setV(val);
    setExists(true);
  }
  const [rev, setRev] = useState(0);
  const localProps = v ? { vault: v, rev, refresh: () => setRev((x) => x + 1) } : null;
  return (
    <div className={'device-page ' + (window.top === window.self ? 'standalone' : '')}>
      <div className="device-top">
        <span className="local-label">
          <ShieldCheck size={13} />
          {french() ? 'ESPACE LOCAL CHIFFRÉ' : 'PRIVATE DEVICE WORKSPACE'}
        </span>
        {v && (
          <button className="btn small" onClick={lock}>
            <LockKeyhole size={12} />
            {l('Lock now')}
          </button>
        )}
      </div>
      {fatal && <div className="error">{fatal}</div>}
      {route === 'risk' ? (
        <RiskLocal />
      ) : !v ? (
        <Gate exists={exists} onUnlock={unlocked} />
      ) : (
        localProps && <Unlocked route={route} {...localProps} />
      )}
    </div>
  );
}
function Gate({
  exists,
  onUnlock,
}: {
  exists: boolean | null;
  onUnlock: (v: DeviceVault) => void;
}) {
  const l = useLabels();
  const [restore, setRestore] = useState(false),
    { task, busy, status } = useTask();
  // Do not mount a password form until the asynchronous storage check resolves.
  // Otherwise its initialization key can change while the user is typing.
  if (exists === null)
    return (
      <div className="empty" role="status">
        Checking private device storage…
      </div>
    );
  return (
    <div className="two-cols">
      <section className="panel padded">
        <span className="resource-emblem">
          <KeyRound size={20} />
        </span>
        <h2 className="vault-title">
          {restore
            ? 'Restore encrypted backup'
            : exists
              ? french()
                ? 'Déverrouiller le journal'
                : 'Unlock your journal'
              : french()
                ? 'Créer votre journal privé'
                : 'Create your private journal'}
        </h2>
        <p className="muted">
          {l(
            restore
              ? 'Restore replaces the device vault only after the full archive verifies. No file is uploaded.'
              : exists
                ? 'Your encryption key is derived in memory and discarded when locked.'
                : 'Create a passphrase to encrypt your trades, screenshots, and personal research on this device.',
          )}
        </p>
        <form
          key={String(restore) + String(exists)}
          onSubmit={(e) => {
            e.preventDefault();
            const form = e.currentTarget,
              f = new FormData(form),
              pass = String(f.get('pass'));
            task(async () => {
              let vault;
              if (restore) {
                const file = f.get('backup') as File;
                if (!file || file.size > 80 * 1024 * 1024)
                  throw Error('Select an encrypted backup under 80 MiB.');
                vault = await DeviceVault.restore(await file.text(), pass);
              } else if (exists) {
                vault = await DeviceVault.unlock(pass);
              } else {
                if (pass !== f.get('confirm')) throw Error('The passphrases do not match.');
                vault = await DeviceVault.create(pass);
              }
              form.reset();
              onUnlock(vault);
            });
          }}
        >
          {restore && (
            <label className="field">
              {l('Encrypted backup file')}
              <input
                name="backup"
                type="file"
                required
                accept=".ophanim,application/octet-stream"
              />
            </label>
          )}
          <label className="field">
            {french() ? 'Phrase secrète' : 'Passphrase'}
            <input
              name="pass"
              autoComplete={exists ? 'current-password' : 'new-password'}
              type="password"
              minLength={12}
              maxLength={512}
              required
              placeholder={l('At least 12 characters')}
            />
          </label>
          {!restore && !exists && (
            <label className="field">
              {l('Confirm passphrase')}
              <input
                name="confirm"
                type="password"
                autoComplete="new-password"
                minLength={12}
                required
              />
            </label>
          )}
          {restore && exists && (
            <label className="choice-row">
              <span>{l('Replace the existing local vault')}</span>
              <input type="checkbox" required />
            </label>
          )}
          {status}
          <button disabled={busy || exists === null} className="btn primary full">
            <LockKeyhole size={14} />
            {l(
              busy
                ? 'Verifying encryption…'
                : restore
                  ? 'Verify and restore'
                  : exists
                    ? 'Unlock journal'
                    : 'Create encrypted journal',
            )}
          </button>
        </form>
        <button className="text-link section-top" onClick={() => setRestore(!restore)}>
          {l(restore ? 'Back to journal' : 'Restore an encrypted backup')}
          <ArrowUpRight size={12} />
        </button>
      </section>
      <section className="panel padded privacy-info">
        <div className="panel-kicker">DATA BOUNDARY / LOCAL</div>
        <h2 className="vault-title">{l('Private by design.')}</h2>
        {[
          [
            HardDrive,
            'On-device storage',
            'Your broker records never enter the community database.',
          ],
          [
            CloudOff,
            'Works offline',
            'Open this device workspace once online to prepare its offline shell.',
          ],
          [
            Download,
            'Backups are essential',
            'Deleting browser data or losing your device can erase your journal. No one can recover a lost passphrase.',
          ],
        ].map(([I, a, b]) => {
          const Icon = I as typeof HardDrive;
          return (
            <div className="privacy-row" key={String(a)}>
              <Icon size={17} />
              <span>
                <strong>{l(String(a))}</strong>
                <small>{l(String(b))}</small>
              </span>
            </div>
          );
        })}
      </section>
    </div>
  );
}
function Unlocked(props: PrivateProps & { route: string }) {
  const l = useLabels();
  const { route, vault, rev } = props,
    [tab, setTab] = useState('Overview'),
    [quota, setQuota] = useState(''),
    { task, busy, msg, status } = useTask();
  useEffect(() => {
    navigator.storage
      ?.estimate?.()
      .then((q) =>
        setQuota(
          `${((q.usage || 0) / 1048576).toFixed(1)} MiB used · ${((q.quota || 0) / 1048576).toFixed(0)} MiB available quota`,
        ),
      )
      .catch(() => setQuota('Storage estimate unavailable'));
  }, [rev]);
  if (route === 'playbook') return <Playbook {...props} />;
  if (route === 'prop') return <PropTracker {...props} />;
  return (
    <>
      <div className="tools-row">
        <button
          className="btn primary"
          disabled={busy}
          onClick={() =>
            task(async () => {
              const data = await vault.backup();
              if (data.length > 80 * 1024 * 1024)
                throw Error('Archive exceeds the single-file size limit.');
              saveFile(
                new Blob([data], { type: 'application/octet-stream' }),
                'ophanim-' + new Date().toISOString().slice(0, 10) + '.ophanim',
              );
              msg('Encrypted backup exported. Store it safely.');
            })
          }
        >
          <Download size={14} />
          {l('Encrypted backup')}
        </button>
        <button
          className="btn"
          onClick={() =>
            task(async () => {
              msg(
                (await navigator.storage?.persist?.())
                  ? 'Persistent storage granted.'
                  : 'Persistent storage was not granted. Keep a file backup.',
              );
            })
          }
        >
          <Database size={13} />
          {l('Request persistence')}
        </button>
        <span className="subtle-label">{quota}</span>
      </div>
      {status}
      <div className="tab-bar">
        {['Overview', 'Import & sync', 'Notes & reviews', 'Screenshots', 'Raw records'].map((x) => (
          <button
            key={x}
            className={'tab-btn ' + (tab === x ? 'active' : '')}
            onClick={() => setTab(x)}
          >
            {l(x)}
          </button>
        ))}
      </div>
      {tab === 'Notes & reviews' ? (
        <Notes {...props} />
      ) : tab === 'Screenshots' ? (
        <Gallery {...props} />
      ) : tab === 'Raw records' ? (
        <Records {...props} />
      ) : tab === 'Import & sync' ? (
        <ImportPanel {...props} />
      ) : (
        <Analytics {...props} />
      )}
    </>
  );
}
function Notes({ vault, rev, refresh }: PrivateProps) {
  const l = useLabels();
  const [store, setStore] = useState<Store>('Notes');
  const { data, error } = useEntries(vault, store, rev),
    strategies = useEntries(vault, 'Strategies', rev),
    groups = useEntries(vault, 'TradeGroups', rev),
    { task, busy, status } = useTask();
  return (
    <section className="panel padded">
      <div className="panel-kicker">PERSONAL RESEARCH</div>
      <h2 className="section-lead">{l('Notes and reviews')}</h2>
      <select
        aria-label="Review collection"
        value={store}
        onChange={(e) => setStore(e.target.value as Store)}
      >
        {['Notes', 'DailyReviews', 'SessionReviews'].map((s) => (
          <option key={s}>{s}</option>
        ))}
      </select>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget,
            f = Object.fromEntries(new FormData(form));
          task(async () => {
            const key = crypto.randomUUID(),
              tags = String(f.tags)
                .split(',')
                .map((s) => s.trim())
                .filter(Boolean);
            await vault.write([
              { store, key, value: { ...f, tags, created_at: new Date().toISOString() } },
              ...tags.map((tag) => ({ store: 'Tags' as Store, key: tag, value: { name: tag } })),
            ]);
            form.reset();
            refresh();
          });
        }}
      >
        <label className="field">
          {l('Private note')}
          <textarea name="body" required maxLength={8000} />
        </label>
        <div className="form-grid">
          <label className="field">
            {l('Derived position (optional)')}
            <select name="tradeRef">
              <option value="">{l('Not linked')}</option>
              {groups.data.map((g) => (
                <option key={g.key} value={g.key}>
                  {g.value.symbol} / {g.value.id} · {g.value.account}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            {l('Private strategy')}
            <select name="strategyId">
              <option value="">{l('Not assigned')}</option>
              {strategies.data.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.value.Name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            {l('Tags (comma separated)')}
            <input name="tags" />
          </label>
        </div>
        <button className="btn primary" disabled={busy}>
          <Plus size={14} />
          {l('Save locally')}
        </button>
      </form>
      {status}
      {error && <div className="error">{error}</div>}
      {data
        .sort((a, b) => b.value.created_at.localeCompare(a.value.created_at))
        .map((a) => (
          <article className="note-block" key={a.key}>
            <small className="panel-kicker">{a.value.created_at.slice(0, 10)}</small>
            <p>{a.value.body}</p>
            <small>{a.value.tags?.join(' · ')}</small>
          </article>
        ))}
    </section>
  );
}
function Gallery({ vault, rev, refresh }: PrivateProps) {
  const l = useLabels();
  const { data, error } = useEntries(vault, 'Screenshots', rev),
    { task, busy, status } = useTask();
  const [removing, setRemoving] = useState('');
  return (
    <section className="panel padded">
      <h2 className="section-lead">{l('Encrypted screenshot gallery')}</h2>
      <p className="muted">
        {l(
          'Select an image on this device. Screenshots are encrypted before being saved and are never uploaded.',
        )}
      </p>
      <label className="field">
        {l('Add screenshot (PNG, JPEG or WebP, ≤ 4 MiB)')}
        <input
          aria-label="Add screenshot"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f)
              task(async () => {
                if (
                  !['image/png', 'image/jpeg', 'image/webp'].includes(f.type) ||
                  f.size > 4 * 1048576
                )
                  throw Error('Choose a supported image under 4 MiB.');
                await vault.save('Screenshots', crypto.randomUUID(), {
                  name: f.name,
                  mime: f.type,
                  data: to64(new Uint8Array(await f.arrayBuffer())),
                  created_at: new Date().toISOString(),
                });
                refresh();
              });
          }}
        />
      </label>
      {status}
      {error && <div className="error">{error}</div>}
      <div className="gallery">
        {data.map((a) => (
          <figure key={a.key}>
            <img alt={a.value.name} src={`data:${a.value.mime};base64,${a.value.data}`} />
            <figcaption>{a.value.name}</figcaption>
            {removing === a.key ? (
              <div className="panel-tools">
                <button
                  className="btn small danger"
                  disabled={busy}
                  onClick={() =>
                    task(async () => {
                      await vault.write([], [], [{ store: 'Screenshots', key: a.key }]);
                      setRemoving('');
                      refresh();
                    })
                  }
                >
                  Confirm removal
                </button>
                <button className="btn small" onClick={() => setRemoving('')}>
                  Keep
                </button>
              </div>
            ) : (
              <button className="text-link" onClick={() => setRemoving(a.key)}>
                Remove screenshot
              </button>
            )}
          </figure>
        ))}
      </div>
    </section>
  );
}
function Records({ vault, rev }: PrivateProps) {
  const l = useLabels();
  const [s, set] = useState<Store>('Deals'),
    { data, error } = useEntries(vault, s, rev);
  return (
    <section className="panel padded">
      <h2 className="section-lead">{l('Original source records')}</h2>
      <div className="tools-row">
        <select aria-label="Record type" value={s} onChange={(e) => set(e.target.value as Store)}>
          {['Accounts', 'Orders', 'Deals', 'Positions', 'TradeGroups', 'SyncState'].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </select>
        <span className="muted">{data.length} records · first 100 shown</span>
      </div>
      {error && <div className="error">{error}</div>}
      {data.slice(0, 100).map((x) => (
        <details className="note-block" key={x.key}>
          <summary>{x.key}</summary>
          <pre className="private-code">{JSON.stringify(x.value, null, 2)}</pre>
        </details>
      ))}
    </section>
  );
}

createRoot(document.getElementById('root')!).render(
  <LanguageContext.Provider value={french() ? 'fr' : 'en'}>
    <DeviceApp />
  </LanguageContext.Provider>,
);
