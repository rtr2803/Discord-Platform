# OPHANIM contracts — V1

Same-origin HTTPS. JSON unless otherwise noted. Every `/api/*` route requires a non-expired, backend-verified member session. `/api/admin/*` additionally requires the **effective administrator** role, regardless of frontend visibility. Do not accept role or user identifiers as proof of identity. POSTs require `Origin` equal to `APP_ORIGIN`, `X-CSRF-Token` from `/api/me`, and `Content-Type: application/json`. Exact allowed fields; default JSON limit 8 KiB, EVA 128 bytes. `GET /api/me` requires only the HttpOnly cookie. Dynamic responses are no-store.

Errors: `{ "error": "human-readable message" }`. 400 validation; 401 no session; 403 permission/origin/state; 404 missing or invisible resource; 409 conflict or in-progress; 413 oversized; 415 media type; 429 quota/rate limit; 503 unconfigured/unavailable. Unknown paths do not create storage. Signed-content failures never redirect to an original object URL.

## Identity and workspace

| Method / route                              | Contract                                                                                                                         |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| GET `/auth/discord`                         | Create browser-bound single-use state; 302 to Discord, `scope=identify`.                                                         |
| GET `/auth/discord/callback?code=…&state=…` | Exchange server-side; verify identity and guild membership, map roles, issue secure session; redirect only to configured origin. |
| POST `/auth/logout`                         | Revoke current session and expire cookie.                                                                                        |
| GET `/api/me`                               | `{id,name,role,csrf}`; no OAuth access token, client secret or bot token.                                                        |
| GET `/api/dashboard`                        | Entitled recent resource, upcoming sourced events, recent posts, shared quotes, remaining credits, verified rank if present.     |
| GET `/api/notifications`                    | Own notifications only.                                                                                                          |

## Community

- `GET /api/community/feed?q=&category=` → up to 75 visible posts, pinned first. Text search includes tags. No admin audit or hidden content.
- `POST /api/community/posts` → `{title,body,category,tags?}`; categories Discussion, Education, Research, Competition, Announcement. Announcements require moderator/admin. Returns `{id}` (201).
- `GET /api/community/posts/:id` → post plus chronological comments. `POST …/:id/comments` accepts `{body}`.
- `POST …/:id/moderate` → `{action:"pin"|"unpin"|"hide"}`; moderator/admin; audited.
- `GET /api/community/profiles/:id` → public-in-workspace identity and recent visible activity.

## Resource vault

- `GET /api/resources`, `GET /api/resources/:id`, `GET /api/resource-categories`. No storage keys in member responses. List permission is checked per resource, not inferred from category.
- `POST /api/resources/:id/download-request` `{}` → create/update own pending request. No automatic approval.
- `POST /api/admin/resources/:id/approve-download` `{requestId,decision:"approved"|"rejected"}`. Approval valid for 30 minutes.
- `POST /api/resources/:id/access` `{mode:"view"|"download"}` → `{url,expires,mime}`. A session-bound HMAC URL expires in 90 seconds. Download additionally checks member-specific approval at issuance **and redemption**.
- `GET /api/resources/:id/content?mode=…&exp=…&sig=…` rechecks role and session and logs access. Streams private R2 bytes or educational text. No public bucket redirects.
- `POST /api/admin/resources` `{title,description,category,kind,roles,body}` or `objectKey,mime` instead of body. `roles:[]` is admin-only. MIME allowlist: text/plain, application/pdf, image/png, image/jpeg, video/mp4. No object upload endpoint.
- `POST /api/admin/resources/:id/permissions` `{roles}` replaces the allowlist, affecting unexpired access links. `POST /api/admin/resource-categories` `{name}`.

## Macro and forecasts

- `GET /api/macro/calendar?section=&currency=` → dated observations/releases; missing values **null**, not zero. `GET /api/macro/events/:id` includes revision, difference versus consensus if numeric, source, ingestion/publication times and attributed scenario fields.
- `GET /api/macro/news` → sourced editorial archive; `GET /api/macro/snapshot` → shared `{id,as_of,created_at,quotes,facts,sources}` or null.
- `GET|POST /api/admin/macro/sources` lists official publishers or toggles a **fixed ingestion allowlist** with `{id,enabled}`. Members cannot specify fetch URLs.
- `POST /api/admin/macro/events` → title/country/currency/section/release_at/importance/source_id, optional source_link, published_at, readings, unit and `analysis` (context, expectations, interpretation, scenarios, invalidations, and named cross-asset effects). Timestamps are ISO 8601 with explicit timezone. `POST /api/admin/macro/news` → `{title,body,source_id,source_link,published_at}`; HTTPS links restricted to selected official publisher.
- `GET /api/eva/quota` → `{total,remaining,day,reset,markets,archive}`. Archive contains previously opened shared research. Platform day is UTC, independent of device timezone.
- **Only generation endpoint:** `POST /api/eva/daily-forecast` → `{market:"Multi-asset"|"Foreign exchange"|"Equity indices"|"Commodities"|"Fixed income"}`. Success `{brief,reused,quota}`. `brief` includes facts, session events, constrained analytical sections, exact stored sources, observation and generation times. **No free-text prompts.** Same user's repeat for the same cache key does not consume a second credit. Another user gets the shared result with one successful credit, not another provider call.
- `GET /api/admin/eva` returns free-provider readiness, fixed approved model, bounds, execution metadata and daily statistics. `POST /api/admin/eva/config`: `{enabled,model,daily_limit:0..50,user_limit:1..3,input_limit:1000..6000,output_limit:128..900,monthly_budget:0,paid_enabled:false}`. Unsupported paid settings rejected. No user-controlled quota override.

## Competition / administration

- `GET /api/leaderboard?period=Daily|Weekly|Monthly|All%20time&mode=Individuals|Clans`. Trailing UTC calendar days (1/7/30) or all time. Rank uses verified points from **published** competitions; includes best consecutive active-day streak and earned badge.
- `GET /api/competitions`, `GET /api/competitions/:id` → challenge definitions and **only the requesting member's answers**.
- `POST /api/competitions/:id/submit` `{questionId,answer}`; roster and day window verified, exactly one answer per member/question. `…/:id/dispute` `{submissionId,reason}` on the member's reviewed answer.
- `POST /api/admin/competitions` `{title,description,opens,closes,participants:[{id,clan}]}`. Empty roster = all verified members, five-day maximum. `…/:id/questions` `{id?,day:1..5,prompt,points:1..1000}`; answered questions locked.
- `GET /api/admin/competitions/:id/submissions`. `POST …/:id/review` `{submissionId,points,note}` verifies/corrects scores and resolves disputes. `POST …/:id/publish` `{}` after close and review.
- `GET /api/admin/overview`, `GET /api/admin/audit`, `GET /api/admin/access`. `POST /api/admin/members/:id/control` `{action:"suspend"|"restore"|"revoke"|"limit-role",ceiling?}`. A ceiling cannot elevate above Discord's current mapped role. Administrator accounts are managed in Discord.
- `GET|POST /api/admin/flags` list or set `{flag:"community_posting"|"competition_submissions",value:"on"|"off"}`. Changes enforced server-side.

## Device-only contract

**There is no cloud journal API.** Storage, backup, screenshots and analytics directly use the local vault. Only the paired loopback origin has `/v1/pair` (once per connector start), `/v1/account`, `/v1/history?from=UNIX_SECONDS&to=UNIX_SECONDS&positions=0|1`. History and account require the exact configured Origin/Host and bearer token. Full details in MT5-CONNECTOR.md.

Moderators/administrators can also `POST /api/community/comments/:id/moderate` with `{action:"hide"}`. Hidden replies are excluded from both visible threads and reply counts. The user's ordinary role cannot call this endpoint.
