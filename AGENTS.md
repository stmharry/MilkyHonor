# Working on 奶蛙榮耀 · Honor of Naiwa

A mobile-first 3D MOBA with 18 奶氏家族 heroes. Keep the familiar thumb positions of 王者榮耀 and give the family its own maps, kits and visual identity. Support offline Duel, Classic and ARAM as well as rooms with a shared TV.

## Fast delivery & delegation (default)

When a change has two or more independent layers, agree on their interfaces and file ownership and immediately assign parallel subagents in isolated worktrees. Follow `moonlake-subagent-routing` and the user's model preferences. Keep integration, verification and publishing with the lead. No nested delegation.

### Default fast gate

Run the following once on the active Node runtime. Only add a second Node version for a runtime-specific issue. Run `npm run fonts` first only if you added CJK characters.

```sh
npm test
npm run build && npm run build:server
```

- Pick 1–3 targeted checks for the changed subsystem. Use one browser engine by default. Add `MOBILE_WEBKIT=1` for Safari or WebKit layout, PWA orientation or iOS audio changes. Inspect the relevant captures. Emulation cannot establish physical FPS or iOS audio behavior.
- Use the checks below as change-specific references. Skip unchanged screens. Never run multi-game balance simulations without an explicit request.
- Keep each changelog entry to 3–6 concise bullets. Edit the README or docs only when a contract or rule changes. Report what shipped, verified results and any limits briefly.

### Optional deep-audit tools

- Only on explicit request or for offline or upgrade pipeline changes, build `PREVIOUS_DIST`, run `test:upgrade` or make full before/after matrices with `review:desktop`. Scope `test:layout` and `test:desktop` with `SCREENS`, `VIEWS`, `LANGS` and `CAPTURE`. Keep reports, screenshots, invites and fixtures local.
- Use detailed checks for the affected subsystem or by request. Avoid broad Playwright sweeps across unrelated features.

## Start here

- Use Node.js 22.13+ and npm. Check the branch and preserve other people's work. Keep adjacent projects read-only. Only approved character art, scripts and audio belong here. Leave out adventure lore, White River, private references, local machine paths, model IDs and credentials.
- Write copy in Traditional Chinese first. Supply English and Simplified Chinese in the same change. Keep jokes short, specific to the hero or play and deadpan in the spirit of Naiwa Hub. Skip generic bubble-tea jokes. Use the shared translation helpers and escape player text.
- [Architecture](docs/architecture.md) covers interfaces, timing, saves and network flow. [Art](docs/art.md) covers rigs and silhouettes. [Performance](docs/performance.md) explains how to compare builds. [Sound credits](docs/sound-credits.md) records sources and licenses. See the [README](README.md) for hosting, audio setup and controls.

## Change the owning layer

| Path | Responsibility |
| --- | --- |
| `src/sim/` | Pure deterministic 20 Hz rules, heroes, orders, maps, equipment, fog and bots. Use the match clock and seeded RNG. Keep DOM, Three.js, wall time, network and global mutable match state out. |
| `src/art/`, `src/view/` | Procedural actors, rigs and voice cues, then rendering, quality, camera, effects and Web Audio. Preserve stature, deadpan eyes and readable silhouettes. Dispose match resources. |
| `src/ui/`, `src/home.css` | Menus, dialogs, touch controls, HUD, lobby and draft. Share tokens, panels, buttons and safe-area rules. Keep per-frame work out of menu code. |
| `src/meta/` | Versioned saves, rank, loadouts, Arcana, cosmetics and settlement. Validate stored data and migrate old saves. Award a result once. |
| `src/net/`, `server/` | Prediction, reconciliation and wire types on the client. Rooms, validation, simulation, history, HTTP, WebSocket and speech on the host. |
| `src/broadcast/` | Observer desk, camera direction, commentary, history, standings and reports. Load the field when needed. Keep observer and player views separate. |
| `scripts/`, `tests/` | Build, release, executable browser scenarios, benchmarks and Node tests. Keep fixtures and debug controls outside the shipped client. |

## Equipment and hero checks

Use the [item pricing guide](docs/item-balance.md) and `npm run item:check` for changes to the shop. Prefer static gold budgets, recipe invariants and targeted unit and integration tests. Run multi-game balance simulations, including `scripts/balance.mjs`, only when the user explicitly requests a sweep. This applies to new heroes too.

## Protect the controls

- Keep the logo at top left, hero stage central, round portrait rail below and three entry cards to the right in landscape. Battle opens the battlefield screen. Ranked opens the season hub with lane preferences, party codes, leaderboard and solo practice. Keep host-settled stars and protection separate from practice. ARAM accepts guests. Preserve queue progress through Home, Looks and Loadouts. Keep Join and Watch distinct. Count available rooms only on a visible, local Home screen. Allow portrait on Home, Install, Account, Looks, Loadouts, Record, Skills, Guide, Settings, Ranked setup and the ladder in browsers and installed apps. Keep the manifest orientation at `any`. On touch screens, request landscape on entry to Battlefields, a queue, lobby, draft or battle and on fullscreen there. Cover those pages in portrait with the localized rotation dialog and release the native lock on return to browsing. Release held inputs and keep the WebSocket, audio and WebGL session alive. Exempt fine pointers and spectator TV. Give portraits equal dimensions and prevent flex shrink on WebKit. Use safe insets, dynamic viewport height and 44 × 44 CSS px touch targets. Check two simultaneous touches and native panel scrolling.
- Use the shared game picker, switch and slider in `src/ui/fields.ts`. Keep roles, keyboard focus, touch capture, A/B and directional pad controls in sync. Make every option reachable inside safe insets. Preserve IME entry, paste and selection in real text fields with the shared glass treatment. Keep progression automatic in localStorage. Omit manual file transfers. Do not reintroduce native dropdowns, checkboxes or range controls.
- In landscape, keep rank, prep and wardrobe beside the logo. Allow at least 14 px between the logo, shortcuts and hero bio. Check the 12 px regression floor with safe insets and the controller badge. Share the saved AI level across battlefield selection, Settings → Gameplay and the ranked and ARAM drafts. A new room starts with the chosen difficulty. Later room changes belong to the host.
- Keep the three painted map cards, hero and loadout or ARAM roll reminder, spell, Classic lane, difficulty summary and launch controls together. Check Esc, keyboard focus, shoulder tabs and B with a pair and either sideways half. Preserve the entry point when closing a loadout, draft or room. Launch Solo or Create room with one map choice. A code or QR opens Join directly. Confirm URL-supplied hosts before connecting.
- Keep minimap, wallet and quick buys on the left above the floating joystick. Keep kills, clock and KDA centered at the top. Skills and settings stay at top right. Keep lock portraits, pings and emotes on the right. Preserve the bottom-right attack, minion and tower buttons, three-skill arc, recall, heal, spell and active item. Test aim, cancel, peek and pointer release.
- Poll controllers once per frame. Keep native indices and the single Joy-Con transforms in `src/ui/control/pad.ts`. Share the same sample with the guide, menus and combat. Check both a combined pad and separate halves. A trade, a reconnect or closing a panel must never fire a held skill or attack. Preserve the test view, stick feedback and glyphs on both shop offers.
- Shop order is left categories, scrolling shelf, right details with actions, then six slots and gold below. Patch keyed buttons and slots in place. Category, preset and filter changes can reset the shelf. Leave both order slots and the close control clear of the scrollable attribute strip. Only a new item resets details. Preserve rail scroll, focus, momentum and the joystick. Keep quick buys, preorders, four builds, 67 completed items and atomic swaps consistent with server rules.
- On player death the countdown sits above the recap toggle in a single centered column. Desaturate the 3D scene alone. Keep the shop, map, hands and other HUD elements in color. Check the empty, folded, three-card and expanded recap states at 568 × 320, 852 × 393, 1280 × 800 and 1440 × 900. Respawn, a finale or leaving the match restores full color immediately. TV stays in color.
- In ARAM, show only the tier-colored Draw badge while alive until the player opens it. At 3, 7, 11 and 15 chime once per new hand and count queued draws. Preserve manual choices indefinitely with `until = 0`. A takeover bot gets a fresh second. Opening the shop or Team Signals covers the hand. Death opens pending cards, including a hand dealt while dead. Keep the countdown, recap and purchases clear. Respawn folds any remaining hand.
- Check the Draw badge, manual hand and death deck with all five rivals revealed at 568 × 320 and 852 × 393, including after returning from upright. Narrow mouse windows retain the tall layout. Test U, 1/2/3, D-pad Left, a sideways Joy-Con with ZL/ZR and a horizontal tilt, and two simultaneous touches. A folded hand must leave combat inputs alone. Keep rival and TV frames free of private offers. Inspect all ten public loadouts on TV. Anchor the name, resources and actual count at head height through the 22-hat mesh cap. Classic and Duel have no hands or hats.
- Use `openingGate(mode)` for movement, prediction, buyers, audio and HUD. Duel opens at 3 s, Classic at 5 s and ARAM at 7 s. Bots can buy during the hold. The first wave follows one second after release. Keep host and client gate timing compatible and check earlier protocol rejection. In a room, keep tick zero until all participating renderers signal their first paint or the 35 s limit expires. Opt in only when all players and the host support it. Ignore the TV, drop disconnected seats and never extend the wait on resume. Run `SLOW_START=1 MODE=duel npm run test:multiplayer` to exercise a stalled first draw.
- Preserve five primary pointer downs on the home logo within 2.5 s or match `<time>` within 2 s. This session-only toggle adds no VFX or XP. Round gold to integers and redact the state from opponent and TV snapshots. Keep normal scoreboard gestures intact.

## Rendering checks

Keep collision, sight and brush rules in the simulation. Fit scenery to those rules. Reserve the brightest colors for heroes, aim, damage and objectives. The floor, moving water, silk, leaf and mist shaders use the match clock. Keep particle data, rig poses, effect buffers and label placement scratch space reusable. Keep the gallery's exposure separate from the battle pass. Brush, wakes, koi, wildlife and hit effects use only actors in `Frame.units`. Losing sight must remove a silhouette, its shadow, its wake source and its nameplate together. Use `shutdownBounty` on the public streak for visible nameplates, team sheets and TV. Enemy positions, private kit state and aim stay hidden.

Target iPhone 17/18 and Apple Silicon Macs at 60 FPS. Preserve the rich colors, reflective materials, carved stone and rounded canopies. High Auto and Detail use up to 3× resolution and refresh a soft 2048² directional map every frame. Cast from solid terrain and buildings as well as heroes, bosses, jungle camps and minions. Battery can turn the shadow pass off. Measure draw calls, including shadow draws, without a fixed ceiling.

For a requested deep rendering audit, follow the [camera and benchmark workflow](docs/performance.md#rendering-checks). Inspect all 21 matched stops at mobile and desktop sizes in Chromium and WebKit. Check the edges, wind, brush, tower warnings, bounty pills and moving water. Exercise ordinary and maximum camera distance with outfits, echoes, full waves and ten hat stacks. Verify disposal at each map change and on surface shutdown. Report mean, p95, p99 and peak CPU submission, fenced software completion and actual device FPS separately. Keep the 2.5 ms CPU submission goal.

Warm heroes from public roster identity and cosmetics, with separate poses for each copy. Keep unobserved bodies off the field, including in the shadow pass. Use `npm run test:first-contact` for 5v5 first sight, crossing 10 m, clones and re-entry. Keep the first encounter free of rig builds, mesh resolution changes, shader compilation, new GPU buffers and new textures. Include a rematch and rerun with `CONTACT_ADAPT=1` so a quality drop during the opening countdown cannot skip a shader variant. Run `npm run test:bounties` for player and TV claims and check all three locales.

## Desktop layout checks for optional audits

Use the 1280 × 800 laptop as the starting point. Inspect an actual mouse viewport at 1440 × 900, 1512 × 982 and 1920 × 1080 too. Keep the compact layouts available below 1152 × 680 or 4∶3. Scope mouse-specific sizing to a fine pointer. Check touch, a paired controller and spectator screens independently.

- Keep the hero name and build clear of the drag area. The pedestal needs space between the hero and entry cards. Inspect the battlefield cards and each picker separately. Leave seven complete portraits visible, or nine above 1680 px, and check the carousel at both ends. Test Sigma, Little Frog, the tallest model and the wardrobe with accessories.
- Balance the two teams around the picker in a room. Check the filtered draft, spare heroes, all six spells, difficulty, QR code, leave and ready buttons. Change focus with the controller and keep both the cursor and the button legend visible. Show all three command groups together in the desktop guide. Offer the scroll hint only when the list overflows.
- Keep the scoreboard centered. Leave clearance between quick buy and the joystick, and between the ARAM hand and every action. Show all ten loadouts and all ten result rows. Check both preorders, a full inventory, long English item names, prices and the component tree. The three shop panes stay anchored at the upper left.
- Keep Report, Charts and Teams in order. Sample public gold every five seconds and on the terminal frame. Leave gaps for lost snapshots. Preserve the scoreboard meters during live updates. Exercise all metrics with touch and the D-pad, including an all-zero team and a red-side player. Run `npm run test:charts` with `CHART_LANG=tw`, `en` and `cn`, with and without `MOUSE=1` in both engines.
- Inspect live and delayed spectator views, standings, history and the report. Recheck touch at 852 × 393, 568 × 320 and 1024 × 768 and TV at 1600 × 900. Check the Home and wardrobe stages at 390 × 844 and 430 × 932 with 59 px top and 34 px bottom safe insets. Verify that the rotation notice covers match setup and live play at 393 × 852 and 320 × 568, blocks touch and clears on returning to landscape. Check the spectator and narrow mouse exemptions. Inspect images and geometry together. Overflow candidates include decorative marks and keycaps.

## Audio

- Use the shared AudioContext. On mute or hide, save the song position, stop voices, clear gain automation, suspend the clock and release the audio session. Request playback before resume. Retry on a genuine touch release or click even if an earlier resume is pending. Verify a returned clock after 300 ms and rebuild a stalled graph once during activation or on the next gesture. Abandon interrupted decodes, keep the validated effects sprite and resume one song. Avoid media elements and duplicate loops. Test both stalled and healthy clocks offline.
- Ship only the 54 takes on the nine-hero allowlist. Selection / ultimate / takedown counts are 2/2/3 for Frog, Powder, Little, Sigma and Veil, 2/2/2 for Rabbit and Mai, 2/1/1 for Rooster and 1/1/1 for Soy. The other nine retain combat sounds with zero dialogue requests. Keep `src/art/voices.ts`, packaging and `tests/hero-clips.test.ts` aligned. Use 24 kHz mono 48 kbps CBR MP3 without ID3 or Xing. Keep all 81 sources within 928 KiB and the installed set within 608 KiB. The only long exception is the exact 39,600-byte, 6.60 s Rabbit selection master. Never re-encode it.
- Keep the 45 CC0 cues in `sfx-sprite.mp3`, the pooled mixer, procedural fallback and credits together. Four core songs and the victory and defeat cues install offline. Keep both result tracks out of the 14-song picker and loop only their bodies. Ten more cache on first play. Preserve Auto and per-track choices and release old decoded buffers.
- Measure decoded music at −16 LUFS, aim for ≤−1.5 dBTP and respect the quieter legacy track’s gain trim. The music bus uses 0.82× in battle and a single −5 dB dip during speech, takedowns and finales. Schedule with the audio clock. Keep the 35 ms attack and 300 ms recovery, and release every hold on stop, failure or completion. Choose `measure:mix`, `test:music`, `test:voice-play` or `test:sfx` for the affected audio path.
- Arrange only supplied or original music. Keep the roll-call rhythm, contour and phrase landmarks recognizable. Change the scale, harmony, groove, ornament and touch for each style. Give Bhangra slides and a drone, Matsuri pentatonic tension, Latin minor cadences, swing enclosures, funk blue thirds, jig modal turns and Eurobeat minor-key lift. Audition the actual encoded file and check its loop, loudness, headroom and size. Keep editable sources private.
- TV speech uses Fish Audio `s3-pro`, then Edge, then Web Speech. Normalize Traditional Chinese to Simplified Chinese and space Latin/CJK boundaries only for synthesis. Keep provider config and the persistent cache on the host. Autoplay blocking needs an unlock gesture. Preserve pending speech. Only distinct resolved voices may overlap. Keep routine calls measured and allow a genuine peak to fade an analyst out gently. Clear both channels on mute or timebase changes.

## Rooms, updates and releases

- Only the host can change the battlefield in a room. Check all seats before a change. Preserve room code, identity and difficulty, clear stale bans and ready flags and refresh mode-specific builds. Refuse changes during a draft, after a deal or while anyone is absent or still in settlement. A third player must never be dropped to make a Duel fit.
- The host is authoritative. Validate HTTP hosts, origins, paths, body sizes, WS payloads, rates and room permissions before applying commands. Support trusted LAN HTTP/WS and Tailscale HTTPS/WSS. Allow additional DNS names explicitly through `MILKY_HOSTS`. Keep secrets out of client builds, logs and archives. The last 200 finished room games live in `~/.local/share/milky-honor/matches.json`. Use isolated history in tests.
- Run `npm run fonts` after adding Chinese characters. Commit the changed glyph subsets. The offline coverage test checks labels as well as visible text.
- Update both ends and bump `VERSION` in `src/net/protocol.ts` for incompatible wire changes. Test disconnects, backfill, resume, redaction and both TV delays. Use relative paths for Pages under `/MilkyHonor/` and for root LAN hosting.
- The HTTP client checks the release marker directly. HTTPS also uses the scoped worker. Verify asset hashes before reuse. Preserve the previous offline install during a partial rollout. Keep the reload guard, defer reload in a match and leave unrelated caches alone.
- For authorized releases, update the version, lockfile and changelog. Push tested changes to `main` and build the release from the clean commit. Run `npm run publish:pages` only for `stmharry/MilkyHonor`. It atomically publishes the tag and `gh-pages`. Verify the live version, assets and worker with `SITE=https://www.stmharry.io/MilkyHonor/ npm run verify:pages`. Limit service deployments to authorized hosts.
- Deploy [production on Fly.io](https://honor-of-naiwa.stmharry.io/) only when Harry explicitly requests it. From a clean checkout of the requested commit, run `flyctl deploy --ha=false --build-arg GIT_REV="$(git rev-parse HEAD)"` locally. Verify `/health` and the revision in `/build.json`.
