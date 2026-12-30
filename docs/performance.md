# Performance measurements

## 2.20.x · Pareto rendering guardrails & real-iPhone workflow

Maximize visible quality per GPU millisecond and per millijoule. Aim for a steady 60 FPS in Auto (16.67 ms end to end), playable 55–60 FPS in phone Detail, and lower power in Battery. Preserve the rich materials and static detail when cutting fill or repeated work.

### Battle budgets

| Setting | Scene DPR cap | Scene pixel cap | Ink DPR cap | Moving shadow map | Normal refresh | Classic plate at entry |
| --- | ---: | ---: | ---: | ---: | --- | ---: |
| Detail, dense phone | 2.25 | 2.25 MP | 2 | 1536² | Every frame | 3128² |
| Detail, other displays | 3 | 8.4 MP | 2 | 2048² | Every frame | 3128² |
| Auto, high | 2 | 3.6 MP | 1.75 | 1024² | Alternate frames | 3128² |
| Auto, middle | 1.5 | 2.1 MP | 1.5 | 768² | Alternate frames | 3128² |
| Auto, low | 1.125 | 1 MP | 1.125 | Off | Off | 3128² |
| Battery | 1.125 | 1 MP | 1.125 | Off | Off | 2176² |

A dense phone has DPR above 2, a short edge up to 500 CSS px and a long edge up to 1100 CSS px in either orientation. Use the least of device DPR, the scene cap and the square root of the pixel budget divided by CSS area. Clamp `#field-ink` to `#scene` even below 1×. Detail also caps ink at 6.3 MP. Floor both backing dimensions. The gallery gets its transparent clear, exposure and Retina Auto budget (3×, 5.4 MP) back on exit.

Classic bakes once at match entry. The sharper 23 px/m plate costs 37.3 MiB of RGBA8 storage versus 18.1 MiB at 16 px/m. Both draw the same floor geometry and use 2× inlay stamps without mipmaps. Keep that plate through mid-match quality changes to avoid a rebake and upload.

### Checks before shipping

- `npm test` checks the tier order, phone pixel limits, matching canvas rounding, plate selection and shadow cadence. It scans every stylesheet for blur or indirect backdrop filters. Scope them with `:where(body:not([data-page='battle']))`, including on `::backdrop`.
- After `npm run build`, run `npm run test:render-guardrails`. Repeat with `MOBILE_WEBKIT=1` for Safari changes. The check counts actual WebGL calls. After staging, require zero compiles and links through the full Home carousel and return, rapid Looks previews, Classic and ARAM entry, the first ARAM hand and all quality changes. The live CSS probe checks Settings, Shop, Scoreboard, Skills and the emote wheel, including each backdrop. It also checks that Home still blurs. A desktop Battery draw catches a return of a 1× ink floor.
- `DPR=3 TRANSITIONS=1 npm run profile:browser` reports both canvas sizes and draw calls and triangles for main color, shadow depth and other offscreen work on two consecutive frames. Totals must reconcile with the renderer. Inspect refresh and reuse separately. A lower draw count alone can hide a missing caster. Use `npm run test:first-contact` for new rigs, clones and re-entry.

### Physical iPhone checklist

Harry’s iPhone 17 Pro audit of **2.19.0** measured 32.4 FPS in Detail at 874 × 402 CSS px with two 2622 × 1206 buffers. All sampled frames exceeded 20 ms. Opening Settings took battle from 57.7 to 49.3 FPS with 58.1% over 20 ms. Five Home swaps triggered 28 compiles, 14 links and a 465 ms stall. ARAM entry and the first hand triggered 70 compiles and 35 links with a 95 ms spike. These are baseline observations. Linux SwiftShader and WebKit cannot establish Apple GPU fill rate, Metal blur cost, battery draw or physical FPS.

1. Use Safari Web Inspector or `ios-webkit-debug-proxy` on a real phone. Record revision, device, iOS version, Safari or installed app, viewport, DPR, frame cap, power and thermal state. Repeat matched cold and warm paths on both builds.
2. Switch Home heroes and preview skins. Enter Classic and ARAM, pick a card and cross a crowded fight. Cycle all three settings. Open and close each panel over the same live room scene. Check Solo pause separately.
3. Record frame intervals and FPS, mean, p95, p99, maximum and the count and percentage over 20 ms. Separate first-paint stalls from sustained drops. Record both buffer dimensions, MSAA samples, shadow size and refresh rate, calls and triangles per pass, `compileShader` and `linkProgram` deltas and computed backdrop filters. Time CPU submission separately from GPU completion. Repeat without instrumentation to check its overhead.

### Renderer details

The field clears opaquely. Fog replaces the previous overlay in a single copy. With no fog, clear the overlay once. Solo Settings holds the last field paint until a surface change or resume. Rooms keep rendering under a translucent scrim.

The gallery prepares both finishes, eye colours and fittings before first paint. It keeps the program owners until context loss or shutdown and releases each actor, sculpture and lighting on exit. Classic and ARAM submit field programs during loading and stage ground rings, contact shadows and depth passes before the first displayed frame.

ARAM groups masonry and cliff faces by which side of the bridge can see them past the opaque deck. Each cloud puff includes its full wind range. Closed tree crowns can omit their hidden undersides in the main pass. Both shadow passes retain the full casters. Cameras outside the two field angles fall back to ordinary frustum culling.

The camera snaps the directional light to texels. Rigid terrain casts into a depth cache with a one-eighth border on all four sides. A pan inside that border shifts the crop by whole texels and offsets its depth. A larger move, a change in light bounds or resolution, or a lost context invalidates the cache. Wind, moving actors and structures contribute live depth on refresh frames. The combined map uses the same soft PCF filter throughout. Terrain tiles include offscreen casters that can shade the visible floor.

Auto samples windows of at least 1.1 seconds and ignores isolated pauses over 450 ms. Two consecutive windows below 54 FPS at a 60 FPS cap lower scene resolution first. Two below 48 FPS at the middle tier can then disable shadows. A steady 30 Hz display with idle CPU time keeps the middle tier. Recovery takes at least nine windows above 57 FPS. Thresholds scale with the selected frame cap.

Each shadow map stays paired with its projection for at most one extra frame. A fast pan, zoom, cut, change in visible casters or resolution change forces fresh depth. Every tier shares one battle mesh per rig and one lighting signature. The lowest tier skips shadow writes and projects receivers outside the filter region. Resuming Auto reuses the depth target.

Use separate output directories for each version and browser. Run the following on clean builds at the same device scale. Use the current test harness with the previous renderer for paired measurements. Repeat map checks with `MOBILE_WEBKIT=1`. Run the first-contact checks below with and without `CONTACT_ADAPT=1`.

```sh
DPR=2 QUICK=1 SHOTS="$RESULTS/quick" npm run profile:browser
DPR=2 PROBE=1 SHOTS="$RESULTS/probe" npm run profile:browser
DPR=3 TRANSITIONS=1 SHOTS="$RESULTS/transitions" npm run profile:browser
DPR=3 VIEWS=retina MAPS=classic TOUR=base QUALITY=auto,detail,battery SHOTS="$RESULTS/plaza" npm run test:map-review
npm run test:carousel-shaders
npm run test:aram-shaders
LANGS=en VIEWS=844x390,568x320 SHOTS="$RESULTS/panels" npm run test:pause-settings
DPR=3 VIEWS=retina MAPS=classic,aram TOUR=passage,teamfight,sun,hats SHOTS="$RESULTS/retina" npm run test:map-review
DPR=3 VIEWS=retina MAPS=classic,aram MOMENTS=1 TOUR=bounty,stacked SHOTS="$RESULTS/player" npm run test:map-review
CAPTURE="$RESULTS/gallery" node scripts/gallery-retina.mjs
for trial in 1 2 3; do
  DPR=2 ALLOCATIONS=1 SHOTS="$RESULTS/heap-$trial" npm run profile:browser
  DPR=2 ALLOCATIONS=1 ALLOC_WARMUP=3600 SHOTS="$RESULTS/warm-$trial" npm run profile:browser
  DPR=2 ALLOCATIONS=1 ALLOC_PREPARE=1 ALLOC_WARMUP=3600 SHOTS="$RESULTS/match-$trial" npm run profile:browser
done
for map in classic aram; do
  DPR=2 SUSTAINED=1 MAP="$map" SHOTS="$RESULTS/steady-$map" npm run profile:browser
done
DPR=2 VIEWS=benchmark MAPS=classic,aram SHOTS="$RESULTS/field" npm run test:map-review
VIEWS=mobile CACHE_CHECK=1 SHOTS="$RESULTS/depth" npm run test:map-review
OUT="$RESULTS/showcase" node --import tsx scripts/showcase-pair.mjs
```

The allocation probe measures 512 updates after four rendered frames and 240 update steps by default. Repeat after 3,600 steps (a minute of match time) to distinguish early JIT work from sustained allocation. Add `ALLOC_PREPARE=1` to finish the normal roster and effects upload before the fight. The historical fixture jumps directly from the opening frame into combat. Compare medians at matching warmups and preparation settings. Both probes count the fixture that advances the fight.

`TRANSITIONS` counts actual shader compilations, program links and rig shadow draws. It starts Classic, ARAM and Duel in Auto and Battery to check both a recovery and the first use of shadows. A low-tier start primes the terrain depth programs on two one-pixel targets during loading. If a full fight is visible before staging, an unattached skinned mesh and an empty minion batch also prime their depth programs. `CACHE_CHECK` compares a shifted static crop against a full depth render of the same poses. Inspect the paired captures as well. Software readbacks include rasterization and driver waits. Physical device frame rates need a separate measurement.

## 2.2.0 · Flagship rendering

### Stress scenes

Chromium 148 and WebKit 27.2 reported the same peak submissions in the echo scene with outfits, copies and full waves. ARAM also included full hat stacks. Each cell shows total draws with the shadow draws in parentheses.

| Setting and camera | Classic | ARAM |
| --- | ---: | ---: |
| Auto at normal distance | 69 (27) | 104 (41) |
| Auto at 38 m | 93 (42) | 110 (44) |
| Detail at 38 m, 1280 × 360 | 98 (42) | 120 (48) |
| Battery at 38 m, 1280 × 360 | 69 (0) | 77 (0) |

The first two rows use the higher count across phone and desktop or TV. The widest Detail view submitted up to 2.33 million triangles including depth. A separate six-camera check across all three arenas at 852 × 393 and 3× pixel ratio produced a 2556 × 1179 buffer and a 2048-square shadow map in both engines. These are software-renderer workload measurements. Compare frame pacing on hardware before choosing a new default.

### First contact

The old renderer constructed missing enemies, gear and wave pieces on first sight. Approaching within ten metres could then construct a second mesh. Match setup now stages the public roster, applicable copies, clothes, hats, units and effects across animation frames. A private scene exercises shaders and buffer uploads with no writes to the field. Staging moves work into load time. Count it separately from frame submissions.

Measure the first approach in a fresh context, then a rematch on the same surface. The fixture shows five opponents, a wave of ten soldiers, the first hats and a cast. It crosses the old detail boundary, creates copies, hides the opponents and returns them to sight. Accessing a hidden seat's position, direction or recent actions throws. Each hidden root must have no field parent. New builds must perform zero actor, piece or detail builds and zero WebGL program, texture or buffer creations during the measured combat sample. Check that the shared floor and reflection textures stay bounded between rounds. After closing the surface verify the program handles with WebGL as well.

For a comparison, run the current `scripts/first-contact.mjs` from each source directory with its own built `dist` and dependencies. Put the current script's absolute path in `PROBE_PATH`. Run one job at a time on the same CPU allocation. The fixture stays in the current script directory while imports resolve against each build.

```sh
unset SITE DIST QUALITY
for engine in 0 1; do
  export MOBILE_WEBKIT=$engine MAPS=aram REPS=2 CONTACT_GATE=90 CONTACT_FRAMES=100
  (cd "$BEFORE" && CONTACT_BASELINE=1 SHOTS="$RESULTS/old-$engine" node --import tsx "$PROBE_PATH")
  (cd "$AFTER" && SHOTS="$RESULTS/new-$engine" node --import tsx "$PROBE_PATH")
done
```

Use `CONTACT_DURING_GATE=1` to exercise incremental setup while the opening gate is visible. Set `CONTACT_ADAPT=1` on the new build to stage at full quality and force both automatic drops before the first encounter. Keep `setupMs`, loading batches, time to GPU readiness, CPU mean, p95, p99, peak and fenced readback separate. The fixed 100 combat steps plus disappearance and return yield 102 samples. The p99 is the 101st sorted value, so always inspect the first contact and maximum too. The browser uses software rasterization in these tests.

### ARAM measurements

On 27 December 2026 the same four logical CPUs ran the Detail scenario once on a cold page and once on a shared surface per version and engine. Each row covers 102 samples after the 90-step opening and six-step approach. Times in milliseconds include the scene update and WebGL submission. A browser can block inside a WebGL call, especially with a software renderer.

| Engine | Version | Round | First sight | Mean | p95 | p99 | Worst | Fenced mean | Fenced p95 | Fenced worst |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Chromium 148 | 2.1 | Cold | 662.6 | 13.17 | 11.3 | 137.3 | 662.6 | 497.6 | 523.1 | 1544.5 |
| Chromium 148 | 2.2 | Cold | 13.9 | 4.22 | 6.4 | 13.9 | 16.5 | 1021.1 | 1073.5 | 1420.1 |
| Chromium 148 | 2.1 | Rematch | 427.5 | 9.80 | 9.3 | 108 | 427.5 | 493.2 | 553.5 | 1053.6 |
| Chromium 148 | 2.2 | Rematch | 4.9 | 4.12 | 7.5 | 8.7 | 9.6 | 1006.3 | 1033.7 | 1397.5 |
| WebKit 27.2 | 2.1 | Cold | 1629 | 87.66 | 73 | 466 | 1629 | 195.3 | 207 | 1716 |
| WebKit 27.2 | 2.2 | Cold | 175 | 137.87 | 155 | 170 | 175 | 361.3 | 466 | 507 |
| WebKit 27.2 | 2.1 | Rematch | 244 | 67.69 | 71 | 193 | 244 | 164.2 | 206 | 330 |
| WebKit 27.2 | 2.2 | Rematch | 144 | 136.25 | 144 | 153 | 156 | 353.8 | 461 | 463 |

The cold encounter in 2.1 built 11 rigs and 10 wave pieces and created 10 programs, 163 buffers and 16 textures during the sample. The same counters were zero on both 2.2 rounds in both engines. First sight and worst submission fell, while the richer geometry and dynamic shadows raised average fenced time and WebKit submission. The 2.5 ms submission target remains open. These measurements cannot establish iPhone or Mac FPS.

The work moved into setup. Cold construction and the additional preparation interval through readback took 290 ms and 4279 ms on Chromium and 845 ms and 6373 ms on WebKit. The corresponding rematch times were 201 ms and 1788 ms, then 152 ms and 624 ms. Those are software measurements with the Detail setting. Auto also prepares the variant without shadows. In a separate four-core Chromium run, switching tiers just before first sight previously compiled seven shaders and cost 143.9 ms on first sight. With both variants ready it compiled zero shaders and took 4.9 ms on that frame. Each match left zero field geometries or overlays and at most four shared textures. Closing the surface released the remaining program handles.

### Room opening

`SLOW_START=1 MODE=duel npm run test:multiplayer` deliberately stalls one player for 27 seconds after its first snapshot. With two independent Chromium software renderers on four CPU cores the two sockets saw 29.35 and 29.37 seconds between tick zero and the first advancing frame. Both kept their seats. At the two-stream check the match clock read 0.20 seconds. This measures startup coordination on a loopback host. It does not predict loading or frame times on a phone.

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

### Adaptive quality in 2.0.0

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

Six additional stress scenes include 60 soldiers from five classes, all 18 accessories across six outfits, overlapping spells and eight copies of Tea. The echo scene adds 18 copies of Little Frog for 36 hero bodies in two palettes. The bridge test gives each real hero 50 hats. The ordinary crown scene checks that all ten ×50 counters actually reach the canvas. The extra runs cover 852 × 393 and 1440 × 900 at ordinary zoom and 852 × 393, 1600 × 900 and 1920 × 810 at the farthest 38-unit camera span. A 32∶9 check at 1280 × 360 repeats that span in Detail and Battery.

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

Use a separate clean build for each version. Keep each renderer with its own source and use the same camera stops, surface size, clock and engine version. The 1.16.0 upgrade workload and the following profiling sequence belong to the historical 2.0.0 performance study. Use the capture commands below and the [first-contact test](#first-contact) for 2.2.0. Unset `DIST` and `SITE` and use a different output directory for each version. Use the same logical CPUs and browser binaries for both. Run the timing commands serially.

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
    export QUALITY=$quality
    unset MAX_DRAWS
    dest="$RESULTS/$VERSION/tour-$engine-$quality"
    VIEWS=mobile,desktop SHOTS="$dest/normal" npm run test:map-review
    MAPS=classic,aram STRESS=1 VIEWS=mobile,desktop SHOTS="$dest/fight" npm run test:map-review
    MAPS=classic,aram STRESS=1 VIEWS=mobile,tv,wide SPAN=38 SHOTS="$dest/far" npm run test:map-review
  done
done
```

Run the standard 21-camera tour at both sizes on every release. Use each historical release's own test harness and keep `MAX_DRAWS` unset. In the new build capture additional player-side effects, cliff views, both ends of the bridge and a full-resolution backing buffer. Screenshots remain CSS-sized. Check the drawing buffer dimensions in `tour.json`.

```sh
for engine in 0 1; do
  export MOBILE_WEBKIT=$engine QUALITY=auto VIEWS=mobile
  dest="$RESULTS/$VERSION/tour-$engine-auto"
  MOMENTS=1 SHOTS="$dest/actions" npm run test:map-review
  VISTAS=1 SHOTS="$dest/edges" npm run test:map-review
  DPR=3 TOUR=tyrant,teamfight,gate,hats,rally,sanctuary SHOTS="$dest/retina" npm run test:map-review
  SHOTS="$dest/rewards" npm run test:bounties
done
```

Inspect all 84 matched triples. Check brush before and after attacks, water steps and dashes, koi, birds, covered and locked targets, fallen towers, a recharge dial, recall, shutdowns and hats separately. For the offline comparison supply the three matching Auto capture directories per engine.

```sh
before="$RESULTS/1.17.1"
middle="$RESULTS/2.0.0"
after="$RESULTS/2.2.0"
node scripts/map-comparison.mjs --three "$RESULTS/gallery" \
  "$before/tour-0-auto/normal" "$middle/tour-0-auto/normal" "$after/tour-0-auto/normal" \
  "$before/tour-1-auto/normal" "$middle/tour-1-auto/normal" "$after/tour-1-auto/normal"
```

Open `Map-Review.html` in the gallery directory. Select a comparison with 1, 2 or 3. Use B, S or A for before, split or after, drag the divider, or select 1:1 to view original pixels. Keep the capture directories in place. The page links to the originals and reads no remote resources.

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
