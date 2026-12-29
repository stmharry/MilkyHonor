import type { Stats, Words } from '../types.ts'

// For prices, allowed recipe conversions and the fast check, see docs/item-balance.md.
export type Group = 'boots' | 'physical' | 'magic' | 'defense' | 'jungle' | 'support' | 'parts'
type Bonus = Partial<Pick<Stats,
  'ad' | 'ap' | 'hp' | 'mp' | 'armor' | 'mr' | 'speed' | 'crit' | 'critDamage' |
  'tenacity' | 'haste' | 'lifesteal' | 'spellVamp' | 'penetration' | 'magicPen' |
  'percentPen' | 'percentMagicPen'
> & { attackSpeed: number }>

export interface Item {
  id: string
  name: Words
  flavor: Words
  desc: Words
  /** Item and shared rule notes, without the generated bonus lines. */
  effect?: Words
  group: Group
  price: number
  parts: string[]
  active?: boolean
  color: string
  bonus: Bonus
}

const colors: Record<Group, string> = {
  boots: '#77ddcf', physical: '#ff906e', magic: '#c19bff', defense: '#89bdfa',
  jungle: '#a6da71', support: '#ffcf68', parts: '#ded4b3',
}

// Render the same values that equip applies. Percentage bonuses are fractions in Stats.
const labels: Record<keyof Bonus, Words> = {
  ad: ['物攻','AD','物攻'], ap: ['法強','AP','法强'], hp: ['生命','HP','生命'],
  mp: ['法力','MP','法力'], armor: ['物防','Armor','物防'], mr: ['魔防','Magic resist','魔防'],
  speed: ['移速','Move speed','移速'], attackSpeed: ['攻速','Attack speed','攻速'],
  crit: ['暴擊率','Crit chance','暴击率'], critDamage: ['暴擊傷害','Crit damage','暴击伤害'],
  tenacity: ['韌性','Tenacity','韧性'], haste: ['技能急速','Skill Haste','技能急速'],
  lifesteal: ['普攻吸血','Lifesteal','普攻吸血'], spellVamp: ['技能吸血','Spell vamp','技能吸血'],
  penetration: ['物穿','Armor pen','物穿'], magicPen: ['法穿','Magic pen','法穿'],
  percentPen: ['物穿','Armor pen','物穿'], percentMagicPen: ['法穿','Magic pen','法穿'],
}
const percent = new Set(['attackSpeed','crit','critDamage','tenacity','lifesteal','spellVamp','percentPen','percentMagicPen'])

export function itemBonusLines(bonus: Bonus) {
  return (Object.keys(bonus) as (keyof Bonus)[]).map(key => {
    const n = bonus[key]!
    const value = ' +' + (percent.has(key) ? Math.round(n * 100) + '%' : n)
    const [tw, en, cn] = labels[key]
    const text: Words = [tw + value, en + value, cn + value]
    return { key, text }
  })
}

function joinLines(lines: Words[]): Words {
  const join = (lang: number) => lines.map(line => line[lang]).join(' · ')
  return [join(0), join(1), join(2)]
}

function category(group: Group) {
  return (id: string, price: number, parts: string[], bonus: Bonus, name: Words, flavor: Words,
          effect?: Words, active = false): Item => {
    const stats = itemBonusLines(bonus).map(line => line.text)
    const notes = effect ? [effect] : []
    if (group === 'jungle') notes.push(hunting)
    if (group === 'support') notes.push(sharing)
    if (bonus.lifesteal || bonus.spellVamp) notes.push(vamp)
    return { id, price, parts, bonus, name, group, flavor, active, color: colors[group],
      desc: joinLines([...stats, ...notes]), effect: notes.length ? joinLines(notes) : undefined }
  }
}

const part = category('parts')
const boot = category('boots')
const physical = category('physical')
const magic = category('magic')
const defense = category('defense')
const wild = category('jungle')
const roam = category('support')

const hunting: Words = [
  '對野怪的物傷和魔傷提高 32%。尾刀額外獲得 50 蛙幣和 60 經驗。',
  'Physical and magic damage to monsters +32%. Monster last hits grant +50 gold and +60 XP.',
  '对野怪的物伤和魔伤提高 32%。尾刀额外获得 50 蛙币和 60 经验。',
]
const sharing: Words = [
  '遊走收益限經典與大亂鬥，每隊一名存活持有者可領，經典遊走位優先。13 米內有存活隊友時每秒多得 3 蛙幣。共同吃線時另領 53% 收益，不分走隊友份額。',
  'Classic and ARAM only. One living holder per team (Roam first in Classic) gains +3 gold/s with a living ally within 13 m and a separate 53% wave share when farming together.',
  '游走收益限经典与大乱斗，每队一名存活持有者可领，经典游走位优先。13 米内有存活队友时每秒多得 3 蛙币。共同吃线时另领 53% 收益，不分走队友份额。',
]
const vamp: Words = [
  '普攻和技能吸血各上限 55%，只計直接傷害。對小兵、野怪和分身僅生效 40%，對建築無效。',
  'Lifesteal and spell vamp cap at 55% each. Direct hits only. 40% effective on minions, monsters and clones. None on structures.',
  '普攻和技能吸血各上限 55%，只计直接伤害。对小兵、野怪和分身仅生效 40%，对建筑无效。',
]

export const itemList: Item[] = [
  part('knife',250,[],{ad:12},
    ['抹醬小刀','Spread Knife','抹酱小刀'],
    ['兩面都沾到了。','Both sides are buttered.','两面都沾到了。']),
  part('whisk',220,[],{attackSpeed:.09},
    ['迷你打蛋器','Pocket Whisk','迷你打蛋器'],
    ['奶蛋拒絕出席。','Egg declined to attend.','奶蛋拒绝出席。']),
  part('pearl',275,[],{crit:.08},
    ['硬心粉圓','Hard Boba','硬心粉圆'],
    ['每十二口左右有一聲。','Clicks about once every twelve bites.','每十二口左右有一声。']),
  part('straw',300,[],{lifesteal:.05},
    ['斜口吸管','Bevelled Straw','斜口吸管'],
    ['已戳穿桌面。','The table has been pierced.','已戳穿桌面。']),
  part('page',240,[],{ap:19},
    ['奶蛙講義','Frog Handout','奶蛙讲义'],
    ['此頁不考。','This page is off the exam.','此页不考。']),
  part('timer',250,[],{haste:8},
    ['煮奶計時器','Milk Timer','煮奶计时器'],
    ['響了才算遲到。','Late begins at the beep.','响了才算迟到。']),
  part('bun',240,[],{hp:130},
    ['小奶饅頭','Milk Bun','小奶馒头'],
    ['按壓後需等待回覆。','Allow time for a response after pressing.','按压后需等待回复。']),
  part('lid',235,[],{armor:15},
    ['不鏽鋼杯蓋','Steel Lid','不锈钢杯盖'],
    ['杯子另購。','Cup sold separately.','杯子另购。']),
  part('mitt',235,[],{mr:15},
    ['隔熱手套','Oven Mitt','隔热手套'],
    ['另一隻在別人手上。','Someone else has the other hand.','另一只在别人手上。']),
  part('cleaver',620,['knife','knife'],{ad:30},
    ['雙面乳酪刀','Twin Curd Cutter','双面乳酪刀'],
    ['切成兩半仍按原價。','Halves are billed as a whole.','切成两半仍按原价。']),
  part('mixer',615,['whisk','pearl'],{attackSpeed:.13,crit:.1},
    ['珍珠攪拌棒','Boba Blender','珍珠搅拌棒'],
    ['已無可辨識的珍珠。','No pearls remain identifiable.','已无可辨识的珍珠。']),
  part('drill',635,['knife','whisk'],{ad:15,attackSpeed:.11,penetration:6},
    ['封膜鑽頭','Seal Drill','封膜钻头'],
    ['開口大於杯口。','Makes a hole wider than the cup.','开口大于杯口。']),
  part('notes',600,['page','page'],{ap:48},
    ['奶蛙考古題','Frog Exam Archive','奶蛙考古题'],
    ['去年的答案仍在申訴。','Last year’s answer is under appeal.','去年的答案仍在申诉。']),
  part('kettle',640,['page','timer'],{ap:23,haste:10,mp:90},
    ['定時茶壺','Timed Teapot','定时茶壶'],
    ['準時燒開昨天的水。','Boils yesterday’s water on time.','准时烧开昨天的水。']),
  part('loaf',575,['bun','bun'],{hp:310},
    ['家庭號奶磚','Family Milk Brick','家庭号奶砖'],
    ['建議一人食用。','Serves one.','建议一人食用。']),
  part('pot',590,['lid','bun'],{hp:155,armor:19},
    ['加壓奶鍋','Pressure Pan','加压奶锅'],
    ['開會時請勿開蓋。','Keep sealed during meetings.','开会时请勿开盖。']),
  part('cosy',590,['mitt','bun'],{hp:155,mr:19},
    ['保溫杯套','Cup Cosy','保温杯套'],
    ['尚有一點體溫。','Still slightly warm.','尚有一点体温。']),

  boot('flippers',225,[],{speed:.28},
    ['奶蛙蹼鞋','Milk Frog Flippers','奶蛙蹼鞋'],
    ['已含左右腳。','Both feet included.','已含左右脚。']),
  boot('grip',665,['flippers','mitt'],{speed:.62,mr:21,tenacity:.25},
    ['防滑抗控蛙蹼','Non-Slip Flippers','防滑抗控蛙蹼'],
    ['地板先滑走了。','The floor slipped away first.','地板先滑走了。']),
  boot('treads',655,['flippers','lid'],{speed:.62,armor:31},
    ['加厚奶皮硬蹼','Double-Skin Treads','加厚奶皮硬蹼'],
    ['樓下已提出意見。','Downstairs has filed a comment.','楼下已提出意见。']),
  boot('pedals',660,['flippers','whisk'],{speed:.62,attackSpeed:.22},
    ['奶豆狂蹬加速靴','Bean’s Pedal Boots','奶豆狂蹬加速靴'],
    ['無需安裝車身。','Bicycle frame optional.','无需安装车身。']),
  boot('slippers',650,['flippers','timer'],{speed:.62,haste:20},
    ['西格瑪慢步冷靜靴','Sigma’s Leisure Shoes','西格玛慢步冷静靴'],
    ['提前五分鐘慢到。','Strolls in five minutes early.','提前五分钟慢到。']),
  boot('yogurt',680,['flippers','page'],{speed:.62,ap:20,magicPen:14},
    ['過期酸奶法穿鞋','Expired Yogurt Shoes','过期酸奶法穿鞋'],
    ['氣味先行抵達。','The smell arrives first.','气味先行抵达。']),
  boot('sprint',640,['flippers'],{speed:.72},
    ['送奶快蹼','Milk Run Flippers','送奶快蹼'],
    ['奶到了。蛙還在路上。','Milk delivered. Frog still in transit.','奶到了。蛙还在路上。'],
    ['脫離英雄戰鬥 4 秒後，移速提高 18%。','Gain 18% move speed after 4s out of combat with heroes.','脱离英雄战斗 4 秒后，移速提高 18%。']),

  physical('axe',1640,['cleaver','timer','bun'],{ad:47,hp:210,haste:22,penetration:19},
    ['黑切奶酪斧','Black Cheese Axe','黑切奶酪斧'],
    ['黑色部分不在配方裡。','The black part is absent from the recipe.','黑色部分不在配方里。'],
    ['（唯一被動）技能每次直接命中敵方英雄或野怪，獲得 8 點技能急速，持續 5 秒，最多 40 點。','(Unique passive) Each direct skill hit on an enemy hero or monster grants 8 Skill Haste for 5s, up to 40.','（唯一被动）技能每次直接命中敌方英雄或野怪，获得 8 点技能急速，持续 5 秒，最多 40 点。']),
  physical('volt',1560,['mixer','drill'],{ad:25,attackSpeed:.35,crit:.14,penetration:6},
    ['十萬伏特電奶刀','100,000-Volt Milk Knife','十万伏特电奶刀'],
    ['請先拔掉牛。','Unplug the cow first.','请先拔掉牛。'],
    ['普攻每 3 下電擊目標和附近至多 2 敵，造成 55 + 25% 物攻的魔傷。','Every 3rd basic shocks the target and up to 2 nearby foes for 55 + 25% AD magic damage.','普攻每 3 下电击目标和附近至多 2 敌，造成 55 + 25% 物攻的魔伤。']),
  physical('edge',1780,['cleaver','pearl','pearl'],{ad:56,crit:.23,critDamage:.33},
    ['無盡全脂暴擊刃','Endless Full-Fat Edge','无尽全脂暴击刃'],
    ['熱量欄位不夠長。','The calorie field ran out of room.','热量栏位不够长。'],
    ['物攻和暴擊率可疊加，暴擊傷害加成只算一次。','AD and crit chance stack. The crit damage bonus applies once.','物攻和暴击率可叠加，暴击伤害加成只算一次。']),
  physical('chin',1720,['cleaver','mixer','bun'],{ad:42,crit:.16,attackSpeed:.14,hp:180},
    ['西格瑪托腮之力','Sigma’s Chin Rest','西格玛托腮之力'],
    ['由一根手指全額支撐。','Fully supported by one finger.','由一根手指全额支撑。'],
    ['施技後 4 秒內下次普攻追加 65% 物攻的物傷，冷卻 2 秒。','Next basic within 4s of casting adds 65% AD physical damage. 2s cooldown.','施技后 4 秒内下次普攻追加 65% 物攻的物伤，冷却 2 秒。']),
  physical('glaive',1930,['cleaver','cleaver','knife'],{ad:84},
    ['殘血斷奶大關刀','Weaning Glaive','残血断奶大关刀'],
    ['本餐為最後供應。','This concludes meal service.','本餐为最后供应。'],
    ['直接命中非建築目標後，若其存活且生命低於 40%，優先追加本次減傷後傷害 20% 的真傷。','If a direct hit leaves a non-structure alive below 40% HP, deal 20% of the hit’s post-mitigation damage as true damage before other bonus hits.','直接命中非建筑目标后，若其存活且生命低于 40%，优先追加本次减伤后伤害 20% 的真伤。']),
  physical('refill',1570,['cleaver','straw','straw'],{ad:49,lifesteal:.17},
    ['無限續杯吸奶管','Bottomless Straw','无限续杯吸奶管'],
    ['限用原杯。','Original cup required.','限用原杯。']),
  physical('drinker',1980,['cleaver','straw','loaf'],{ad:48,hp:320,lifesteal:.2},
    ['全脂飲血大奶刀','Full-Fat Bloodsipper','全脂饮血大奶刀'],
    ['媽說多的奶留給明天。明天已有三瓶。','Mum saves the extra milk for tomorrow. Tomorrow has three bottles.','妈说多的奶留给明天。明天已有三瓶。'],
    ['溢出普攻吸血轉為 5 秒護盾，上限為最大生命 10%。與大亂鬥「吸血護盾」共用時上限升至 15%。','Excess basic attack lifesteal builds a 5s shield up to 10% of max HP. ARAM’s Overheal Shield raises the shared cap to 15%.','溢出普攻吸血转为 5 秒护盾，上限为最大生命 10%。与大乱斗“吸血护盾”共用时上限升至 15%。']),
  physical('siphon',1960,['cleaver','straw','pot'],{ad:34,hp:180,armor:19,haste:12,lifesteal:.1,spellVamp:.1},
    ['狂吸雙口搾奶斧','Twin-Spout Siphon Axe','狂吸双口榨奶斧'],
    ['雙胞胎都選了左邊。','Both twins picked the left spout.','双胞胎都选了左边。'],
    ['自身生命低於 40% 時，普攻吸血和技能吸血各提高 8 個百分點。','Below 40% HP, gain 8 percentage points each of lifesteal and spell vamp.','自身生命低于 40% 时，普攻吸血和技能吸血各提高 8 个百分点。']),
  physical('fang',1950,['mixer','straw','cleaver'],{ad:34,attackSpeed:.18,crit:.14,lifesteal:.16},
    ['奶貓嗜血利爪','Feral Milk-Fang','奶猫嗜血利爪'],
    ['奶貓說沒喝。鬍子另有說法。','Milky Cat denies drinking the milk. The whiskers disagree.','奶猫说没喝。胡子另有说法。'],
    ['普攻暴擊時，該次吸血提高 8 個百分點，並獲得 10% 移速，持續 1.5 秒。','Critical basics gain 8 percentage points of lifesteal for that hit and grant 10% move speed for 1.5s.','普攻暴击时，该次吸血提高 8 个百分点，并获得 10% 移速，持续 1.5 秒。']),
  physical('sour',1670,['drill','straw','whisk'],{ad:34,attackSpeed:.28,lifesteal:.1,penetration:6},
    ['過期鮮奶刀','Past-Date Fresh Blade','过期鲜奶刀'],
    ['標示日期為建議。','Date printed as a courtesy.','标示日期为建议。'],
    ['普攻追加敵人當前生命 5% 的物傷，最多 160。','Basics add 5% of current enemy HP as physical damage, capped at 160.','普攻追加敌人当前生命 5% 的物伤，最多 160。']),
  physical('dawn',2050,['drill','mixer','knife'],{ad:43,attackSpeed:.28,crit:.15,percentPen:.29},
    ['金裝全脂破曉炮','Golden Dawn Cannon','金装全脂破晓炮'],
    ['兼任晨間鬧鐘。','Also serves as the morning alarm.','兼任晨间闹钟。'],
    ['（唯一被動）普攻命中時，Q 和 E 的剩餘冷卻各縮短 0.6 秒，暴擊時改為 1 秒。','(Unique passive) Basic hits reduce remaining Q and E cooldowns by 0.6s each, or 1s on a crit.','（唯一被动）普攻命中时，Q 和 E 的剩余冷却各缩短 0.6 秒，暴击时改为 1 秒。']),
  physical('hammer',1660,['cleaver','drill'],{ad:58,attackSpeed:.11,percentPen:.35},
    ['碎乳酪大鐵錘','Curd Crusher','碎乳酪大铁锤'],
    ['細度由地板決定。','Fineness depends on the floor.','细度由地板决定。']),
  physical('sky',1780,['cleaver','loaf','timer'],{ad:46,hp:340,haste:20},
    ['純淨無添加蒼穹','Additive-Free Sky','纯净无添加苍穹'],
    ['水和空氣另計。','Water and air charged separately.','水和空气另计。'],
    ['主動使受到的物傷和魔傷降低 40%，持續 3 秒，冷卻 55 秒。','Active reduces incoming physical and magic damage by 40% for 3s. 55s cooldown.','主动使受到的物伤和魔伤降低 40%，持续 3 秒，冷却 55 秒。'],true),
  physical('preserve',1810,['cleaver','timer','knife'],{ad:61,haste:15},
    ['一秒保鮮名刀','One-Second Preserver','一秒保鲜名刀'],
    ['逾時不受理退貨。','Returns close upon expiry.','逾时不受理退货。'],
    ['致命傷時保留 1 生命並無敵 1 秒，冷卻 95 秒。','Survive lethal damage at 1 HP with 1s invulnerability. 95s cooldown.','致命伤时保留 1 生命并无敌 1 秒，冷却 95 秒。']),
  physical('shadow',1580,['mixer','whisk','pearl'],{attackSpeed:.32,crit:.2,speed:.15},
    ['奶貓偷油爪','Butter Thief’s Claws','奶猫偷油爪'],
    ['腳印止於奶油盒內。','The paw prints end inside the butter dish.','脚印止于奶油盒内。'],
    ['暴擊後攻速提高 25%、移速提高 10%，持續 2 秒。','Crits grant 25% attack speed and 10% move speed for 2s.','暴击后攻速提高 25%、移速提高 10%，持续 2 秒。']),
  physical('punish',1570,['cleaver','straw','whisk'],{ad:45,lifesteal:.08,attackSpeed:.18},
    ['奶氏斷供剪','Milky Ration Shears','奶氏断供剪'],
    ['每人限領零份。','Limit zero per person.','每人限领零份。'],
    ['直接傷害使目標受到的治療降低 40%，持續 2.5 秒，不疊加。','Direct damage reduces healing received by 40% for 2.5s. Does not stack.','直接伤害使目标受到的治疗降低 40%，持续 2.5 秒，不叠加。']),
  physical('sunbow',1690,['mixer','mixer'],{attackSpeed:.38,crit:.22},
    ['牧場曬衣弓','Clothesline Bow','牧场晒衣弓'],
    ['射程取決於床單長度。','Range depends on the length of the sheet.','射程取决于床单长度。'],
    ['主動提高 25% 移速，對非建築目標的普攻射程增加 1.8 米，持續 5 秒，冷卻 55 秒。','Active grants 25% move speed for 5s. During this time, basics gain 1.8 m range except against structures. 55s cooldown.','主动提高 25% 移速，对非建筑目标的普攻射程增加 1.8 米，持续 5 秒，冷却 55 秒。'],true),
  physical('frostspear',1760,['cleaver','whisk','loaf'],{ad:37,attackSpeed:.17,hp:330},
    ['凍奶長矛','Frozen Milk Pike','冻奶长矛'],
    ['解凍後請改用湯匙。','Switch to a spoon after thawing.','解冻后请改用汤匙。'],
    ['普攻減速 18% 持續 1.2 秒。目標已減速時，追加 25% 物攻的物傷。','Basics slow by 18% for 1.2s. Already slowed foes take an extra 25% AD physical damage.','普攻减速 18% 持续 1.2 秒。目标已减速时，追加 25% 物攻的物伤。']),
  physical('bloodrage',1820,['cleaver','loaf','bun'],{ad:48,hp:455},
    ['奶蛙鼓氣囊','Milky Frog’s Puff Sac','奶蛙鼓气囊'],
    ['合照時算三位。','Counts as three in family photos.','合照时算三位。'],
    ['主動消耗當前生命 25%，獲得最大生命 35% 的護盾及 45 物攻，持續 4 秒，冷卻 55 秒。','Active spends 25% current HP for a 35% max HP shield and 45 AD for 4s. 55s cooldown.','主动消耗当前生命 25%，获得最大生命 35% 的护盾及 45 物攻，持续 4 秒，冷却 55 秒。'],true),
  physical('wardblade',1740,['cleaver','loaf','knife'],{ad:52,hp:325},
    ['熟成硬酪劍','Aged Cheddar Sword','熟成硬酪剑'],
    ['等它變硬等了三代。','Took three generations to harden.','等它变硬等了三代。'],
    ['獲得相當於物攻 35% 的魔防，最多 70。','Gain magic resist equal to 35% AD, capped at 70.','获得相当于物攻 35% 的魔防，最多 70。']),

  magic('tome',1960,['notes','notes','bun'],{ap:145,hp:290},
    ['《奶蛙學》精裝大書','Milk Frog Studies, Hardcover','《奶蛙学》精装大书'],
    ['序言共四冊。','The foreword spans four volumes.','序言共四册。']),
  magic('cap',1830,['notes','notes'],{ap:96},
    ['畸變博學蛙帽','Mutant Scholar’s Cap','畸变博学蛙帽'],
    ['帽圍隨學歷增加。','Size increases with academic rank.','帽围随学历增加。'],
    ['總法強再提高 23%。','Increases total AP by 23%.','总法强再提高 23%。']),
  magic('boba',1610,['kettle','page','bun'],{ap:54,mp:110,hp:150,haste:15,spellVamp:.15},
    ['猛吸珍奶吸血書','Boba Siphon Manual','猛吸珍奶吸血书'],
    ['翻頁請先鬆口。','Release suction to turn the page.','翻页请先松口。']),
  magic('cauldron',1980,['notes','kettle','loaf'],{ap:75,hp:310,mp:110,haste:12,spellVamp:.17},
    ['豆奶沸騰吸魂鍋','Boiling Soul Cauldron','豆奶沸腾吸魂锅'],
    ['豆奶等全家轉身才溢出來。','The soy milk waits for everyone to turn away before boiling over.','豆奶等全家转身才溢出来。'],
    ['技能對敵方英雄本體造成傷害時，額外回復 25 + 10% 法強的生命。所有目標共用 3 秒冷卻。','Ability damage to real enemy heroes heals you for an extra 25 + 10% AP. All targets share a 3s cooldown.','技能对敌方英雄本体造成伤害时，额外回复 25 + 10% 法强的生命。所有目标共用 3 秒冷却。']),
  magic('nectar',1920,['notes','kettle','bun'],{ap:73,mp:120,hp:140,haste:12,magicPen:12,spellVamp:.14},
    ['濃醇吸靈鮮奶杖','Rich Nectar Rod','浓醇吸灵鲜奶杖'],
    ['最後一滴奶有三位繼承人。','The last drop of milk has three heirs.','最后一滴奶有三位继承人。'],
    ['技能每次傷害敵方英雄本體，技能吸血提高 2 個百分點，持續 4 秒，最多 4 層。','Each damaging ability hit on a real enemy hero adds 2 percentage points of spell vamp for 4s, up to 4 stacks.','技能每次伤害敌方英雄本体，技能吸血提高 2 个百分点，持续 4 秒，最多 4 层。']),
  magic('stasis',1770,['kettle','notes'],{ap:85,mp:100,haste:22},
    ['奶蛋凝固小金身','Gilded Egg Timer','奶蛋凝固小金身'],
    ['熟度暫停計算。','Cooking time suspended.','熟度暂停计算。'],
    ['主動凝固 1.5 秒，無敵且無法行動，冷卻 65 秒。','Active grants 1.5s of invulnerable stasis. Cannot act during stasis. 65s cooldown.','主动凝固 1.5 秒，无敌且无法行动，冷却 65 秒。'],true),
  magic('echo',1700,['notes','kettle'],{ap:92,mp:120,haste:15,speed:.15},
    ['魔性大笑迴響杖','Cackling Echo Staff','魔性大笑回响杖'],
    ['現場只有一位觀眾。','Attendance stands at one.','现场只有一位观众。'],
    ['技能命中引爆 2.8 米範圍，造成 62 + 28% 法強的魔傷，冷卻 5 秒。','Ability hits explode in a 2.8 m radius for 62 + 28% AP magic damage. 5s cooldown.','技能命中引爆 2.8 米范围，造成 62 + 28% 法强的魔伤，冷却 5 秒。']),
  magic('mask',1640,['notes','loaf','timer'],{ap:68,hp:320,haste:18},
    ['乳糖不耐受面具','Lactose Intolerance Mask','乳糖不耐受面具'],
    ['不具過濾功能。','No filtration provided.','不具过滤功能。'],
    ['技能命中追加目標最大生命 6% 的魔傷，最多 220，每名敵人冷卻 4 秒。','Ability hits add 6% of the target’s max HP as magic damage, capped at 220. 4s per foe.','技能命中追加目标最大生命 6% 的魔伤，最多 220，每名敌人冷却 4 秒。']),
  magic('void',1680,['notes','page','bun'],{ap:88,hp:195,percentMagicPen:.36},
    ['脫脂虛無法杖','Skimmed Void Staff','脱脂虚无法杖'],
    ['已去除所有內容物。','All contents removed.','已去除所有内容物。']),
  magic('ice',1600,['notes','loaf'],{ap:72,hp:365},
    ['零度奶昔冰杖','Zero-Degree Shake','零度奶昔冰杖'],
    ['吸管仍在解凍。','The straw is still thawing.','吸管仍在解冻。'],
    ['技能命中減速 22%，持續 1.2 秒。','Ability hits slow by 22% for 1.2s.','技能命中减速 22%，持续 1.2 秒。']),
  magic('venom',1560,['notes','page','timer'],{ap:82,haste:22,speed:.15},
    ['毒蛙警戒斑','Warning Spots','毒蛙警戒斑'],
    ['奶蛙堅稱只是雀斑。','Milky Frog insists they’re freckles.','奶蛙坚称只是雀斑。'],
    ['技能傷害使目標受到的治療降低 40%，持續 2.5 秒，不疊加。','Ability damage reduces healing received by 40% for 2.5s. Does not stack.','技能伤害使目标受到的治疗降低 40%，持续 2.5 秒，不叠加。']),
  magic('goldblade',1660,['notes','whisk','whisk'],{ap:68,attackSpeed:.3,speed:.15},
    ['黃金奶油刨','Golden Butter Plane','黄金奶油刨'],
    ['刨到桌面就停。','Stop when you reach the table.','刨到桌面就停。'],
    ['普攻追加 20 + 25% 法強的魔傷。','Basics add 20 + 25% AP magic damage.','普攻追加 20 + 25% 法强的魔伤。']),
  magic('lich',1770,['kettle','notes','bun'],{ap:78,hp:180,mp:140,haste:12,speed:.15},
    ['奶氏點名簿','Milky Family Roll Call','奶氏点名簿'],
    ['曾祖父又答到了。','Great-Grandpa answered again.','曾祖父又答到了。'],
    ['施技後 4 秒內下次普攻追加 45 + 50% 法強的魔傷，冷卻 2 秒。','Next basic within 4s of casting adds 45 + 50% AP magic damage. 2s cooldown.','施技后 4 秒内下次普攻追加 45 + 50% 法强的魔伤，冷却 2 秒。']),
  magic('fiery',1760,['notes','kettle'],{ap:91,mp:180,haste:12,speed:.15},
    ['焦奶逃生鈴','Scorched Milk Bell','焦奶逃生铃'],
    ['先救鍋。','Save the pan first.','先救锅。'],
    ['生命跌破 30% 時自動淨化，獲得 230 + 65% 法強的護盾及 25% 移速，持續 3 秒，冷卻 75 秒。','Falling below 30% HP cleanses you and grants a 230 + 65% AP shield and 25% move speed for 3s. 75s cooldown.','生命跌破 30% 时自动净化，获得 230 + 65% 法强的护盾及 25% 移速，持续 3 秒，冷却 75 秒。']),
  magic('twilight',1680,['notes','loaf','timer'],{ap:73,hp:315,haste:18},
    ['夜班驗奶燈','Night Shift Milk Lamp','夜班验奶灯'],
    ['連昨天摻的水都照得出來。','Even yesterday’s added water shows up.','连昨天掺的水都照得出来。'],
    ['對敵方英雄本體造成直接傷害時獲得 4 點法穿，持續 4 秒，最多 8 層。','Direct damage to real enemy heroes grants 4 flat magic pen for 4s, stacking up to 8 times.','对敌方英雄本体造成直接伤害时获得 4 点法穿，持续 4 秒，最多 8 层。']),
  magic('chalice',1620,['notes','timer','bun'],{ap:62,haste:35,hp:260},
    ['奶蛙添飯碗','Milky Frog’s Rice Bowl','奶蛙添饭碗'],
    ['碗底是暫時的。','The bottom is temporary.','碗底是暂时的。'],
    ['（唯一被動）套用技能急速後，Q 和 E 的冷卻各縮短 0.5 秒。每秒回復最大法力 3%，法力全滿時改為回復最大生命 1.5%。','(Unique passive) After Skill Haste, reduce Q and E cooldowns by 0.5s each. Restore 3% max MP per second, or 1.5% max HP per second at full MP.','（唯一被动）应用技能急速后，Q 和 E 的冷却各缩短 0.5 秒。每秒回复最大法力 3%，法力全满时改为回复最大生命 1.5%。']),
  magic('prophecy',1790,['kettle','loaf','page'],{ap:67,hp:350,mp:170,haste:12},
    ['預言乳酪輪','Oracle Cheese Wheel','预言乳酪轮'],
    ['明天有洞。','Holes forecast for tomorrow.','明天有洞。'],
    ['物防和魔防各提高法強的 14%，各最多 65。','Gain armor and magic resist equal to 14% AP each, capped at 65 each.','物防和魔防各提高法强的 14%，各最多 65。']),

  defense('oven',1580,['pot','loaf'],{hp:520,armor:41},
    ['滾燙熱奶烤爐','Scalding Milk Oven','滚烫热奶烤炉'],
    ['把手同步加熱。','Handle heats at the same rate.','把手同步加热。'],
    ['每秒灼燒 2.7 米範圍內的敵人，造成 18 + 自身最大生命 1% 的魔傷。對小兵和野怪傷害提高 50%。','Burn foes in a 2.7 m radius for 18 + 1% of your max HP as magic damage each second. Deal 50% more to minions and monsters.','每秒灼烧 2.7 米范围内的敌人，造成 18 + 自身最大生命 1% 的魔伤。对小兵和野怪伤害提高 50%。']),
  defense('leechplate',1940,['pot','cosy','straw'],{hp:425,armor:31,mr:25,lifesteal:.08,spellVamp:.08},
    ['回血反吸重奶甲','Siphon-Steel Plate','回血反吸重奶甲'],
    ['圍兜是爺爺親手焊的。','Grandpa welded the bib himself.','围兜是爷爷亲手焊的。'],
    ['每秒對 3.2 米內最近的至多 3 名敵方英雄本體各造成 18 + 自身最大生命 1% 的魔傷，回復傷害量 50% 的生命。','Each second, deal 18 + 1% of your max HP as magic damage to up to 3 real enemy heroes within 3.2 m, nearest first. Heal for 50% of damage dealt.','每秒对 3.2 米内最近的至多 3 名敌方英雄本体各造成 18 + 自身最大生命 1% 的魔伤，回复伤害量 50% 的生命。']),
  defense('heart',1660,['pot','lid','timer'],{hp:175,armor:66,haste:30,mp:210},
    ['冰鎮全脂冰心','Chilled Whole Heart','冰镇全脂冰心'],
    ['請置於冷藏室正中央。','Store in the exact centre of the fridge.','请置于冷藏室正中央。'],
    ['受到直接傷害時，讓 3.5 米內敵人減速 30% 持續 2 秒，冷卻 6 秒。','Taking direct damage slows foes within 3.5 m by 30% for 2s. 6s cooldown.','受到直接伤害时，让 3.5 米内敌人减速 30% 持续 2 秒，冷却 6 秒。']),
  defense('foam',1690,['pot','cosy','knife'],{hp:380,armor:33,mr:30,ad:19},
    ['搖勻起泡暴烈甲','Shake-Well Armour','摇匀起泡暴烈甲'],
    ['開封方向請朝外。','Point away before opening.','开封方向请朝外。'],
    ['受到直接傷害後，移速及造成的物傷和魔傷提高 9%，持續 2 秒。','Taking direct damage boosts move speed and non-true damage dealt by 9% for 2s.','受到直接伤害后，移速及造成的物伤和魔伤提高 9%，持续 2 秒。']),
  defense('mirror',1580,['pot','lid','knife'],{hp:240,armor:72,ad:19},
    ['防偷喝反傷奶甲','Sip Alarm Plate','防偷喝反伤奶甲'],
    ['吸一口即視為同意。','One sip constitutes consent.','吸一口即视为同意。'],
    ['受直接物傷時，將減傷後傷害的 24% 以魔傷反彈給非建築攻擊者，含護盾吸收量。','Reflect 24% of direct physical damage after mitigation, including damage absorbed by shields, as magic damage to non-structure attackers.','受直接物伤时，将减伤后伤害的 24% 以魔伤反弹给非建筑攻击者，含护盾吸收量。']),
  defense('double',1650,['cosy','mitt','bun'],{hp:380,mr:65},
    ['雙層奶蓋防魔盾','Double Foam Ward','双层奶盖防魔盾'],
    ['上層負責保護下層。','Top layer protects the bottom layer.','上层负责保护下层。'],
    ['受到直接魔傷後獲得最大生命 10% 的護盾，持續 4 秒，冷卻 14 秒。','After taking direct magic damage, gain a 10% max HP shield for 4s. 14s cooldown.','受到直接魔伤后获得最大生命 10% 的护盾，持续 4 秒，冷却 14 秒。']),
  defense('spill',1700,['pot','pot','bun'],{hp:560,armor:58},
    ['灑奶不祥重甲','Spilled Milk Plate','洒奶不祥重甲'],
    ['地面濕滑告示正在印刷。','Wet floor sign in production.','地面湿滑告示正在印刷。'],
    ['受普攻直接命中時，使非建築攻擊者減速 20%，造成的物傷和魔傷降低 10%，持續 1.5 秒。','Direct basic hits slow non-structure attackers by 20% and reduce their physical and magic damage by 10% for 1.5s.','受普攻直接命中时，使非建筑攻击者减速 20%，造成的物伤和魔伤降低 10%，持续 1.5 秒。']),
  defense('ferment',1640,['loaf','loaf'],{hp:810},
    ['躺平發酵霸者甲','Horizontal Fermenter','躺平发酵霸者甲'],
    ['靜置即為工作。','Resting counts as work.','静置即为工作。'],
    ['連續 6 秒未受傷後，每秒回復最大生命 3%。','After 6s without taking damage, restore 3% max HP each second.','连续 6 秒未受伤后，每秒回复最大生命 3%。']),
  defense('shell',1900,['pot','cosy','bun'],{hp:455,armor:32,mr:32},
    ['奶蛋再生復活殼','Regenerative Eggshell','奶蛋再生复活壳'],
    ['保固含兩次孵化。','Warranty covers two hatchings.','保固含两次孵化。'],
    ['致命傷時回復至 35% 生命，無敵 1.5 秒，冷卻 80 秒。每局 2 次後變空蛋殼。','On lethal damage, return at 35% HP with 1.5s invulnerability. 80s cooldown. Becomes an Empty Shell after 2 uses per match.','致命伤时回复至 35% 生命，无敌 1.5 秒，冷却 80 秒。每局 2 次后变空蛋壳。']),
  defense('phoenix',1620,['cosy','loaf'],{hp:545,mr:46},
    ['奶蛋孵化毯','Hatchling Quilt','奶蛋孵化毯'],
    ['洗完又多了一顆蛋。','One more egg after every wash.','洗完又多了一颗蛋。'],
    ['受到的治療提高 10%，隨已損失生命增加，最高提高 25%。','Receive 10% more healing, rising to 25% with missing HP.','受到的治疗提高 10%，随已损失生命增加，最高提高 25%。']),
  defense('longnight',1700,['cosy','loaf','mitt'],{hp:510,mr:58},
    ['奶蛙冬眠袋','Frog’s Hibernation Sack','奶蛙冬眠袋'],
    ['叫醒服務將於春季恢復。','Wake-up calls resume in spring.','叫醒服务将于春季恢复。'],
    ['任意 3 秒內損失超過最大生命 25%，接下來 3 秒共回復最大生命 12%，冷卻 7 秒。','Lose over 25% max HP in any 3s to recover 12% max HP over the next 3s. 7s cooldown.','任意 3 秒内损失超过最大生命 25%，接下来 3 秒共回复最大生命 12%，冷却 7 秒。']),
  defense('frostgrip',1680,['pot','timer','cleaver'],{hp:280,armor:37,haste:20,ad:30},
    ['冰庫門把','Freezer Handle','冰库门把'],
    ['附上任庫管的手套。','Previous keeper’s glove included.','附上任库管的手套。'],
    ['施技後 4 秒內下次普攻對 2.8 米範圍追加 60 + 30% 物攻的物傷，減速 25% 持續 1.5 秒，冷卻 2 秒。','Next basic within 4s of casting adds 60 + 30% AD physical damage in a 2.8 m radius and slows by 25% for 1.5s. 2s cooldown.','施技后 4 秒内下次普攻对 2.8 米范围追加 60 + 30% 物攻的物伤，减速 25% 持续 1.5 秒，冷却 2 秒。']),
  defense('dawnlight',1660,['pot','loaf','timer'],{hp:470,armor:36,haste:20},
    ['雙人送奶披風','Milk Route Cape','双人送奶披风'],
    ['兩個領口，一個方向。','Two neck holes. One direction.','两个领口，一个方向。'],
    ['直接命中敵方英雄本體時，自身和 8 米內生命比例最低的友方英雄本體各獲 100 + 自身最大生命 6% 的護盾，持續 3 秒，冷卻 10 秒。','Direct hits on enemy heroes shield you and the allied hero with the lowest HP percentage within 8 m for 100 + 6% of your max HP for 3s. Excludes clones. 10s cooldown.','直接命中敌方英雄本体时，自身和 8 米内生命比例最低的友方英雄本体各获 100 + 自身最大生命 6% 的护盾，持续 3 秒，冷却 10 秒。']),
  defense('empty',1900,[],{},
    ['空蛋殼','Empty Shell','空蛋壳'],
    ['住戶已遷出。','Tenant has moved out.','住户已迁出。'],
    ['無屬性，只可出售。建議換購一秒保鮮名刀。','No stats. Sell only. Recommended replacement is One-Second Preserver.','无属性，只可出售。建议换购一秒保鲜名刀。']),

  wild('scoop',280,[],{ad:9},
    ['小奶勺','Milk Scoop','小奶勺'],
    ['平勺，勿堆高。','One level scoop.','平勺，勿堆高。']),
  wild('juicer',1520,['scoop','drill','timer'],{ad:44,attackSpeed:.17,penetration:13,haste:18},
    ['紅藍爸爸搾汁機','Red & Blue Juicer','红蓝爸爸榨汁机'],
    ['分色處理以免變紫。','Process separately to avoid purple.','分色处理以免变紫。']),
  wild('vampblade',1680,['scoop','cleaver','straw'],{ad:39,attackSpeed:.12,haste:12,lifesteal:.14},
    ['野區狂飲奶刃','Wild-Sip Cleaver','野区狂饮奶刃'],
    ['爸進林子找牛。牛先回來了。','Dad went into the woods to find the cow. The cow got home first.','爸进林子找牛。牛先回来了。'],
    ['擊殺敵方英雄或助攻時，回復最大生命的 7%，共用 3 秒冷卻。','Hero kills and assists restore 7% of max HP. Shared 3s cooldown.','击杀敌方英雄或助攻时，回复最大生命的 7%，共用 3 秒冷却。']),
  wild('churn',1540,['scoop','pot','mitt'],{ad:15,hp:385,armor:29,mr:26},
    ['滾筒攪拌肉刀','Drum Churn Cleaver','滚筒搅拌肉刀'],
    ['請勿在運轉時清點隊友。','Count teammates only after the drum stops.','请勿在运转时清点队友。']),
  wild('runeblade',1540,['scoop','notes','timer'],{ap:70,haste:20,speed:.15},
    ['奶蛙刻字勺','Inscribed Milk Scoop','奶蛙刻字勺'],
    ['「公用」下方刻著奶蛙的名字。','Engraved “Shared” just above Milky Frog’s name.','“公用”下方刻着奶蛙的名字。'],
    ['施技後 4 秒內下次普攻對 2.5 米範圍追加 35 + 35% 法強的魔傷，冷卻 2 秒。','Next basic within 4s of casting adds 35 + 35% AP magic damage in a 2.5 m radius. 2s cooldown.','施技后 4 秒内下次普攻对 2.5 米范围追加 35 + 35% 法强的魔伤，冷却 2 秒。']),
  wild('blazing',1520,['scoop','loaf','bun'],{hp:630,speed:.2},
    ['牧場烙鐵','Dairy Brand','牧场烙铁'],
    ['野怪也有姓氏了。','The wildlife now has a family name.','野怪也有姓氏了。'],
    ['直接命中後灼燒 3 秒，每秒對英雄和分身造成自身最大生命 1% 的真傷，對小兵和野怪為 1.5%。再次命中刷新，不疊加。','Direct hits burn for 3s. Each second, deal 1% of your max HP as true damage to heroes and clones, or 1.5% to minions and monsters. Refreshes without stacking.','直接命中后灼烧 3 秒，每秒对英雄和分身造成自身最大生命 1% 的真伤，对小兵和野怪为 1.5%。再次命中刷新，不叠加。']),

  roam('bottle',260,[],{hp:100},
    ['乖寶寶不搶經濟奶瓶','Good Baby’s Sharing Bottle','乖宝宝不抢经济奶瓶'],
    ['有刻度，方便查帳。','Graduated for easy auditing.','有刻度，方便查账。']),
  roam('horn',1440,['bottle','pot','timer'],{hp:390,armor:31,haste:20},
    ['全隊衝鋒奶昔喇叭','Shake Charge Horn','全队冲锋奶昔喇叭'],
    ['全隊已讀。','Seen by the entire team.','全队已读。'],
    ['主動使自身和 8 米內友方英雄移速提高 35%，持續 3 秒，冷卻 35 秒。','Active grants 35% move speed for 3s to you and allied heroes within 8 m. 35s cooldown.','主动使自身和 8 米内友方英雄移速提高 35%，持续 3 秒，冷却 35 秒。'],true),
  roam('bucket',1490,['bottle','cosy','timer'],{hp:405,mr:32,haste:20},
    ['全家桶救命奶盾','Family Bucket Shield','全家桶救命奶盾'],
    ['按戶發放，桶須歸還。','One per household. Return bucket.','按户发放，桶须归还。'],
    ['主動為自身和 8 米內友方英雄提供 150 + 自身最大生命 6% 的護盾，持續 3 秒，冷卻 45 秒。','Active shields you and allied heroes within 8 m for 150 + 6% of your max HP for 3s. 45s cooldown.','主动为自身和 8 米内友方英雄提供 150 + 自身最大生命 6% 的护盾，持续 3 秒，冷却 45 秒。'],true),
  roam('polar',1440,['bottle','loaf','whisk'],{hp:430,speed:.2},
    ['奶氏節拍器','Milky Metronome','奶氏节拍器'],
    ['全家同步抖腿。','The whole family taps in unison.','全家同步抖腿。'],
    ['光環使自身和 8 米內友方英雄攻速提高 15%、技能急速提高 15 點。同名光環不疊加。','Aura grants 15% attack speed and 15 Skill Haste to you and allied heroes within 8 m. Identical auras do not stack.','光环使自身和 8 米内友方英雄攻速提高 15%、技能急速提高 15 点。同名光环不叠加。']),
  roam('banner',1470,['bottle','loaf','bun'],{hp:550,speed:.2},
    ['奶氏家族旗','Milky Family Banner','奶氏家族旗'],
    ['無風時由奶蛙負責。','Milky Frog supplies the wind on calm days.','无风时由奶蛙负责。'],
    ['光環使自身和 8 米內友方英雄物防、魔防各提高 18。同名光環不疊加。','Aura grants +18 to both armor and magic resist for you and allied heroes within 8 m. Identical auras do not stack.','光环使自身和 8 米内友方英雄物防、魔防各提高 18。同名光环不叠加。']),
  roam('spring',1450,['bottle','loaf','timer'],{hp:510,haste:25},
    ['牧場湧泉','Pasture Spring','牧场涌泉'],
    ['牛堅稱這是水。','The cows insist it’s water.','牛坚称这是水。'],
    ['主動為自身和 8 米內缺血或缺法力且生命比例最低的友方英雄本體，各回復最大生命和法力的 15%。冷卻 45 秒，全滿時不進入冷卻。','Active restores 15% of max HP and MP to you and the lowest HP% allied hero missing HP or MP within 8 m (no clones). 45s cooldown unless all are full.','主动为自身和 8 米内缺血或缺法力且生命比例最低的友方英雄本体，各回复最大生命和法力的 15%。冷却 45 秒，全满时不进入冷却。'],true),
  roam('mirror_eye',1490,['bottle','notes','timer'],{hp:275,ap:50,haste:20},
    ['奶貓巡夜鏡','Milky Cat’s Night Lens','奶猫巡夜镜'],
    ['半夜開冰箱的都在這裡。','A record of every midnight fridge raid.','半夜开冰箱的都在这里。'],
    ['主動使 10 米內敵人顯形 4 秒、減速 30% 持續 2 秒，並造成 110 + 40% 法強的魔傷，冷卻 45 秒。','Active reveals enemies within 10 m for 4s, slows them by 30% for 2s and deals 110 + 40% AP magic damage. 45s cooldown.','主动使 10 米内敌人显形 4 秒、减速 30% 持续 2 秒，并造成 110 + 40% 法强的魔伤，冷却 45 秒。'],true),
]

// No prototype keys in the shop. Item ids also come from untrusted network actions.
export const items: Record<string, Item> = Object.create(null)
for (const item of itemList) items[item.id] = item
