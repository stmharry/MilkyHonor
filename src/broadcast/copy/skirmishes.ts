import { pool } from './pool.ts'

export const ultimates = pool(
  [
    ['大招不扣了！', 'No holding that ult back!', '大招不留了！'],
    ['王牌亮出來了！', 'There’s the ace up their sleeve!', '王牌打出来了！'],
    ['這招能扭轉局面嗎？', 'Could that turn the tide?', '这招能扭转局势吗？'],
    ['輪到對面答題了！', 'What’s the answer to that?', '这下对面怎么接招？'],
    ['喔，這個時間點！', 'Oh, look at the timing!', '嚯，卡在这个点上！'],
    ['這一下，鏡頭別切！', 'Stay right here, don’t cut away!', '这一下可别切镜头！'],
    ['好戲得看下一秒！', 'Watch what happens next!', '下一秒才是看点！'],
  ],
  [
    ['記一下這個大招的冷卻。', 'Start the clock on that ult.', '记一下这个大招的冷却。'],
    ['對面要拿大招來換嗎？', 'Will they trade ult for ult?', '对面要交大招来换吗？'],
    ['下一招來得及跟上嗎？', 'Can they chain one more skill?', '下一招来得及跟上吗？'],
    [
      '大招轉好前，對面能逼團嗎？',
      'Can they force a fight while that ult’s down?',
      '大招转好前，对面能逼团吗？',
    ],
    ['對面站位要調整嗎？', 'Does the other side need to reposition?', '对面要调整站位吗？'],
  ],
  [
    ['這招要加收特效費嗎？', 'Do those effects cost extra?', '这特效得加钱吧？'],
    ['好啦，知道你有大了！', 'Okay, we get it. You had ult!', '行了，知道你有大了！'],
    ['導播，這段有錄到吧？', 'Please tell me we were recording.', '导播，这段录下来了吧？'],
    ['誰還敢說這顆鍵沒用？', 'See? That button does work!', '瞧，这个键还是好使的！'],
  ],
  [
    ['先把杯子放穩！', 'Hang on to your cups!', '先把杯子放稳！'],
    ['招牌珍奶，現點現搖！', 'House special, shaken to order!', '招牌奶茶，现点现摇！'],
    ['大招一開，直接全糖！', 'Full power, full sugar!', '大招一开，直接全糖！'],
    ['這招得用粗吸管！', 'Gonna need a wider straw for that!', '这招得上粗吸管！'],
  ],
)

export const fights = pool(
  [
    ['這邊打成一團啦！', 'It’s a full-on brawl over here!', '这边打成一团了！'],
    ['兩邊都打出傷害了！', 'Damage coming from both sides!', '两边都打出伤害了！'],
    ['場面好亂，盯緊血條！', 'Watch those health bars in the chaos!', '场面太乱，盯住血条！'],
    ['誰能穩住陣腳？', 'Who can hold their ground?', '谁能稳住阵脚？'],
    ['還有人要進場嗎？', 'Anyone else jumping in?', '还有人要进场吗？'],
    ['這波誰敢打到底？', 'Who’s willing to go all the way?', '这波谁敢打到底？'],
    ['這節奏，連喘口氣都難！', 'Barely time to breathe in this one!', '这节奏，喘口气都难！'],
  ],
  [
    ['集火要快，別讓人拉掉。', 'Focus one before they can slip away.', '集火得快，别让人拉开。'],
    ['留一手控場防突進。', 'Save some crowd control for a dive.', '留个控制防突脸。'],
    ['誰能從側邊切進來？', 'Who can find a flank?', '谁能从侧翼切进来？'],
    ['站太近，小心一起吃招。', 'Bunch up and one spell could catch everyone.', '别站太密，小心一起吃技能。'],
    ['先拉開等下一輪技能嗎？', 'Back off until the next round of spells?', '要不要先拉开等下轮技能？'],
  ],
  [
    ['合照可以等一下再拍嗎？', 'Could the group photo wait?', '合影咱能等会儿再拍吗？'],
    ['小地圖都要擠爆了！', 'That minimap needs more elbow room!', '小地图都快挤爆了！'],
    ['一個一個來，我嘴跟不上！', 'One at a time! I can’t talk that fast!', '一个个来，我嘴跟不上了！'],
    ['有話不能打字說嗎？', 'Couldn’t this have been a group chat?', '有事不能在群里说吗？'],
  ],
  [
    ['吸管往哪插都能碰到人！', 'No room to swing a straw!', '吸管往哪儿插都碰得到人！'],
    ['這杯誰在搖啊？', 'Who’s shaking this thing?', '谁在摇这杯奶茶啊？'],
    ['珍珠全黏在一起啦！', 'The pearls are all stuck together!', '珍珠全粘一块儿了！'],
    ['說好微糖，火氣倒是加滿！', 'Light on sugar, heavy on the heat!', '说好三分糖，火气倒是十分！'],
  ],
)

export const duels = pool(
  [
    ['你來我往，誰先退？', 'Back and forth! Who backs off first?', '你来我往，谁先撤？'],
    ['這兩個打得真快！', 'These two are trading at a blistering pace!', '这俩出手够快的！'],
    ['下一招誰先出手？', 'Who makes the next move?', '下一招谁先出手？'],
    ['這樣換血，誰賺？', 'Who gets the better of that trade?', '这波换血谁赚了？'],
    ['好兇，兩邊都敢打！', 'Oh, they’re both up for this!', '真凶啊，两边都敢打！'],
    ['兩邊的血條都要看！', 'Keep an eye on both health bars!', '两边血条都得盯着！'],
    ['還要再拚一輪嗎？', 'Are we going another round?', '还要再拼一轮吗？'],
  ],
  [
    ['能卡在射程邊緣多打一下嗎？', 'Can they sneak a hit at max range?', '能卡着射程多打一下吗？'],
    ['先騙出關鍵技能再上。', 'Bait out the key spell before committing.', '先骗出关键技能再上。'],
    ['誰的技能先轉好？', 'Whose cooldowns come up first?', '谁的技能先转好？'],
    ['往旁邊一扭，能躲掉下一招嗎？', 'Can they sidestep the next spell?', '走位能扭掉下一招吗？'],
    ['繼續換血，先看兵線。', 'Check the wave before trading more hits.', '继续换血，先看兵线。'],
  ],
  [
    ['有來有往，禮數真周到。', 'How polite. Always returning the favor.', '有来有往，还挺讲礼貌。'],
    ['這兩位上輩子認識吧？', 'Do these two have history?', '这俩以前有过节吧？'],
    ['我來當裁判，哨子呢？', 'I’ll ref. Where’s my whistle?', '我当裁判，哨呢？'],
    ['兩位都要講最後一句喔？', 'Both trying to get the last word in?', '非得自己说最后一句是吧？'],
  ],
  [
    ['兩根吸管搶最後一顆珍珠！', 'Two straws, one pearl left!', '两根吸管抢最后一颗珍珠！'],
    ['誰先退，誰請客？', 'First to back off buys the tea?', '谁先退谁请奶茶？'],
    ['等他們打完，茶都涼了吧？', 'Will my tea go cold first?', '等他俩打完，茶都凉了吧？'],
    ['都點少冰，火氣降不下來！', 'Light ice won’t cool these two down!', '都点少冰，这火气可降不下来！'],
  ],
)

export const purchases = pool(
  [
    ['大裝到手，來試試看！', 'Big item online! Let’s see it in action!', '大件到手，来试试效果！'],
    ['看到這件，還敢打嗎？', 'Still want that fight after seeing this?', '看见这件，还敢打吗？'],
    ['喔，選的是這一件！', 'Oh, so that’s the pick!', '嚯，选的是这件！'],
    ['快看，裝備欄更新啦！', 'Take a look at that inventory now!', '快看，装备栏更新了！'],
    ['下一波交手有看頭了！', 'Now I want to see that next fight!', '下波交手有看头了！'],
    ['這筆錢花下去，能打多兇？', 'How aggressive can they get with that?', '这笔钱花下去，能打多凶？'],
    ['有沒有人自願來試招？', 'Any volunteers to test that upgrade?', '有没有人自愿来试试？'],
  ],
  [
    ['要趁這波強勢期逼團嗎？', 'Force a fight on that item spike?', '要趁这波强势期逼团吗？'],
    ['先比一下雙方的大裝數。', 'Compare completed items on both sides.', '先比比两边的大件数。'],
    ['換血前，傷害得重算了。', 'Run the numbers again before trading.', '换血之前得重新算伤害了。'],
    ['有了這件，能往前站嗎？', 'Can they afford to step up now?', '有这件能往前站了吗？'],
    ['看對面怎麼出裝應對。', 'Watch for a counterbuy on the other side.', '看对面怎么出装应对。'],
  ],
  [
    ['錢包說想靜一靜。', 'The wallet needs a moment.', '钱包说想静静。'],
    ['新裝上身，走兩步看看。', 'Give us a little runway walk.', '新装备穿上，走两步瞧瞧。'],
    ['發票別丟，萬一不合身呢？', 'Keep the receipt. What if it doesn’t fit?', '小票留着，万一不合身呢？'],
    ['這算必要開銷，對吧？', 'We’re calling that an essential purchase?', '这算刚需，对吧？'],
  ],
  [
    ['這件配什麼茶？', 'What tea goes with that?', '这件配哪款茶？'],
    ['這個價錢能買幾杯珍奶？', 'How many bubble teas would that buy?', '这价钱够买几杯珍珠奶茶？'],
    ['配料湊齊，封膜！', 'All the toppings are in. Seal it up!', '小料凑齐，封口！'],
    ['裝備加大，奶茶也加大嗎？', 'Big upgrade! Upsize the tea too?', '装备升档，奶茶也升杯吗？'],
  ],
)

export const escapes = pool(
  [
    ['撐住，拜託撐住！', 'Hang on, please hang on!', '撑住，可得撑住！'],
    ['先別急著鬆口氣！', 'Don’t breathe out just yet!', '先别急着松口气！'],
    ['這條血線，我不敢眨眼！', 'I can’t take my eyes off that health bar!', '这血条看得我不敢眨眼！'],
    ['這樣能保住嗎？', 'Will that keep them alive?', '这样能保住吗？'],
    ['哎唷，我的心臟！', 'Oh, my heart!', '哎哟，我这心脏！'],
    ['這幾秒怎麼這麼久！', 'These seconds feel like hours!', '这几秒怎么这么漫长！'],
    ['還有沒有危險？', 'Are they out of danger yet?', '还有没有危险？'],
  ],
  [
    ['看對面還有誰搆得到。', 'Who’s still in range to land a hit?', '看对面还有谁够得着。'],
    ['有沒有小兵能幫忙擋一下？', 'Any minions to hide behind?', '有没有小兵能帮忙挡一下？'],
    ['小心遠程技能補傷害。', 'Watch out for a long-range snipe.', '小心对面远程补伤害。'],
    ['別漏算持續傷害。', 'Factor in any damage over time.', '别漏算持续伤害。'],
    ['先看小地圖，有沒有人繞後？', 'Check the map. Anyone coming around back?', '看眼小地图，有人绕后吗？'],
  ],
  [
    ['麥克風有收到我的心跳嗎？', 'Is my mic picking up my heartbeat?', '麦克风录到我心跳了吗？'],
    ['說好輕鬆看比賽的耶！', 'So much for a relaxing game!', '说好的轻松看比赛呢？'],
    ['血條能調粗一點嗎？', 'Can we make those health bars thicker?', '血条能加粗一点吗？'],
    ['我快從椅子上滑下去了！', 'I’m about to slide off my seat!', '我都快从椅子上滑下去了！'],
  ],
  [
    ['剩這一口，夠用嗎？', 'Can they stretch that last sip?', '就剩这口了，够吗？'],
    ['我的珍奶都捏到變形了！', 'I’m squeezing the lid off my bubble tea!', '奶茶杯都快被我捏扁了！'],
    ['茶還沒喝，手就開始抖了！', 'I’ve got the shakes before my first sip!', '茶还没喝，手就开始抖了！'],
    ['拜託，這杯先別見底！', 'Please, don’t let that cup run dry!', '拜托，这杯可别见底！'],
  ],
)

export const chases = pool(
  [
    ['快，再快一點！', 'Go, go, a little faster!', '快，再快一点！'],
    ['這點血量，跑得掉嗎？', 'Can they get away on that little health?', '这点血能跑掉吗？'],
    ['回頭看一眼都嫌慢！', 'No time to look back!', '回头看一眼都嫌慢！'],
    ['這段距離追得上嗎？', 'Can they close that gap?', '这段距离追得上吗？'],
    ['再挨一下可就危險了！', 'Another hit could spell trouble!', '再挨一下可就悬了！'],
    ['要一路追到哪裡？', 'How far will they take this chase?', '这是要一路追到哪儿？'],
    ['就看下一步往哪切！', 'Which way do they break?', '就看下一步往哪儿拐！'],
  ],
  [
    ['能不能抄近路攔人？', 'Is there a shortcut to cut them off?', '能不能抄近路截人？'],
    ['進草能不能斷視野？', 'Can they break vision in the brush?', '能进草卡个视野吗？'],
    ['追太深，小心被反包。', 'Chase too deep and you risk getting trapped.', '追太深小心被反包。'],
    ['有緩速就有機會留人。', 'A slow could keep them in reach.', '有减速就有机会留人。'],
    ['往塔下帶，有機會反打。', 'Lead them under tower and turn it around.', '往塔下带，有机会反打。'],
  ],
  [
    ['鞋帶現在不能鬆！', 'Those laces better hold!', '鞋带千万别开！'],
    ['這趟算不算有氧？', 'Does this count as cardio?', '这算有氧运动吗？'],
    ['追這麼緊，欠你錢喔？', 'Do they owe you money or something?', '追这么紧，欠你钱啊？'],
    ['借過，煞車不見了！', 'Make way! No brakes!', '让一让，刹不住了！'],
  ],
  [
    ['捧著杯底跑！', 'Running on the last sip!', '捧着杯底跑！'],
    ['這單外送也太趕了！', 'That’s one rush delivery!', '这单外卖催得也太急了！'],
    ['珍珠在杯底還真難追！', 'Ever chased a pearl around the cup?', '杯底那颗珍珠可真难追！'],
    ['這速度，奶蓋要飛啦！', 'At this speed, there goes the milk foam!', '这速度，奶盖要飞了！'],
  ],
)
