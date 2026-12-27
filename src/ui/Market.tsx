import { useId, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  ChevronDown,
  Plus,
  ChartNoAxesCombined,
  SlidersHorizontal,
  Star,
  Bitcoin,
  Euro,
  Landmark,
  Layers3,
  DollarSign,
  ChartCandlestick,
  JapaneseYen,
  Check,
} from 'lucide-react';
import { CardHead, Empty, Modal, formatNumber, useStored, useT } from './system';
export type Quote = {
  symbol: string;
  name: string;
  price: number;
  change: number;
  digits: number;
  history: Record<string, number[]>;
  time: string;
  source: string;
  dates?: string[];
};
const ico: Record<string, any> = {
  SPX: ChartNoAxesCombined,
  NDX: ChartCandlestick,
  'EUR/USD': Euro,
  'XAU/USD': Layers3,
  BTC: Bitcoin,
  DXY: DollarSign,
  'USD/JPY': JapaneseYen,
};
export function AssetIcon({ s }: { s: string }) {
  const Icon = ico[s] || Landmark;
  return (
    <span className={'asset-icon coin-' + s.replace('/', '-').toLowerCase()}>
      <Icon size={15} strokeWidth={1.8} />
    </span>
  );
}
function Spark({ vals, up }: { vals: number[]; up: boolean }) {
  const min = Math.min(...vals),
    max = Math.max(...vals);
  return (
    <svg aria-hidden="true" className={'spark ' + (up ? 'up' : 'down')} viewBox="0 0 58 22">
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
        d={vals
          .map(
            (v, i) =>
              (i ? 'L' : 'M') +
              `${(i / (vals.length - 1)) * 58},${19 - ((v - min) / (max - min || 1)) * 16}`,
          )
          .join(' ')}
      />
    </svg>
  );
}
export function Markets({
  quotes,
  showChart = true,
  showWatch = true,
}: {
  quotes: Quote[];
  showChart?: boolean;
  showWatch?: boolean;
}) {
  const t = useT();
  const [sym, setSym] = useStored('instrument', 'SPX');
  const [visible, setVisible] = useStored<string[] | null>('watchlist', null);
  const [sourceOpen, setSourceOpen] = useState(false),
    [edit, setEdit] = useState(false),
    [range, setRange] = useState('1D');
  const q = quotes.find((x) => x.symbol === sym) || quotes[0];
  const items = visible ? quotes.filter((x) => visible.includes(x.symbol)) : quotes.slice(0, 5);
  const ranges = q ? Object.keys(q.history) : [];
  const selected = ranges.includes(range) ? range : ranges[0];
  return (
    <div className={'market-grid ' + (!showWatch || !showChart ? 'single' : '')}>
      {showChart && (
        <section className="panel market-panel">
          <CardHead title={t('Market overview', 'Aperçu des marchés')} icon={ChartNoAxesCombined}>
            <button
              className="subtle-label"
              onClick={() => setSourceOpen(true)}
              title="Observation timestamps and sources"
            >
              <span className="signal-dot" />
              {t('Market snapshot', 'Instantané')}
              <ChevronDown size={10} />
            </button>
          </CardHead>
          {q ? (
            <>
              <div className="chart-toolbar">
                <div className="instrument-wrap">
                  <AssetIcon s={q.symbol} />
                  <div className="instrument-select">
                    <select
                      aria-label="Chart instrument"
                      value={q.symbol}
                      onChange={(e) => setSym(e.target.value)}
                    >
                      {quotes.map((x) => (
                        <option key={x.symbol} value={x.symbol}>
                          {x.name}
                        </option>
                      ))}
                    </select>
                    <ChevronDown size={12} />
                  </div>
                  <span className="ticker-label">{q.symbol}</span>
                </div>
                <div className="segments">
                  {ranges.map((x) => (
                    <button
                      className={selected === x ? 'sel' : ''}
                      key={x}
                      onClick={() => setRange(x)}
                    >
                      {x}
                    </button>
                  ))}
                </div>
              </div>
              <div className="quote-line">
                <strong>{formatNumber(q.price, q.digits)}</strong>
                <span className={'delta-chip ' + (q.change >= 0 ? 'up' : 'down')}>
                  {q.change >= 0 ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}{' '}
                  {q.change >= 0 ? '+' : ''}
                  {q.change.toFixed(2)}%
                </span>
                <span className="quote-currency">
                  {q.symbol === 'SPX' || q.symbol === 'NDX' || q.symbol === 'DXY'
                    ? 'PTS'
                    : q.symbol.includes('JPY')
                      ? 'JPY'
                      : 'USD'}
                </span>
              </div>
              <PriceChart q={q} values={q.history[selected]} range={selected} />
            </>
          ) : (
            <Empty>
              {t('No sourced market observations yet.', 'Aucune observation disponible.')}
            </Empty>
          )}
        </section>
      )}
      {showWatch && (
        <section className="panel watch-panel">
          <CardHead title={t('Watchlist', 'Liste de suivi')} icon={Star}>
            <button className="icon-flat" aria-label="Edit watchlist" onClick={() => setEdit(true)}>
              <Plus size={17} />
            </button>
          </CardHead>
          <div className="watch-table">
            <div className="watch-legend">
              <span>{t('Instrument', 'Instrument')}</span>
              <span className="spark-label">{t('Trend', 'Tendance')}</span>
              <span>{t('Price', 'Cours')}</span>
              <span>{t('Change', 'Variation')}</span>
            </div>
            {items.map((x) => (
              <button
                key={x.symbol}
                className="watch-row"
                onClick={() => setSym(x.symbol)}
                title={'Show ' + x.name + ' chart'}
              >
                <span className="watch-name">
                  <AssetIcon s={x.symbol} />
                  <span>
                    <strong>{x.symbol === 'BTC' ? 'BTC/USD' : x.symbol}</strong>
                    <small>{x.name}</small>
                  </span>
                </span>
                <Spark
                  vals={Object.values(x.history)[0].filter(
                    (_, i, a) => i % Math.max(1, Math.floor(a.length / 27)) === 0,
                  )}
                  up={x.change >= 0}
                />
                <span className="watch-price">{formatNumber(x.price, x.digits)}</span>
                <span className={'watch-change ' + (x.change >= 0 ? 'up' : 'down')}>
                  {x.change >= 0 ? '+' : ''}
                  {x.change.toFixed(2)}%
                </span>
              </button>
            ))}
            {!items.length && (
              <Empty>
                {t('Select available instruments to follow.', 'Sélectionnez des instruments.')}
              </Empty>
            )}
          </div>
          <button className="watch-foot" onClick={() => setEdit(true)}>
            <SlidersHorizontal size={12} />
            {t('Manage watchlist', 'Gérer la liste')}
          </button>
        </section>
      )}
      {sourceOpen && (
        <Modal
          title={t('Snapshot provenance', 'Sources des cotations')}
          kicker="MARKET DATA"
          onClose={() => setSourceOpen(false)}
        >
          {quotes.map((x) => (
            <div key={x.symbol} className="note-block">
              <strong>{x.name}</strong>
              <p>
                {x.time} · {x.symbol}
              </p>
              {x.source.startsWith('https://') ? (
                <a className="source-link" href={x.source} target="_blank" rel="noreferrer">
                  {new URL(x.source).hostname}
                </a>
              ) : (
                <small className="muted">{x.source} — not a live price.</small>
              )}
            </div>
          ))}
        </Modal>
      )}
      {edit && (
        <Modal
          title={t('Manage watchlist', 'Gérer la liste')}
          kicker="MARKET PREFERENCES"
          onClose={() => setEdit(false)}
        >
          <p className="muted">
            {t(
              'Choose the instruments shown in your workspace.',
              'Choisissez les instruments à afficher.',
            )}
          </p>
          {quotes.map((x) => (
            <label className="choice-row" key={x.symbol}>
              <span>
                <AssetIcon s={x.symbol} /> {x.name} <small>{x.symbol}</small>
              </span>
              <input
                type="checkbox"
                checked={items.some((y) => y.symbol === x.symbol)}
                onChange={(e) =>
                  setVisible(
                    e.target.checked
                      ? [...items.map((y) => y.symbol), x.symbol]
                      : items.filter((y) => y.symbol !== x.symbol).map((y) => y.symbol),
                  )
                }
              />
            </label>
          ))}
          <button className="btn primary full" onClick={() => setEdit(false)}>
            <Check size={14} />
            {t('Done', 'Terminé')}
          </button>
        </Modal>
      )}
    </div>
  );
}
function PriceChart({ q, values, range }: { q: Quote; values: number[]; range: string }) {
  const uid = useId().replace(/:/g, ''),
    [hover, setHover] = useState<number | null>(null);
  const min = Math.min(...values),
    max = Math.max(...values),
    dy = (max - min || 1) * 1.23;
  const y = (v: number) => 118 - ((v - min) / dy) * 110;
  const pt = (v: number, i: number) => `${(i / (values.length - 1 || 1)) * 600},${y(v)}`;
  const path = values.map((v, i) => (i ? 'L' : 'M') + pt(v, i)).join(' '),
    h = hover === null ? null : Math.min(hover, values.length - 1);
  const axis = q.dates?.length
    ? q.dates
        .filter((_, i, a) => i % Math.max(1, Math.round((a.length - 1) / 4)) === 0)
        .map((s) => s.slice(5))
    : range === '1D'
      ? ['09:30', '10:30', '11:30', '12:30', '13:30', '14:30', '15:30']
      : range === '1W'
        ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']
        : ['W1', 'W2', 'W3', 'W4'];
  return (
    <div className="chart-box" aria-label={'Price chart for ' + q.name + ' ' + range}>
      <div className="plot">
        <svg
          viewBox="0 0 600 142"
          preserveAspectRatio="none"
          onPointerMove={(e) => {
            const b = e.currentTarget.getBoundingClientRect();
            setHover(
              Math.max(0, Math.round(((e.clientX - b.left) / b.width) * (values.length - 1))),
            );
          }}
          onPointerLeave={() => setHover(null)}
        >
          <defs>
            <linearGradient id={uid} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#9b6ff6" stopOpacity=".36" />
              <stop offset="100%" stopColor="#9566f2" stopOpacity="0.015" />
            </linearGradient>
          </defs>
          {[12, 47, 82, 117].map((n) => (
            <line
              key={n}
              x1="0"
              x2="600"
              y1={n}
              y2={n}
              stroke="#2b2a33"
              strokeDasharray="3 4"
              strokeWidth=".8"
            />
          ))}
          {[90, 190, 290, 390, 490].map((n) => (
            <line
              key={n}
              x1={n}
              x2={n}
              y1="3"
              y2="140"
              stroke="#26252d"
              strokeDasharray="2 5"
              strokeWidth=".6"
            />
          ))}
          <path d={path + ' L600,142 L0,142 Z'} fill={`url(#${uid})`} />
          <path
            d={path}
            stroke="#aa82ff"
            strokeWidth="1.85"
            vectorEffect="non-scaling-stroke"
            fill="none"
            strokeLinejoin="round"
          />
          <circle cx="599" cy={y(values[values.length - 1])} r="5" fill="#b993ff" opacity=".18" />
          <circle cx="599" cy={y(values[values.length - 1])} r="2.3" fill="#d2b3ff" />
          {h !== null && (
            <>
              <line
                x1={(h / (values.length - 1)) * 600}
                x2={(h / (values.length - 1)) * 600}
                y1="0"
                y2="142"
                stroke="#9b8bb1"
                strokeDasharray="3 3"
              />
              <circle cx={(h / (values.length - 1)) * 600} cy={y(values[h])} r="3" fill="#d2befe" />
            </>
          )}
        </svg>
        <div className="y-axis">
          {[12, 47, 82, 117].map((n) => (
            <span key={n}>
              {formatNumber(min + ((118 - n) * dy) / 110, q.digits > 2 ? q.digits : 0)}
            </span>
          ))}
        </div>
        {h !== null && (
          <div className="plot-tip">
            {q.symbol} · {formatNumber(values[h], q.digits)}
          </div>
        )}
      </div>
      <div className="x-axis">
        {axis.map((a) => (
          <span key={a}>{a}</span>
        ))}
      </div>
    </div>
  );
}
