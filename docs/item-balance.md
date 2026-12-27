# 裝備定價速查 · Item pricing · 装备定价速查

先決定這件裝備要犧牲什麼，再選零件。挑一件同類裝備比價。
先决定这件装备要牺牲什么，再选零件。挑一件同类装备比价。
Choose a trade-off and a comparison item in the same family.

## Gold per point

`raw % = 100 × Σ(stat × rate) / full price`. Use percentage **points** below.
For example, `.05` lifesteal costs `5 × 60 = 300`. In code use fractions with
[unitPrices](../scripts/item-value.ts). Use full price before discounts.

| Stat | Exact gold | Approx. | Reference |
| --- | ---: | ---: | --- |
| AD | 250/12 | 20.833 | Knife |
| AP | 240/19 | 12.632 | Page |
| HP | 240/130 | 1.846 | Bun |
| MP | 281/684 | 0.411 | Kettle remainder |
| Armor or MR | 235/15 | 15.667 | Lid or Mitt |
| Attack speed, 1 pt | 220/9 | 24.444 | Whisk |
| Crit chance, 1 pt | 275/8 | 34.375 | Pearl |
| Haste, 1 pt | 250/4 | 62.5 | Timer |
| Lifesteal or spell vamp, 1 pt | 300/5 | 60 | Straw |
| Flat physical or magic pen | 965/108 | 8.935 | Drill remainder |
| Physical pen, 1 pt | 47/9 | 5.222 | Hammer remainder |
| Magic pen, 1 pt | 110/19 | 5.789 | Void remainder |
| Movement, 1 m/s | 225/0.28 | 803.571 | Flippers |

Remainders allocate the cost left after pricing the other stats on the named
upgrade. These are fixed planning rates. Review them separately from price changes.
Crit damage, tenacity, auras, actives and triggered bonuses use the passive budget.

**Caps.** Lifesteal and spell vamp each stop at 55% (`VAMP_CAP`). Minions,
monsters and clones give 40% recovery. Wounds reduce healing 40% for 2.5 s.
Crit chance caps at 100%, haste at 45% (50% with blue), tenacity at 70% and
each percent pen at 45%. Apply percentage before flat pen. Defense floors at zero.

## Pick a tier

| Tier | Total gold | Combine fee | Target raw % |
| --- | ---: | ---: | ---: |
| Basic part or Flippers | 200–300 | — | 100 |
| Jungle or support starter | 200–300 | — | 65–80 |
| Mid component | 550–700 | 90–200 | 90–110 |
| Upgraded boots | 625–700 | 150–425 | 85–165 |
| Support / jungle | 1400–1550 / 1500–1700 | 150–700 | by effect |
| Standard finished item | 1500–2100 | 150–700 | by effect |

- Aim for 115–136% on stat-heavy gear and 85–115% on major passives.
  The check allows 85–136% for either. Set actives to 80–120% and strong
  team auras or AP multipliers to 65–100%.
- Give sustain items 100–147% including vamp. **Before healing**, subtract both
  vamp stats. That combat value must be ≤95% **and lower** than its named pure
  combat peer. Check both columns even for items with small recovery bonuses.

## Five steps

1. Sum every part, including duplicates. Preserve each stat. For a deliberate
   swap document the exchange in [equipment](equipment.md#recipe-audit-for-230)
   and allow only the precise loss in [the test](../tests/item-integrity.test.ts).
2. Check price, fee (`total − parts`) and both value ratios. For vamp add a peer.
3. Check shop filters, icon, effect numbers, cooldown and tw/en/cn text together.
   Regenerate the fonts if the glyphs change.
4. Give each finished item a [preset](../src/sim/items/presets.ts). Check all
   six slots, one active at most, economy role, Arcana caps and 8200–10250 total.
5. Run `npm run item:check`. For individual rows run `npm run item:audit` and
   open `test-results/items/gear.tsv`. Both checks skip full matches.

Run multi-game balance sweeps only on explicit request.
