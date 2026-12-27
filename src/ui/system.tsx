import { useLabels } from '../i18n/context';
import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { X, LoaderCircle, Inbox, AlertCircle } from 'lucide-react';
import { api } from '../api';
export type User = { id: string; name: string; role: string; csrf: string };
export type Language = 'en' | 'fr';
const C = createContext({
  lang: 'en' as Language,
  setLang: (_l: Language) => {},
  user: null as User | null,
  notify: (_s: string) => {},
});
export const Workspace = C.Provider;
export const useWorkspace = () => useContext(C);
export function useT() {
  const { lang } = useWorkspace();
  return (en: string, fr: string) => (lang === 'fr' ? fr : en);
}
export function navigate(id: string) {
  location.hash = '/' + id;
}
export function useRoute() {
  const read = () => location.hash.replace(/^#\/?/, '').split('?')[0] || 'dashboard';
  const [v, set] = useState(read);
  useEffect(() => {
    const f = () => set(read());
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  return v;
}
export function useQuery<T = any>(path: string, version = 0) {
  const [state, set] = useState<{ data: T | null; error: string; loading: boolean }>({
    data: null,
    error: '',
    loading: true,
  });
  useEffect(() => {
    let ok = true;
    set((s) => ({ ...s, loading: true, error: '' }));
    api<T>(path)
      .then((data) => {
        if (ok) set({ data, error: '', loading: false });
      })
      .catch((e) => {
        if (ok) set({ data: null, error: e.message, loading: false });
      });
    return () => {
      ok = false;
    };
  }, [path, version]);
  return state;
}
export function useStored<T>(key: string, initial: T) {
  const [v, set] = useState<T>(() => {
    try {
      return JSON.parse(localStorage.getItem('oph.' + key) || 'null') ?? initial;
    } catch {
      return initial;
    }
  });
  function update(n: T) {
    set(n);
    try {
      localStorage.setItem('oph.' + key, JSON.stringify(n));
    } catch {}
  }
  return [v, update] as const;
}
export function Modal({
  title,
  children,
  onClose,
  kicker,
}: {
  title: string;
  children: React.ReactNode;
  onClose: () => void;
  kicker?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    return () => d?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className="modal"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          const b = ref.current!.getBoundingClientRect();
          if (
            e.clientX < b.left ||
            e.clientX > b.right ||
            e.clientY < b.top ||
            e.clientY > b.bottom
          )
            onClose();
        }
      }}
    >
      <div className="modal-head">
        <div>
          {kicker && <div className="eyebrow">{kicker}</div>}
          <h2>{title}</h2>
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="Close">
          <X size={17} />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function Empty({ children }: { children: React.ReactNode }) {
  return (
    <div className="empty">
      <Inbox size={22} />
      <span>{children}</span>
    </div>
  );
}
export function Loading() {
  const l = useLabels();
  return (
    <div className="empty">
      <LoaderCircle size={19} className="spin" />
      {l('Loading workspace…')}
    </div>
  );
}
export function ErrorNote({ message }: { message: string }) {
  return message ? (
    <div role="alert" className="error">
      <AlertCircle size={16} />
      {message}
    </div>
  ) : null;
}
export function PageTitle({
  eyebrow,
  title,
  sub,
  action,
}: {
  eyebrow: string;
  title: string;
  sub: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        <div className="eyebrow">
          <i />
          {eyebrow}
        </div>
        <h1>{title}</h1>
        <p>{sub}</p>
      </div>
      {action && <div className="head-actions">{action}</div>}
    </div>
  );
}
export function CardHead({
  icon: Icon,
  title,
  children,
}: {
  icon: React.ComponentType<any>;
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="card-head">
      <div className="card-title">
        <Icon size={17} />
        <h2>{title}</h2>
      </div>
      {children}
    </div>
  );
}
export function Logo() {
  return (
    <div className="wordmark">
      <svg viewBox="0 0 44 39" width="39" height="37" fill="none" aria-hidden="true">
        <g stroke="currentColor" strokeWidth="2.15" strokeLinejoin="round">
          <path d="m2 8 13 6 7 13 7-13 13-6-8 15-12 11-12-11Z" />
          <path d="m4 10 13 9m23-9-13 9" />
          <path d="m22 4 4 7-4 8-4-8Z" />
        </g>
      </svg>
      <span>
        OPHANIM<b>HUB</b>
      </span>
    </div>
  );
}
export const formatNumber = (n: number, places = 2) =>
  new Intl.NumberFormat('en-US', {
    minimumFractionDigits: places,
    maximumFractionDigits: places,
  }).format(n);
export const labelRole = (s: string) => s[0].toUpperCase() + s.slice(1);
export function useAction() {
  const [busy, setBusy] = useState(false),
    [err, setErr] = useState('');
  async function act(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setErr('');
    try {
      await fn();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  }
  return { busy, err, act, setErr };
}
