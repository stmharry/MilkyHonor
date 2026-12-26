import { pool } from './pool.ts'

export const exits = pool(
  [
    ['最後那一下，夠狠！', 'That last hit had teeth!', '最后这一下，真够狠的！'],
    ['血條呢？見底啦！', 'Where’s the health bar? Gone!', '血条呢？清空了！'],
    ['這個收尾，我要看重播！', 'Run that finish back for me!', '这一下得看回放！'],
    ['休想留一滴血走人！', 'No slipping away on one HP!', '想丝血逃生？没门！'],
    ['這一下我隔著螢幕都痛！', 'I felt that through the screen!', '隔着屏幕我都觉得疼！'],
    ['收得漂亮，這分算進去！', 'Put that beauty on the board!', '漂亮，这一分记上！'],
    ['這條命，留不住啦！', 'No saving that one!', '这条命保不住了！'],
    ['安迪！這一聲從泉水都聽得到！', 'Andy! Even the fountain heard that!', '安迪！泉水那边都听到了！'],
  ],
  [
    ['倒數這段時間能推多遠？', 'How far can they push before the respawn?', '趁着复活读秒，能推多远？'],
    ['先看兵線，有沒有機會碰塔？', 'Check the wave. Is the tower in reach?', '看眼兵线，能不能摸到塔？'],
    ['拿到擊殺，還剩多少血？', 'Kill secured. How much health is left?', '人头拿下了，血量还够吗？'],
    ['趁這個空檔整理兵線。', 'Good time to sort out the wave.', '趁这会儿把兵线理一理。'],
    ['少個對手，能多補幾隻兵？', 'How much extra farm can they get now?', '少了个对手，能多补几个兵？'],
    ['少一位奶伴，剩下的先靠攏。', 'One Milkmate down. Group up!', '少一位奶伴，剩下的先靠拢。'],
  ],
  [
    ['畫面怎麼突然去色了？', 'Who turned the color off?', '画面怎么变黑白了？'],
    ['這一趟，泉水直達。', 'Next stop, the fountain!', '这班车直达泉水。'],
    ['現在可以放心眨眼了。', 'Safe to blink now.', '这下可以安心眨眼了。'],
    ['回程鍵省著下次用。', 'Save that recall button for next time.', '回城键留着下次按吧。'],
    ['回城用走的，這次用飛的。', 'Walked out. Flew home.', '回城用走的，这次用飞的。'],
  ],
  [
    ['我才眨個眼，人呢？', 'I blinked. Where’d they go?', '我就眨了下眼，人呢？'],
    ['收掉啦！這下誰敢補位？', 'Kill secured! Who dares fill that gap?', '拿下了！这下谁敢补位？'],
    ['這分拿得我都拍桌了！', 'I nearly broke my desk over that kill!', '这一下看得我直拍桌子！'],
    ['復活倒數開始，快搶節奏！', 'Respawn clock’s running! Push the pace!', '复活倒计时开始，快抢节奏！'],
    ['誰發了一張錯了蛙？', 'Who sent the Oops Frog sticker?', '谁发了张错了蛙？'],
  ],
)

export const solos = pool(
  [
    ['一個人就辦到了！', 'Did it all alone!', '一个人就拿下了！'],
    ['單挑這一分，贏得漂亮！', 'What a way to win the duel!', '这场单挑赢得漂亮！'],
    ['還需要找幫手嗎？', 'Who needs backup?', '这还用叫人帮忙吗？'],
    ['輸贏自己扛，這波扛住了！', 'All that pressure, and they won it solo!', '胜负全靠自己，这波扛住了！'],
    ['一對一，答案出來了！', 'That settles the one-on-one!', '一对一，有结果了！'],
    ['這個單殺，值得站起來拍手！', 'On your feet for that solo kill!', '这波单杀值得起立鼓掌！'],
    ['敢不敢再單挑一次？', 'Who wants a rematch after that?', '还敢再单挑一回吗？'],
    ['單挑一百分，期末免考！', 'Top duel score! Skip the finals!', '单挑一百分，期末免考！'],
  ],
  [
    ['單殺到手，離大裝還差多少？', 'Solo kill! How close is that big item?', '单杀到手，离大件还差多少？'],
    ['下次單挑得重算傷害了。', 'Rethink the damage for the next duel.', '下次单挑，伤害得重新算了。'],
    ['單殺到手，血量夠不夠再打？', 'Solo kill. Enough health to go again?', '单杀到手，血量还够再打吗？'],
    ['再碰頭，先看雙方等級。', 'Watch the levels when they meet again.', '再碰面，先看双方的等级。'],
    ['再打一次，要怎麼拉開距離？', 'How do you keep your distance next time?', '下回交手，怎么把距离拉开？'],
    ['最後那步，剛好卡住退路。', 'That last step cut off the escape.', '最后那步，刚好卡住退路。'],
  ],
  [
    ['助攻欄直接留白。', 'The assist column gets a day off.', '助攻栏放假了。'],
    ['這段重播，鏡頭好切。', 'Easy job for the replay crew.', '这段回放可好剪了。'],
    ['掌聲不用分一半。', 'Take the whole bow.', '掌声全归一个人。'],
    ['單挑教學，學費一條命。', 'Dueling lessons. Tuition is one life.', '单挑教学，学费交了一条命。'],
    ['氣不氣小哥哥？回放還有慢動作！', 'Mad, bro? We have it in slow motion!', '气不气小哥哥？回放还有慢动作！'],
  ],
  [
    ['這個單殺，我給滿分！', 'Ten out of ten for that solo kill!', '这波单杀，我打满分！'],
    ['這場單挑，我要看雙方視角！', 'Show me that duel from both sides!', '这波单杀，我要看双方视角！'],
    ['換我上？我先叫隊友！', 'Me? I’d have called for backup!', '换我来？我先喊队友！'],
    ['再遇到，誰敢先動手？', 'Who swings first in the rematch?', '下次碰上，谁还敢先动手？'],
    ['這張單人照，掛進現代藝術館。', 'Frame that solo for the gallery.', '这张单人照，挂进现代艺术馆。'],
  ],
)

export const firstBlood = pool(
  [
    ['比分動了，第一分來啦！', 'And the scoreboard comes alive!', '比分动了，第一分来了！'],
    ['這就是全場第一個擊殺！', 'There’s the opening kill!', '全场第一个人头诞生了！'],
    ['誰先拿分？答案揭曉！', 'Who scores first? There’s your answer!', '谁先打破僵局？答案来了！'],
    ['零比零，到此為止！', 'That’s the end of zero-zero!', '零比零到此为止！'],
    ['一血！這一聲等好久啦！', 'First blood! I’ve been waiting to shout that!', '一血！就等着喊这一声了！'],
    ['這場的擊殺秀，開演啦！', 'And the kill count begins!', '这场的击杀秀，开演了！'],
    ['先馳得點，接下來誰回敬？', 'First strike! Who’s got an answer?', '先下一城，谁来还以颜色？'],
    ['頭一分就這麼安迪！', 'First point and already peak Andy!', '头一分就这么安迪！'],
    ['全網呼叫，第一分有主啦！', 'Calling all fans! First blood is in!', '全网呼叫，第一分有主啦！'],
  ],
  [
    ['首殺之後，先看兵線在哪。', 'First blood. Where’s the wave now?', '一血打完，先看兵线位置。'],
    ['這一分能換到多少塔血？', 'Can they turn first blood into tower damage?', '拿了一血，能磨掉多少塔血？'],
    ['首殺拿了，裝備能搶先成形嗎？', 'Will the opener mean an earlier item?', '一血到手，能先做出装备吗？'],
    ['破了僵局，該推還是該回？', 'With the deadlock broken, push or reset?', '僵局打破了，推线还是回城？'],
    ['首殺之後，留意等級差。', 'Watch the level gap after first blood.', '一血过后，注意双方等级差。'],
    ['先看血量，別把第一分送回去。', 'Check health before giving one back.', '先看血量，别把第一分送回去。'],
  ],
  [
    ['第一名！可惜比的是先倒。', 'First place! Shame it’s for going down.', '倒地这项，拿了个第一。'],
    ['復活倒數，今天第一次上班。', 'The respawn timer clocks in for work.', '复活倒计时，头一回上班。'],
    ['這場的第一筆，用紅筆記。', 'First entry. Use red ink.', '头一笔，拿红笔记上。'],
    ['零比零的合照拍了沒？', 'Did anyone get a picture of zero-zero?', '零比零，来得及截图吗？'],
    ['剛說就位，座位又空了。', 'Just checked in. Seat’s empty again.', '刚说就位，座位又空了。'],
  ],
  [
    ['導播，開場精華就用這段！', 'That’s our opening highlight right there!', '导播，开场集锦就用这段！'],
    ['第一個倒的，想不想打回來？', 'First one down. Time for revenge?', '第一个倒下的，想不想打回来？'],
    ['一血！我這嗓子才剛暖好耶！', 'First blood! I just warmed up my voice!', '一血！我这才刚开嗓呢！'],
    ['僵局破了，下一個會是誰？', 'Deadlock broken! Who’s next?', '僵局打破了，下一个会是谁？'],
    ['首張表情包，戳鼻蛙！', 'First sticker goes to Nose Boop Frog!', '首张表情包，戳鼻蛙！'],
  ],
)

export const ambush = pool(
  [
    ['草叢裡殺出來啦！', 'Right out of the brush!', '从草丛里杀出来了！'],
    ['這一蹲，蹲到人頭了！', 'That ambush pays off in full!', '这一蹲还真蹲到了人头！'],
    ['誰會想到草裡有這一手？', 'Who saw that coming from the grass?', '谁能想到草里还藏着这手？'],
    ['草一動，心跳漏一拍！', 'One rustle and my heart skipped a beat!', '草一动，心都提起来了！'],
    ['好一記草叢奇襲！', 'What a strike from cover!', '好一波草丛突袭！'],
    ['危險就在那片綠裡！', 'All that danger in one patch of green!', '这片草里全是杀机！'],
    ['看清楚了嗎？從草裡起手的！', 'Catch the opener? From inside the brush!', '看清了吗？从草里先动的手！'],
    ['卡腳塞！草裡還有一個！', 'Toe jam! A visitor in the brush!', '卡脚塞！草里还有一个！'],
  ],
  [
    ['下次經過，先丟招探草。', 'Send a skill through that brush next time.', '下次经过，先丢技能探草。'],
    ['這就是搶草叢視野的價值。', 'That’s the value of brush control.', '这就是抢草丛视野的价值。'],
    ['離草邊多留點距離啊。', 'Give that edge of the brush more room.', '得跟草丛边缘拉开点距离。'],
    ['從草裡起手，反應時間就少了。', 'Less time to react to a hit from cover.', '草里起手，反应时间就短了。'],
    ['下趟要不要繞過這片草？', 'Worth a detour around that brush next time?', '下次要不要绕开这片草？'],
    ['草邊先探一探，別急著貼臉。', 'Scout that brush before walking in.', '草边先探一探，别急着贴脸。'],
  ],
  [
    ['草會咬人。', 'The grass bites.', '草会咬人。'],
    ['這片草，剛才是不是笑了？', 'Did that bush just giggle?', '这丛草刚才是不是笑了？'],
    ['這盆栽要收過路費。', 'That shrub charges a toll.', '这丛草还收过路费呢。'],
    ['園藝課沒教這個。', 'They skipped this in gardening class.', '园艺课可没教这招。'],
    ['戳鼻蛙？這次戳到整隊了。', 'A nose boop? You poked a whole team!', '戳鼻蛙？这次戳到整队了。'],
  ],
  [
    ['哇，重播也會被嚇到耶！', 'That’ll scare me on the replay too!', '好家伙，看回放都得吓一跳！'],
    ['這片草，拜託幫我畫個圈！', 'Circle that bush for me, please!', '这片草，快给我画个圈！'],
    ['換我走這條路，我也躲不掉！', 'I’d have walked right into that too!', '换我走这条路，我也得中招！'],
    ['這下誰還敢拿臉探草？', 'Who dares facecheck that bush now?', '这下谁还敢用脸探草？'],
    ['草裡那塊立牌居然會動。', 'That cutout in the grass just moved.', '草里那块立牌居然会动。'],
  ],
)

export const aces = pool(
  [
    ['最後一個也倒了！', 'And the last one falls!', '最后一个也倒了！'],
    ['點名！還有誰站著？', 'Roll call! Anybody still standing?', '点个名！还有谁站着？'],
    ['整隊清光，一個都沒留！', 'Wiped out, every last one!', '全队倒下，一个都没留！'],
    ['整排頭像同時暗下來了！', 'Look at that lineup! All dark!', '看这一排头像，全暗了！'],
    ['這波打到對面全倒！', 'That’s the whole squad down!', '这一波把对面打团灭了！'],
    ['場上找不到半個敵方英雄！', 'Not an enemy hero left on the map!', '场上连一个敌方英雄都没了！'],
    ['團滅啦！這聲得喊到沒氣！', 'An ace worth losing my voice over!', '团灭！这声得喊到破音！'],
    ['團滅！看台笑到發抖啦！', 'Wipeout! The stands are shaking!', '团灭！看台笑到发抖啦！'],
    ['一個都沒留！宣布加入復聯五！', 'A clean sweep! Sign them for Avengers Five!', '一个都没留！宣布加入复联五！'],
  ],
  [
    [
      '先看誰最早復活，還剩幾秒？',
      'Who’s up first and how long have they got?',
      '先看谁最早复活，还剩几秒？',
    ],
    ['哪一路的兵線最靠前？', 'Which wave is furthest up the map?', '哪一路兵线压得最深？'],
    ['能直上高地嗎？看小兵！', 'Can they break the base? Watch the minions!', '能直接上高地吗？看兵线！'],
    ['推塔還是拿龍？得趕快選！', 'Towers or a boss? Make the call fast!', '推塔还是拿龙？得赶紧选！'],
    [
      '全倒了，這時候最怕浪費時間。',
      'With everyone down, every second counts.',
      '对面全倒，这会儿最怕拖时间。',
    ],
    ['趁對面讀秒，快陪兵線走！', 'Escort that wave while they respawn!', '趁对面读秒，快陪兵线走！'],
  ],
  [
    ['這張團體照得回泉水拍！', 'Team photo at the fountain!', '全家福改去泉水拍了！'],
    ['防守要靠小兵代班了！', 'Minions, you’re on defense!', '守家的活儿交给小兵了！'],
    ['對面語音現在聊什麼？', 'How’s that team chat going?', '对面队聊还好吗？'],
    ['對面集體切到觀眾席！', 'The other team just got front row seats!', '对面全员进了观众席！'],
    ['最唐的晚餐，一桌都坐齊了。', 'The Last Supper has a full table.', '最唐的晚餐，一桌都坐齐了。'],
  ],
  [
    ['看那排倒數，壯觀耶！', 'Look at that wall of respawn timers!', '这一排复活倒计时，壮观啊！'],
    ['現在對手只剩時間啦！', 'Now it’s a race against the clock!', '这下得跟时间赛跑了！'],
    ['團滅！兵線在哪？快切過去！', 'Ace! Find me that wave, quick!', '团灭！兵线呢？快切过去！'],
    ['全倒！敢不敢直衝水晶？', 'All down! Straight for the crystal?', '全倒了！敢不敢直奔水晶？'],
    ['五個灰頭像，整齊得像立牌。', 'Five gray portraits. A cutout parade.', '五个灰头像，整齐得像立牌。'],
  ],
)

export const shutdowns = pool(
  [
    ['連殺到這裡，句點好大！', 'That streak ended with a bang!', '好大的句号，连杀断了！'],
    ['總算有人攔得住了！', 'Somebody finally stops that rampage!', '总算有人能拦住了！'],
    ['賞金有人領走啦！', 'That bounty’s been claimed!', '这笔赏金有人领了！'],
    [
      '連殺斷了，氣勢會換邊嗎？',
      'Streak snapped! Does momentum swing with it?',
      '连杀一断，气势要反过来了吗？',
    ],
    ['正殺得火熱，硬是被擋下！', 'Stopped cold in the middle of a tear!', '正杀得起劲，硬是被拦下了！'],
    ['這串連殺，誰還敢說沒解？', 'Who says that streak couldn’t be broken?', '谁还敢说这波连杀无解？'],
    ['數字停了，掌聲別停！', 'The count stops. Keep clapping!', '连杀停了，掌声接上！'],
  ],
  [
    [
      '這筆終結賞金能補出大裝嗎？',
      'Is that bounty enough to finish a major item?',
      '这笔终结赏金够出大件吗？',
    ],
    ['連殺歸零，裝備可還在。', 'The streak resets. The items stay.', '连杀清零，装备可都还在。'],
    [
      '終結到手，趁現在把線推出去。',
      'Shutdown secured. Time to shove the wave.',
      '拿到终结，趁现在把线推出去。',
    ],
    ['再碰頭，得算進這筆獎金。', 'Factor that bonus into the next fight.', '下次交手，得算上这笔额外收入。'],
    ['連殺被斷，下一波怎麼站位？', 'Streak over. Where do you stand next fight?', '连杀被断，下波怎么站位？'],
  ],
  [
    ['連殺紀錄，按下儲存。', 'Save that streak for the scrapbook.', '连杀数字可以截图了。'],
    ['這台得分機終於卡紙了。', 'The scoring machine finally jammed.', '这台人头打印机卡纸了。'],
    ['這波氣勢，誰拔的插頭？', 'Who pulled the plug on that run?', '谁把这股劲儿给掐了？'],
    ['連續劇今天播到這裡。', 'That’s the season finale.', '连杀连续剧，今天就播到这儿。'],
  ],
  [
    ['誰說只能躲？還能終結啊！', 'Why run when you can shut them down?', '谁说只能躲？还能终结啊！'],
    ['我都快忘了這位也會倒！', 'I forgot that player could even go down!', '我都快忘了这位也会倒了！'],
    [
      '這個終結，我要聽兩邊語音！',
      'I need both teams’ comms on that shutdown!',
      '这波终结，我想听两边的语音！',
    ],
    ['賞金到手，接下來要盯誰？', 'Bounty claimed! Who’s the target now?', '赏金到手，这下该盯谁了？'],
  ],
)

export const multiKills = [
  pool(
    [
      ['第二聲比回音還快！', 'Two kills before the echo!', '第二声比回音还快！'],
      ['我才喊完一個，又一個！', 'I just called one and there’s another!', '我才报完一个，又来一个！'],
      ['這一波，連拿兩分！', 'Back-to-back kills in the bag!', '这一波连拿两分！'],
      ['聽到沒？第二個也收了！', 'Hear that? Kill number two!', '听见没？第二个也收了！'],
      ['一殺哪夠？直接翻倍！', 'Why stop at one? Double kill!', '一个哪够？直接翻倍！'],
      ['這雙殺，喊起來真過癮！', 'Now that’s a double I love to call!', '这双杀喊得真过瘾！'],
      ['連著兩次，都是同一個人拿的！', 'Two in a row under the same name!', '连着两次，全让一个人拿了！'],
    ],
    [
      ['連收兩顆，先看剩多少血。', 'Two secured. Check the health bar.', '连拿两个，先看还剩多少血。'],
      [
        '雙殺到手，下一件裝還差多少？',
        'Two kills! How close is that next item?',
        '双杀到手，离下一件装备还差多少？',
      ],
      [
        '第二個到手，技能還剩哪些？',
        'Two kills in. Which skills are still up?',
        '第二个到手，还有哪些技能能用？',
      ],
      ['連拿兩分，別把兵線漏了。', 'After that double, don’t miss the wave.', '连拿两分，别漏了兵线。'],
      ['雙殺之後，能順勢拆塔嗎？', 'Can they turn that double into a tower?', '双杀之后，能顺势拔塔吗？'],
    ],
    [
      ['這段沒重播，真的有兩次。', 'That wasn’t a replay. It happened twice.', '这可不是回放，真有两次。'],
      ['連打兩個噴嚏就錯過了。', 'Sneeze twice and you miss both.', '打两个喷嚏就全错过了。'],
      ['報兩次名字，算加班嗎？', 'Does calling that name twice count as overtime?', '名字报两遍，算加班吗？'],
      ['計分板別偷懶，要加二喔。', 'Scorekeeper, that’s two. Stay with me.', '记分员别偷懒，得加二啊。'],
    ],
    [
      ['第二個也倒了，我喊到岔氣！', 'Two down! I’m out of breath!', '第二个也倒了，我都喊岔气了！'],
      ['雙殺！再追會不會太貪？', 'Double kill! Is chasing another too greedy?', '双杀！再追是不是有点贪？'],
      ['一個人連拿兩個，誰來攔啊？', 'Two straight! Who can stop this player?', '一个人连拿两个，谁来拦啊？'],
      ['雙殺！第三個敢靠過來嗎？', 'Double kill! Who dares be number three?', '双杀！第三个敢靠近吗？'],
    ],
  ),
  pool(
    [
      ['第三聲，大家一起數！', 'By three, we’re all counting along!', '数到三，一起喊出来！'],
      [
        '雙殺才剛喊，三殺就來了！',
        'Barely called the double. Here’s the triple!',
        '双杀刚喊完，三杀就来了！',
      ],
      ['一個人連收三顆！', 'One player takes all three!', '一个人连拿三个头！'],
      ['三連拍，張張都能當封面！', 'Three shots. Three magazine covers!', '三连拍，张张能上封面！'],
      ['好一記帽子戲法！', 'What a hat trick!', '好一个帽子戏法！'],
      ['第三個也收下，還要再打嗎？', 'Three secured! Going for a fourth?', '第三个也收了，还想要第四个吗？'],
      ['一、二、三！我沒數錯吧？', 'One, two, three! Did I count that right?', '一二三！我没数错吧？'],
    ],
    [
      [
        '三殺到手，先看對面誰還在。',
        'Triple secured. Who’s still standing over there?',
        '三杀到手，先看对面谁还在场。',
      ],
      ['連收三個，哪條線能先推？', 'Three kills. Which lane can they push first?', '连收三个，哪路能先推？'],
      [
        '想拿第四個，得看大招好了沒。',
        'Going for four? Check the ult timer.',
        '想拿第四个，先看大招转好没。',
      ],
      [
        '一人獨拿三筆賞金，得盯緊了。',
        'Three payouts on one hero. Mark that threat.',
        '三笔钱给了一个人，得重点盯防。',
      ],
      [
        '三殺打完，能控住河道嗎？',
        'Can they take river control off that triple?',
        '三杀打完，河道能控住吗？',
      ],
    ],
    [
      ['三個人剛好唱個三重唱。', 'That’s enough for a vocal trio.', '三个人正好凑个三重唱。'],
      ['三殺這段，剪接師別剪啊！', 'Dear editors, leave all three in.', '这段三杀，剪辑师别动刀啊！'],
      [
        '同個名字念三遍，快繞口了。',
        'Try saying that name three times fast.',
        '这名字连念三遍，舌头都打结了。',
      ],
      ['數到三才喊停，來得及嗎？', 'Was I supposed to say stop on three?', '数到三才喊停，还来得及吗？'],
    ],
    [
      ['第三個也倒！我直接跳起來！', 'Third one down! I’m out of my seat!', '第三个也倒了！我直接蹦起来了！'],
      ['三殺！這下誰還敢上去單挑？', 'Triple kill! Who’d take that duel now?', '三杀！这下谁还敢上去单挑？'],
      ['這波三殺，哪一下最帥？', 'Pick your favorite kill of the three!', '这波三杀，哪一下最帅？'],
      ['先別切畫面，會停在三殺嗎？', 'Stay with this! Does it stop at three?', '先别切镜头，三杀就收手吗？'],
    ],
  ),
  pool(
    [
      ['四殺！現在誰還坐得住？', 'Four! Who’s still in their seat?', '四杀！这谁还坐得住？'],
      ['再一個就是五連了！', 'One more for the penta!', '再拿一个就是五杀了！'],
      ['一人連拿四個，太狠啦！', 'Four in a row for one player! Brutal!', '一个人连拿四个，太狠了！'],
      ['四連響，跟得上節拍嗎？', 'Four beats. Still keeping time?', '连响四声，跟得上拍吗？'],
      ['三殺還嫌少，第四個也拿！', 'A triple wasn’t enough. Make it four!', '三杀还嫌少，第四个也要拿！'],
      ['數到四，我都不敢換氣了！', 'I’m holding my breath at four!', '数到四，我都不敢喘气了！'],
      ['這個四殺，重播要放慢看！', 'Give me that quad in slow motion!', '这波四杀，回放得上慢镜头！'],
    ],
    [
      ['想追第五個，血量允許嗎？', 'Enough health to chase the fifth?', '想追第五个，血量还够吗？'],
      ['四殺打完，先看誰復活了。', 'After four, check who’s back up.', '四杀打完，先看谁复活了。'],
      ['要拚五殺，先把視野做出來。', 'Want the fifth? Get vision first.', '想拿五杀，先把视野铺开。'],
      ['拿了四殺，別忘了看水晶！', 'Four kills. Keep an eye on the crystal!', '四杀到手，别忘了看水晶！'],
      ['追第五個，還是先拆塔？', 'What’s worth more, the fifth or a tower?', '第五个和推塔，哪个更要紧？'],
    ],
    [
      ['四個人，剛好一桌麻將！', 'Four down. That’s a mahjong table!', '四位凑齐，能开桌麻将了！'],
      ['四聲再見，沒空揮手。', 'Four goodbyes, no time to wave.', '四声再见，没空挥手。'],
      ['我小指已經準備好了。', 'My pinky’s ready. Just saying.', '我这小拇指都准备好了。'],
      ['四次了，播報費能按次算嗎？', 'Four calls. Can I get paid per kill?', '都四次了，解说费能按次算吗？'],
    ],
    [
      ['四殺！我可以先喊五嗎？', 'Quad kill! Can I say five yet?', '四杀！我能先喊五吗？'],
      ['第四個倒了，快看小地圖！', 'Four down! Eyes on the minimap!', '第四个倒了，快看小地图！'],
      ['追不追？這個五殺好誘人啊！', 'Risk the chase? That penta’s so tempting!', '追不追？这五杀太诱人了！'],
      ['四殺！我麥克風先拿遠一點！', 'Quad kill! Better move my mic back!', '四杀！我先把麦拿远点！'],
    ],
  ),
  pool(
    [
      ['第五個！真的拿到了！', 'There it is! They got the fifth!', '第五个！还真拿到了！'],
      ['一個人，五連殺！', 'One name on all five kills!', '一个人，连拿五个！'],
      ['一口氣數到五，換你們喊！', 'I counted five. Your turn to scream!', '一口气数到五，该你们喊了！'],
      ['這個五殺，值得全場起立！', 'Everybody up for that penta!', '这波五杀，全场起立！'],
      ['五連到手，這段一定要存！', 'Save that clip! That’s a pentakill!', '五杀到手，这段一定得存！'],
      [
        '從第一個到第五個，停不下來！',
        'From one to five, absolutely unstoppable!',
        '从第一个到第五个，根本停不下来！',
      ],
      ['我不管，再喊一次，五殺！', 'I’m calling it twice! Pentakill!', '我得再喊一遍，五杀！'],
    ],
    [
      ['五殺之後，兵線跟得上嗎？', 'Five kills. Can the waves keep up?', '五杀之后，兵线能跟上吗？'],
      [
        '連拿五個，最早倒的復活了嗎？',
        'Five in a row. Is the first one back?',
        '连拿五个，最早倒的复活了吗？',
      ],
      ['五殺打完，有機會一波嗎？', 'Can they end the game off that penta?', '五杀打完，有机会一波推掉吗？'],
      ['五殺到手，下一件要出什麼？', 'Penta secured. What’s next in the build?', '五杀到手，下一件出什么？'],
      ['拿下五殺，還有多少人能推？', 'After the penta, who’s left to push?', '五杀到手，还有几个人能推？'],
    ],
    [
      ['五根手指，都數完了！', 'Five kills! That’s a whole hand!', '五根手指刚好数完！'],
      ['這五殺，我的麥克風還好嗎？', 'Did my mic survive that penta?', '这波五杀，我的麦还好吗？'],
      ['五殺感言，限時五秒。', 'Five seconds for your pentakill speech.', '五杀感言，限时五秒。'],
      ['這段精華，片名就叫五殺。', 'Call that highlight reel Five.', '这段集锦，片名就叫五杀。'],
    ],
    [
      ['五殺！導播，切我，我跪了！', 'Penta! Cut to me, I’m bowing down!', '五杀！导播切我，我跪了！'],
      ['我以為四殺就很扯了耶！', 'And I thought four was wild!', '我还以为四杀就够离谱了！'],
      ['這五殺，慢動作從頭放！', 'All five in slow motion, from the top!', '这波五杀，从头放慢镜头！'],
      [
        '五殺啦！隔壁棚都聽到了吧！',
        'Pentakill! Did the next studio hear me?',
        '五杀！隔壁演播室都听见了吧！',
      ],
    ],
  ),
]
