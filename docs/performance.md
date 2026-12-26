# Performance measurements

## 1.7.0 → 1.8.0

Opening a TV invite now loads the standings and connection controls first. Three.js, the 3D field and live commentary arrive when a match starts. Direct TV startup used **77.8% less JavaScript**. Home gained 3,026 bytes of JavaScript and the complete offline script set grew 0.6%. On LAN, the host compressed JS and CSS to about one third of their previous transfer size.

The **20 Hz room workload** got faster on both maps. A Classic tick including both team streams and a shared observer feed took 1.52 ms on average. ARAM took 0.83 ms. Player and spectator delta sizes stayed the same. The isolated Classic step rose 4.5% in this room run and fell 2.2% on the longer seed-186 simulation. The main savings come from team views and snapshot processing. We kept AI timing, events, cooldowns and the rolling spectator history intact.

Twenty visible actors needed **28 fewer draw calls** with unchanged triangle counts. On SwiftShader the steady completed frame still took about 144 ms. Sustained submission p95 rose from 2.2 to 2.3 ms. This is a software rasterizer, well outside the 16.7 ms budget for 60 fps. Physical iPhone frame rate, battery use and GPU memory remain unmeasured.

### Paired results

| Measurement | v1.7.0 | v1.8.0 | Change |
|---|---:|---:|---:|
| Entry module (B) | 69,227 | 68,415 | -1.2% |
| Home JS (B) | 976,075 | 979,101 | +0.3% |
| Home JS, gzip (B) | 301,994 | 302,761 | +0.3% |
| Spectator JS (B) | 1,355,346 | 300,856 | -77.8% |
| All offline JS (B) | 1,595,031 | 1,604,013 | +0.6% |
| Home visible (ms) | 292.3 | 266.6 | -8.8% |
| Spectator visible (ms) | 109.5 | 55.1 | -49.7% |
| First match (ms) | 1,292 | 1,246.7 | -3.5% |
| Rematch (ms) | 892.3 | 840.5 | -5.8% |
| Draw calls per frame | 80.5 | 52.5 | -34.8% |
| Triangles per frame | 274,629 | 274,629 | 0% |
| Sustained submission (ms) | 1.679 | 1.623 | -3.3% |
| Sustained submission p95 (ms) | 2.2 | 2.3 | +4.5% |
| Sustained software frame (ms) | 144 | 143.9 | -0.1% |
| Sustained frame p95 (ms) | 169.6 | 167.1 | -1.5% |
| Simulation step (µs) | 379.1 | 370.9 | -2.2% |
| Team view (µs) | 197.2 | 177.3 | -10.1% |
| Allocation per step + view (B) | 560,539 | 556,035 | -0.8% |
| Music PCM during play (MiB) | 50.33 | 31.49 | -37.4% |
| Music PCM at track change (MiB) | 69.08 | 31.49 | -54.4% |
| Spectator JS, gzip (B) | 458,508 | 119,247 | -74% |
| LAN scripts and styles (B) | 1,772,639 | 607,838 | -65.7% |
| SW upgrade (ms) | 752.6 | 393.8 | -47.7% |
| Upgrade transfers (B) | 6,243,116 | 2,063,900 | -66.9% |
| Upgrade requests | 77 | 35 | -54.5% |
| Hero clips before combat | 5 | 2 | -60% |
| Effect sources | 300 | 300 | 0% |
| Effect gains | 300 | 10 | -96.7% |
| Effect panners | 240 | 8 | -96.7% |
| Classic step (µs) | 391.8 | 409.5 | +4.5% |
| Classic team view (µs) | 176.6 | 157.8 | -10.6% |
| Classic team snapshot (µs) | 418.1 | 275 | -34.2% |
| Classic TV capture (µs) | 649.4 | 444.6 | -31.5% |
| Classic server tick (µs) | 1,954.5 | 1,515.1 | -22.5% |
| Classic server tick p95 (µs) | 2,966.9 | 2,445 | -17.6% |
| Classic player delta (B) | 1,577.5 | 1,577.5 | 0% |
| Classic TV delta (B) | 2,362.2 | 2,362.2 | 0% |
| Classic draw calls | 80.5 | 52.5 | -34.8% |
| Classic floor RGBA (MiB) | 18.06 | 18.06 | 0% |
| Classic active JS heap (MiB) | 7.79 | 7.55 | -3.1% |
| Classic JS heap after exit (MiB) | 6.06 | 5.87 | -3.1% |
| ARAM step (µs) | 188.1 | 177.9 | -5.4% |
| ARAM team view (µs) | 82.8 | 71.7 | -13.4% |
| ARAM team snapshot (µs) | 268.5 | 168 | -37.4% |
| ARAM TV capture (µs) | 420.5 | 306.6 | -27.1% |
| ARAM server tick (µs) | 1,129.7 | 829.2 | -26.6% |
| ARAM server tick p95 (µs) | 1,792.9 | 1,357.2 | -24.3% |
| ARAM player delta (B) | 1,353.2 | 1,353.2 | 0% |
| ARAM TV delta (B) | 1,990.1 | 1,990.1 | 0% |
| ARAM draw calls | 82 | 54 | -34.1% |
| ARAM floor RGBA (MiB) | 9.19 | 6.75 | -26.5% |
| ARAM active JS heap (MiB) | 7.56 | 7.33 | -3% |
| ARAM JS heap after exit (MiB) | 5.99 | 5.81 | -3% |

### What the numbers cover

- **Builds.** The runs used commits `b8f0e8f` and `616e490`, Node 22.23.4, Chromium 148.0.7778.96, Playwright and SwiftShader on the same Intel Xeon 6975P-C. Browser processes had four logical CPUs. The server script ran on a separate two-CPU affinity set. Reproduction on another machine will give different timings.
- **Navigation and rendering.** Three fresh contexts per route, 844 × 390 at DPR 1, local production origin, service workers blocked for startup timing. The 20-actor scene uses ten heroes and ten minions. Sustained timing uses 12 warmup frames and 180 measured frames. A pixel readback fences completed frames. Submission time only measures work through dispatch. The heap sample is the median of three Chromium JS heap readings after explicit collection. Every disposed scene reported zero geometries. Driver allocations and audio buffers are outside that heap measurement.
- **Network.** LAN bytes sum the code and stylesheet bodies served with gzip requested. Both update trials started with the same installed 1.6.2 distribution. A local origin delayed each response by 25 ms. The table uses the median of three Chromium upgrades. It includes the worker and request bodies without HTTP headers. A separate 1.7.0 → 1.8.0 browser rehearsal retained an open draft, reused downloaded music and tested a broken release, a stale worker and an offline invite. The idle update check now reads a 56-byte version marker. The full 1.7.0 inventory was 18,979 bytes.
- **Audio.** The PCM figures count distinct 48 kHz decoded buffers reachable by the soundtrack during one pass through all 14 songs, including the incoming buffer at track changes. Browser and driver copies are unknown. The mixer test plays 30 groups of ten effects, eight panned. It counts actual Web Audio node creations. The first-tap tests use offline recordings with a simulated activation restriction and a missing state event. They cannot verify a physical silent switch or the operating system's Now Playing interface.
- **Simulation.** The standalone run takes the median of seven 2,400-tick Classic trials at seed 186 with an alternating team view. The room test takes the median of five 1,200-tick runs at seed 157 per map with ten bots, both 20 Hz player streams and a 10 Hz spectator stream. A server tick excludes client decoding and expansion, physical socket I/O and wall-clock scheduling. Delta values are mean UTF-8 bytes per packet. A separate two-minute Classic run delivered 35,211 bytes per player per second in both builds.
- **Correctness.** The seed-186 world and views digest matched. Every tick of the separate 1,200-tick Classic, ARAM and Duel runs also matched across releases, including team views, the reconstructed wire state and the 10 Hz spectator frames. These fixed-seed checks complement the unit, live room and browser tests. They cover specific input histories.

### Reproducing the comparison

Use a clean build of each release and a common 1.6.2 `dist` directory. For the old version, copy this release’s `scripts/profile-*.mjs` measurement scripts into a disposable source copy so both runs use the same instruments. Install dependencies with `npm ci`, run `npx playwright install chromium` and then `npm run build`. Set `SHOTS` to a separate absolute output directory for each version and `PRIOR` to the absolute path of the common 1.6.2 distribution.

```sh
node --expose-gc --import tsx scripts/profile-simulation.mjs
node --expose-gc --import tsx scripts/profile-match.mjs
EVERY_TICK=1 node --import tsx scripts/profile-match.mjs
node --import tsx scripts/profile-browser.mjs
SUSTAINED=1 node --import tsx scripts/profile-browser.mjs
PROBE=1 node --import tsx scripts/profile-browser.mjs
node --import tsx scripts/profile-extras.mjs "$PRIOR"
node --import tsx scripts/profile-music.mjs
npm run measure:traffic
npm run measure:deadlines -- 240
```

Run `npm run profile:report -- "$BEFORE" "$AFTER" "$REPORT"` with the two result directories and a separate output path. It checks the workloads and digests before writing `metrics.json`, `metrics.md` and `comparison.html`. The browser probes use local assets only.

---

## Earlier Classic 5v5 measurements

These measurements compare the 1.3.0 and 1.4.0 clients on the same Linux host. They cover a first visit, an offline install, a fresh arena, a rematch, combat and the shared simulation. They do not establish a frame rate on a phone, tablet or MacBook.

### How to read the results

- **First visit.** Home requests 38.6% less JavaScript. The entry module is only one part of that load. A spectator invitation skips the player screens. Full offline installation saves all the split screens and costs 1.6% more JavaScript overall.
- **First match.** Canvas can defer work until WebGL reads its pixels. Issuing the drawing commands was 1.7× as fast. Painting, uploading and reading the completed texture together were 26.7× as fast. The fivefold target was reached for the usable floor, but the command call alone fell short.
- **Rematch.** The floor stays in memory, even when a new room sends a fresh copy of the same layout. The rest of the scene still has to open. The first completed frame took 812.7 ms on a rematch. A cold page load discards this cache.
- **Rendering.** Submitting an early frame took 0.475 ms more on average. That increase did not persist. In the longer 180-frame sample, mean submission fell from 1.625 to 1.321 ms. Waiting for the full frame to finish got faster in both tests. These software-rendered measurements cannot establish 60 FPS on physical hardware.
- **Visibility.** All ten hero rigs survived the nine-second fog interval in the stress test. The next wave reused ten minions. Hidden units still have to pass the same visibility rules before they can draw. Backgrounding the page drops inactive floor canvases.
- **Audio.** The local hero's first ultimate and kill line were ready in memory after an unlocked opening. The numbers below end when Web Audio schedules a sound. Speakers, Bluetooth, browser autoplay restrictions and the availability of a real vibration motor are outside this test.

### Results

| Measurement | v1.3.0 | v1.4.0 | Change |
|---|---:|---:|---:|
| Entry module (B) | 869,494 | 34,907 | -96% |
| Entry, gzip (B) | 346,893 | 15,365 | -95.6% |
| Home JS (B) | 1,532,392 | 940,315 | -38.6% |
| Home JS, gzip (B) | 520,728 | 289,830 | -44.3% |
| Spectator JS (B) | 1,532,392 | 1,320,672 | -13.8% |
| All offline JS (B) | 1,532,392 | 1,557,067 | +1.6% |
| Home visible (ms) | 279.8 | 258.2 | -7.7% |
| Spectator visible (ms) | 203.6 | 83.7 | -58.9% |
| Floor commands (ms) | 49.8 | 29.4 | -41% |
| Floor ready in WebGL (ms) | 4,538.9 | 169.9 | -96.3% |
| Rematch floor commands (ms) | 47.3 | 0.1 | -99.8% |
| First match (ms) | 5,846.3 | 1,266.5 | -78.3% |
| Rematch (ms) | 5,539.7 | 812.7 | -85.3% |
| RGBA floor (MiB) | 37.3 | 18.1 | -51.6% |
| Floor fills | 51,074 | 2,209 | -95.7% |
| Floor gradients | 1,719 | 13 | -99.2% |
| Draw calls per frame | 99 | 80.5 | -18.7% |
| Triangles per frame | 412,109 | 274,629 | -33.4% |
| JS update without WebGL (ms) | 0.278 | 0.244 | -12.4% |
| Initial frame submission (ms) | 2.014 | 2.489 | +23.6% |
| Initial software frame (ms) | 170 | 143.3 | -15.7% |
| Sustained submission (ms) | 1.625 | 1.321 | -18.7% |
| Sustained submission p95 (ms) | 2.3 | 1.8 | -21.7% |
| Sustained software frame (ms) | 172.8 | 140.6 | -18.6% |
| Sustained frame p95 (ms) | 184.9 | 155.8 | -15.7% |
| Fog return submission (ms) | 173.7 | 2 | -98.8% |
| Hero rebuilds per return | 10 | 0 | -100% |
| Minion rebuilds per wave | 10 | 0 | -100% |
| Font writes in 60 frames | 1,680 | 180 | -89.3% |
| Overlay gradients in 60 frames | 60 | 0 | -100% |
| Simulation step (µs) | 827.6 | 400.7 | -51.6% |
| Team view (µs) | 518.5 | 199.2 | -61.6% |
| Allocation per step + view (B) | 2,781,531 | 558,847 | -79.9% |
| Ultimate cue to start (ms) | 90.5 | 0.3 | -99.7% |
| Kill cue to start (ms) | 88.8 | 0.1 | -99.9% |
| Portraits on first reveal (of 9) | 5 | 9 | +80% |

### Test conditions

The browser runs used Chromium 148.0.7778.96 with Playwright and SwiftShader on an Intel Xeon 6975P-C. Browser processes shared four logical CPUs. Simulation runs used one logical CPU and Node v22.23.4. Each version used the same scripts, CPU affinity, seed and dependency versions. Neither browser benchmark ran alongside another rendering workload.

- **Loading.** Three fresh contexts per route, 844 × 390 CSS pixels at DPR 1. The production site ran over loopback with service workers blocked to isolate first navigation. The observer records the first mounted screen after the loading cover clears. Bundle sizes count unique JavaScript files requested by that route. Gzip sums independent file compressions. The offline row includes every precached JavaScript module. It excludes the worker, fonts, styles, voices and images. The procedural 3D model code is included.
- **Terrain.** A test-only build instruments the production classes. Three independent cold pages measure the Classic floor at Auto quality. The command timer ends when `paving()` returns. The second timer uploads that canvas to WebGL and reads one pixel from the resulting framebuffer. This forces deferred work to finish. The texture shrinks from 3,128² to 2,176² on compact screens. RGBA counts one canvas, excluding driver storage. The drawing operation counters run on a separate page.
- **Scene.** Three cold pages each create a battle, dispose it, then open another battle using the same surface. Times run from construction through a readback after the first draw. The game object and initial team view already exist. Draft, network waits, shader work already done by Home, assets on the wire and the opening countdown are outside this interval.
- **Combat.** The fixed scene includes ten heroes, ten minions and repeated damage events. Draw calls, triangles, submission and completed frame times are arithmetic means of 36 frames, with two warm-up draws per trial. Every completed frame includes a forced readback. This serializes the renderer. The separate JS-only measurement replaces the WebGL draw with an empty function, runs 16 updates per batch and reports the median per-update cost. Auto uses compact 512² shadows on alternate stable frames here. Detail uses 1,024² each frame and Battery skips dynamic shadows. Those two modes also run as separate checks.
- **Sustained combat.** A second test on a fresh page draws the same 20 actors, warms up for 12 frames and times another 180 consecutive frames. It reports the mean and the nearest-rank 95th percentile for submission and for the complete software frame. The submission timer includes CPU work and handing commands to WebGL, while the completion timer also waits for the pixels.
- **Re-entry.** Each trial hides all units for nine simulated seconds, changes the minion IDs, and brings the group back three times. The fog timer ends at draw submission. Rebuilds count calls to the hero and minion factories. Overlay writes are counted over 60 warmed frames, separately from timing.
- **Simulation.** Each trial advances 2,400 ticks using seed 186 and ten bots. One team view follows each tick, alternating sides. Timings use medians of seven trial means after two warm-up runs. A separate V8 sampling profile includes objects reclaimed by both major and minor collections. The allocation row is the median of three estimates at a 32 KiB sampling interval, divided by the tick count. It measures allocation traffic and cannot be used to infer retained heap size.
- **Equivalence.** The hash covers the complete world and both teams' views every 20 ticks. Both versions produced `412f38c0a11246c18f3002d746e615e022894b145799f311f8edb764ddf42154`. This checks one deterministic match. The unit tests separately exercise visibility, recap isolation, target priority, statuses and input handling.
- **Media.** Three fresh pages each add 80 ms to voice and portrait requests. After an activating gesture and 600 ms of warm-up, the test measures the delay from a confirmed event to `AudioBufferSourceNode.start()`. It waits for the ultimate to finish before sending the kill. The seeded roster contains nine distinct portraits. The count records images with pixels available on the first reveal. All ten slots still obey fog of war.

Unless specified otherwise, times are medians. The browser timer has finite resolution. A value below 0.1 ms does not imply instantaneous execution. The report uses unrounded values to calculate changes.

### Reproduce

Use a clean 1.4.0 checkout with the 1.3.0 tag available, Node.js 22.13 or newer, npm, Git, and a POSIX shell. Run the two versions sequentially on the same machine. On Linux, prefix the browser and simulation commands with `taskset -c` and the same four or one available CPU IDs respectively. Keep the host idle during both runs.

```sh
set -eu
npm ci
npx playwright install chromium
npm run build
root="$PWD"
before="$(mktemp -d)"
results="$root/test-results/compare"
git archive v1.3.0 | tar -xf - -C "$before"
ln -s "$root/node_modules" "$before/node_modules"
cp scripts/profile-*.mjs "$before/scripts/"
(
  cd "$before"
  npm run build
  SHOTS="$results/old" node --expose-gc --import tsx scripts/profile-simulation.mjs
  SHOTS="$results/old" node --import tsx scripts/profile-browser.mjs
  SUSTAINED=1 SHOTS="$results/old" node --import tsx scripts/profile-browser.mjs
)
SHOTS="$results/new" npm run profile:simulation
SHOTS="$results/new" npm run profile:browser
SUSTAINED=1 SHOTS="$results/new" npm run profile:browser
npm run profile:report -- "$results/old" "$results/new"
```

The report command writes `metrics.json`, `metrics.md` and `comparison.html` in the second directory. It rejects mismatched simulation hashes and incomplete trials. For a quick functional check, use `QUICK=1` with the browser command on both versions. The short run has too few samples for release comparisons.

For offline verification, run `npm run test:split` and `npm run test:upgrade -- "$before/dist"` from the 1.4.0 checkout. The split test shuts down its origin. The upgrade test serves mismatched files, then replaces the active worker during a draft and blocks network access. It opens the new release in a second offline tab, then exercises the old draft’s screen imports, a portrait and a ranged voice request before reloading into the replacement. Both tests use local origins only. Set `MOBILE_WEBKIT=1` to repeat each test in Playwright WebKit with an iPhone 13 viewport.
