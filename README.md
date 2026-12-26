# 奶蛙榮耀 · Honor of Milky

[開始對戰 · Play on the web](https://www.stmharry.io/MilkyHonor/)

奶氏家族登上雲端茶園。選一位英雄，跟著小兵推塔，摧毀敵方水晶。忘了買鞋也沒關係，商店隨時營業。

A mobile-first, original 3D battle arena. A seeded TypeScript match engine runs at 20 Hz, with WebGL 2 rendering and a touch, mouse, keyboard and gamepad interface. Traditional Chinese is the default. Switch to English or Simplified Chinese from the top right.

## 快速開始 · Quick start

Choose 經典峽谷 (5v5) or 單挑訓練場 (1v1) with any of the 17 family heroes. Tap the four diamonds to filter the roster by lane. Pick a portrait, choose a spell and AI difficulty, then press **開始對戰**. Drag the 3D preview to turn it. Tap any skill icon for its effect, cost and cooldown in battle.

- In 5v5 choose a lane and follow the dashed minimap route. Push your lane’s towers in order. Take red for a burning slow, blue for mana and shorter cooldowns, Tyrant for a team buff or Overlord for three lanes of vanguards.
- In 1v1 destroy the outer tower before the crystal. Enter tower range behind your minions. Striking an enemy hero draws tower fire.
- Step into side brush to hide. Collect the center rune to restore health and mana. In duels it turns gold at 6m 30s, calling in a vanguard with the next wave. Attacking can reveal you.
- Spend 蛙幣 anywhere. Tap an offer below the minimap on the left while holding the joystick. Use 預購 to reserve two items. Gold badges mark their components. A third selection replaces the second, and each order clears on purchase. Component purchases reduce the upgrade price, and the six slots support selling and active equipment.
- On HTTPS, wait for **可離線遊玩** or **Offline ready** before disconnecting. The worker checks the entire release before activation. Local bot matches need no room server.

## 準備與排位 · Loadouts and ranked

- Tap the six items below a hero’s skills or open **備戰**. Choose a slot, then tap an arrow to reorder or tap equipment to replace it. Recommendations adapt to the arena until you customize a hero. Both arenas use the saved custom order. Reset restores recommendations. **銘文** has three slots and four presets.
- In **排位賽**, ban one hero, call a lane and pick a hero. The other side bans one too. The draft finds nine distinct AI picks that cover both sides’ five roles. Check the final lineup, change a spell, equip owned cosmetics, edit the build or switch heroes before entering. Ranked opponents use normal difficulty until Diamond, then hard.
- A ranked win adds one star. Advance every five stars from Bronze to Supreme King. A ranked loss costs a star unless you are at zero or consume 100 protection points. Ranked wins give 25 protection and other losses give 10.
- Completed wins pay 100 wardrobe coins and losses pay 50. This balance is separate from in-match gold. Unlocking a look makes it available across the family. Results compare your six stats with the match leaders. Teamfight participation is the percentage of team kills you joined.
- Ranks, the last 20 matches, looks, Arcana and builds live in this browser on this origin. Use **存檔** to export JSON or show a save code before switching between Pages, LAN and Tailscale. Import validates the data and asks before replacing progress.

## Controls

| Action | Touch | Desktop | Standard gamepad |
| --- | --- | --- | --- |
| Move | Drag on the left | WASD or right-click ground | Left stick |
| Aim and cast | Drag a skill, release to cast | Hold Q, E or R and move pointer. Shift+W also activates skill 2 | RB, LB or LT and right stick |
| Cancel | Drag to the cross | Escape | B |
| Attack | Hold the big sword | Space or right-click target | A or RT |
| Last hit / push | Small buttons around attack | X / C | X / Y |
| Spell | Spell icon | Tap D, or Shift+D while moving. Hold D for rightward movement | D-pad up |
| Heal / recall / item | Bottom row | F / B / G | D-pad down / left / right |
| Peek, lock, shop | Drag map, tap enemy portrait or shop | Same with mouse | |
| Score, pause | Tap score or settings | Tab, Escape | |

## Development

Use Node.js 22.13 or newer. The local game has no runtime CDN dependency.

```sh
npm ci
npm run dev
```

- `npm test` runs the deterministic engine, game rules, art, UI, transport and server tests.
- `npm run build` typechecks and builds a relocatable site under `dist/`. The service worker is production-only.
- `npx playwright install webkit` and `npm run test:webkit` check all hero circles and the gallery in mobile WebKit at 393×852 and 852×393, plus the duel controls. These are browser emulations.
- `npx playwright install chromium` installs the browser for `npm run test:browser` after a build. Set `CHROMIUM` to an existing executable if preferred.
- `npm run test:touch` exercises a simultaneous two-finger purchase and measures the HUD at nine viewport sizes in both arenas.
- `npm run test:build-plan` checks persisted equipment, component prices and pre-orders. `npm run test:meta` exercises ranked draft, Arcana, wardrobe and backup. `npm run test:settlement` accelerates a full match with an AI controlling the player seat in an isolated test entry point.
- `npm run test:art` renders multi-angle and 50° field captures in `test-results/`. `npm run portraits` generates the roster portraits from the rigs. `npm run fonts` refreshes licensed Han subsets after new translations.
- [Engine and module contracts](docs/architecture.md), [art provenance](docs/art.md) and [release notes](CHANGELOG.md).

## Pages release

The project site uses relative URLs at `/MilkyHonor/`. Enable GitHub Pages on the root of this repository's `gh-pages` branch. From committed, pushed `main`, build the version in package.json and run `npm run publish:pages` for an atomic branch and annotated tag push. Run `npm run verify:pages` after propagation. It compares the entry points and asset digests with the local release. No personal-site files or DNS settings are changed.
