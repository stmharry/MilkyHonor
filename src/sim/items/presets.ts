import type { HeroId, Mode, Words } from '../types.ts'

type Build = [string, string, string, string, string, string]
type Plan = { name: Words } & Record<Mode, Build>

// Preset order is saved in profiles: standard, alternate, anti-heal, high vamp.
// Heal Cut buys boots and the counter first, after any required economy opener.
// High Vamp pairs two sources of recovery, with the first online by slot three.
const healCut: Words = ['斷療', 'Heal Cut', '断疗']
const highVamp: Words = ['高吸血續航', 'High Vamp', '高吸血续航']
const plans: Record<HeroId, [Plan, Plan, Plan, Plan]> = {
  frog: [
    {
      name: ['重拳', 'Haymaker', '重拳'],
      classic: ['grip', 'axe', 'chin', 'bloodrage', 'wardblade', 'glaive'],
      duel: ['grip', 'axe', 'chin', 'refill', 'hammer', 'bloodrage'],
      aram: ['grip', 'axe', 'foam', 'chin', 'sky', 'longnight'],
    },
    {
      name: ['鐵壁', 'Iron Guard', '铁壁'],
      classic: ['treads', 'oven', 'frostgrip', 'longnight', 'sky', 'spill'],
      duel: ['treads', 'oven', 'frostgrip', 'mirror', 'wardblade', 'foam'],
      aram: ['grip', 'frostgrip', 'dawnlight', 'longnight', 'spill', 'shell'],
    },
    {
      name: healCut,
      classic: ['grip', 'punish', 'axe', 'frostgrip', 'sky', 'hammer'],
      duel: ['treads', 'punish', 'axe', 'chin', 'wardblade', 'glaive'],
      aram: ['grip', 'punish', 'foam', 'axe', 'bloodrage', 'spill'],
    },
    {
      name: highVamp,
      classic: ['grip', 'axe', 'siphon', 'chin', 'leechplate', 'bloodrage'],
      duel: ['treads', 'siphon', 'chin', 'drinker', 'hammer', 'sky'],
      aram: ['grip', 'leechplate', 'axe', 'siphon', 'phoenix', 'sky'],
    },
  ],
  powder: [
    {
      name: ['摔角', 'Suplex', '摔角'],
      classic: ['treads', 'oven', 'axe', 'longnight', 'foam', 'shell'],
      duel: ['treads', 'oven', 'frostgrip', 'axe', 'double', 'bloodrage'],
      aram: ['grip', 'oven', 'heart', 'longnight', 'dawnlight', 'shell'],
    },
    {
      name: ['勾魂', 'Hook Rush', '勾魂'],
      classic: ['sprint', 'axe', 'chin', 'foam', 'bloodrage', 'wardblade'],
      duel: ['slippers', 'axe', 'chin', 'hammer', 'bloodrage', 'mirror'],
      aram: ['slippers', 'axe', 'frostgrip', 'foam', 'sky', 'wardblade'],
    },
    {
      name: healCut,
      classic: ['treads', 'punish', 'oven', 'heart', 'double', 'foam'],
      duel: ['treads', 'punish', 'axe', 'mirror', 'frostgrip', 'longnight'],
      aram: ['grip', 'punish', 'heart', 'dawnlight', 'double', 'spill'],
    },
    {
      name: highVamp,
      classic: ['treads', 'leechplate', 'axe', 'siphon', 'phoenix', 'heart'],
      duel: ['treads', 'axe', 'siphon', 'frostgrip', 'leechplate', 'bloodrage'],
      aram: ['grip', 'leechplate', 'heart', 'siphon', 'dawnlight', 'phoenix'],
    },
  ],
  bean: [
    {
      name: ['滾石', 'Boulder', '滚石'],
      classic: ['grip', 'oven', 'heart', 'longnight', 'spill', 'ferment'],
      duel: ['treads', 'oven', 'foam', 'frostgrip', 'double', 'mirror'],
      aram: ['grip', 'oven', 'dawnlight', 'double', 'spill', 'ferment'],
    },
    {
      name: ['追撞', 'Run Down', '追撞'],
      classic: ['sprint', 'axe', 'frostgrip', 'frostspear', 'foam', 'sky'],
      duel: ['treads', 'axe', 'frostspear', 'sour', 'frostgrip', 'bloodrage'],
      aram: ['grip', 'foam', 'frostgrip', 'frostspear', 'longnight', 'sky'],
    },
    {
      name: healCut,
      classic: ['grip', 'punish', 'oven', 'spill', 'double', 'ferment'],
      duel: ['treads', 'punish', 'oven', 'frostgrip', 'mirror', 'foam'],
      aram: ['grip', 'punish', 'oven', 'heart', 'longnight', 'dawnlight'],
    },
    {
      name: highVamp,
      classic: ['grip', 'oven', 'leechplate', 'siphon', 'phoenix', 'spill'],
      duel: ['treads', 'leechplate', 'frostgrip', 'siphon', 'frostspear', 'foam'],
      aram: ['grip', 'leechplate', 'oven', 'siphon', 'dawnlight', 'longnight'],
    },
  ],
  sigma: [
    {
      name: ['三拍', 'Triple Hit', '三拍'],
      classic: ['slippers', 'chin', 'axe', 'hammer', 'bloodrage', 'preserve'],
      duel: ['slippers', 'chin', 'sour', 'axe', 'hammer', 'sky'],
      aram: ['grip', 'chin', 'axe', 'sky', 'wardblade', 'preserve'],
    },
    {
      name: ['追獵', 'Pursuit', '追猎'],
      classic: ['juicer', 'grip', 'chin', 'frostspear', 'hammer', 'glaive'],
      duel: ['pedals', 'frostspear', 'chin', 'refill', 'edge', 'glaive'],
      aram: ['slippers', 'axe', 'frostspear', 'foam', 'hammer', 'glaive'],
    },
    {
      name: healCut,
      classic: ['slippers', 'punish', 'chin', 'axe', 'hammer', 'preserve'],
      duel: ['treads', 'punish', 'chin', 'frostspear', 'hammer', 'bloodrage'],
      aram: ['grip', 'punish', 'axe', 'chin', 'wardblade', 'sky'],
    },
    {
      name: highVamp,
      classic: ['slippers', 'chin', 'siphon', 'axe', 'drinker', 'preserve'],
      duel: ['pedals', 'chin', 'drinker', 'frostspear', 'siphon', 'hammer'],
      aram: ['grip', 'siphon', 'chin', 'leechplate', 'hammer', 'sky'],
    },
  ],
  dog: [
    {
      name: ['撕咬', 'Lockjaw', '撕咬'],
      classic: ['churn', 'grip', 'axe', 'frostspear', 'phoenix', 'sky'],
      duel: ['treads', 'sour', 'axe', 'chin', 'phoenix', 'bloodrage'],
      aram: ['grip', 'axe', 'foam', 'phoenix', 'frostspear', 'sky'],
    },
    {
      name: ['猛撲', 'Body Slam', '猛扑'],
      classic: ['blazing', 'grip', 'oven', 'frostgrip', 'longnight', 'spill'],
      duel: ['treads', 'oven', 'frostgrip', 'foam', 'phoenix', 'spill'],
      aram: ['grip', 'oven', 'foam', 'dawnlight', 'longnight', 'shell'],
    },
    {
      name: healCut,
      classic: ['juicer', 'grip', 'punish', 'axe', 'phoenix', 'glaive'],
      duel: ['pedals', 'punish', 'frostspear', 'sour', 'phoenix', 'hammer'],
      aram: ['grip', 'punish', 'frostgrip', 'foam', 'phoenix', 'sky'],
    },
    {
      name: highVamp,
      classic: ['vampblade', 'grip', 'axe', 'siphon', 'frostspear', 'phoenix'],
      duel: ['treads', 'drinker', 'frostspear', 'siphon', 'hammer', 'phoenix'],
      aram: ['grip', 'leechplate', 'axe', 'siphon', 'phoenix', 'frostspear'],
    },
  ],
  cat: [
    {
      name: ['背刺', 'Backstab', '背刺'],
      classic: ['juicer', 'grip', 'chin', 'edge', 'glaive', 'bloodrage'],
      duel: ['axe', 'grip', 'chin', 'edge', 'refill', 'preserve'],
      aram: ['grip', 'axe', 'edge', 'chin', 'sky', 'glaive'],
    },
    {
      name: ['九命', 'Nine Lives', '九命'],
      classic: ['churn', 'slippers', 'axe', 'edge', 'wardblade', 'preserve'],
      duel: ['treads', 'axe', 'refill', 'edge', 'bloodrage', 'wardblade'],
      aram: ['grip', 'axe', 'foam', 'edge', 'wardblade', 'shell'],
    },
    {
      name: healCut,
      classic: ['juicer', 'grip', 'punish', 'edge', 'hammer', 'glaive'],
      duel: ['treads', 'punish', 'axe', 'chin', 'edge', 'hammer'],
      aram: ['grip', 'punish', 'axe', 'edge', 'glaive', 'preserve'],
    },
    {
      name: highVamp,
      classic: ['vampblade', 'grip', 'axe', 'fang', 'edge', 'preserve'],
      duel: ['treads', 'fang', 'chin', 'edge', 'drinker', 'hammer'],
      aram: ['grip', 'axe', 'siphon', 'edge', 'fang', 'sky'],
    },
  ],
  mouse: [
    {
      name: ['金雨', 'Coin Rain', '金雨'],
      classic: ['pedals', 'shadow', 'edge', 'refill', 'dawn', 'sunbow'],
      duel: ['pedals', 'shadow', 'refill', 'edge', 'dawn', 'preserve'],
      aram: ['pedals', 'volt', 'shadow', 'edge', 'sunbow', 'dawn'],
    },
    {
      name: ['破甲', 'Shredder', '破甲'],
      classic: ['pedals', 'sour', 'volt', 'hammer', 'frostspear', 'preserve'],
      duel: ['treads', 'sour', 'frostspear', 'hammer', 'refill', 'glaive'],
      aram: ['pedals', 'sour', 'frostspear', 'volt', 'hammer', 'sunbow'],
    },
    {
      name: healCut,
      classic: ['pedals', 'punish', 'shadow', 'edge', 'dawn', 'sunbow'],
      duel: ['pedals', 'punish', 'sour', 'edge', 'dawn', 'preserve'],
      aram: ['pedals', 'punish', 'volt', 'edge', 'sunbow', 'dawn'],
    },
    {
      name: highVamp,
      classic: ['pedals', 'fang', 'shadow', 'drinker', 'dawn', 'edge'],
      duel: ['pedals', 'drinker', 'chin', 'fang', 'hammer', 'preserve'],
      aram: ['pedals', 'fang', 'volt', 'drinker', 'dawn', 'sunbow'],
    },
  ],
  rabbit: [
    {
      name: ['跳射', 'Hop Shot', '跳射'],
      classic: ['pedals', 'chin', 'shadow', 'edge', 'dawn', 'sky'],
      duel: ['pedals', 'chin', 'sour', 'shadow', 'dawn', 'edge'],
      aram: ['pedals', 'shadow', 'chin', 'edge', 'sunbow', 'dawn'],
    },
    {
      name: ['急送', 'Express', '急送'],
      classic: ['juicer', 'slippers', 'chin', 'axe', 'hammer', 'glaive'],
      duel: ['slippers', 'axe', 'chin', 'frostspear', 'hammer', 'refill'],
      aram: ['grip', 'axe', 'chin', 'frostspear', 'hammer', 'preserve'],
    },
    {
      name: healCut,
      classic: ['pedals', 'punish', 'chin', 'edge', 'dawn', 'sky'],
      duel: ['pedals', 'punish', 'chin', 'frostspear', 'dawn', 'edge'],
      aram: ['grip', 'punish', 'chin', 'shadow', 'dawn', 'sunbow'],
    },
    {
      name: highVamp,
      classic: ['pedals', 'chin', 'fang', 'refill', 'dawn', 'edge'],
      duel: ['pedals', 'chin', 'drinker', 'siphon', 'hammer', 'sky'],
      aram: ['grip', 'chin', 'fang', 'drinker', 'dawn', 'sunbow'],
    },
  ],
  rooster: [
    {
      name: ['飛羽', 'Flurry', '飞羽'],
      classic: ['pedals', 'shadow', 'edge', 'sunbow', 'dawn', 'preserve'],
      duel: ['pedals', 'shadow', 'sour', 'edge', 'dawn', 'wardblade'],
      aram: ['pedals', 'volt', 'shadow', 'edge', 'refill', 'sunbow'],
    },
    {
      name: ['狙擊', 'Sharpshot', '狙击'],
      classic: ['slippers', 'axe', 'refill', 'hammer', 'glaive', 'preserve'],
      duel: ['slippers', 'axe', 'wardblade', 'hammer', 'glaive', 'sky'],
      aram: ['slippers', 'axe', 'hammer', 'glaive', 'sunbow', 'preserve'],
    },
    {
      name: healCut,
      classic: ['pedals', 'punish', 'shadow', 'edge', 'dawn', 'preserve'],
      duel: ['pedals', 'punish', 'shadow', 'frostspear', 'edge', 'hammer'],
      aram: ['slippers', 'punish', 'axe', 'sunbow', 'hammer', 'glaive'],
    },
    {
      name: highVamp,
      classic: ['pedals', 'fang', 'shadow', 'drinker', 'dawn', 'sunbow'],
      duel: ['treads', 'fang', 'shadow', 'drinker', 'dawn', 'edge'],
      aram: ['slippers', 'axe', 'siphon', 'drinker', 'hammer', 'glaive'],
    },
  ],
  fish: [
    {
      name: ['激流', 'Torrent', '激流'],
      classic: ['pedals', 'goldblade', 'boba', 'cap', 'twilight', 'stasis'],
      duel: ['pedals', 'goldblade', 'lich', 'boba', 'cap', 'prophecy'],
      aram: ['pedals', 'goldblade', 'ice', 'twilight', 'cap', 'fiery'],
    },
    {
      name: ['伏流', 'Undertow', '伏流'],
      classic: ['runeblade', 'yogurt', 'goldblade', 'lich', 'cap', 'void'],
      duel: ['yogurt', 'echo', 'lich', 'cap', 'void', 'fiery'],
      aram: ['yogurt', 'echo', 'mask', 'cap', 'void', 'stasis'],
    },
    {
      name: healCut,
      classic: ['pedals', 'venom', 'goldblade', 'boba', 'cap', 'void'],
      duel: ['pedals', 'venom', 'goldblade', 'lich', 'twilight', 'fiery'],
      aram: ['yogurt', 'venom', 'goldblade', 'ice', 'cap', 'void'],
    },
    {
      name: highVamp,
      classic: ['pedals', 'goldblade', 'siphon', 'cauldron', 'cap', 'twilight'],
      duel: ['pedals', 'goldblade', 'drinker', 'cauldron', 'prophecy', 'void'],
      aram: ['pedals', 'goldblade', 'nectar', 'ice', 'cauldron', 'twilight'],
    },
  ],
  soy: [
    {
      name: ['濃霧', 'Thick Fog', '浓雾'],
      classic: ['slippers', 'mask', 'ice', 'boba', 'twilight', 'cap'],
      duel: ['yogurt', 'boba', 'mask', 'twilight', 'cap', 'prophecy'],
      aram: ['slippers', 'chalice', 'mask', 'ice', 'twilight', 'cap'],
    },
    {
      name: ['藥浴', 'Soak', '药浴'],
      classic: ['grip', 'boba', 'mask', 'prophecy', 'phoenix', 'cap'],
      duel: ['grip', 'boba', 'goldblade', 'prophecy', 'cap', 'fiery'],
      aram: ['grip', 'mask', 'boba', 'dawnlight', 'phoenix', 'prophecy'],
    },
    {
      name: healCut,
      classic: ['slippers', 'venom', 'mask', 'ice', 'twilight', 'cap'],
      duel: ['yogurt', 'venom', 'boba', 'mask', 'cap', 'void'],
      aram: ['yogurt', 'venom', 'chalice', 'mask', 'ice', 'twilight'],
    },
    {
      name: highVamp,
      classic: ['slippers', 'nectar', 'mask', 'ice', 'cauldron', 'twilight'],
      duel: ['yogurt', 'cauldron', 'mask', 'nectar', 'prophecy', 'cap'],
      aram: ['grip', 'nectar', 'ice', 'cauldron', 'twilight', 'phoenix'],
    },
  ],
  tea: [
    {
      name: ['幻爆', 'Mirage', '幻爆'],
      classic: ['yogurt', 'echo', 'cap', 'fiery', 'void', 'tome'],
      duel: ['yogurt', 'echo', 'boba', 'cap', 'stasis', 'void'],
      aram: ['yogurt', 'echo', 'chalice', 'cap', 'void', 'tome'],
    },
    {
      name: ['回甘', 'Rebrew', '回甘'],
      classic: ['grip', 'chalice', 'lich', 'cap', 'prophecy', 'stasis'],
      duel: ['slippers', 'boba', 'lich', 'cap', 'prophecy', 'fiery'],
      aram: ['slippers', 'chalice', 'ice', 'echo', 'cap', 'stasis'],
    },
    {
      name: healCut,
      classic: ['yogurt', 'venom', 'echo', 'cap', 'void', 'stasis'],
      duel: ['yogurt', 'venom', 'lich', 'cap', 'void', 'fiery'],
      aram: ['slippers', 'venom', 'echo', 'ice', 'cap', 'void'],
    },
    {
      name: highVamp,
      classic: ['yogurt', 'echo', 'cauldron', 'boba', 'cap', 'void'],
      duel: ['yogurt', 'cauldron', 'lich', 'boba', 'cap', 'fiery'],
      aram: ['slippers', 'cauldron', 'echo', 'nectar', 'cap', 'void'],
    },
  ],
  little: [
    {
      name: ['巨足', 'Big Steps', '巨足'],
      classic: ['slippers', 'echo', 'boba', 'cap', 'void', 'tome'],
      duel: ['slippers', 'boba', 'echo', 'cap', 'prophecy', 'void'],
      aram: ['slippers', 'chalice', 'echo', 'cap', 'void', 'fiery'],
    },
    {
      name: ['地震', 'Quake', '地震'],
      classic: ['yogurt', 'mask', 'ice', 'cap', 'twilight', 'prophecy'],
      duel: ['grip', 'mask', 'boba', 'ice', 'prophecy', 'twilight'],
      aram: ['yogurt', 'mask', 'ice', 'echo', 'twilight', 'stasis'],
    },
    {
      name: healCut,
      classic: ['slippers', 'venom', 'echo', 'cap', 'void', 'tome'],
      duel: ['slippers', 'venom', 'boba', 'cap', 'twilight', 'prophecy'],
      aram: ['yogurt', 'venom', 'echo', 'mask', 'cap', 'void'],
    },
    {
      name: highVamp,
      classic: ['slippers', 'cauldron', 'echo', 'boba', 'cap', 'void'],
      duel: ['grip', 'cauldron', 'ice', 'boba', 'prophecy', 'void'],
      aram: ['yogurt', 'nectar', 'mask', 'ice', 'cauldron', 'twilight'],
    },
  ],
  egg: [
    {
      name: ['護巢', 'Nest Guard', '护巢'],
      classic: ['bucket', 'grip', 'heart', 'dawnlight', 'longnight', 'ferment'],
      duel: ['oven', 'treads', 'foam', 'heart', 'double', 'shell'],
      aram: ['banner', 'grip', 'dawnlight', 'heart', 'double', 'ferment'],
    },
    {
      name: ['煎蛋', 'Pan Fry', '煎蛋'],
      classic: ['banner', 'sprint', 'oven', 'mask', 'longnight', 'shell'],
      duel: ['treads', 'oven', 'mask', 'frostgrip', 'prophecy', 'boba'],
      aram: ['horn', 'grip', 'oven', 'mask', 'longnight', 'spill'],
    },
    {
      name: healCut,
      classic: ['banner', 'grip', 'punish', 'heart', 'dawnlight', 'double'],
      duel: ['treads', 'punish', 'oven', 'frostgrip', 'heart', 'double'],
      aram: ['bucket', 'grip', 'punish', 'oven', 'dawnlight', 'longnight'],
    },
    {
      name: highVamp,
      classic: ['bucket', 'grip', 'leechplate', 'heart', 'cauldron', 'phoenix'],
      duel: ['treads', 'oven', 'leechplate', 'siphon', 'heart', 'phoenix'],
      aram: ['banner', 'grip', 'leechplate', 'dawnlight', 'cauldron', 'longnight'],
    },
  ],
  veil: [
    {
      name: ['斷絲', 'Sever', '断丝'],
      classic: ['juicer', 'slippers', 'axe', 'chin', 'glaive', 'preserve'],
      duel: ['axe', 'slippers', 'chin', 'edge', 'glaive', 'preserve'],
      aram: ['grip', 'axe', 'chin', 'wardblade', 'glaive', 'preserve'],
    },
    {
      name: ['纏鬥', 'Tangle', '缠斗'],
      classic: ['churn', 'grip', 'axe', 'chin', 'bloodrage', 'wardblade'],
      duel: ['treads', 'axe', 'chin', 'refill', 'sky', 'wardblade'],
      aram: ['grip', 'axe', 'frostgrip', 'foam', 'bloodrage', 'glaive'],
    },
    {
      name: healCut,
      classic: ['juicer', 'slippers', 'punish', 'chin', 'glaive', 'preserve'],
      duel: ['slippers', 'punish', 'axe', 'chin', 'hammer', 'glaive'],
      aram: ['grip', 'punish', 'axe', 'chin', 'sky', 'glaive'],
    },
    {
      name: highVamp,
      classic: ['vampblade', 'slippers', 'axe', 'siphon', 'chin', 'glaive'],
      duel: ['treads', 'axe', 'siphon', 'chin', 'drinker', 'preserve'],
      aram: ['grip', 'axe', 'siphon', 'leechplate', 'glaive', 'sky'],
    },
  ],
  mai: [
    {
      name: ['伏擊', 'Ambush', '伏击'],
      classic: ['juicer', 'grip', 'axe', 'frostgrip', 'sky', 'hammer'],
      duel: ['treads', 'axe', 'chin', 'frostgrip', 'wardblade', 'hammer'],
      aram: ['grip', 'axe', 'frostgrip', 'foam', 'sky', 'phoenix'],
    },
    {
      name: ['護主', 'Guard', '护主'],
      classic: ['churn', 'grip', 'frostspear', 'heart', 'phoenix', 'bloodrage'],
      duel: ['treads', 'oven', 'frostgrip', 'foam', 'phoenix', 'sky'],
      aram: ['grip', 'frostspear', 'dawnlight', 'longnight', 'heart', 'shell'],
    },
    {
      name: healCut,
      classic: ['juicer', 'grip', 'punish', 'axe', 'foam', 'sky'],
      duel: ['treads', 'punish', 'axe', 'frostgrip', 'hammer', 'bloodrage'],
      aram: ['grip', 'punish', 'axe', 'heart', 'phoenix', 'sky'],
    },
    {
      name: highVamp,
      classic: ['vampblade', 'grip', 'axe', 'siphon', 'sky', 'hammer'],
      duel: ['treads', 'axe', 'siphon', 'drinker', 'hammer', 'wardblade'],
      aram: ['grip', 'axe', 'leechplate', 'siphon', 'phoenix', 'bloodrage'],
    },
  ],
  bottle: [
    {
      name: ['甘霖', 'Rainfall', '甘霖'],
      classic: ['polar', 'slippers', 'chalice', 'cap', 'dawnlight', 'tome'],
      duel: ['pedals', 'goldblade', 'mask', 'cap', 'prophecy', 'fiery'],
      aram: ['polar', 'yogurt', 'chalice', 'cap', 'prophecy', 'dawnlight'],
    },
    {
      name: ['暖泉', 'Hot Spring', '暖泉'],
      classic: ['spring', 'grip', 'boba', 'ice', 'cap', 'prophecy'],
      duel: ['yogurt', 'mask', 'boba', 'ice', 'cap', 'phoenix'],
      aram: ['spring', 'grip', 'chalice', 'mask', 'ice', 'cap'],
    },
    {
      name: healCut,
      classic: ['polar', 'slippers', 'venom', 'ice', 'cap', 'prophecy'],
      duel: ['pedals', 'venom', 'goldblade', 'cap', 'phoenix', 'void'],
      aram: ['spring', 'grip', 'venom', 'chalice', 'ice', 'dawnlight'],
    },
    {
      name: highVamp,
      classic: ['polar', 'slippers', 'cauldron', 'ice', 'boba', 'cap'],
      duel: ['pedals', 'goldblade', 'nectar', 'cauldron', 'cap', 'prophecy'],
      aram: ['spring', 'grip', 'nectar', 'chalice', 'cauldron', 'cap'],
    },
  ],
  trickster: [
    {
      name: ['封路', 'Roadblock', '封路'],
      classic: ['banner', 'sprint', 'mask', 'ice', 'echo', 'void'],
      duel: ['yogurt', 'mask', 'ice', 'echo', 'twilight', 'fiery'],
      aram: ['banner', 'slippers', 'chalice', 'mask', 'ice', 'twilight'],
    },
    {
      name: ['引爆', 'Detonate', '引爆'],
      classic: ['mirror_eye', 'yogurt', 'echo', 'lich', 'cap', 'void'],
      duel: ['yogurt', 'goldblade', 'lich', 'echo', 'cap', 'void'],
      aram: ['mirror_eye', 'yogurt', 'echo', 'cap', 'void', 'tome'],
    },
    {
      name: healCut,
      classic: ['horn', 'yogurt', 'venom', 'mask', 'ice', 'void'],
      duel: ['slippers', 'venom', 'goldblade', 'mask', 'twilight', 'cap'],
      aram: ['mirror_eye', 'slippers', 'venom', 'mask', 'ice', 'twilight'],
    },
    {
      name: highVamp,
      classic: ['mirror_eye', 'yogurt', 'cauldron', 'ice', 'nectar', 'void'],
      duel: ['yogurt', 'goldblade', 'cauldron', 'boba', 'lich', 'cap'],
      aram: ['banner', 'slippers', 'nectar', 'goldblade', 'cauldron', 'mask'],
    },
  ],
}

export function buildPresets(hero: HeroId, mode: Mode = 'classic'): { name: Words; build: string[] }[] {
  return plans[hero].map(plan => ({ name: [...plan.name], build: [...plan[mode]] }))
}

export function recommended(hero: HeroId, mode: Mode = 'classic'): string[] {
  return [...plans[hero][0][mode]]
}
