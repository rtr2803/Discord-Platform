# OPHANIM HUB

**COMMUNITY. RESEARCH. INTELLIGENCE. PERFORMANCE.**

A private Discord-gated research workspace and a separately built, encrypted, offline-capable trading journal. The original repository contained only a 19-byte README. This delivery includes executable application code, migrations, a Windows connector source package, and automated verification—not a production account or a live market-data subscription.

## Try it without accounts or payment

Requires Node **22.19+** and npm. Use the lockfile.

```sh
npm ci
npm run dev
```

Open the displayed URL. `predev` builds the standalone private device application; Vite serves the labeled **Demo environment** at port 5173. A per-browser-session SQLite database in ignored `.arena/demo-sessions/` runs the **actual Worker handlers** with isolated illustrative posts, releases, prices, competition results, and cached forecasts. No external AI, Discord, or market-data call is made in the demo. Browser storage contains a development-only random workspace selector, not a production login. For an explicitly administrative **local demonstration**, set `OPHANIM_DEMO_ROLE=administrator` before starting Vite and open a fresh browser session. This variable has no meaning to the production Worker.

**Try:** customize dashboard panels → switch chart instruments/ranges → open a macro event → read a vault document and request a download → generate/reopen a sample daily forecast. Browse competitions and submit to an open challenge. The device journal is real even in demo: use a disposable passphrase and an example report for evaluation. A sandbox preview hostname may change; download a backup before moving origins.

`/device.html#journal` is the standalone local application. It does not require a community session and can reopen offline after its first successful installation. `#risk`, `#playbook`, and `#prop` are also supported. Storage is scoped to the browser profile and origin. An embedded preview may partition storage differently from a top-level tab.

## Implemented surfaces

| Area              | Working paths                                                                                                                                                                                                                                                                                                         |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Workspace         | Responsive navigation, command search, profile/settings, notifications, local dashboard preferences, watchlist management, chart ranges and observation provenance.                                                                                                                                                   |
| Identity          | Discord authorization-code flow, server-verified guild membership, role mapping, five-minute membership rechecks, hashed sessions, CSRF, rate limits, suspension and downward permission ceilings.                                                                                                                    |
| Community / vault | Posts, tags, filters, replies, profiles, pin/hide, announcements; category administration, default-private role grants, private R2 or educational text, watermarked viewing, approval/rejection and expiring session-bound download authorization.                                                                    |
| Macro / EVA       | Scheduled BLS, Treasury and ECB ingestion; source enablement, calendar and official-news publishing, timestamped observations and scenarios. Restricted instrument-group forecasts, UTC quotas, single-flight reservations, shared cache, bounded tokens, execution ledger, zero-dollar budget and admin kill switch. |
| Championships     | Five-day challenges, optional rosters and clans, time-gated submissions, score review/corrections and disputes, final publication, period filters, streaks, badges, visible-tab polling.                                                                                                                              |
| Private journal   | 13 encrypted IndexedDB collections, inactivity/visibility locking, notes/reviews, tags, screenshot gallery, encrypted file backup/restore, storage estimates and persistence requests, local analytics and report comparison.                                                                                         |
| MT5               | Official Python SDK adapter, loopback-only pairing, incrementally checkpointed history, original IDs and millisecond precision, optional current positions, manual English CSV/HTML fallback and Windows packaging recipe.                                                                                            |
| Trading tools     | Position sizing, stop calculations, loss/exposure headroom and R multiples; private structured strategy editor and screenshot references; user-entered static-floor prop challenges, progress, consistency and payouts.                                                                                               |

## Production setup — owner actions

Nothing is deployed remotely by these instructions until **you** invoke the remote commands. An account on Cloudflare's Workers **Free** plan is the intended target. Read [COST-CONTROL.md](COST-CONTROL.md) first.

1. **Choose your stable HTTPS origin.** Create a Discord application in the Developer Portal. Register exactly `https://YOUR-HOST/auth/discord/callback`. Install its bot into the designated guild with the minimum access needed for `GET /guilds/{guild_id}/members/{user_id}`. Do not grant Administrator or request a user's guild list. User OAuth scope is only `identify`.
2. Enable Discord Developer Mode to copy the server and role IDs. Configure distinct admin, moderator, and mentor IDs; other verified members receive member permissions. No client-side assignment, and no owner-grant route. Membership is always required in production.
3. Authenticate Wrangler on **your** workstation. Create the D1 database with `npx wrangler d1 create ophanim-community` and retain its returned ID. The checked-in config is intentionally local-only. Copy `.env.example` to ignored `.env`, fill the non-secret deployment settings, and keep credentials private. Generate the deployment file:
   ```sh
   node --env-file=.env scripts/config.mjs
   npm run build
   npx wrangler d1 migrations apply DB --remote --config wrangler.deploy.json
   npx wrangler deploy --config wrangler.deploy.json
   ```
   The initial unconfigured Worker fails closed. Production includes **no** demo seed or demo-session adapter. Bind your chosen hostname to the Worker. Do not deploy the Vite development server.
4. Use interactive prompts on your machine to provision **Worker secrets**:
   ```sh
   npx wrangler secret put DISCORD_CLIENT_SECRET --config wrangler.deploy.json
   npx wrangler secret put DISCORD_BOT_TOKEN --config wrangler.deploy.json
   npx wrangler secret put RESOURCE_SIGNING_KEY --config wrangler.deploy.json
   ```
   Generate a random signing key of at least 32 bytes locally. Never use `VITE_` prefixes for credentials or supply them in chat. Secrets are not read into the frontend by the config generator.
5. **Verify live identity:** log in as a member, an admin, and a non-member. Check permissions, logout, and membership revocation after the recheck interval. This requires your designated guild; local automated tests substitute Discord responses.
6. **Resources:** text documents work without object storage. Optional R2 requires explicit provisioning of a **private Standard** bucket (no `r2.dev`/public domain). Set `R2_BUCKET_NAME`, regenerate config and redeploy. Upload authorized educational objects via the operator console, then register metadata and role grants in Administration. Never put journal files in that bucket.
7. **Research:** review the first scheduled weekday run at **18:15 UTC** in Admin → Macro sources. Production starts empty. No paid quote feeds. Consensus and future release dates require attributed editorial entries; reference rates are not executable prices. Make sure content licenses permit your intended redistribution.
8. **Optional EVA:** leave unbound for zero model calls. Only after verifying your dedicated account is on Workers Free, set `CLOUDFLARE_FREE_PLAN_CONFIRMED=true`, `APPROVED_FREE_MODEL=@cf/meta/llama-3.2-3b-instruct`, regenerate config and redeploy. Explicitly enable free calls in Admin → EVA controls. There is no paid transport, automatic upgrade, model fallback, arbitrary prompt, or web-search endpoint. A changed account plan requires disabling EVA and rechecking costs.
9. Use [MT5-CONNECTOR.md](MT5-CONNECTOR.md) for the **local Windows** installation and reconciliation. Do not send broker credentials, reports, screenshots, backups, or passphrases to the operator.

## Verify

```sh
npm run build             # strict TS + both production entries + offline shell
npm test                  # domain, API, atomic quotas, import, encryption and boundaries
npm run test:connector    # Python standard library; no terminal needed
npm run db:local          # actual local D1 migrations
npm run test:edge         # bundle + workerd/Miniflare, real D1/R2 emulator bindings
npx playwright install chromium
npm run test:browser      # starts or reuses the local preview
npm run check:deploy      # Wrangler dry run; no remote deployment
```

`CHROMIUM_PATH` optionally points to an existing compatible Chromium executable. The sandbox uses a locally unpacked Chromium rather than Playwright's blocked browser CDN. Use `WRANGLER_SEND_METRICS=false` to disable Wrangler CLI usage measurement. `npm run worker:local` starts the production Worker with local bindings (after `build` and `db:local`); it has no automatic login.

## Handoff

- [ARCHITECTURE.md](ARCHITECTURE.md) — module boundaries, data model, query paths, local derivations.
- [DATA-BOUNDARIES.md](DATA-BOUNDARIES.md) — allowed and forbidden transfers.
- [SECURITY.md](SECURITY.md) — trust model and operational limits.
- [COST-CONTROL.md](COST-CONTROL.md) — reviewed free-tier limits, ceilings and failure behavior.
- [API-CONTRACT.md](API-CONTRACT.md) — endpoints, status codes, permissions and payloads.
- [MT5-CONNECTOR.md](MT5-CONNECTOR.md) — Windows setup, safety and packaging.
- [DELIVERY.md](DELIVERY.md) — milestone evidence, outstanding acceptance checks and limitations.
