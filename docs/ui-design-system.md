# Honor of Naiwa UI design system

Use this guide for every new screen, translation and control. Naiwa Prestige uses translucent jade surfaces, fine brass edges and gold display type across the game. The [shared stylesheet](../src/ui/system.css) implements the tokens and components. Change the stylesheet and this guide together when the contract changes.

## Start with the player's decision

- Keep the hero and the next action easy to find. Reserve the brightest gold for the one action that starts or accepts play. Let the sky, painted maps and equipment art carry the detail.
- Give each control a verb or a familiar noun. Pair colors with a label, icon or state. Show the selection before committing a ban, pick, purchase or exit.
- Keep irreversible actions away from browsing gestures. Keep a visible way back from every pre-match overlay. A held key, a resize or a second touch must never commit a choice.
- Use Traditional Chinese first, then English and Simplified Chinese. Use the shared translation helpers and escape player text. Keep jokes in the characters' voices, outside system instructions and error recovery.

## Tokens

Use `var(--…)` in feature CSS. Each name has a single CSS value type. A color can be used as a border color. A gradient must be used as an image. A complete border belongs in a border declaration. The old `--edge` alias is a gold color. The HUD's `--hud-edge` is a complete border. Never redefine them, `--brass` or the shared tokens in a feature.

| Role | Token or size | Use |
| --- | --- | --- |
| Surfaces | `--ui-well`, `--ui-panel` | Recessed controls and the layered blue-green dialog surface |
| Overlays | `--ui-glass-pill`, `--ui-header-tint`, `--ui-backdrop` | Floating controls, title strip and modal dimming |
| Borders | `--ui-rim`, `--ui-rule`, `--ui-line` | Gold outside edge, section divider and quiet inner rule |
| Ornament | `--ui-brass-grad`, `--ui-shadow` | Light along the frame and shared panel depth |
| Menu frames | `--ui-facet`, `--ui-prestige-rim`, `--ui-prestige-divider`, `--ui-prestige-glass` | Chamfered panels, metallic rims, hairline separators and the translucent shortcut strip |
| Text | `--ui-paper`, `--ui-subtle`, `--ui-gold` | Main copy, supporting copy, titles and rewards |
| Status | `--ui-jade`, `--ui-blue`, `--ui-red`, `--ui-focus` | Selected or positive, friendly or informational, opposing or negative, controller cursor |
| Risk | `--ui-danger-bg`, `--ui-danger-edge` | Red-tinted button and outline for a destructive action |
| Controls | `--ui-button`, `--ui-pressed`, `--ui-pressed-shadow` | Resting button and selected inset treatment |
| Launch | `--ui-primary`, `--ui-primary-text`, `--ui-primary-shadow` | Beveled fill, dark text and edge lighting |
| Rarity | `--ui-rarity-common`, `--ui-rarity-rare`, `--ui-rarity-epic`, `--ui-rarity-legendary` | Coating and accessory labels in Wardrobe and quick selection |
| Corners | 4 px or `--ui-badge-radius` (6 px), `--ui-radius` (8 px), `--ui-panel-radius` (12–20 px), `--ui-pill-radius` (999 px) | Badge, control, panel, pill. Use 50% for circles. Use the shared facet on menus, dialogs and their primary controls. |
| Space | `--pad-xs` (4–8 px), `--pad-sm` (8–14 px), `--pad-md` (12–22 px) | Inside a group, between controls, between sections |
| Reach | `--tap` (44 px), `--safe-top`, `--safe-right`, `--safe-bottom`, `--safe-left`, `--safe-width`, `--safe-height` | Minimum pointer target on both axes and the usable viewport rectangle |

Keep paint in the shared palette. No new raw hex colors or one-off radii in feature CSS. The [style check](../tests/ui-system.test.ts) preserves a limited inventory of pre-existing paint and shape values. Remove old literals as controls move to the shared components. Dedicated illustration, field effects and broadcast artwork can use their own palettes. A dialog over the field still follows this system.

### Type and depth

Use `--body` for controls, instructions and statistics. Use `--display` for titles, hero names and results. Its Latin face is Cinzel. Daybreak supplies the Traditional and Simplified Chinese serif outlines. Run `npm run fonts` when adding Chinese characters and commit both generated subsets. The heading test checks all shipped Han text, including names supplied by game data.

| CSS size | Role |
| --- | --- |
| 11 px | Compact badges and version only |
| 12 px | Readable floor for labels, captions and secondary text |
| 14 / 16 px | Controls and body copy. Use `max(16px, 1em)` for text fields to avoid focus zoom. |
| 20 / 28 px | Section and dialog headings |
| 40 px and above | Hero and outcome displays, scaled to fit |

Use weights 500 for copy, 650 for labels, 800 for emphasis and 900 for display accents. Use tabular numerals for clocks and counters. Allow enough space for the full translation. Prefer a documented short label to clipping or shrinking the text. Keep the full accessible name.

Within the relevant stacking context, use −2/−1 for painted scenery, 0 for content, 1 for sticky rows, 2 for a header above its filters, 3–4 for controls and HUD, and 10 for a detached queue pill. The app reserves 30 for toast, 39 for update, 40 for loading, 50 for outcome and 900 for controller guidance. Use native `showModal()` for blocking layers. Keep the rotation guard last in the top layer and restore focus on dismissal. A larger z-index cannot put a page element in front of a native modal.

## Components

| Button | When to use it |
| --- | --- |
| `.ui-btn--hero` | At most one per active screen. Beveled gold for launch, acceptance or final lock-in. On Home use Battle. In battlefield selection use Find Match, Play or Create Room according to the active mode. |
| `.ui-btn--primary` | Gold for a modal confirmation or continuing a completed game |
| `.ui-btn--secondary` | Standard `--ui-button` fill for alternatives, tools, practice and invites |
| `.ui-btn--ghost` | Transparent, low-priority actions such as Reset or Guide |
| `.ui-btn--danger` | Red label, tint and edge for a ban, leaving play or another destructive action. Never use gold. |
| `.ui-google-btn` | White Google pill with a single borderless 20 × 20 [G](../public/google-g.svg). Use it in Account, Ranked, Wardrobe and reward claims. Put reward terms beside the button. |

A disabled action uses a well fill, muted text, a quiet border, no glow and opacity 1. Set native `disabled` whenever possible. If an accessible alternative uses `aria-disabled`, also guard its action. Give icon-only buttons a localized accessible name.

Keep keyboard focus, native dialog autofocus, Escape and focus restoration. The shared `:focus` rule suppresses browser outlines throughout the site and installed app, including dialog headings and the rotation notice. Use a brightness change for keyboard navigation and transparent WebKit tap highlights. Text inputs keep their editing border, selection and caret. Only the explicit controller cursor uses a focus outline while `body.pad-nav` is active. Keep persistent selection accents independent of focus.

- **Navigation.** Use `.ui-tabs-bar` to switch sections and `.ui-segmented` for mutually exclusive choices within a section. Highlight the current selection in jade with gold type and a lit rim. Use selected tabs with matching tab panels, or native buttons with pressed states. Keep Reset outside the tab group.
- **Dialogs.** Use `dialog.ui-modal` with the shared safe inset, chamfered brass rim, shadow and blurred backdrop. Use a tinted header with a fine divider and a gold `h2` in `--display`. The circular `.ui-close` has a glass fill, gold × and localized accessible name 關閉 / Close / 关闭. Keep the header and footer reachable while the middle scrolls. Put auxiliary information on the left and secondary then primary actions on the right. Results uses Back to Home as the sole exit. In Wardrobe, frame only the rack. Keep the live 3D hero visible and free to rotate during Signature and Recall previews.
- **Fields.** Use the shared [picker, switch and slider](../src/ui/fields.ts). Preserve the picker chevron with `background-color`. Support touch, keyboard, controller focus, IME and paste. Keep controls at least 44 × 44 CSS px even when the artwork is small.
- **Status.** Badges convey non-interactive status. A live pill names the activity and mode, e.g. 配對中 · 大亂鬥 / Finding · ARAM / 匹配中 · 大乱斗, alongside time, count and Cancel. Hide guest status dots. If sign-in is enabled, expose a wallet only to a signed-in player. Offline-only hosts retain local coins.
- **Ranked.** Use [rankCrest](../src/ui/rank-crest.ts) with distinct SVG prefixes for simultaneously mounted crests. A guest sees S1, a neutral crest and a sign-in prompt. Keep host season scores separate from local practice stars, including history and settlement. A live seat gets a Rejoin card and disables a new ranked search. Waiting for another player requires two people, then AI fills the remaining seats.
- **Draft.** Use the same title, seat rhythm and Skills → Loadout → Looks tool order for both drafts. Show a legible tile caption and mark previews with `aria-pressed`. Online Ranked shows hero, role and an explicit Ban or Lock in action. Clear stale previews at a turn change, timeout or reconnect. Preserve fast mouse and keyboard confirmation.

## Responsive behavior

Size screens by geometry. Use `(orientation: portrait) and (max-width: 660px)` for upright phones and narrow desktop windows, `(orientation: landscape) and (max-height: 500px)` for short phones and `(min-width: 1152px) and (min-height: 680px)` for desktop expansion. Pointer type controls interactions and the touch rotation guard. It must not split portrait panel layouts.

### Home

Put the logo on the left and **Wallet → Sound → Account & Settings** on the right. Guests see Sound and a gear. Signing in reveals the wallet and replaces the gear with the player portrait, a live sync dot and a corner gear. Retain the same localized button name and append the current handle and sync status for signed-in players. Keep language in Settings → Display and Guide in the Settings footer.

Place **Record → Loadout → Looks** in one glass strip beneath the header in portrait. In landscape at 720 px and up, align the strip with the utility controls immediately to their left. Below 720 px, anchor it directly above the right dock. Reserve space for the controller badge and keep the queue or install prompt in the center of the landscape header or on its own portrait row. A live queue takes priority over installation.

Use one safe rectangle for the stage and controls. In portrait, stack the **3D hero and pedestal → hero intro → portrait carousel → play dock**. Keep the same stage, intro and carousel order in landscape, with the dock on the right. Center the intro and active portrait on the pedestal. Float the name, role, All Heroes diamond and four circular skill medallions directly over the vignette beneath the model. Keep builds in Loadout.

Leave the entire stage clear for rotation and tap-to-salute. Fit the full turn, idle pose and salute when the hero or outfit mounts. Refit on resize. Hold scale and horizontal anchor fixed during rotation, including idle sway, after the brief entry animation. Aim for 45–50% of portrait height for upright figures. Give wide heroes enough room to turn without clipping ears, tails or paws.

Keep the 52–56 px portrait carousel visible just above the portrait dock. The gold ring stays fixed at center. Step down portrait size and opacity toward the faded edges while keeping touch targets at least 44 × 44 px. Drag or scroll horizontally to preview the hero and intro together. Snap to center on release or when scrolling stops. A tap brings any visible neighbor to center. Vertical motion or a second pointer cancels a drag. Respect reduced motion, arrow keys, shoulder buttons and D-pad cycling across both ends of the roster.

In landscape and on desktop, stack **Battle** above **Ranked S1** in one right column. Give the two cards equal height between the header and the bottom safe area. Aim for 29.5% of the viewport width on desktop. On phones below 720 px wide, allow up to 38% for legible labels. In portrait, use two equal cards side by side below the carousel. In both orientations put **Rejoin** on a separate row above the pair when available. Finish with a split **Join Room** and **Watch** bar with fine rules and targets at least 44 px tall. Leave space for the version and offline caption.

Keep the painted map on the gold Battle card. Pair the season crest on Ranked with the player's tier or sign-in prompt. While Home is visible on a matchmaking host, show a positive ranked queue count in place of the tier. Restore the tier or prompt when the count is zero, unavailable or offline. A resumable match takes precedence.

### Champion selection

Keep Skills available on every picker. All Heroes has separate portrait and Skills buttons so one tap still selects. Closing Skills returns focus to its opener and preserves the lane filter. In ARAM the portraits inside Skills only preview the hand and bench.

In ranked and custom turn-based drafts, any portrait previews the hero, including banned and picked heroes. Skills defaults to the player's hero. Require a fresh legal choice on the current turn before enabling confirmation or ranked editors. Preserve mouse double-click and keyboard Enter as confirmation shortcuts.

### Account & Settings

Home opens a single dialog on Account. A returning sign-in uses the same entry. The first sign-in can instead open the welcome prompt to claim a name. Keep that prompt separate and show only one at a time. During play omit the Account tab and its contents, and start on Audio.

| Tab | Card groups |
| --- | --- |
| Account | Show the local nickname and eligible Google sign-in for guests. Signed-in players see their portrait, sync status, manual sync and inline unique nickname editor. Keep version, offline readiness, privacy and sign-out together. |
| Audio | Group the turntable, live track caption, picker and Next Track. Group Music and Effects with tabular percentages, then Mute and Hero voices in two columns. |
| Display | Group Quality and Show FPS. Give Language its own card. Language changes on closing Home settings or returning from a match. Hide the app and screen group when neither fullscreen nor installation is available. |
| Controls | Show solo difficulty outside online play and device vibration support. Keep target priority, joystick mode, control size and aim cancellation live. The tip follows the selected cancel gesture. |

In portrait, use one horizontal row of icon and label tabs. In landscape from 520 px wide, use a left rail with a gold active edge. On short phones, measure the width inside the safe area. When two columns fit, pair the guest and cloud cards, the graphics and language cards, and the two volume sliders.

Keep the header, tabs and footer in place as the selected pane scrolls. Keep each pane mounted so a nickname draft, native scroll and soundtrack survive a tab change. Arrow keys, Home, End and controller shoulders select tabs. The right stick scrolls the active pane. Keep Guide on the left and Done on the right. In play, pair Resume with a confirmed Leave action and show the live-match note when online.

### In-match telemetry

Keep ping, connection state and optional FPS inside one top-right `[data-telemetry]` element under `.mh-root`. Use a compact layout on narrow screens. Moving Death Recap into the ARAM hand must leave the readout in place.

Use `data-stat` and the shared `--ui-stat-*` colors on dark ink or well surfaces for bonuses, filters, skill text and live values. Pair each value with its icon or label. Treat true damage as neutral. Use `statText` only on plain strings so translated text stays escaped. Keep the eight primary stats in two rows above the passive in Skills. Show attacks per second, percentage points and each vamp cap consistently. Put net changes first in the Shop strip and subtract consumed parts. On wide non-touch displays, C toggles the compact sheet and V targets structures. Keep the touch layout free of extra buttons.

### Battlefield selection

Choose the map, then use `.ui-segmented` in the settings strip to choose how to play. Classic and Duel start on Solo. ARAM starts on Online where available. Show AI difficulty for Solo and Custom and retain the choice across switches. Keep one gold launch button. Online also offers Party as a secondary action. Join by code lives on Home. Left and right arrows move within the focused group. Keep focus on the chosen button after rebuilding the fields.

### Orientation

Home, Battlefields, Account & Settings, Looks, Loadout, Match history, Ranked setup, leaderboard and Results work upright. In a touch queue, room, draft or live match, request landscape and cover portrait with the localized rotation dialog. Offer Back to Home before play and Cancel search when queued. Hide the exit during live play. Release held inputs, preserve the network, audio and WebGL sessions and unlock rotation on return to browsing. Exempt mouse windows and spectator TV.

## Shared vocabulary

| Meaning | 繁體中文 | English | 简体中文 |
| --- | --- | --- | --- |
| Brand | 奶蛙榮耀 · Honor of Naiwa | Honor of Naiwa | 奶蛙荣耀 · Honor of Naiwa |
| Home settings | 帳號與設定 | Account & Settings | 账号与设置 |
| Settings tabs | 帳號 · 音訊 · 顯示 · 操作 | Account · Audio · Display · Controls | 账号 · 音频 · 显示 · 操作 |
| Main entry | 對戰 | Battle | 对战 |
| Entry detail | 經典 · 大亂鬥 · 單挑 | Classic · ARAM · Duel | 经典 · 大乱斗 · 单挑 |
| Season / practice | 排位賽 / 排位練習 | Ranked / Ranked practice | 排位赛 / 排位练习 |
| History / short | 對戰紀錄 / 戰績 | Match history / Record | 对战记录 / 战绩 |
| Season tab | 線上賽季 | Online season | 在线赛季 |
| Protection | 保星值 | Star protection | 保星值 |
| Cosmetics / room | 造型 / 造型間 | Looks / Wardrobe | 造型 / 造型间 |
| Apply a look | 裝備 | Equip | 装备 |
| Preparation | 備戰 | Loadout | 备战 |
| Loadout tabs | 出裝 / 銘文 | Build / Arcana | 出装 / 铭文 |
| Matchmaking | 配對 | Matchmaking | 匹配 |
| Search / waiting / stop | 開始配對 / 配對中 / 取消配對 | Find Match / Finding Match / Cancel search | 开始匹配 / 匹配中 / 取消匹配 |
| Play mode | 線上配對 / 單人 AI / 自訂房間 | Online / Solo / Custom | 在线匹配 / 单人 AI / 自定义房间 |
| Launch | 開始配對 / 開始對戰 / 建立房間 | Find Match / Play / Create Room | 开始匹配 / 开始对战 / 创建房间 |
| Party / Join / Watch | 組隊 / 加入房間 / 觀戰 | Party / Join Room / Watch | 组队 / 加入房间 / 观战 |
| Require company | 至少兩位真人 | Wait for another player | 至少两位真人 |
| Main map | 經典峽谷 | Classic Canyon | 经典峡谷 |
| Reconnect action | 重連 | Rejoin | 重连 |
| Result actions | 回大廳 / 再次配對 | Back to Home / Queue again | 回大厅 / 再次匹配 |
| Account / provider | 帳號 / Google 帳戶 | Account / Google Account | 账号 / Google 账号 |

Keep Milky in family and hero names. Preserve existing `honor-of-milky.*` and `milky-honor.*` storage keys. Use 在线 for online service in Simplified Chinese. Keep automatic connection status distinct from a player-initiated Rejoin.

## Check changes

Use `npm run test:select-skills` for the family picker, solo drafts and custom rooms. Use `SKILLS=1 npm run test:ranked-draft` for on-turn and off-turn inspection, including a room refresh while reading.

Run `npm run test:home-stage` for hero framing, gestures, header prompts and controllers. Use `npm run test:play-modes` for all seven map and play-mode combinations. Both accept `VIEWS` and `MOBILE_WEBKIT=1`.

After building, use `npm run test:ui` for the visual fixtures, `npm run test:ranked-draft` for room traffic and confirmation, and `npm run test:portrait` for rotation and touch. Filter visual fixtures with `VIEWS=390x844,430x932,852x393,1440x900` and `LANGS=tw,en,cn`. The live draft test starts at 852×393 or 1440×900 and turns the phone upright during selection. Set `MOBILE_WEBKIT=1` for WebKit. Inspect the screenshots alongside geometry assertions. The visual fixture can display a pending queue row without a live search so the rotation guard does not obscure its layout. The separate rotation test must exercise the real guard.
