# Cloudflare hosting

Only `honor-of-naiwa-edge` has public domains. [Production](https://honor-of-naiwa.stmharry.io/) and [staging](https://cf.honor-of-naiwa.stmharry.io/) share the same four Workers, room directory, `milky-db` D1 database and private `milky-assets` R2 bucket. Each host uses its own cookies and Google callback. GitHub Pages uses the production room service. LAN runs through `npm run lan`.

## Local development

Use Node 22.13+ for LAN. The pinned cf 1.4.0 CLI requires Node 22.19+ (tested with Node 26). From the repository root run the following commands.

```sh
npm ci
npm run build
npm run build:server
npm test
npm run test:cf
npm run dev:cf
```

Build the client again after editing it. The local server applies migrations to **local** state, serves the built client, and runs all four Workers. Auth is disabled when its three settings are absent. Without a Fish key, authorized TVs can use Edge speech, then browser speech. The tests use isolated workerd instances, synthetic accounts, temporary storage and local provider fixtures. They require no credentials. `npm run build:cf` combines the client build, Worker typecheck and production bundle.

## Rolling updates

Use a clean checkout and the authenticated Cloudflare account. The deployment script checks the target, release inventory and hashes, applies pending migrations, and uses a time-limited D1 deployment lock. Keep migrations additive while both generations serve clients.

Cloudflare requires an account Workers namespace before the first upload. Keep the individual workers.dev and preview URLs disabled. Initial DNS and TLS provisioning can take several minutes. If the upload succeeds and the first health check times out, use `npm run verify:cf -- --assets` once the production certificate is active. Repeating `--all` on an existing deployment rotates the room slot.

| Command | Effect |
| --- | --- |
| `npm run deploy:cf -- --all --dry-run` | Build and validate the private bootstrap, both slots, full coordinator and edge without publishing. |
| `npm run deploy:cf -- --all` | First deployment establishes all private bindings before routing HTTP traffic. Later deployments update the lobby, frontend and standby, then switch new allocations. |
| `npm run deploy:cf -- --edge` | Refresh just the assets, APIs and speech service. No room or coordinator code changes. |
| `npm run deploy:cf -- --rooms` | Check the standby has drained, deploy it, verify health, then compare and swap the allocation slot. |
| `npm run deploy:cf -- --lobby` | Update only the coordinator and budget classes. |
| `npm run verify:cf -- --assets` | Compare every published file in the release inventory, service worker, headers, version, APIs, anonymous access and a byte range. |
| `npm run verify:cf -- --staging --assets` | Check the staging origin instead of the default production origin. The flag also works with `--rooms`. |
| `npm run verify:cf -- --rooms` | Additionally play a short session in all three modes with seat recovery, fog and delayed TV. |
| `npm run verify:cf -- --flip` | **Deploy the standby and change the shared active slot for both domains** during Classic. Check old and new leases and the frame stream, then exercise ARAM and Duel. |

The stable LobbyDO allocates a four-digit code and a private generation. Selecting `ACTIVE_ROOM_SLOT` and inserting the D1 lease is one statement. A room retains its original slot until release, including its replay tail. A failed health check before switching leaves the previous allocation active. A busy standby blocks replacement. Let those rooms drain before retrying. To return to older compatible code, run the room deployment from that revision after the standby drains. Never replace a busy slot directly. The guarantee covers planned room updates. An unexpected runtime reset cannot reconstruct an in-memory simulation.

## Credentials

Set the following secrets on **honor-of-naiwa-edge only** using the Cloudflare secret UI or cf secret management. Keep values out of shell arguments, source, logs, bundles and deployment files. For local development only, an ignored `workers/.dev.vars` can hold development credentials.

| Name | Purpose |
| --- | --- |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Register both exact redirects, `https://honor-of-naiwa.stmharry.io/auth/google/callback` and `https://cf.honor-of-naiwa.stmharry.io/auth/google/callback`. |
| `AUTH_SESSION_SECRET` | Sign sessions and protect one-time grants. Preserve the existing signing value when migrating saved sessions. |
| `FISH_AUDIO_API_KEY` | Enable the paid HTTP and live streams. Only validated TV grants can use them. |

Check `/auth/status` for `enabled`, sign in with a test account after migration, and check paid speech from an authorized TV. Reports omit credentials, private keys, commentary and room codes. Keep the bucket private.

## Later data transfer

A release does not read Fly, transfer accounts or change production routing. Plan a separately authorized write freeze and drain both services. Use a private directory outside the repository (mode 0700) and retain each backup and its SHA-256 separately. The export includes private account and session material. The importer needs the source signing secret via the environment for a session-bearing archive.

```sh
node --import tsx scripts/migrate-fly-to-cf.mjs --help
node --import tsx scripts/migrate-fly-to-cf.mjs export --source "$OFFLINE_DATA" --backup "$BASE" --tts
node --import tsx scripts/migrate-fly-to-cf.mjs import --backup "$BASE" --dry-run
```

The optional live export requires both `--fly-app honor-of-naiwa` and `--allow-fly-read` instead of `--source`. Use it only after explicit authorization. Dry runs verify the backup locally and print row counts, balances, stars, MMR, friends, gifts, matches and digests. They make no Cloudflare requests.

For a separately approved import use a scoped `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, and R2 S3 credentials `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` (optional `R2_SESSION_TOKEN`) in the environment. Replace `--dry-run` with `--apply --confirm-drained --sha256 "$VERIFIED_SHA256"` after verifying the totals and drain. R2 writes are create-only with byte verification. D1 guards and a receipt protect the matching baseline. Repeat the same command after an interruption. For a delta, export a fresh backup and pass `--previous "$BASE"` with the new `--backup` for both the dry run and application. Resolve any staging conflicts before retrying. Compare the final checksums and test logins before any independent DNS change.
