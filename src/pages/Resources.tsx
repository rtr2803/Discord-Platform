import { useLabels } from '../i18n/context';
import { useEffect, useState } from 'react';
import { FileText, BookOpen, ArrowUpRight, Search, Download, FileCheck2 } from 'lucide-react';
import { api, privateContent } from '../api';
import {
  Empty,
  ErrorNote,
  Loading,
  Modal,
  PageTitle,
  useAction,
  useQuery,
  useT,
  useWorkspace,
} from '../ui/system';
export function Resources() {
  const l = useLabels();
  const t = useT();
  const [query, setQ] = useState(''),
    [cat, setCat] = useState('All'),
    [item, setItem] = useState(''),
    [v, refresh] = useState(0);
  const { data, error, loading } = useQuery('/api/resources', v);
  const filtered = (data || []).filter(
    (x: any) =>
      (cat === 'All' || x.category === cat) &&
      (x.title + ' ' + x.description).toLowerCase().includes(query.toLowerCase()),
  );
  return (
    <>
      <PageTitle
        eyebrow="KNOWLEDGE LIBRARY"
        title={t('Resource vault', 'Bibliothèque privée')}
        sub={t(
          'Permissioned research, educational modules, and desk references.',
          'Recherches, modules et documents réservés aux membres.',
        )}
      />
      <div className="tools-row">
        <div className="search-field">
          <Search size={14} />
          <input
            placeholder={l('Search resources…')}
            aria-label="Search resources"
            value={query}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <select aria-label="Resource category" value={cat} onChange={(e) => setCat(e.target.value)}>
          {['All', ...new Set<string>((data || []).map((x: any) => x.category))].map((x) => (
            <option key={x} value={x}>
              {l(x)}
            </option>
          ))}
        </select>
      </div>
      <ErrorNote message={error} />
      <div className="resource-grid">
        {filtered.map((x: any) => (
          <article key={x.id} className="panel resource-card">
            <span className="resource-emblem">
              {x.kind === 'Course' ? <BookOpen size={20} /> : <FileText size={20} />}
            </span>
            <span className="panel-kicker">
              {x.category} / {x.kind}
            </span>
            <h3>{x.title}</h3>
            <p className="muted">{x.description}</p>
            <button className="btn" onClick={() => setItem(x.id)}>
              {l('Open resource')}
              <ArrowUpRight size={13} />
            </button>
          </article>
        ))}
      </div>
      {!filtered.length &&
        (loading ? <Loading /> : <Empty>{l('No resources match your access and filters.')}</Empty>)}
      {item && (
        <Reader
          id={item}
          close={() => {
            setItem('');
            refresh(v + 1);
          }}
        />
      )}
    </>
  );
}
function Reader({ id, close }: { id: string; close: () => void }) {
  const l = useLabels();
  const { user } = useWorkspace(),
    [v, setV] = useState(0),
    [content, setContent] = useState(''),
    [url, setUrl] = useState(''),
    [mime, setMime] = useState(''),
    [loadErr, setErr] = useState('');
  const { data, error } = useQuery('/api/resources/' + id, v),
    { act, busy, err } = useAction();
  useEffect(() => {
    let ok = true,
      blobURL = '';
    (async () => {
      const issued = await api('/api/resources/' + id + '/access', { mode: 'view' }),
        blob = await privateContent(issued.url);
      if (!ok) return;
      setMime(blob.type);
      if (blob.type.startsWith('text/plain')) {
        const s = await blob.text();
        if (ok) setContent(s);
      } else {
        blobURL = URL.createObjectURL(blob);
        setUrl(blobURL);
      }
    })().catch((e) => {
      if (ok) setErr(e.message);
    });
    return () => {
      ok = false;
      if (blobURL) URL.revokeObjectURL(blobURL);
    };
  }, [id]);
  const approved = data?.request?.status === 'approved' && data.request.expires > Date.now() / 1000;
  return (
    <Modal
      title={data?.title || 'Protected resource'}
      kicker="RESOURCE VAULT · PRIVATE"
      onClose={close}
    >
      <ErrorNote message={error || err || loadErr} />
      <div className="reader">
        {content ? (
          <p className="readable">{content}</p>
        ) : url ? (
          mime.startsWith('image/') ? (
            <img src={url} alt={data?.title} />
          ) : mime === 'video/mp4' ? (
            <video src={url} controls controlsList="nodownload" />
          ) : (
            <iframe className="viewer-frame" src={url + '#toolbar=0'} title="Protected document" />
          )
        ) : (
          !loadErr && <Loading />
        )}
        <span className="watermark">
          OPHANIM / {user?.name} / {new Date().toISOString().slice(0, 10)}
        </span>
      </div>
      <hr />
      {approved ? (
        <button
          className="btn"
          disabled={busy}
          onClick={() =>
            act(async () => {
              const a = await api('/api/resources/' + id + '/access', { mode: 'download' }),
                blob = await privateContent(a.url),
                href = URL.createObjectURL(blob),
                el = document.createElement('a');
              el.href = href;
              el.download =
                data.title + '.' + (mime.startsWith('text/') ? 'txt' : mime.split('/')[1]);
              el.click();
              setTimeout(() => URL.revokeObjectURL(href), 1000);
            })
          }
        >
          <Download size={14} />
          {l('Download approved copy')}
        </button>
      ) : (
        <button
          className="btn"
          disabled={busy || data?.request?.status === 'pending'}
          onClick={() =>
            act(async () => {
              await api('/api/resources/' + id + '/download-request', {});
              setV(v + 1);
            })
          }
        >
          <FileCheck2 size={14} />
          {l(
            data?.request?.status === 'pending'
              ? 'Awaiting administrator approval'
              : 'Request a download',
          )}
        </button>
      )}
    </Modal>
  );
}
