import { useLabels } from '../i18n/context';
import { useState } from 'react';
import { MessageSquare, Plus, Pin, Search, Send } from 'lucide-react';
import { api } from '../api';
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
export function Community() {
  const l = useLabels();
  const t = useT(),
    { user } = useWorkspace();
  const [query, setQ] = useState(''),
    [cat, setCat] = useState(''),
    [newPost, open] = useState(false),
    [detail, setDetail] = useState(
      new URLSearchParams(location.hash.split('?')[1]).get('post') || '',
    ),
    [v, refresh] = useState(0),
    [profile, setProfile] = useState('');
  const { data, error, loading } = useQuery(
    '/api/community/feed?category=' + encodeURIComponent(cat) + '&q=' + encodeURIComponent(query),
    v,
  );
  const { act, busy, err } = useAction();
  return (
    <>
      <PageTitle
        eyebrow={t('MEMBER NETWORK', 'RÉSEAU MEMBRE')}
        title={t('Community feed', 'Fil communautaire')}
        sub={t(
          'Research notes, announcements, and conversations from the desk.',
          'Notes de recherche, annonces et discussions de la communauté.',
        )}
        action={
          <button className="btn primary" onClick={() => open(true)}>
            <Plus size={15} />
            {t('New post', 'Publier')}
          </button>
        }
      />
      <div className="tools-row">
        <div className="search-field">
          <Search size={14} />
          <input
            aria-label="Search posts"
            placeholder={t('Search posts or tags…', 'Rechercher des publications…')}
            value={query}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
        <select aria-label="Filter community" value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">{l('All categories')}</option>
          {['Announcement', 'Research', 'Education', 'Competition', 'Discussion'].map((x) => (
            <option key={x} value={x}>
              {l(x)}
            </option>
          ))}
        </select>
      </div>
      <ErrorNote message={error} />
      <div className="block-stack">
        {data?.map((x: any) => (
          <article className="panel post-card" key={x.id}>
            <div className="post-meta">
              <button onClick={() => setProfile(x.author)}>
                <span className="mini-avatar">{x.name[0]}</span>
                {x.name}
              </button>
              <span className="pill">{x.role}</span>
              <time>{x.created_at.slice(0, 10)}</time>
              {!!x.pinned && <Pin size={13} />}
            </div>
            <button className="post-open" onClick={() => setDetail(x.id)}>
              <span className="panel-kicker">{x.category}</span>
              <h2>{x.title}</h2>
              <p>{x.body}</p>
            </button>
            <div className="post-bottom">
              <span>
                {x.tags
                  .split(',')
                  .filter(Boolean)
                  .map((a: string) => '#' + a.trim())
                  .join('  ')}
              </span>
              <button onClick={() => setDetail(x.id)}>
                <MessageSquare size={13} />
                {x.replies} replies
              </button>
            </div>
          </article>
        ))}
        {!loading && !data?.length && <Empty>{l('No posts match your search.')}</Empty>}
        {loading && !data && <Loading />}
      </div>
      {newPost && (
        <Modal title={l('Publish a post')} kicker="COMMUNITY" onClose={() => open(false)}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const f = Object.fromEntries(new FormData(e.currentTarget));
              act(async () => {
                await api('/api/community/posts', f);
                open(false);
                refresh(v + 1);
              });
            }}
          >
            <label className="field">
              {l('Title')}
              <input name="title" required maxLength={140} />
            </label>
            <label className="field">
              {l('Category')}
              <select name="category">
                {[
                  'Discussion',
                  'Research',
                  'Education',
                  'Competition',
                  ...(['administrator', 'moderator'].includes(user?.role || '')
                    ? ['Announcement']
                    : []),
                ].map((x) => (
                  <option key={x} value={x}>
                    {l(x)}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              {l('Post')}
              <textarea
                name="body"
                required
                maxLength={3500}
                placeholder="Share research, not private trading records."
              />
            </label>
            <label className="field">
              {l('Tags (comma-separated)')}
              <input name="tags" maxLength={100} />
            </label>
            <ErrorNote message={err} />
            <button disabled={busy} className="btn primary full">
              <Send size={14} />
              {l('Publish post')}
            </button>
          </form>
        </Modal>
      )}
      {detail && (
        <Thread
          id={detail}
          close={() => {
            setDetail('');
            refresh(v + 1);
          }}
        />
      )}
      {profile && <Profile id={profile} close={() => setProfile('')} />}
    </>
  );
}
function Profile({ id, close }: { id: string; close: () => void }) {
  const l = useLabels();
  const { data, error } = useQuery('/api/community/profiles/' + id);
  return (
    <Modal title={data?.name || 'Member profile'} kicker="COMMUNITY PROFILE" onClose={close}>
      <ErrorNote message={error} />
      {data && (
        <>
          <span className="pill">{data.role}</span>
          <p className="muted">
            {l('Joined')}
            {data.created_at.slice(0, 10)}
          </p>
          <hr />
          <h3>{l('Recent activity')}</h3>
          {data.activity.map((p: any) => (
            <div className="note-block" key={p.id}>
              {p.title}
            </div>
          ))}
        </>
      )}
    </Modal>
  );
}
function Thread({ id, close }: { id: string; close: () => void }) {
  const l = useLabels();
  const [v, refresh] = useState(0),
    [reply, set] = useState('');
  const { data, error } = useQuery('/api/community/posts/' + id, v),
    { act, busy, err } = useAction(),
    { user } = useWorkspace();
  return (
    <Modal
      title={data?.title || 'Discussion'}
      kicker={data?.category || 'COMMUNITY'}
      onClose={close}
    >
      <ErrorNote message={error || err} />
      {data && (
        <>
          <div className="post-meta">
            {data.name}
            <span className="pill">{data.role}</span>
          </div>
          <p className="readable">{data.body}</p>
          <hr />
          <h3>Replies · {data.comments.length}</h3>
          {data.comments.map((c: any) => (
            <div className="note-block" key={c.id}>
              <strong>{c.name}</strong> <small className="muted">{c.role}</small>
              <p>{c.body}</p>
              {['administrator', 'moderator'].includes(user?.role || '') && (
                <button
                  className="text-link"
                  disabled={busy}
                  onClick={() =>
                    act(async () => {
                      await api(`/api/community/comments/${c.id}/moderate`, { action: 'hide' });
                      refresh(v + 1);
                    })
                  }
                >
                  Hide reply
                </button>
              )}
            </div>
          ))}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              act(async () => {
                await api('/api/community/posts/' + id + '/comments', { body: reply });
                set('');
                refresh(v + 1);
              });
            }}
          >
            <label className="field">
              {l('Your reply')}
              <textarea
                required
                maxLength={1500}
                value={reply}
                onChange={(e) => set(e.target.value)}
              />
            </label>
            <button disabled={busy} className="btn primary">
              {l('Post reply')}
            </button>
          </form>
          {['administrator', 'moderator'].includes(user?.role || '') && (
            <div className="modal-actions">
              {[data.pinned ? 'unpin' : 'pin', 'hide'].map((a) => (
                <button
                  className="btn"
                  key={a}
                  disabled={busy}
                  onClick={() =>
                    act(async () => {
                      await api('/api/community/posts/' + id + '/moderate', { action: a });
                      close();
                    })
                  }
                >
                  {a} post
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </Modal>
  );
}
