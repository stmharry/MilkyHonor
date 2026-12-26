import type { Stats, Words } from '../types.ts'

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
  tenacity: ['韌性','Tenacity','韧性'], haste: ['冷卻縮減','Cooldown reduction','冷却缩减'],
  lifesteal: ['物理吸血','Lifesteal','物理吸血'], spellVamp: ['法術吸血','Spell vamp','法术吸血'],
  penetration: ['物穿','Armor pen','物穿'], magicPen: ['法穿','Magic pen','法穿'],
  percentPen: ['物穿','Armor pen','物穿'], percentMagicPen: ['法穿','Magic pen','法穿'],
}
const percent = new Set(['attackSpeed','crit','critDamage','tenacity','haste','lifesteal','spellVamp','percentPen','percentMagicPen'])

function category(group: Group) {
  return (id: string, price: number, parts: string[], bonus: Bonus, name: Words, flavor: Words,
          effect?: Words, active = false): Item => {
    function describe(lang: number) {
      const lines = (Object.keys(bonus) as (keyof Bonus)[]).map(key => {
        const n = bonus[key]!
        return labels[key][lang] + ' +' + (percent.has(key) ? Math.round(n * 100) + '%' : n)
      })
      if (effect) lines.push(effect[lang])
      return lines.join(' · ')
    }
    return { id, price, parts, bonus, name, group, flavor, active, color: colors[group],
      desc: [describe(0),describe(1),describe(2)] }
  }
}

const part = category('parts')
const boot = category('boots')
const physical = category('physical')
const magic = category('magic')
const defense = category('defense')
const wild = category('jungle')
const roam = category('support')

const hunting: Words = ['提高狩獵野怪收益。','Improves jungle rewards.','提高狩猎野怪收益。']
const sharing: Words = ['遊走分潤，保留隊友經濟。','Gain roam income while protecting ally income.','游走分润，保留队友经济。']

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
  part('timer',250,[],{haste:.04},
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
  part('kettle',640,['page','timer'],{ap:23,haste:.05,mp:90},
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
  boot('slippers',650,['flippers','timer'],{speed:.62,haste:.11},
    ['西格瑪慢步冷靜靴','Sigma’s Leisure Shoes','西格玛慢步冷静靴'],
    ['提前五分鐘慢到。','Strolls in five minutes early.','提前五分钟慢到。']),
  boot('yogurt',680,['flippers','page'],{speed:.62,ap:20,magicPen:14},
    ['過期酸奶法穿鞋','Expired Yogurt Shoes','过期酸奶法穿鞋'],
    ['氣味先行抵達。','The smell arrives first.','气味先行抵达。']),

  physical('axe',1640,['cleaver','timer','bun'],{ad:47,hp:210,haste:.09,penetration:19},
    ['黑切奶酪斧','Black Cheese Axe','黑切奶酪斧'],
    ['黑色部分不在配方裡。','The black part is absent from the recipe.','黑色部分不在配方里。']),
  physical('volt',1560,['mixer','drill'],{ad:25,attackSpeed:.35,crit:.14},
    ['十萬伏特電奶刀','100,000-Volt Milk Knife','十万伏特电奶刀'],
    ['請先拔掉牛。','Unplug the cow first.','请先拔掉牛。'],
    ['普攻每 3 下電擊目標和附近至多 2 敵，造成 55 + 25% 物攻的魔傷。','Every third basic shocks the target and up to 2 nearby foes for 55 + 25% AD magic damage.','普攻每 3 下电击目标和附近至多 2 敌，造成 55 + 25% 物攻的魔伤。']),
  physical('edge',1780,['cleaver','pearl','pearl'],{ad:56,crit:.23,critDamage:.33},
    ['無盡全脂暴擊刃','Endless Full-Fat Edge','无尽全脂暴击刃'],
    ['熱量欄位不夠長。','The calorie field ran out of room.','热量栏位不够长。']),
  physical('chin',1720,['cleaver','mixer','bun'],{ad:42,crit:.16,attackSpeed:.14,hp:180},
    ['西格瑪托腮之力','Sigma’s Chin Rest','西格玛托腮之力'],
    ['由一根手指全額支撐。','Fully supported by one finger.','由一根手指全额支撑。'],
    ['施技後 4 秒內下次普攻追加 65% 物攻的物傷，冷卻 2 秒。','Next basic within 4s of casting adds 65% AD physical damage. 2s cooldown.','施技后 4 秒内下次普攻追加 65% 物攻的物伤，冷却 2 秒。']),
  physical('glaive',1990,['cleaver','cleaver','knife'],{ad:84},
    ['殘血斷奶大關刀','Weaning Glaive','残血断奶大关刀'],
    ['本餐為最後供應。','This concludes meal service.','本餐为最后供应。'],
    ['擊中後敵人生命低於 40% 時，追加本次實傷量的 18% 真傷。','If a hit leaves the foe below 40% HP, deal 18% of damage dealt again as true damage.','击中后敌人生命低于 40% 时，追加本次实伤量的 18% 真伤。']),
  physical('refill',1610,['cleaver','straw','straw'],{ad:54,lifesteal:.21},
    ['無限續杯吸奶管','Bottomless Straw','无限续杯吸奶管'],
    ['限用原杯。','Original cup required.','限用原杯。']),
  physical('sour',1670,['drill','straw','whisk'],{ad:34,attackSpeed:.28,lifesteal:.1},
    ['過期鮮奶刀','Past-Date Fresh Blade','过期鲜奶刀'],
    ['標示日期為建議。','Date printed as a courtesy.','标示日期为建议。'],
    ['普攻追加敵人當前生命 5% 的物傷，最多 160。','Basics add 5% of current enemy HP as physical damage, capped at 160.','普攻追加敌人当前生命 5% 的物伤，最多 160。']),
  physical('dawn',2050,['drill','mixer','knife'],{ad:43,attackSpeed:.28,crit:.15,percentPen:.29},
    ['金裝全脂破曉炮','Golden Dawn Cannon','金装全脂破晓炮'],
    ['兼任晨間鬧鐘。','Also serves as the morning alarm.','兼任晨间闹钟。']),
  physical('hammer',1660,['cleaver','drill'],{ad:58,attackSpeed:.11,percentPen:.35},
    ['碎乳酪大鐵錘','Curd Crusher','碎乳酪大铁锤'],
    ['細度由地板決定。','Fineness depends on the floor.','细度由地板决定。']),
  physical('sky',1780,['cleaver','loaf','timer'],{ad:46,hp:340,haste:.08},
    ['純淨無添加蒼穹','Additive-Free Sky','纯净无添加苍穹'],
    ['水和空氣另計。','Water and air charged separately.','水和空气另计。'],
    ['主動減傷 40%，持續 3 秒，冷卻 55 秒。','Active reduces incoming damage by 40% for 3s. 55s cooldown.','主动减伤 40%，持续 3 秒，冷却 55 秒。'],true),
  physical('preserve',1810,['cleaver','timer','knife'],{ad:61,haste:.06},
    ['一秒保鮮名刀','One-Second Preserver','一秒保鲜名刀'],
    ['逾時不受理退貨。','Returns close upon expiry.','逾时不受理退货。'],
    ['致命傷時保留 1 生命並無敵 1 秒，冷卻 95 秒。','Survive lethal damage at 1 HP with 1s invulnerability. 95s cooldown.','致命伤时保留 1 生命并无敌 1 秒，冷却 95 秒。']),

  magic('tome',1960,['notes','notes','bun'],{ap:145,hp:290},
    ['《奶蛙學》精裝大書','Milk Frog Studies, Hardcover','《奶蛙学》精装大书'],
    ['序言共四冊。','The foreword spans four volumes.','序言共四册。']),
  magic('cap',1830,['notes','notes'],{ap:92},
    ['畸變博學蛙帽','Mutant Scholar’s Cap','畸变博学蛙帽'],
    ['帽圍隨學歷增加。','Size increases with academic rank.','帽围随学历增加。'],
    ['總法強再提高 23%。','Increases total AP by 23%.','总法强再提高 23%。']),
  magic('boba',1670,['kettle','page','bun'],{ap:69,mp:110,hp:200,haste:.08,spellVamp:.18},
    ['猛吸珍奶吸血書','Boba Siphon Manual','猛吸珍奶吸血书'],
    ['翻頁請先鬆口。','Release suction to turn the page.','翻页请先松口。']),
  magic('stasis',1770,['kettle','notes'],{ap:85,mp:100,haste:.09},
    ['奶蛋凝固小金身','Gilded Egg Timer','奶蛋凝固小金身'],
    ['熟度暫停計算。','Cooking time suspended.','熟度暂停计算。'],
    ['主動凝固 1.5 秒，無敵且無法行動，冷卻 65 秒。','Active grants 1.5s of invulnerable stasis. Cannot act during stasis. 65s cooldown.','主动凝固 1.5 秒，无敌且无法行动，冷却 65 秒。'],true),
  magic('echo',1700,['notes','kettle'],{ap:92,mp:120,haste:.06,speed:.15},
    ['魔性大笑迴響杖','Cackling Echo Staff','魔性大笑回响杖'],
    ['現場只有一位觀眾。','Attendance stands at one.','现场只有一位观众。'],
    ['技能命中引爆 2.8 米範圍，造成 62 + 28% 法強的魔傷，冷卻 5 秒。','Ability hits explode in a 2.8 m radius for 62 + 28% AP magic damage. 5s cooldown.','技能命中引爆 2.8 米范围，造成 62 + 28% 法强的魔伤，冷却 5 秒。']),
  magic('mask',1640,['notes','loaf','timer'],{ap:68,hp:320,haste:.07},
    ['乳糖不耐受面具','Lactose Intolerance Mask','乳糖不耐受面具'],
    ['不具過濾功能。','No filtration provided.','不具过滤功能。'],
    ['技能命中追加目標最大生命 6% 的魔傷，最多 220，每名敵人冷卻 4 秒。','Ability hits add 6% of max HP as magic damage, capped at 220. 4s per foe.','技能命中追加目标最大生命 6% 的魔伤，最多 220，每名敌人冷却 4 秒。']),
  magic('void',1680,['notes','page','bun'],{ap:88,hp:195,percentMagicPen:.36},
    ['脫脂虛無法杖','Skimmed Void Staff','脱脂虚无法杖'],
    ['已去除所有內容物。','All contents removed.','已去除所有内容物。']),
  magic('ice',1600,['notes','loaf'],{ap:72,hp:365},
    ['零度奶昔冰杖','Zero-Degree Shake','零度奶昔冰杖'],
    ['吸管仍在解凍。','The straw is still thawing.','吸管仍在解冻。'],
    ['技能命中減速 22%，持續 1.2 秒。','Ability hits slow by 22% for 1.2s.','技能命中减速 22%，持续 1.2 秒。']),

  defense('oven',1580,['pot','loaf'],{hp:520,armor:41},
    ['滾燙熱奶烤爐','Scalding Milk Oven','滚烫热奶烤炉'],
    ['把手同步加熱。','Handle heats at the same rate.','把手同步加热。'],
    ['每秒灼燒 2.7 米內敵人，造成 18 + 自身最大生命 1% 的魔傷。','Burn foes within 2.7 m every second for 18 + 1% of your max HP as magic damage.','每秒灼烧 2.7 米内敌人，造成 18 + 自身最大生命 1% 的魔伤。']),
  defense('heart',1660,['pot','lid','timer'],{hp:175,armor:66,haste:.13,mp:210},
    ['冰鎮全脂冰心','Chilled Whole Heart','冰镇全脂冰心'],
    ['請置於冷藏室正中央。','Store in the exact centre of the fridge.','请置于冷藏室正中央。'],
    ['受擊時讓 3.5 米內敵人減速 30% 持續 2 秒，冷卻 6 秒。','When hit, slow foes within 3.5 m by 30% for 2s. 6s cooldown.','受击时让 3.5 米内敌人减速 30% 持续 2 秒，冷却 6 秒。']),
  defense('foam',1690,['pot','cosy','knife'],{hp:380,armor:33,mr:30,ad:19},
    ['搖勻起泡暴烈甲','Shake-Well Armour','摇匀起泡暴烈甲'],
    ['開封方向請朝外。','Point away before opening.','开封方向请朝外。'],
    ['受擊後 2 秒內移速及傷害提高 9%。','Taking a hit grants 9% move speed and damage for 2s.','受击后 2 秒内移速及伤害提高 9%。']),
  defense('mirror',1580,['pot','lid','knife'],{hp:240,armor:72,ad:19},
    ['防偷喝反傷奶甲','Sip Alarm Plate','防偷喝反伤奶甲'],
    ['吸一口即視為同意。','One sip constitutes consent.','吸一口即视为同意。'],
    ['以魔傷反彈所受物傷的 24% 給非建築攻擊者。','Reflect 24% of physical damage taken as magic damage to non-structures.','以魔伤反弹所受物伤的 24% 给非建筑攻击者。']),
  defense('double',1650,['cosy','mitt','bun'],{hp:380,mr:65},
    ['雙層奶蓋防魔盾','Double Foam Ward','双层奶盖防魔盾'],
    ['上層負責保護下層。','Top layer protects the bottom layer.','上层负责保护下层。'],
    ['受到魔傷後獲得最大生命 10% 的護盾，持續 4 秒，冷卻 14 秒。','After taking magic damage, gain a 10% max HP shield for 4s. 14s cooldown.','受到魔伤后获得最大生命 10% 的护盾，持续 4 秒，冷却 14 秒。']),
  defense('spill',1700,['pot','pot','bun'],{hp:560,armor:58},
    ['灑奶不祥重甲','Spilled Milk Plate','洒奶不祥重甲'],
    ['地面濕滑告示正在印刷。','Wet floor sign in production.','地面湿滑告示正在印刷。'],
    ['受普攻時使非建築攻擊者減速 20%、傷害降低 10%，持續 1.5 秒。','Basic attackers except structures lose 20% move speed and 10% damage for 1.5s.','受普攻时使非建筑攻击者减速 20%、伤害降低 10%，持续 1.5 秒。']),
  defense('ferment',1640,['loaf','loaf'],{hp:810},
    ['躺平發酵霸者甲','Horizontal Fermenter','躺平发酵霸者甲'],
    ['靜置即為工作。','Resting counts as work.','静置即为工作。'],
    ['連續 6 秒未受傷後，每秒回復最大生命 3%。','After 6s without taking damage, restore 3% max HP each second.','连续 6 秒未受伤后，每秒回复最大生命 3%。']),
  defense('shell',1900,['pot','cosy','bun'],{hp:455,armor:32,mr:32},
    ['奶蛋再生復活殼','Regenerative Eggshell','奶蛋再生复活壳'],
    ['保固含兩次孵化。','Warranty covers two hatchings.','保固含两次孵化。'],
    ['致命傷時回復至 35% 生命，無敵 1.5 秒，冷卻 80 秒。每局 2 次後變空蛋殼。','On lethal damage, return at 35% HP with 1.5s invulnerability. 80s cooldown. Becomes an Empty Shell after 2 uses per match.','致命伤时回复至 35% 生命，无敌 1.5 秒，冷却 80 秒。每局 2 次后变空蛋壳。']),
  defense('empty',1900,[],{},
    ['空蛋殼','Empty Shell','空蛋壳'],
    ['住戶已遷出。','Tenant has moved out.','住户已迁出。'],
    ['無屬性，只可出售。建議換購一秒保鮮名刀。','No stats. Sell only. Recommended replacement is One-Second Preserver.','无属性，只可出售。建议换购一秒保鲜名刀。']),

  wild('scoop',280,[],{ad:9},
    ['小奶勺','Milk Scoop','小奶勺'],
    ['平勺，勿堆高。','One level scoop.','平勺，勿堆高。'],hunting),
  wild('juicer',1520,['scoop','drill','timer'],{ad:44,attackSpeed:.17,penetration:13,haste:.07},
    ['紅藍爸爸搾汁機','Red & Blue Juicer','红蓝爸爸榨汁机'],
    ['分色處理以免變紫。','Process separately to avoid purple.','分色处理以免变紫。'],hunting),
  wild('churn',1540,['scoop','pot','cosy'],{ad:17,hp:420,armor:30,mr:28},
    ['滾筒攪拌肉刀','Drum Churn Cleaver','滚筒搅拌肉刀'],
    ['請勿在運轉時清點隊友。','Count teammates only after the drum stops.','请勿在运转时清点队友。'],hunting),
  roam('bottle',260,[],{hp:100},
    ['乖寶寶不搶經濟奶瓶','Good Baby’s Sharing Bottle','乖宝宝不抢经济奶瓶'],
    ['有刻度，方便查帳。','Graduated for easy auditing.','有刻度，方便查账。'],sharing),
  roam('horn',1440,['bottle','pot','timer'],{hp:390,armor:31,haste:.08},
    ['全隊衝鋒奶昔喇叭','Shake Charge Horn','全队冲锋奶昔喇叭'],
    ['全隊已讀。','Seen by the entire team.','全队已读。'],
    ['遊走分潤。主動使 8 米內友軍移速提高 35% 持續 3 秒，冷卻 40 秒。','Roam income. Active grants allies within 8 m 35% move speed for 3s. 40s cooldown.','游走分润。主动使 8 米内友军移速提高 35% 持续 3 秒，冷却 40 秒。'],true),
  roam('bucket',1490,['bottle','cosy','timer'],{hp:405,mr:32,haste:.08},
    ['全家桶救命奶盾','Family Bucket Shield','全家桶救命奶盾'],
    ['按戶發放，桶須歸還。','One per household. Return bucket.','按户发放，桶须归还。'],
    ['遊走分潤。主動為 8 米內友軍提供 130 + 自身最大生命 5% 的護盾，持續 3 秒，冷卻 45 秒。','Roam income. Active shields allies within 8 m for 130 + 5% of your max HP for 3s. 45s cooldown.','游走分润。主动为 8 米内友军提供 130 + 自身最大生命 5% 的护盾，持续 3 秒，冷却 45 秒。'],true),
]

// No prototype keys in the shop. Item ids also come from untrusted network actions.
export const items: Record<string, Item> = Object.create(null)
for (const item of itemList) items[item.id] = item
