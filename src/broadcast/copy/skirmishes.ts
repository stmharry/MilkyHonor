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
    ['戲弄壁諾機！這招要上交響樂！', 'Cue the Pinocchio orchestra!', '戏弄壁诺机！这招要上交响乐！'],
    ['這波非常安迪，音量再大一點！', 'Peak Andy! Turn it up!', '这波非常安迪，音量再大一点！'],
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
    ['大招一交，盯好下一個空檔！', 'Ult spent. Watch for the next opening!', '大招一交，盯好下个空当！'],
  ],
  [
    ['特效這麼搶戲，誰是主角啊？', 'Are the effects stealing the show?', '这特效也太抢戏了吧？'],
    ['好啦，知道你有大了！', 'Okay, we get it. You had ult!', '行了，知道你有大了！'],
    ['導播，這段有錄到吧？', 'Please tell me we were recording.', '导播，这段录下来了吧？'],
    ['誰還敢說這顆鍵沒用？', 'See? That button does work!', '瞧，这个键还是好使的！'],
    ['設定鬧鈴，冷卻好再叫我。', 'Set an alarm for that cooldown.', '设个闹铃，冷却好了再叫我。'],
  ],
  [
    ['大招開了！誰敢往前站？', 'Ult’s out! Who dares step up?', '大招开了！谁还敢往前站？'],
    ['這招一開，我都坐直了！', 'That ult made me sit up straight!', '这大招一开，我都坐直了！'],
    ['欸，這時候交大？有意思喔！', 'Ulting now? Oh, this gets interesting!', '这时候交大？有点意思啊！'],
    ['有人要接招嗎？我先閃！', 'Any takers? I’m getting out of there!', '谁来接这招？我先溜了！'],
    ['這一下，連桌子都跳繩了。', 'That got the desk skipping rope.', '这一下，连桌子都跳绳了。'],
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
    ['全網呼叫奶家人，別眨眼！', 'Milkmates everywhere, don’t blink!', '全网呼叫奶家人，别眨眼！'],
  ],
  [
    ['集火要快，別讓人拉掉。', 'Focus one before they can slip away.', '集火得快，别让人拉开。'],
    ['留一手控場防突進。', 'Save some crowd control for a dive.', '留个控制防突脸。'],
    ['誰能從側邊切進來？', 'Who can find a flank?', '谁能从侧翼切进来？'],
    ['站太近，小心一起中招。', 'Bunch up and one spell could catch everyone.', '别站太密，小心一起中招。'],
    ['先拉開等下一輪技能嗎？', 'Back off until the next round of spells?', '要不要先拉开等下轮技能？'],
    ['先選好奶伴，別一個人進場。', 'Pick a partner before diving in.', '先选好奶伴，别一个人进场。'],
  ],
  [
    ['合照可以等一下再拍嗎？', 'Could the group photo wait?', '合影咱能等会儿再拍吗？'],
    ['小地圖都要擠爆了！', 'That minimap needs more elbow room!', '小地图都快挤爆了！'],
    ['一個一個來，我嘴跟不上！', 'One at a time! I can’t talk that fast!', '一个个来，我嘴跟不上了！'],
    ['有話不能打字說嗎？', 'Couldn’t this have been a group chat?', '有事不能在群里说吗？'],
    ['這麼擠，真要合成大奶蛙？', 'Are we merging into one giant frog?', '这么挤，真要合成大奶蛙？'],
  ],
  [
    ['這時候空一招，會出事喔！', 'One whiff could swing this whole fight!', '这时候空个技能，可要出事啊！'],
    ['誰敢繞到後排去？', 'Who’s brave enough to dive the backline?', '谁敢绕过去切后排？'],
    [
      '這波要是殘血反打，我會瘋掉！',
      'A low-health turnaround here? I’d lose it!',
      '这波要是残血反打，我得喊疯了！',
    ],
    ['我只有兩隻眼睛，要看哪邊啦！', 'I’ve got two eyes! Where do I look?', '我就两只眼睛，先看哪边啊！'],
    ['我捧著肚子，你幫我拿麥。', 'Hold my mic. I’m holding my belly.', '我捧着肚子，你帮我拿麦。'],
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
    [
      '先空招的，記得對鏡頭笑喔！',
      'First one to whiff, smile for the camera!',
      '先空技能的，记得对镜头笑啊！',
    ],
    ['再貪一下普攻，划算嗎？', 'Is one more basic attack worth the risk?', '再贪一下普攻，值吗？'],
    ['這兩位，先說好打幾回合？', 'Did you two agree on a round limit?', '你俩商量好打几回合了吗？'],
    ['先退的那個，會不會在演？', 'What if backing off is a trap?', '先撤的那个，会不会在演？'],
  ],
)

export const purchases = pool(
  [
    ['大裝到手，來試試看！', 'Big item online! Let’s see it in action!', '大件到手，来试试效果！'],
    ['看到這件，還敢打嗎？', 'Still want that fight after seeing this?', '看见这件，还敢打吗？'],
    ['喔，選的是這一件！', 'Oh, so that’s the pick!', '嚯，选的是这件！'],
    ['快看，裝備欄更新啦！', 'Take a look at that inventory now!', '快看，装备栏更新了！'],
    ['下一波交手有看頭了！', 'Now I want to see that next fight!', '下波交手有看头了！'],
    ['有了這件，能打多兇？', 'How aggressive can they get with that?', '有了这件，能打多凶？'],
    ['有沒有人自願來試招？', 'Any volunteers to test that upgrade?', '有没有人自愿来试试？'],
    ['妙哇！終於湊齊零件！', 'Frogtastic! The parts came through!', '妙哇！终于凑齐零件！'],
  ],
  [
    ['要趁這波強勢期逼團嗎？', 'Force a fight on that item spike?', '要趁这波强势期逼团吗？'],
    ['先比一下雙方的大裝數。', 'Compare completed items on both sides.', '先比比两边的大件数。'],
    ['換血前，傷害得重算了。', 'Run the numbers again before trading.', '换血之前得重新算伤害了。'],
    ['有了這件，能往前站嗎？', 'Can they step up now?', '有这件能往前站了吗？'],
    ['看對面怎麼出裝應對。', 'How will the other side adapt their build?', '看对面怎么出装应对。'],
    ['裝備買好，看看下一件的差價。', 'Check what the next upgrade costs.', '装备买好，看看下一件的差价。'],
  ],
  [
    ['裝備升級，膽子也跟著升級？', 'Did the courage stat go up too?', '装备升级了，胆子也跟着升级了？'],
    ['新裝上身，走兩步看看。', 'Give us a little runway walk.', '新装备穿上，走两步瞧瞧。'],
    ['有這件就敢一打二了嗎？', 'Ready to take on two at once?', '有这件就敢一打二了？'],
    ['裝備到位，走位也要到位喔。', 'Great gear. How’s the footwork?', '装备到位了，走位也得跟上啊。'],
    ['奶蛙學第一課，錢要拿來花。', 'Frog Studies lesson one. Spend the gold.', '奶蛙学第一课，钱要拿来花。'],
  ],
  [
    ['快切裝備欄，這件很關鍵！', 'Show me the build! This one matters!', '快切装备栏，这件很关键！'],
    ['來啦！我等這件等好久了！', 'Finally! I’ve been waiting for that item!', '来了！我可等这件好久了！'],
    ['這件一出，對線誰佔上風？', 'Who wins the lane matchup now?', '有了这件，对线谁占上风？'],
    ['先別開打，對面有看到嗎？', 'Hold on! Has the other side noticed?', '先别急着打，对面发现了吗？'],
    ['購物袋上印的是愛你蛙。', 'The bag has a Love You Frog sticker.', '购物袋上印的是爱你蛙。'],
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
    ['這點血要是能活，我先鼓掌！', 'Survive on that and I’m on my feet!', '这点血要能活，我第一个鼓掌！'],
    ['拜託，別在這時候被摸到！', 'Please don’t get clipped now!', '千万别在这时候被蹭到啊！'],
    ['我現在連大氣都不敢喘！', 'I’m holding my breath for them!', '我现在大气都不敢喘！'],
    ['現在誰敢喊安全？我不敢！', 'Who’s calling it safe? I’m not!', '现在谁敢说稳了？我可不敢！'],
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
    ['追這麼緊，想上精華喔？', 'Chasing a spot on the highlight reel?', '追这么紧，想上集锦啊？'],
    ['借過，煞車不見了！', 'Make way! No brakes!', '让一让，刹不住了！'],
  ],
  [
    ['別貪啊，小心獵物回頭！', 'Don’t get greedy! They could turn on you!', '别贪啊，小心对面回头反打！'],
    ['拜託，扭一下給我看！', 'Come on, give me one good juke!', '来个走位，扭一下给我看！'],
    ['追到空招就好笑了！', 'Imagine chasing all that way to whiff!', '追了半天要是空技能就逗了！'],
    ['這場追逐戰，我怎麼也在喘？', 'Why am I the one out of breath?', '这场追逐战，怎么我也跟着喘啊？'],
  ],
)
