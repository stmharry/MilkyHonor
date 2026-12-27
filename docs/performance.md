# Performance measurements

## 1.17.0 → 2.0.0

In a fixed Classic team fight the new battlefield used **28 draws per frame on average**, down from 53.5. Peak draws fell from 72 to 33. The mean time to update and submit the scene fell from 1.801 ms to **1.683 ms**. The 95th percentile rose from 2.4 ms to **2.5 ms**, right at the target. In both versions 173 of 180 frames met the CPU target. The first few frames cost more. Maximum submission in the steady sample fell from 6.2 to 5.2 ms.

**60 FPS remains a device target.** A device has 16.67 ms for an entire 60 Hz frame. Submission covers the update and dispatch to WebGL. It excludes GPU completion, input, a full game tick, HUD layout and the browser compositor. The fenced timings below include a blocking readback on SwiftShader, a CPU rasterizer. They cannot predict how fast a phone GPU will finish.

### Scope and tradeoffs

- The paired builds used `94dd9a3` and `c5237cd`. The latter contains the production renderer. Subsequent changes cover documentation, test scripts and the width of the track picker in narrow settings dialogs. The comparison spans the 1.17.1 lobby and death-screen patch as well. The intervening patch left the 3D renderer unchanged.
- A single Linux allocation ran the baseline then the candidate serially on the same eight logical CPUs of an Intel Xeon Gold 6530. Both used Node 22.24.0, Playwright 1.66.1, Chromium 148.0.7778.96, SwiftShader and an 844 × 390 touch viewport at DPR 1. The browser reached a loopback origin. Startup trials blocked service workers. Small timing differences can reflect host load.
- Each sustained sample advanced ten heroes, ten minions and repeated combat events. It warmed up for 12 frames then timed 180 with fixed simulation-time increments. The 95th percentile is the 171st sorted value. The shorter Auto trials used three fresh contexts, two warmup frames and 12 measured frames each. Their initial submission mean was 2.747 ms. The map-specific probes also sampled 12 frames per scene in each of three contexts, with forced collection around the heap readings. ARAM averaged 31 calls, peaking at 36.
- The 3D pass uses ACES tone mapping without a fullscreen color pass. Water shares the floor draw. The three particle densities share one instanced draw. Terrain groups outside the camera frustum are culled. Soldiers of each type share geometry and a pose texture across both teams. Hero copies, cosmetics, ground rings, shadows and hats use separate batches. The height limit on the hat meshes leaves the real count visible.
- The added scenery and batched actor paths increased the offline script set by 54,001 bytes. First match readiness increased by 7.7 ms and rematch readiness by 24.4 ms. The JS-only update rose by 0.019 ms. Retained JS heap after leaving a match increased slightly. Each map exit check permits the current floor pair and one renderer lookup texture. It requires zero tracked materials, geometries and overlay canvases. Closing the surface releases the remaining textures.
- The upgrade rows start with the same 1.16.0 install and a 25 ms request delay. The 2.0.0 update replaced more code and style bundles, including chunks with changed dependency references. It transferred 854,730 more bytes in that workload. The separate direct 1.17.1 upgrade check in both engines reused unchanged music and hero clips and tested partial rolls, worker recovery and offline play.
- The offline simulation took the median of seven 2,400-tick Classic runs with seed 186 and alternating team views. The room workload used five 1,200-tick runs with seed 157. The world and view digest matched. A separate every-tick run also matched across Classic, ARAM and Duel, including both team streams and the observer feed. No collision, steering or combat changes were required.

### Adaptive quality

| Mode or step | DPR cap | Scene pixel cap | Shadow map | Detail |
|---|---:|---:|---|---|
| Detail | 2 | 4,000,000 | 1024 | Full shading, every frame |
| Auto, high | 2 | 2,550,000 | 1024, 512 on compact screens | Full surface detail, alternating shadow refresh |
| Auto, middle | 1.5 | 1,600,000 | 512 | Fewer surface samples and fewer particles |
| Auto, low or Battery | 1.125 | 1,000,000 | Off | Essential geometry, sparse particles and contact shadows |

Auto measures windows of at least 1.1 seconds. Two consecutive windows below 48 FPS drop one step. A stable 30 Hz cadence with low CPU usage can keep the middle step. Recovery requires at least nine windows above 55 FPS and takes longer if an upgrade quickly failed. The overlay keeps a separate resolution floor for readable text. Camera cuts and changes to the visible casters refresh the shadow map immediately when shadows are enabled.

### Temporary allocations

A separate local Chromium run sampled the JS update path with WebGL submission disabled. After loading the fight and four rendered frames, each run warmed up for 240 updates, forced collection and sampled the next 512 updates at 1,024-byte intervals. The profiler included objects collected during the sample. The table gives the median of three alternating runs per version. These are estimates of temporary allocation traffic, separate from retained heap or bytes per simulation tick.

| Sampled bytes per update | 1.17.0 | 2.0.0 | Change |
|---|---:|---:|---:|
| Classic | 96,924 | 49,176 | −49.3% |
| ARAM | 94,200 | 43,989 | −53.3% |

The renderer reuses joint transforms, pose tables, particle attributes, effect vertices, label rectangles and fog buffers. The sample still includes temporary allocations in update, label and effect paths, the test driver and runtime. It does not establish allocation-free frames.

### Camera and crowd checks

The ordinary tour visited 21 positions, covering both boss pits and both buff camps, the fog boundary, a five-on-five river fight, the bridge gates and shrines, ten hat stacks and the Duel causeway. We inspected 84 matching Auto pairs at 852 × 393 and 1440 × 900 in Chromium 148 and WebKit 27.2. The full three-setting sweep sampled three frames at each of 252 positions to cover shadow refresh and reuse.

Six additional stress scenes include 60 soldiers from five classes, seven accessory designs, overlapping spells and eight copies of Tea. The echo scene adds 18 copies of Little Frog for 36 hero bodies in two palettes. The bridge test gives each real hero 50 hats. The ordinary crown scene checks that all ten ×50 counters actually reach the canvas. The extra runs cover 852 × 393 and 1440 × 900 at ordinary zoom and 852 × 393, 1600 × 900 and 1920 × 810 at the farthest 38-unit camera span. A 32∶9 check at 1280 × 360 repeats that span in Detail and Battery.

| Peak WebGL calls including shadow passes | Classic | ARAM | Duel |
|---|---:|---:|---:|
| Ordinary tour, Auto and Detail | 39 | 49 | 15 |
| Ordinary tour, Battery | 29 | 39 | 13 |
| Crowded fight at normal zoom, Auto and Detail | 55 | 67 | — |
| Crowded fight at normal zoom, Battery | 41 | 50 | — |
| Crowded fight at maximum zoom, Auto and Detail | 69 | 67 | — |
| Crowded fight at maximum zoom, Battery | 60 | 52 | — |
| Crowded 32∶9 overview, Detail | 69 | 70 | — |
| Crowded 32∶9 overview, Battery | 66 | 57 | — |

The 70-call ceiling held for these scenes. Each check accounts for all color and shadow draws. Battery permits no shadow pass. The other tiers only permit rigs and their copies, towers, crystals and bosses to cast. The team fight at maximum zoom is a draw-count stress test. Its large geometry load and crowded labels make it a poor proxy for ordinary play. The captured views cannot establish a worst case for every possible camera position or timing sequence.

### Full paired results

| Measurement | v1.17.0 | v2.0.0 | Change |
|---|---:|---:|---:|
| Entry module (B) | 87,908 | 87,986 | +0.1% |
| Entry, gzip (B) | 33,506 | 33,539 | +0.1% |
| Home JS (B) | 1,013,564 | 1,017,635 | +0.4% |
| Home JS, gzip (B) | 317,561 | 318,933 | +0.4% |
| Spectator JS (B) | 331,407 | 331,485 | +0% |
| All offline JS (B) | 1,719,753 | 1,773,754 | +3.1% |
| Home visible (ms) | 486.2 | 492.7 | +1.3% |
| Spectator visible (ms) | 110 | 107.6 | -2.2% |
| Floor commands (ms) | 40.9 | 37.8 | -7.6% |
| Floor ready in WebGL (ms) | 239.3 | 249.4 | +4.2% |
| Rematch floor commands (ms) | 0.2 | 0.1 | -50% |
| First match (ms) | 1,586 | 1,593.7 | +0.5% |
| Rematch (ms) | 1,095.2 | 1,119.6 | +2.2% |
| RGBA floor (MiB) | 18.1 | 18.1 | 0% |
| Floor fills | 2,209 | 2,444 | +10.6% |
| Floor gradients | 13 | 13 | 0% |
| Draw calls per frame | 53.5 | 28 | -47.7% |
| Triangles per frame | 280,248 | 197,390 | -29.6% |
| JS update without WebGL (ms) | 0.35 | 0.369 | +5.4% |
| Initial frame submission (ms) | 2.844 | 2.747 | -3.4% |
| Initial software frame (ms) | 162.2 | 158.4 | -2.4% |
| Sustained submission (ms) | 1.801 | 1.683 | -6.6% |
| Sustained submission p95 (ms) | 2.4 | 2.5 | +4.2% |
| Sustained software frame (ms) | 160.9 | 154.9 | -3.8% |
| Sustained frame p95 (ms) | 179.4 | 165.3 | -7.9% |
| Fog return submission (ms) | 1.9 | 1.9 | -0% |
| Hero rebuilds per return | 0 | 0 | — |
| Minion rebuilds per wave | 0 | 0 | — |
| Font writes in 60 frames | 180 | 180 | 0% |
| Overlay gradients in 60 frames | 0 | 0 | — |
| Simulation step (µs) | 504.1 | 506.6 | +0.5% |
| Team view (µs) | 226.4 | 227.7 | +0.6% |
| Allocation per step + view (B) | 551,292 | 556,328 | +0.9% |
| Ultimate cue to start (ms) | 0.3 | 0.3 | 0% |
| Kill cue to start (ms) | 0.1 | 0.2 | +100% |
| Portraits on first reveal (of 9) | 9 | 9 | 0% |
| Music PCM during play (MiB) | 31.49 | 31.49 | 0% |
| Music PCM at track change (MiB) | 31.49 | 31.49 | 0% |
| Spectator JS, gzip (B) | 131,580 | 131,615 | +0% |
| LAN scripts and styles (B) | 675,720 | 697,549 | +3.2% |
| SW upgrade (ms) | 411.2 | 486.5 | +18.3% |
| Upgrade transfers (B) | 1,675,060 | 2,529,790 | +51% |
| Upgrade requests | 38 | 44 | +15.8% |
| Hero clips before combat | 2 | 2 | 0% |
| Effect sources | 300 | 300 | 0% |
| Effect gains | 10 | 10 | 0% |
| Effect panners | 8 | 8 | 0% |
| Classic step (µs) | 528.4 | 522.9 | -1% |
| Classic team view (µs) | 210.1 | 208.7 | -0.7% |
| Classic team snapshot (µs) | 355.3 | 356.9 | +0.4% |
| Classic serialize (µs) | 17.9 | 18.2 | +2% |
| Classic client expansion (µs) | 101 | 99.5 | -1.5% |
| Classic TV capture (µs) | 569.1 | 569.2 | +0% |
| Classic server tick (µs) | 1,977 | 1,986.5 | +0.5% |
| Classic server tick p95 (µs) | 3,372.4 | 3,362 | -0.3% |
| Classic player delta (B) | 1,377.2 | 1,377.2 | 0% |
| Classic TV delta (B) | 2,072.8 | 2,072.8 | 0% |
| Classic draw calls | 53.5 | 28 | -47.7% |
| Classic floor RGBA (MiB) | 18.06 | 18.06 | 0% |
| Classic active JS heap (MiB) | 7.72 | 7.77 | +0.5% |
| Classic JS heap after exit (MiB) | 6.03 | 6.28 | +4.1% |
| ARAM step (µs) | 281.5 | 275.3 | -2.2% |
| ARAM team view (µs) | 160.3 | 163.5 | +2% |
| ARAM team snapshot (µs) | 237.5 | 235.6 | -0.8% |
| ARAM serialize (µs) | 14.9 | 14.8 | -0.9% |
| ARAM client expansion (µs) | 73.6 | 76.3 | +3.6% |
| ARAM TV capture (µs) | 536.3 | 533.1 | -0.6% |
| ARAM server tick (µs) | 1,369.9 | 1,365.2 | -0.3% |
| ARAM server tick p95 (µs) | 2,282 | 2,240.2 | -1.8% |
| ARAM player delta (B) | 1,243.1 | 1,243.1 | 0% |
| ARAM TV delta (B) | 1,821.8 | 1,821.8 | 0% |
| ARAM draw calls | 54 | 31 | -42.6% |
| ARAM floor RGBA (MiB) | 6.75 | 6.75 | 0% |
| ARAM active JS heap (MiB) | 7.52 | 7.7 | +2.3% |
| ARAM JS heap after exit (MiB) | 6 | 6.2 | +3.4% |

### Rendering checks

Build both releases in clean, separate directories. Keep a complete 1.16.0 distribution for the common upgrade workload. Copy the current `scripts/profile-*.mjs`, `scripts/map-review.mjs` and `scripts/map-scene.mjs` into the disposable baseline directory. Keep each build paired with its own renderer. Unset `DIST` and `SITE` and use a different output directory for each version. Use the same logical CPUs and browser binaries for both. Run the timing commands serially.

```sh
npm ci
npm run build
export SHOTS="$RESULTS/$VERSION"
mkdir -p "$SHOTS"
SUSTAINED=1 npm run profile:browser
PROBE=1 npm run profile:browser
npm run profile:browser
npm run profile:simulation
npm run profile:match
EVERY_TICK=1 npm run profile:match
npm run profile:extras -- "$PRIOR"
npm run profile:music
for trial in 1 2 3; do
  ALLOCATIONS=1 SHOTS="$SHOTS/heap-$trial" npm run profile:browser
done
```

Set `RESULTS` to an absolute results directory, `VERSION` to the version being tested and `PRIOR` to the common prior distribution. Run `npm run profile:report -- "$RESULTS/1.17.0" "$RESULTS/2.0.0" "$RESULTS/report"` for the paired HTML comparison and full table. The report checks the engine, workload and simulation digests. The allocation samples are separate from the timing table.

Run the ordinary Auto tour on the baseline without a draw limit. Use the following checks on the candidate. For an extra 32∶9 check, repeat the far view in Detail and Battery with `VIEWS=ultrawide` and a separate `SHOTS` directory. Keep the images in separate directories. Compare the matching camera positions, then inspect the crowd shots for missing copies, detached outfits, displaced labels and stacks with incorrect counts.

```sh
for engine in 0 1; do
  export MOBILE_WEBKIT=$engine
  for quality in auto detail battery; do
    export QUALITY=$quality MAX_DRAWS=70
    dest="$RESULTS/$VERSION/tour-$engine-$quality"
    VIEWS=mobile,desktop SHOTS="$dest/normal" npm run test:map-review
    MAPS=classic,aram STRESS=1 VIEWS=mobile,desktop SHOTS="$dest/fight" npm run test:map-review
    MAPS=classic,aram STRESS=1 VIEWS=mobile,tv,wide SPAN=38 SHOTS="$dest/far" npm run test:map-review
  done
done
```

To build an offline comparison, give the generator an output directory and the two matching Auto capture directories per engine.

```sh
before="$RESULTS/1.17.0"
after="$RESULTS/2.0.0"
node scripts/map-comparison.mjs "$RESULTS/gallery" \
  "$before/tour-0-auto/normal" "$after/tour-0-auto/normal" \
  "$before/tour-1-auto/normal" "$after/tour-1-auto/normal"
```

Open `Map-Review.html` in the gallery directory. Use B, S or A for before, split or after, drag the divider, or select 1:1 to view original pixels. Keep the capture directories in place. The page links to the originals and reads no remote resources.

Check a physical phone with the frame meter on and the battery saver off. Record the device, OS, browser or installed mode, refresh rate, elapsed time, selected quality and any thermal throttling. Repeat after a long fight, a rematch, an app switch and a return from the background. Use the public build for device checks. The browser fixtures override a local entry point and are excluded from the release.

---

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
