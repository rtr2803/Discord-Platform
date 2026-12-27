import type { DatabaseSync } from 'node:sqlite';
// Illustrative fixtures, only imported by the Vite development adapter.
export function quotes() {
  const basics: [string, string, number, number, number][] = [
    ['SPX', 'S&P 500', 5842.47, 0.86, 2],
    ['NDX', 'Nasdaq 100', 20891.32, 1.24, 2],
    ['EUR/USD', 'Euro / US Dollar', 1.0846, -0.18, 4],
    ['XAU/USD', 'Gold Spot', 2348.6, 0.62, 2],
    ['BTC', 'Bitcoin', 67432.18, 2.14, 2],
    ['DXY', 'US Dollar Index', 104.28, -0.22, 2],
    ['USD/JPY', 'Dollar / Yen', 154.38, 0.32, 2],
  ];
  return basics.map(([symbol, name, price, change, digits], j) => {
    const history: Record<string, number[]> = {};
    for (const [k, r] of ['1D', '1W', '1M'].entries()) {
      let n = 12345 + j * 164 + k * 87;
      const rand = () => {
        n = (1664525 * n + 1013904223) >>> 0;
        return n / 4294967296;
      };
      const anchors = [
        0.12, 0.24, 0.16, 0.42, 0.32, 0.5, 0.46, 0.62, 0.34, 0.45, 0.4, 0.64, 0.55, 0.78, 0.73,
        0.87, 0.77, 0.94,
      ];
      const a = Array.from({ length: 220 }, (_, i) => {
        const u = (i / 219) * 17,
          lo = Math.floor(u);
        return (
          anchors[lo] +
          ((anchors[lo + 1] ?? anchors[lo]) - anchors[lo]) * (u - lo) +
          Math.sin(i * 0.51 + k) * 0.045 +
          (rand() - 0.5) * 0.12
        );
      });
      history[r] = a.map(
        (v) => price + (v - a[a.length - 1]) * price * 0.009 * (k + 1) * (change > 0 ? 1 : -1),
      );
    }
    return {
      symbol,
      name,
      price,
      change,
      digits,
      history,
      time: new Date().toISOString(),
      source: 'Illustrative development fixture',
    };
  });
}

import { cacheKey, markets } from '../server/eva';
export function seedWorkspace(db: DatabaseSync) {
  const put = (q: string, ...args: any[]) => db.prepare(q).run(...args);
  const iso = (d: number, h = 0) => {
      const x = new Date();
      x.setUTCDate(x.getUTCDate() + d);
      x.setUTCHours(h, 0, 0, 0);
      return x.toISOString();
    },
    today = iso(0).slice(0, 10),
    taken = new Date().toISOString(),
    snap = 'example-' + today;
  db.exec('BEGIN');
  try {
    for (const [id, name, role] of [
      ['mentor-l', 'Lena Voss', 'mentor'],
      ['mentor-r', 'Marcus Reed', 'mentor'],
      ['team', 'OPHANIM Team', 'moderator'],
      ['member-i', 'Iris Chen', 'member'],
    ])
      put('INSERT OR IGNORE INTO users(id,name,role) VALUES(?,?,?)', id, name, role);
    const posts = [
      [
        'championship',
        'team',
        'The five-day championship is open',
        'Join five research challenges covering macro, FX, fixed income, commodities, and portfolio risk. Submit one reasoned answer each day in the leaderboard.',
        'Announcement',
        'championship',
        1,
      ],
      [
        'macro-guide',
        'mentor-l',
        'New playbook: reading the inflation print',
        'The latest educational guide separates the reported number from expectations. Start in the resource vault, then discuss which assumptions change your scenario.',
        'Education',
        'macro,playbook',
        0,
      ],
      [
        'week-ahead',
        'mentor-r',
        'The week ahead: macro roundtable',
        'Compare the upcoming releases in Macro Desk. Which release would cause you to reconsider your base case, and why?',
        'Research',
        'roundtable',
        0,
      ],
    ];
    posts.forEach((a, i) =>
      put(
        'INSERT OR IGNORE INTO posts(id,author,title,body,category,tags,pinned,created_at) VALUES(?,?,?,?,?,?,?,?)',
        ...a,
        iso(-i, 9),
      ),
    );
    for (const [id, title, description, category, kind, body] of [
      [
        'inflation',
        'Reading the inflation print',
        'A practical framework for separating base effects, core inflation, and policy expectations.',
        'Education',
        'Course',
        'Start with the release period and the index definition. Compare the actual reading with a documented consensus, if one is available.\n\nReview headline and core measures separately. A single release does not establish a trend. Record revisions and identify the scenario that would invalidate your interpretation.',
      ],
      [
        'scenario',
        'Cross-asset scenario worksheet',
        'A reusable structure for catalysts, assumptions, and invalidations.',
        'Templates',
        'Template',
        'Confirmed observations:\nSource and timestamp:\nBase assumption:\nBullish scenario:\nBearish scenario:\nNeutral scenario:\nInvalidation:\nNext review:',
      ],
      [
        'liquidity',
        'Session liquidity playbook',
        'A preparation checklist for the London and New York sessions.',
        'Playbooks',
        'Playbook',
        'Identify scheduled releases. Note session overlaps and verify spreads in your own terminal. Define a maximum loss before entering a trade.\n\nThis educational process is not a signal or a recommendation.',
      ],
    ]) {
      put(
        'INSERT OR IGNORE INTO resource_metadata(id,title,description,category,kind,body,mime) VALUES(?,?,?,?,?,?,?)',
        id,
        title,
        description,
        category,
        kind,
        body,
        'text/plain',
      );
      for (const role of ['member', 'mentor', 'moderator'])
        put('INSERT OR IGNORE INTO resource_permissions VALUES(?,?)', id, role);
    }
    const events = [
      [
        'cpi',
        'US Consumer Price Index',
        'United States',
        'USD',
        'Inflation & employment',
        'High',
        '3.2',
        '3.1',
        'bls',
      ],
      [
        'ecb-decision',
        'ECB interest rate decision',
        'Euro Area',
        'EUR',
        'Central banks',
        'High',
        '3.50',
        '3.50',
        'ecb',
      ],
      [
        'payroll',
        'Nonfarm payrolls',
        'United States',
        'USD',
        'Inflation & employment',
        'High',
        '182',
        '175',
        'bls',
      ],
    ];
    events.forEach(([id, title, country, currency, section, imp, prev, cons, src], i) =>
      put(
        'INSERT OR REPLACE INTO macro_events(id,title,country,currency,section,release_at,observed_at,previous,consensus,importance,source_id,analysis) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',
        id,
        title,
        country,
        currency,
        section,
        iso(1 + i, 12 + i).replace(':00:00.000Z', ':30:00.000Z'),
        taken,
        prev,
        cons,
        imp,
        src,
        JSON.stringify({
          context: 'Illustrative calendar entry. These are not actual release dates or forecasts.',
          expectations: 'The sample consensus is a training assumption.',
          interpretation: 'Compare the release with consensus and prior revisions.',
          scenarios: 'A surprise may change rate expectations; direction is not guaranteed.',
          invalidations:
            'A revised reading or another policy signal could change the interpretation.',
        }),
      ),
    );
    const facts = [
      'Illustrative workspace data, not verified market observations.',
      'This sample snapshot demonstrates how public research is separated from private trades.',
    ];
    put(
      'INSERT OR IGNORE INTO market_snapshots VALUES(?,?,?,?,?,?,?)',
      snap,
      today,
      taken,
      today,
      JSON.stringify(quotes()),
      JSON.stringify(facts),
      '[]',
    );
    for (const market of markets) {
      const brief = {
        market,
        facts,
        events: ['Illustrative inflation release on the sample calendar.'],
        analysis: {
          drivers:
            'Training assumption: inflation and employment releases are the main policy catalysts in this example.',
          cross_asset:
            'Compare rates, the dollar, equities, and gold rather than treating one signal as confirmation.',
          bullish:
            'If yields ease without a sharp deterioration in growth, risk assets could find support.',
          bearish:
            'A persistent upside inflation surprise could weigh on duration-sensitive markets.',
          neutral: 'Mixed releases may leave the previous policy path broadly unchanged.',
          catalysts: 'Updated inflation measures and the next central bank statement.',
          risks: 'Revisions, thin liquidity, and conflicting policy signals.',
          invalidations:
            'The scenario no longer holds if the underlying policy assumptions change.',
          confidence:
            'Illustrative only. No current market observations or model inference are used.',
        },
        sources: [],
        updated: taken,
        as_of: today,
      };
      put(
        'INSERT OR IGNORE INTO eva_briefings VALUES(?,?,?,?,?)',
        cacheKey(today, snap, market),
        today,
        market,
        JSON.stringify(brief),
        taken,
      );
    }
    for (const [id, title, offset, published] of [
      ['open-five', 'OPHANIM five-day championship', 0, 0],
      ['prior-five', 'Cross-asset research challenge', -6, 1],
    ] as const) {
      put(
        'INSERT OR IGNORE INTO competitions VALUES(?,?,?,?,?,?)',
        id,
        title,
        'Five days of evidence-led market research. Build a thesis, identify risks, and state your invalidation.',
        iso(offset),
        iso(offset + 5),
        published,
      );
      for (let d = 1; d <= 5; d++) {
        const q = id + '-' + d;
        put(
          'INSERT OR IGNORE INTO competition_questions VALUES(?,?,?,?,?)',
          q,
          id,
          d,
          [
            'Describe the main macro catalyst and its invalidation.',
            'Compare two FX policy paths.',
            'Explain the effect of duration on a bond portfolio.',
            'Build a conditional commodity scenario.',
            'Identify a concentration risk and its mitigation.',
          ][d - 1],
          100,
        );
        if (published)
          for (const [n, user] of ['mentor-l', 'mentor-r', 'member-i'].entries()) {
            put(
              'INSERT OR IGNORE INTO competition_participants VALUES(?,?,?)',
              id,
              user,
              n === 1 ? 'Atlas' : 'Orion',
            );
            put(
              'INSERT OR IGNORE INTO competition_submissions(id,question_id,user_id,answer,awarded,review_note,submitted_at) VALUES(?,?,?,?,?,?,?)',
              q + user,
              q,
              user,
              'Illustrative reviewed answer.',
              95 - n * 8 + (d % 3),
              'Demonstration result',
              iso(offset + d - 1, 14),
            );
          }
      }
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
