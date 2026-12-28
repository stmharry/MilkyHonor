import { copyLook, lookItems, signatureOf, validLook } from '../sim/looks.ts'
import {
  LOOK_SLOTS,
  RECALLS,
  SIGNATURES,
  SKINS,
  SLOT_ITEMS,
  SLOTS,
  type Accessory,
  type AccessorySlot,
  type HeroId,
  type Look,
  type Recall,
  type Signature,
  type Skin,
  type Words,
} from '../sim/types.ts'
import { rewardIds, type RewardId } from './entitlements.ts'

export type Cosmetic = Skin | Accessory | Signature | Recall
export type LookTab = 'skin' | 'signature' | 'recall' | AccessorySlot | 'presets'
export type Rarity = 'common' | 'rare' | 'epic' | 'legendary'

export function isReward(item: Cosmetic): item is RewardId {
  return (rewardIds as readonly Cosmetic[]).includes(item)
}
const premium = new Set<Cosmetic>([...rewardIds, ...Object.values(SIGNATURES), ...RECALLS])
premium.delete('classic')
export const isPremium = (item: Cosmetic) => premium.has(item)

export const rarityNames: Record<Rarity, Words> = {
  common: ['普通', 'Common', '普通'],
  rare: ['稀有', 'Rare', '稀有'],
  epic: ['史詩', 'Epic', '史诗'],
  legendary: ['傳說', 'Legendary', '传说'],
}
export const slotNames: Record<LookTab, Words> = {
  skin: ['塗裝', 'Coatings', '涂装'],
  signature: ['專屬', 'Signature', '专属'],
  recall: ['回城', 'Recall', '回城'],
  head: ['頭飾', 'Head', '头饰'],
  face: ['臉部', 'Face', '脸部'],
  back: ['背頸飾', 'Back & Neck', '背颈饰'],
  presets: ['套裝', 'Presets', '套装'],
}
export const lookTabs: readonly LookTab[] = [...LOOK_SLOTS, 'presets']

// Keep unlock terms and player-facing labels together. The simulation needs only IDs.
type Entry = { name: Words; price: number; rarity: Rarity }
const piece = (price: number, rarity: Rarity, ...name: Words): Entry => ({ price, rarity, name })
const catalog: Record<Cosmetic, Entry> = {
  classic: piece(0, 'common', '原味', 'Original', '原味'),
  mint: piece(200, 'common', '薄荷', 'Mint', '薄荷'),
  peach: piece(240, 'common', '蜜桃', 'Peach', '蜜桃'),
  sky: piece(280, 'rare', '晴空', 'Sky', '晴空'),
  lilac: piece(320, 'rare', '丁香', 'Lilac', '丁香'),
  roast: piece(180, 'common', '焙茶棕', 'Roasted Oolong', '焙茶棕'),
  sesame: piece(220, 'common', '黑芝麻', 'Black Sesame', '黑芝麻'),
  matcha: piece(300, 'rare', '抹茶金', 'Ceremonial Matcha', '抹茶金'),
  berry: piece(260, 'rare', '草莓牛奶', 'Strawberry Milk', '草莓牛奶'),
  gold: piece(680, 'legendary', '24K 奶金', '24K Milk Gold', '24K 奶金'),
  porcelain: piece(600, 'epic', '青花瓷', 'Blue Porcelain', '青花瓷'),
  cow: piece(420, 'rare', '全脂乳牛', 'Whole-Milk Holstein', '全脂乳牛'),
  cyber: piece(560, 'epic', '賽博霓虹', 'Cyber Neon', '赛博霓虹'),
  starlight: piece(660, 'legendary', '銀河失眠', 'Starlight Insomnia', '银河失眠'),
  ink: piece(520, 'epic', '水墨丹青', 'Ink Wash', '水墨丹青'),
  firstLight: piece(0, 'rare', '破曉初光', 'First Light', '破晓初光'),
  silverMist: piece(0, 'epic', '銀霧流光', 'Silver Mist', '银雾流光'),

  pondSovereign: piece(0, 'legendary', '蓮池蛙皇', 'Pond Sovereign', '莲池蛙皇'),
  starCourier: piece(1200, 'legendary', '星河信使', 'Starlight Courier', '星河信使'),
  gildedTitan: piece(1200, 'legendary', '黃金西格瑪', 'Gilded Titan', '黄金西格玛'),
  frostByte: piece(1200, 'legendary', '冰霜駭客', 'Frost Byte', '冰霜黑客'),
  moonPhantom: piece(1200, 'legendary', '月影夜行', 'Moonlit Phantom', '月影夜行'),
  celestialOracle: piece(1200, 'legendary', '星穹祭司', 'Celestial Oracle', '星穹祭司'),

  starGate: piece(480, 'epic', '星光之門', 'Starlight Gate', '星光之门'),
  goldenLotus: piece(480, 'epic', '金蓮綻放', 'Golden Lotus', '金莲绽放'),
  neonVortex: piece(480, 'epic', '霓虹漩渦', 'Neon Vortex', '霓虹漩涡'),
  seasonGlory: piece(0, 'legendary', 'S1 榮耀', 'Season 1 Glory', 'S1 荣耀'),

  exam: piece(120, 'common', '奶蛙學 100 分試卷帽', 'Perfect score hat', '奶蛙学 100 分试卷帽'),
  boba: piece(160, 'common', '頭頂珍奶杯', 'Boba crown', '头顶珍奶杯'),
  crown: piece(280, 'epic', '迷你王冠', 'Mini Crown', '迷你王冠'),
  shower: piece(120, 'common', '剛洗完澡浴帽', 'Bath Cap', '刚洗完澡浴帽'),
  chef: piece(200, 'rare', '米其林主廚帽', 'Chef Toque', '米其林主厨帽'),
  sprout: piece(100, 'common', '頭頂小嫩芽', 'Lucky Sprout', '头顶小嫩芽'),

  shades: piece(140, 'common', '全脂黑墨鏡', 'Full-fat shades', '全脂黑墨镜'),
  pacifier: piece(200, 'rare', '超大奶嘴', 'Giant pacifier', '超大奶嘴'),
  pixel: piece(220, 'rare', '像素墨鏡', 'Pixel Shades', '像素墨镜'),
  monocle: piece(240, 'rare', '單片貴族眼鏡', 'Noble Monocle', '单片贵族眼镜'),
  bandage: piece(100, 'common', '呆萌 OK 繃', 'Cheeky Bandage', '呆萌创可贴'),
  straw: piece(120, 'common', '嘴咬粗吸管', 'Boba Straw', '嘴咬粗吸管'),

  frame: piece(100, 'common', '《蒙娜麗蛙》畫框', 'Mona Froga frame', '《蒙娜丽蛙》画框'),
  chain: piece(180, 'rare', '西格瑪大金鍊', 'Sigma gold chain', '西格玛大金链'),
  sticker: piece(100, 'common', '過期折扣貼紙', 'Expired sticker', '过期折扣贴纸'),
  wings: piece(260, 'epic', '小天使羽翼', 'Little Wings', '小天使羽翼'),
  bowtie: piece(140, 'common', '紳士紅領結', 'Dapper Bowtie', '绅士红领结'),
  cape: piece(300, 'epic', '發光電競披風', 'Pro Cape', '发光电竞披风'),
}
function field<K extends keyof Entry>(key: K) {
  const result = {} as Record<Cosmetic, Entry[K]>
  for (const id of Object.keys(catalog) as Cosmetic[]) result[id] = catalog[id][key]
  return result
}
export const prices = field('price')
export const rarity = field('rarity')
export const lookNames: Record<Cosmetic | 'none', Words> = {
  ...field('name'),
  none: ['不配戴', 'None', '不佩戴'],
}

export const outfits: readonly { id: string; name: Words; look: Look }[] = [
  {
    id: 'tycoon',
    name: ['華爾街暴發戶', 'Wall St. Tycoon', '华尔街暴发户'],
    look: { skin: 'gold', head: 'crown', face: 'shades', back: 'chain' },
  },
  {
    id: 'bath',
    name: ['剛洗完澡', 'Fresh Out of Bath', '刚洗完澡'],
    look: { skin: 'sky', head: 'shower', face: 'pacifier', back: 'wings' },
  },
  {
    id: 'porcelain',
    name: ['國寶青花蛙', 'Imperial Porcelain', '国宝青花蛙'],
    look: { skin: 'porcelain', head: 'sprout', face: 'monocle', back: 'frame' },
  },
  {
    id: 'chef',
    name: ['深夜加班廚神', 'Midnight Chef', '深夜加班厨神'],
    look: { skin: 'roast', head: 'chef', face: 'straw', back: 'bowtie' },
  },
  {
    id: 'streamer',
    name: ['電競實況主', 'Pro Streamer', '电竞主播'],
    look: { skin: 'cyber', head: 'boba', face: 'pixel', back: 'cape' },
  },
  {
    id: 'student',
    name: ['滿分學霸', 'Honor Student', '满分学霸'],
    look: { skin: 'ink', head: 'exam', face: 'bandage', back: 'sticker' },
  },
]

export function owns(owned: readonly Cosmetic[], look: Look) {
  return validLook(look) && lookItems(look).every((id) => owned.includes(id))
}

export function setPiece(look: Look, slot: Exclude<LookTab, 'presets'>, id: Cosmetic | 'none'): Look {
  const next = copyLook(look)
  if (id === 'none') {
    if (slot === 'skin') next.skin = 'classic'
    else delete next[slot]
  } else if (LOOK_SLOTS.includes(slot) && validLook({ [slot]: id })) {
    Object.assign(next, { [slot]: id })
  }
  return next
}

// Cosmetic rolls are local to the dressing room and never consume the match RNG.
export function randomLook(owned?: readonly Cosmetic[], hero?: HeroId): Look {
  const allowed = (id: Cosmetic) => owned ? owned.includes(id) : !isReward(id)
  const sample = <T>(values: readonly T[]) => values[Math.floor(Math.random() * values.length)]
  const look: Look = { skin: sample(SKINS.filter(allowed)) ?? 'classic' }
  if (hero) {
    const signature = signatureOf(hero)
    if (signature && allowed(signature) && Math.random() < 0.5) look.signature = signature
    const recall = sample(RECALLS.filter(allowed))
    if (recall && recall !== 'classic') look.recall = recall
  }
  for (const slot of SLOTS) {
    const choices = SLOT_ITEMS[slot].filter(allowed)
    if (choices.length) Object.assign(look, { [slot]: sample(choices) })
  }
  return look
}
