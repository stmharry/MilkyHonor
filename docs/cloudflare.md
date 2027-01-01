# Cloudflare hosting

Only `honor-of-naiwa-edge` has public domains. [Production](https://honor-of-naiwa.stmharry.io/) and its [cf.honor-of-naiwa.stmharry.io alias](https://cf.honor-of-naiwa.stmharry.io/) share the same four Workers, room directory, `milky-db` D1 database and private `milky-assets` R2 bucket. Each host uses its own cookies and Google callback. GitHub Pages uses the production room service. LAN runs through `npm run lan`.

## Local development

Use Node 22.13+ for LAN. The pinned cf 1.4.0 CLI requires Node 22.19+ (tested with Node 26). From the repository root run the following commands.

```sh
npm ci
npm run build
npm run build:server
npm test
npm run test:cf
npm run test:cf:beacon  # Chromium with a local Web Analytics fixture
npm run dev:cf
```

Build the client again after editing it. The local server applies migrations to **local** state, serves the built client, and runs all four Workers. Auth is disabled when its three settings are absent. Without a Fish key, authorized TVs can use Edge speech, then browser speech. The tests use isolated workerd instances, synthetic accounts, temporary storage and local provider fixtures. They require no credentials. `npm run build:cf` combines the client build, Worker typecheck and production bundle.

## Rolling updates

Deploy to production only with explicit authorization, from a clean, built checkout on the authenticated Cloudflare account. Room protocol v19 is unchanged. The deployment script checks the target, release inventory and hashes, acquires the time-limited `WORKER_DEPLOY` lock in D1 `runtime_state`, and applies pending D1 migrations under that lock before uploading Workers. Keep migrations additive while both generations serve clients.

Cloudflare requires an account Workers namespace before the first upload. Keep the individual workers.dev and preview URLs disabled. Initial DNS and TLS provisioning can take several minutes. If the upload succeeds and the first health check times out, use `npm run verify:cf -- --assets` once the production certificate is active. Repeating `--all` on an existing deployment rotates the room slot.

| Command | Effect |
| --- | --- |
| `npm run deploy:cf -- --all --dry-run` | Build and validate the private bootstrap, both slots, full coordinator and edge without publishing. |
| `npm run deploy:cf -- --all` | First deployment establishes all private bindings before routing HTTP traffic. Later deployments preflight and deploy the standby slot first, verify it, then update lobby and edge before flipping new allocations. |
| `npm run deploy:cf -- --edge` | Refresh just the assets, APIs and speech service. Proceeds only when the active room slot matches the edge protocol; no room or coordinator code changes. |
| `npm run deploy:cf -- --rooms` | Preflight zero standby leases and allocations, deploy and verify the standby immediately, then conditionally compare and swap `ACTIVE_ROOM_SLOT`. |
| `npm run deploy:cf -- --lobby` | Update the lobby, matchmaking and speech budget classes together. |
| `npm run verify:cf -- --assets` | Compare every published file in the release inventory, service worker, headers, version, APIs, anonymous access and a byte range. |
| `npm run verify:cf -- --staging --assets` | Check the `cf.honor-of-naiwa.stmharry.io` alias instead of the default production origin. The flag also works with `--rooms`. |
| `npm run verify:cf -- --assets --rooms` | Run full asset verification plus a short session in all three modes with seat recovery, fog and delayed TV. |
| `npm run verify:cf -- --flip` | **Deploy the standby and change the shared active slot for both domains** during Classic. Check old and new leases and the frame stream, then exercise ARAM and Duel. |

The stable LobbyDO allocates a room code and a private generation. Selecting `ACTIVE_ROOM_SLOT` and inserting the D1 lease is one statement. A room retains its original slot until release, including its replay tail. On an existing deployment, `--all` and `--rooms` first preflight that the standby slot has zero live LobbyDO allocations and zero active D1 `room_leases`; a busy standby blocks replacement until its rooms drain. The script applies the standby Room Worker code immediately and verifies its health. In `--all`, it then uploads the lobby with a 300-second deferred update window. It allows 420 seconds for LobbyDO, QueueDO and BudgetDO to report the new revision before it uploads the edge and verifies the asset fingerprint. Only after health checks succeed does the script conditionally flip `ACTIVE_ROOM_SLOT` while still holding `WORKER_DEPLOY` and confirming zero standby leases. A failed check before the flip leaves the previous slot active. `--edge` refuses to deploy unless the active room slot already matches the edge protocol. To return to older compatible code, run the room deployment from that revision after the standby drains. Never replace a busy slot directly. The guarantee covers planned room updates; an unexpected runtime reset cannot reconstruct an in-memory simulation.

## Public reads and capacity

Cloudflare Static Assets serves hashed bundles, art, portraits, showcase models, audio and fonts directly. Vite writes the shared security, content type and cache rules to `_headers` only in the Worker staging directory. The deployment gate checks that file and the routing list. HTML, release markers, APIs, sockets and voice-bank ranges go through the edge Worker. Home discovery shares a public `/lan` snapshot for two seconds per origin, release and Cloudflare location. Browsers still receive `no-store`.

Migration `0002_ladder.sql` projects existing ranked players into `ladder`. SQLite triggers keep the projection in the same guarded transaction as the account and handle, including writes from a draining room slot. Standings use stars, wins and MMR in descending order, then account ID in ascending order. Only the top 50 and the requesting player's placement are returned.

The lobby Worker accepts three optional decimal settings at deployment. Invalid or omitted values use the defaults. A capacity setting leaves the per-network limits below in place.

| Binding | Default | Range |
| --- | ---: | ---: |
| `MAX_ROOMS` | 64 | 1–4096 |
| `MAX_LOBBY_SOCKETS` | 256 | 1–8192 |
| `MAX_LIVE_SPEECH` | 32 | 1–1024 |

## Matchmaking, room codes and read sessions

`QUEUE_MODE=global` keeps all searches in one SQLite-backed QueueDO. The lobby keeps WebSockets and only contacts the queue for changes or due work. Idle queues have no timer. The first upgrade imports existing parties, searches, ready checks and refusal history into the global pool.

Only `QUEUE_MODE=regional` splits new searches by Cloudflare location hint (`wnam`, `enam`, `weur`, `eeur`, `apac`, `oc`, `sam`, `afr`, `me`). Unknown hints use the global pool. Invitations and regrouping keep a party together in its original pool. A regional match requests the same location for its room. Global matches use the most common known hint among players. Placement is a preference and splitting a small player population can increase wait times.

`ROOM_CODE_LENGTH` defaults to `4`, including leading zeroes. Only `5` and `6` opt into longer codes drawn from digits and uppercase ASCII letters. Deploy compatible clients and drain older room slots before opting in. Older v19 viewers require the original numeric format. Party codes always use four digits. Each Cloudflare TV grant ends with 28 random URL-safe characters after its room code.

`D1_READ_REPLICAS` defaults to `0`. Only the exact value `1` opens a D1 session with `first-primary` per request or durable operation. Reads after writes share the operation’s session. This switch does not provision replicas or enable replication on the database.

## Limits and settlement recovery

Public admission and speech quotas group IPv6 clients by `/64` network prefix (and IPv4 clients by address):

- Each network can have **16** concurrent lobby WebSockets and **3** active rooms. A custom room counts toward the host's network. A matchmade room counts once toward each participating network, even when several players share Wi-Fi.
- Idle guest lobby connections close after **5 minutes**.
- Live TV speech accepts up to **4** concurrent connections per network and **32** in total.
- Per-client Fish Audio usage is capped at **25%** of the daily Fish call and byte budgets, and provider auth or quota errors enforce a **shared cooldown** across isolates via `BudgetDO`.

`RoomDO` persists finished match settlement jobs (account payouts, lobby completion notices and match archives) and retries them idempotently. If any outstanding settlement step still fails after **8 attempts**, the Worker records the remaining uncompleted steps in the private `milky-assets` R2 bucket under `dead-letters/` and advances the queue so later settlements are not blocked.

## Credentials

Set the following secrets on **honor-of-naiwa-edge only** using the Cloudflare secret UI or cf secret management. Keep values out of shell arguments, source, logs, bundles and deployment files. For local development only, an ignored `workers/.dev.vars` can hold development credentials.

| Name | Purpose |
| --- | --- |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Register both exact redirects, `https://honor-of-naiwa.stmharry.io/auth/google/callback` and `https://cf.honor-of-naiwa.stmharry.io/auth/google/callback`. |
| `AUTH_SESSION_SECRET` | Sign sessions and protect one-time grants. Keep this value stable across deployments to preserve signed-in sessions. |
| `FISH_AUDIO_API_KEY` | Provide Fish Audio for authorized HTTP, live and delayed TV commentary. |
| `FISH_AUDIO_ALLOWED_EMAILS` | Comma-separated verified Google addresses. Entries are trimmed and lowercased. Example value is `allowed@example.test,other@example.test`. |
| `FISH_AUDIO_ALLOWED_ACCOUNTS` | Optional comma-separated 24-hex game account IDs, including accounts with older sessions. |

Paid speech requires a valid audience grant and either a listed TV viewer or the current signed-in, listed room host. Everyone else gets Edge, then browser speech. Leaving both lists empty disables Fish, including delayed pre-warming. Transferring the host seat changes eligibility. When a viewer disconnects, the final grant retains its decision for up to 60 seconds under the same policy.

Only the edge sees the lists. A fresh Google login stores a keyed SHA-256 digest of a verified email on the private session record. It never stores the address. Older sessions still work and need one fresh sign-in to qualify by email. Change either list in the edge secrets to update eligibility without a new login. The next authorization under a changed policy refreshes stale decisions from live sessions. Signed-in Pages TVs use a single-use ticket for the account server. Custom TV destinations receive no account proof.

Check `/auth/status` for `enabled`, sign in with a test account after setup, and check paid speech from an authorized TV. Reports omit credentials, private keys, commentary and room codes. Keep the bucket private.
