import { useEffect, useState } from 'react';
import { AlertCircle, Check } from 'lucide-react';
import { type Store, type Entry, DeviceVault } from './vault';
export function useTask() {
  const [busy, setBusy] = useState(false),
    [message, msg] = useState(''),
    [error, err] = useState('');
  async function task(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    err('');
    msg('');
    try {
      await fn();
    } catch (e) {
      err(e instanceof Error ? e.message : 'Local operation failed.');
    } finally {
      setBusy(false);
    }
  }
  return {
    task,
    busy,
    msg,
    status: (
      <>
        {error && (
          <div className="error" role="alert">
            <AlertCircle size={15} />
            {error}
          </div>
        )}
        {message && (
          <p role="status" className="local-success">
            <Check size={14} />
            {message}
          </p>
        )}
      </>
    ),
  };
}
export function useEntries(v: DeviceVault, s: Store, rev: number) {
  const [data, setData] = useState<Entry[]>([]),
    [error, setErr] = useState('');
  useEffect(() => {
    let active = true;
    v.entries(s)
      .then((a) => {
        if (active) setData(a);
      })
      .catch(() => {
        if (active) setErr('This collection could not be decrypted. Restore a verified backup.');
      });
    return () => {
      active = false;
    };
  }, [v, s, rev]);
  return { data, error };
}
export function saveFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob),
    link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}
export type PrivateProps = { vault: DeviceVault; rev: number; refresh: () => void };
export const number = (n: number | null | undefined, d = 2) =>
  n == null || !Number.isFinite(n)
    ? '—'
    : n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
