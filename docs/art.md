# Cloudrise
The [canyon panorama](../public/art/cloudrise.webp) is an original background generated with the built-in imagegen tool and encoded to WebP. All foreground actors, podium geometry, terrain and battle animation are rendered independently. No reference photographs are distributed.

## Generation prompt

Use case: stylized-concept. Asset type: extra-wide 2.15:1 cinematic landscape background for a joyful original 3D fantasy fighting game's hero selection screen, landscape orientation. Create a beautiful full bleed richly painted panorama of an idyllic sunlit high-altitude jade limestone canyon in a wuxia-inspired fantasy world of terraced tea gardens on floating cliffs rising from glowing clouds. An immense, gorgeous halo of sculptural billowing ivory cumulus clouds framed by brilliant deep turquoise and sky blue above, distant misty turquoise and sapphire mountain spires far below the horizon. A winding thin waterfall spills into luminous mist from a suspended island with elegant tiny ivory-gold pavilion towers with curving teal roofs far left; a distant ornate arch bridge behind it. A few rich golden gingko branches and loose sunlit leaves in foreground at upper right edge and dark green at the lower corners. Strong warm sun from top left. Luminous airy atmospheric perspective, depth, dramatic scale and clear large silhouettes. Enchanting painterly art with delicate hand-painted gouache brushstrokes, masterfully controlled detail, cinematic animated feature background painting. Composition: The focal character will be a 3D model added later slightly left of center, so keep THE WHOLE MIDDLE THIRD airy, empty and light, no foreground or ground, just the cloud sea stretching away into distance, atmospheric blue sky. Keep details away from center. Entire foreground should be empty except foliage framing corners. No characters, no text, no typography, no icons, no user interface, no platform, no front ledge, no logos. Saturated turquoise and golden amber harmony.

## Duel causeway

The [duel mode painting](../public/art/duel.webp) was generated with the built-in imagegen tool using the following prompt.

Use case: stylized-concept. A full-bleed horizontal painted landscape banner for a joyful fantasy 3D tactical game's duel mode. Wide 2.5:1 composition. Looking down a short, broad pale-cream marble sparring causeway in a luminous turquoise lagoon suspended above a sea of clouds. A sculptural, beautifully faceted single lapis-blue crystal rises in a white and gold half-open lotus-shaped turret with gilded tips on a round plinth at the RIGHT third of frame, it is the main focal point and catches the warm sun from upper left. A much smaller red crystal turret in the far distance behind it across the lane. Chiseled pale stone lush cliff islands and a tiny waterfall surround this empty lane, swooping golden ginkgo leaves. Rich teal mist, sun rays, lush landscape of magical pinnacles behind. Echoes of traditional East Asian garden architecture. Hand-painted gouache like a premium animated feature background, rich atmospheric depth, jewel-like facets, elegant bold silhouette with gold edge highlights. Darker, lower contrast on the left for a future title overlay. No people, characters, text, numbers, maps, logos or user interface.

## Tea gardens

The [classic mode painting](../public/art/classic.webp) was generated with the built-in imagegen tool using the following prompt.

Use case: stylized-concept. Full-bleed, very wide 2.5:1 landscape painting for a joyful original fantasy strategy game's arena banner. Sweeping emerald and turquoise fantasy canyon from a high oblique aerial vantage. A small bright river meanders diagonally from beneath the clouds through winding tiers of lush green mountain tea gardens to a golden glowing whirlpool. Beautiful elegant alabaster tower with a gilded swept roof, teal streamers and floating sun disk on a raised platform on the RIGHT third of the composition. Other distant ivory lookouts on distant cliffs, fine looping marble bridges leading toward them, plunging waterfalls on the right. Tiny wisps of magical light. Morning rays and fresh golden sky, cloud-capped jagged mountain peaks, deep emerald shadows at the left for a future title. Beautiful loose hand-painted gouache brush strokes, luminous and atmospheric like a rich premium animated feature background. Strong clean silhouettes, vivid highlights. No logos, characters, text, map UI, labels or numbers.

## In-game art

The original 17 actors use the supplied procedural character code. Mai joins them with a 20-bone rig, a painted blaze and a three-joint tail. The gallery and matches use the same skeletons. The roster portraits are WebGL renders of those models. No photographs, adventure props or external game imagery are included.

Home, Wardrobe, draft and the room Looks panel request `makeActor(id, look, 'showcase')`. The gallery splits each triangle of the full mesh into four, preserving joints, seams and the original contact points. The studio reflection map, lights and paw shadows belong to the gallery scene. Battle actors and their echoes switch between full and compact meshes under the battlefield sky.

All 12 prints and six signature inlays share a fragment shader across both rigs. Each bind surface keeps its original color and finish plus a two-byte normalized `coatMask` for coverage and shade. Use the original point and normal through the sculpt blend. Choose the palette with actor uniforms, filter fine details using screen derivatives and apply coverage to color and finish together. Group echoes by look as well as geometry. Only the four standalone legacy tints need separate color arrays, with two recent tints cached per gallery shape.

Run `npm run test:coat-probe` to compare coarse and dense swatches, battle rigs and resource disposal. After building, run `npm run test:coat-wardrobe` to check program reuse and capture the sculpted previews. Set `MOBILE_WEBKIT=1` for WebKit and `SHOTS` to choose a local output directory.

### Sculpted menu models

After the first gallery draw, the stage loads the local glTF reader and Meshopt decoder and requests only the selected hero. The verified GLB supplies the sculpted surface, triangle indices, normals, UVs and maps. The stage interpolates the surface and lighting for 200 ms on the same animated skeleton. It keeps the fitted camera, outfit sockets and facial animation. Reduced motion skips the blend. Leaving the gallery cancels pending work and releases its model and textures.

Run `npm ci` and `npm run sculpt` to rebuild all 18 self-contained models and the SHA-256 inventory. Use `npm run sculpt -- dog mai` to rebake individual heroes, or set `SCULPT_OUT` to a scratch directory for comparison. The bake uses the checked-in bind surfaces and each hero's relief study under `scripts/sculpt/studies`. It welds seam offsets, limits folds, bakes geometric visibility from 64 directions and simplifies with joint and paint constraints. Each file must fit 450,000 bytes.

The custom `_SAMPLE` stream stores a little-endian 24-bit index into the live rig's paint, contacts and morphs. The fourth byte stores visibility. The two lossless WebP tiles hold tangent-space normals and a packed occlusion (R) and roughness (G) response. The gallery derives tangent frames for three projections in the fragment shader so details follow the turning body. Only the first projection is needed by a standard viewer. The worker keeps up to six verified models per release outside the core install. Missing files leave the procedural hero in place.

Run `npm run test:showcase` for the procedural baseline and `npm run test:sculpt` for rotation, outfit coverage, effects and repeated selections. Use `FITTINGS=1 npm run test:sculpt -- sigma cat soy` for four views of each print, all eighteen accessories in six outfits and each available signature. After building, `npm run test:dog-stage` checks the actual Home, draft, Wardrobe and room turntables. `npm run test:sculpt-play` checks a delayed load, an invalid model, offline reuse and entry into combat. Set `MOBILE_WEBKIT=1` for WebKit. Keep captures local.

### Character notes

- 西格瑪奶蛙 folds both amber forearms high across the chest. Keep the eyes tucked under the brow and the jaw clear of the wrists. Each Gilded Titan shoulder plate turns with its own upper arm as the guard opens.
- 奶貓 rests both front paws on the ground. The short ears, bead eyes and Moonlit Phantom ornaments share a 14° head tilt. The smaller crescent follows the curled tail.
- 豆奶 has a calm doll face framed by a chin-length espresso bob. Her small arms swing independently beside a cream oval belly. The sticker follows the torso through all three casts.
- 奶魚 is an upright flippered swimmer with a cream bib and a forked golden tail. 奶茶 laughs over a belly panel and a rim of moving leaves.
- 奶豆 is a smooth walking orb. 奶屎 has four golden coils and a curved tip. 奶瓶 has a silicone cap and a milk scale.
- 奶鼠 has a raised fist and a tapered tail. 小奶蛙 has rounded high-stepping feet. 奶雞 uses paddle wings, a broad tail and a flat frog smile.
- 奶兔 has scooped ears and a continuous pear torso.
- 奶蛙, 奶粉, 奶蛋, 奶狗 and 奶皮子 retain their distinctive stances, smiles and height differences. The high camera uses a separate gaze bias for face readability.

## The three battlefields

The map should read before its ornaments. Keep the lanes pale and quiet enough to see red and blue warnings, then concentrate the strongest warm accents at objectives and along the skyline. Use the same sun direction across all three arenas. Warm limestone faces the sun, a cool rim separates faces from the banks and painted creases anchor plants, tiles and architecture. The battle camera uses ACES filmic tone mapping at 0.97 exposure. The gallery keeps its own lights.

- **Tea gardens.** Terrace the limestone and plant curved tea rows on the sunny side. Keep the river entrances open. Submerged stone, shore foam and a change from turquoise to deep jade mark the crossing. The buff camps have their own braziers. Tiered stone seats and pillars frame the two boss pools.
- **Marble causeway.** Keep the rally rune visible between the two grass pockets. Use lotus trim, gold braziers, islands and falling water to frame the short lane, with the darkest tones outside the walking surface.
- **Sunweave Viaduct.** Fit the gold sun relief into the deck. Swept jade roofs, gilded ridges, vermilion columns and amber lanterns mark each gate, jade surrounds the healing alcoves and silk hangs from the parapets. Layers of moving cloud under the arches separate the bridge from the distant peaks.

The field uses a fine-grained relief map on cut marble and brushed metal. A shared sky reflection runs over lacquer, gilding and faceted gems. Moving glints and a refracted riverbed share the same animated surface. The two banks stay fixed so ripples never move the apparent edge of the land. Keep the high cliffs pale behind the carved foreground. Test the approach behind both bridge gates and the ends of the causeway.

Lotus roofs and crystal facets carry team color. Damage opens fissures and releases sparks. Ginkgo leaves, mist, motes and fountain glints share one instanced mesh. Keep their contrast below the aim indicator and combat effects. The mist at the edge of vision follows the authoritative visibility grid. Never uncover a hidden hero to soften that edge.

## Sound and type

The lobby opens with the supplied **奶氏家族點名歌**. Its vocal master keeps the pickup and final chime. The first five instrumental arrangements follow the same transcribed C-major, 90 BPM, 4/4 call and response. The working score uses twelve bars, 52 lead notes, 18 replies and a reduced accompaniment. The first set uses synthesized instruments at 112 kbps stereo. The seven World Tour arrangements use sampled instruments at 96 kbps stereo. The jig maps each original beat to one dotted quarter. The game ships only the finished recordings.

| Track | BPM | Seconds | Lead |
| --- | ---: | ---: | --- |
| 奶氏家族點名歌 | 90 | 32.46 | Original vocal |
| Lo-Fi 茶館混音 | 75 | 38.40 | Electric piano |
| 爵士派對混音 | 92 | 31.30 | Marimba and flute |
| 8-Bit 電玩混音 | 144 | 40.00 | Pulse lead over triangle bass |
| 古風峽谷混音 | 90 | 32.00 | Flute, plucked and bowed strings |
| 派對電音混音 | 135 | 42.67 | Detuned saw ensemble |
| 大樂團搖擺爵士 | 120 | 48.00 | Tenor sax, walking bass and brass falls in C Dorian blues |
| 放克爵士 | 108 | 53.33 | D Dorian and Mixolydian over muted guitar, electric piano and slap bass |
| 印度寶萊塢舞曲 | 112.5 | 51.20 | D Bhairav, sitar slides, flute and a drone over hand drums |
| 日本和風祭典 | 120 | 48.00 | D hirajōshi on shamisen and shakuhachi with a taiko break |
| 歐陸節拍飄移 | 160 | 54.00 | Synth brass and octave bass in C minor, lifting to D minor at 36 seconds |
| 拉丁派對・騷莎 | 112.5 | 51.20 | C harmonic minor, paired trumpets, piano montuno and timbales |
| 愛爾蘭酒館舞曲 | 115 | 50.09 | 6/8 fiddle in D Dorian, whistle in D Mixolydian |
| 全員凱旋 | 106⅔ | 29.00 | B♭ major trumpet and alto with clarinet answers |
| 雨中散會 | 80 | 28.00 | D minor violin and music box with piano, cello and celesta |

The result themes play outside the 14-song rotation. Victory opens with one bar of brass and timpani. The band starts at 2.000 seconds and reprises all 52 melody notes and 18 replies. Defeat opens with three descending muted trombone calls. At 4.000 seconds the violin takes the last eight bars of the family tune, trading roles with the music box halfway through. Only the part after the intro loops. The decoded MP3s measure −16.00 LUFS integrated, with true peaks of −4.81 and −4.93 dBTP respectively.

Each World Tour recording carries the twelve-bar call and response twice. Eurobeat plays it three times, for 15 passes and 1,050 lead and reply notes across the seven performances. The swing offbeats land late on purpose. Each jig beat is a dotted quarter, so one pass has 24 bars in 6/8.

The World Tour and result masters use FluidSynth and [FluidR3 GM](sound-credits.md#world-tour-instruments). The arrangements use GM patches and layered percussion to suggest regional instruments. The seven decoded recordings in 1.10.0 measure −16.003 to −15.997 LUFS integrated. Their highest estimated true peak is −4.03 dBTP. The original and first five mixes measure −16.01 to −16.00 LUFS, with true peaks below −3.9 dBTP. Across the Tea Gardens stays in the battle rotation with 3.9 dB playback compensation. It and the archived High Noon are original game instrumentals generated with Sound. The [action sound credits](sound-credits.md) cover the CC0 material used in 45 sampled cues. Web Audio synthesizes an alternative for each cue while the bank loads, along with the low impact layer, crystal break and an effects-only match result cue. Cloudrise and Daybreak are renamed static subsets of the Noto Sans TC/SC and Noto Serif TC/SC outlines. The Latin display face is Cinzel. The font licenses are in [public/fonts](../public/fonts/).

## Character recordings

The source library contains 120 selections, ultimate calls and takedown recordings. The game uses the 93 from 奶蛙, 奶粉, 小奶蛙, 西格瑪奶蛙, 豆奶, 奶兔, 奶雞, 奶皮子 and 奶麥. The bank combines independently mastered Fish Audio readings with supplied character recordings. The delivery is baked into the distributed MP3s, so local matches work offline. The private casting file, audition previews, raw takes and voice references are excluded from the game.

The original Rooster's call ended with a squeak from [Rubber chicken by ideaph](https://freesound.org/people/ideaph/sounds/738610/). The Trickster's takedown ends with a cut from [Evil Laugh by Fabrizio84](https://freesound.org/people/Fabrizio84/sounds/457971/). Both pages mark their recordings CC0. Neither sound plays over the spoken line.

In 1.4.1 the three 奶蛙 lines and the three 豆奶 lines were recorded again with the newly selected Mandarin speakers. All six use the speakers’ natural pitch, with the same scripts and independent mastering for each cue. The other 45 recordings are byte-identical to 1.4.0.

In 1.5.0 奶蛙 uses seven supplied dry masters. 奶粉 uses seven matching versions with separate pitch and formant adjustments. All fourteen MP3s are included byte for byte. 豆奶 has three new natural-pitch Fish Audio S3 readings. The opening, direct answer and hasty apology riff on [豆包型人格](https://www.leikeji.com/article/77236) and [豆包’s characteristic phrasing](https://tech.ifeng.com/c/8xhKxSaK0sd). The other 42 recordings match 1.4.1.

In 1.6.2 小奶蛙 uses seven supplied recordings with a brighter, mischievous delivery. The other 56 recordings match 1.6.1.

In 1.7.0 西格瑪奶蛙 uses four supplied spoken takes and three supplied laughs, with two selection, two ultimate and three takedown variants. The other twelve heroes retain their sound effects with dialogue disabled.

In 1.9.0 the 17 approved 奶兔, 奶雞 and 奶皮子 takes replace the original nine for those heroes. The first 奶兔 selection keeps the entire 6.60-second supplied line at its original speed. Its duration exception is bound to the exact file digest. The new sets have six, four and seven clips respectively. The other nine heroes outside the allowlist keep all game sounds with no dialogue files installed.

In 2.14.1 奶皮子 asks for divine recognition in 16 new readings. The [voice registry](voice-registry.md) lists the scripts and the retired recordings. To master an approved folder of raw takes named after the final files, set `FFMPEG` if needed and run `node --import tsx scripts/hero-voices.mjs --master-from "$PRIVATE_TAKES" --hero veil`. This local step replaces the 16 MP3s.

In 2.14.2 豆奶 gains five new takes for each cue. Use the same command with `--hero soy` to master only the numbered files. Each uses the unnumbered original as its loudness reference. The meter checks the decoded MP3 to 0.1 LUFS, preserving the original pitch, comic pauses and final syllable. The three reference files stay unchanged. Run `npm run voices:check` and `npm run measure:mix` before release.

In 2.14.3 奶雞 adds five new spoken lines per cue. Use `--hero rooster` to master selections 3–7, ultimates 2–6 and takedowns 2–6. The four supplied recordings stay untouched. Selections match −17.0 LUFS and combat cues match −16.9 LUFS after decoding. Only `ultimate-5.mp3` needs a slight tempo increase to leave the last syllable and its release within 4.5 seconds.

This is a personal game project. The [Fish voice library](https://fish.audio/voice-library/) includes community voices. Neither 1.4.1 replacement speaker carried the provider’s licensed flag at recording time. Commercial clearance for the full cast has not been established. Review permissions for any commercial reuse.

The announcers and ability names play on the family jokes in [Naiwa Hub’s timeline](https://naiwahub.com/zh/about), [shorts](https://naiwahub.com/zh/videos), [gallery](https://naiwahub.com/zh/art), [classic stickers](https://naiwahub.com/zh/classics), [Milky Frog](https://milkyfrog.com/tw/) and the [soundboard listing](https://apps.apple.com/cn/app/id6762385358). No soundboard recordings, artwork or video files from those sites are included.

## Garden bridge

The built-in imagegen tool produced the [single-lane mode painting](../public/art/aram.webp). The client loads a 1200 × 480 WebP. The scene itself is procedural 3D geometry.

Create one original landscape background painting for a fantasy mobile game's single-lane mode selection card. Ultra wide 2.5:1 panoramic composition, painterly East Asian fantasy environment design with crisp readable silhouettes and richly lit paint strokes. From a slightly elevated side view, a single immense straight ivory stone bridge lined with warm vermilion railings spans left to right across a luminous turquoise abyss. One broad stone arch and a huge embossed gold circular sun and leaf motif on the face at its center, seen obliquely, are the focal point. The near red-lacquered pavilion gate sits to the RIGHT of center with a distinctive sweeping amber, jade-edged tiled roof and two round, glowing orange lanterns. Banners hung on the parapets, sunlight on jade floor inlays, curving green terraced tea gardens receding into luminous lavender and blue mountain mist. Autumn golden ginkgo crown frames the upper right, shadowed dark teal pine shapes on the left, embers of leaf confetti in the air. Dramatic sunrise rim light comes from the far right through sun-drenched clouds. Bold high contrast forms at tiny sizes. Important bridge, pavilion and sun motif in the central horizontal band. Keep left third darker and simpler for later overlay. No words, no text, no glyphs, no people, no characters, no UI, no beverage objects, no logo, no signature, no border.

## ARAM hat towers

All eight hats and the overflow halo use local geometry in [hats.ts](../src/view/hats.ts). The socket follows the live skeleton at the crown, comb, swirl or teat, with extra clearance for the exam hat or cup. The stack stays upright through attacks. Its lean and bob ease into a run, with continuous phase on direction changes. Colossus and Micro scale the visible rig and hats together. Collision stays at the hero's usual size.

Each visible style shares one instanced mesh per scene. A 50-hat hero displays 22 hats, a crown glow and the true count. The ten-hero test owns 500 hats in all and submits 220 hats and ten glows in nine batches with 69,944 triangles. These numbers cover the hat meshes alone. Use the browser checks and physical hardware for frame timing.
