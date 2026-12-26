import { pool } from './pool.ts'

export const towers = pool(
  [
    ['轟一聲，整條路都聽到了！', 'You could hear that down the whole lane!', '轰的一声，整条线都听见了！'],
    ['前面空出好大一塊！', 'Look at all that space!', '前面一下子空出来了！'],
    ['這下誰來擋路？', 'Who blocks the lane now?', '这下谁来拦？'],
    ['漂亮，直搗下一站嗎？', 'Beautiful! Straight on to the next target?', '漂亮！接着往前拆吗？'],
    ['又往水晶靠近一步！', 'One step closer to the crystal!', '离水晶又近了一步！'],
    ['這條路，換誰說了算？', 'Who owns this lane now?', '这条线现在谁说了算？'],
    ['拆得好！兵線可以往前了！', 'Big take! Room for the wave to advance!', '拆得漂亮！兵线能往前压了！'],
  ],
  [
    ['少了塔掩護，收兵別站太前面。', 'Less cover now. Farm closer to home.', '少了塔掩护，清线得往后站。'],
    ['守方得往後找下一個防守點。', 'The defense needs a new line to hold.', '守方得往后找位置接防。'],
    ['要繼續推，先看小兵跟上沒。', 'Check the wave before pushing deeper.', '想接着推，先看兵线跟没跟上。'],
    ['掉塔又掉視野，草叢得小心。', 'Less vision now. Mind the brush.', '塔没了，视野也少了，留神草丛。'],
    [
      '拉長戰線，追太深就難回頭。',
      'Longer lane, longer retreat. Watch the chase.',
      '战线一拉长，追深了就难撤。',
    ],
  ],
  [
    ['風景真好，剛剛有塔擋住。', 'Lovely view. Used to be a tower.', '视野真好，刚才有座塔挡着。'],
    ['塔下集合？改個地點吧。', 'Meet at the tower? New plan.', '塔下集合？换个地儿吧。'],
    ['剛剛還能繞塔，現在繞什麼？', 'Kite around the tower? Which tower?', '刚才还能绕塔，现在绕什么？'],
    ['塔說想放假，准了。', 'That tower just got its leave approved.', '塔想休假，这回批了。'],
  ],
  [
    [
      '導播，塔的特寫只能看重播了。',
      'Want a close-up of the tower? Try the replay.',
      '导播，塔的特写得切回放了。',
    ],
    ['這下連小兵都敢走前面了。', 'Even the minions look brave now.', '这下连小兵都敢走前头了。'],
    ['射手先別笑，側邊誰在看？', 'Easy there, marksman. Who’s watching the flank?', '射手先别乐，侧面谁在盯？'],
    ['守方往後站，對，再往後。', 'Defense, take a step back. Keep going.', '防守的往后站，对，再往后。'],
  ],
)

export const waves = pool(
  [
    ['兩邊同時起跑！', 'Both sides off the mark together!', '两边同时出发！'],
    ['小兵上路，誰先搶到線權？', 'Minions out! Who gets the push?', '小兵出门，谁先抢到线权？'],
    ['腳步聲來了，聽聽這氣勢！', 'Hear that marching beat?', '听听这脚步，多有气势！'],
    ['這波能推多遠？', 'How far can this wave go?', '这波能推到哪儿？'],
    ['換小兵來帶節奏啦！', 'Let the minions set the pace!', '轮到小兵带节奏了！'],
    ['這波尾刀，誰能全拿？', 'Who can land every last hit this wave?', '这波兵，谁能一刀不漏？'],
    ['別眨眼，盯緊這波線！', 'Eyes on the wave!', '盯紧这波兵线！'],
    ['奶植大戰奶屍，小兵打頭陣！', 'Plants versus Milkies! Minions up front!', '奶植大战奶尸，小兵打头阵！'],
  ],
  [
    ['尾刀補得準，金幣拿得多。', 'Clean last hits earn extra gold.', '补好最后一下，金币拿得更多。'],
    ['先清完兵，就能先動。', 'First to clear gets the first move.', '谁先清完线，谁就能先动。'],
    ['回城前算一下兵線到哪了。', 'Time the recall around this wave.', '回城前算好兵线的位置。'],
    ['想推進就跟兵走，別衝過頭。', 'Push with the wave. Don’t outrun it.', '要推就跟着兵走，别冲太快。'],
    ['搶著換血，小心漏了尾刀。', 'Trading can cost you last hits.', '只顾换血，小心漏刀。'],
    ['立牌接力，跟著兵線往前送。', 'Pass the sign. Advance with the wave.', '立牌接力，跟着兵线往前送。'],
  ],
  [
    ['小兵準時打卡，全勤。', 'Minions on the march. Perfect attendance.', '小兵准点打卡，一个没少。'],
    ['小兵不怕死，我比較怕漏兵。', 'Minions fear nothing. I fear missing last hits.', '小兵不怕死，我就怕漏刀。'],
    ['這條路小兵閉著眼都會走。', 'They could walk that lane blindfolded.', '这条路小兵闭眼都认识。'],
    ['這麼守時，鬧鐘該緊張了。', 'My alarm clock could take notes.', '这么准时，闹钟都得拜师。'],
    ['這排隊形，像在等最唐的晚餐。', 'Are they queuing for the Last Supper?', '这排队形，像在等最唐的晚餐。'],
  ],
  [
    ['小兵有看小地圖嗎？我看是沒有。', 'Do minions check the minimap? Doubt it.', '小兵看小地图吗？我看够呛。'],
    ['想回城？先問這波兵准不准。', 'Recalling? Clear it with the minions first.', '想回城？先问这波兵答不答应。'],
    ['兩邊約好見面，地點都不用講。', 'Same place as always. No ping needed.', '两边约好碰头，地点都不用说。'],
    ['這波要控線，手癢也得忍住。', 'Freezing the wave? Sit on those hands.', '想控线？手再痒也得忍住。'],
    ['植奶運動會，接力棒交給誰？', 'Milk Games relay! Who gets the baton?', '植奶运动会，接力棒交给谁？'],
  ],
)

export const jungle = pool(
  [
    ['野區這筆，收得漂亮！', 'Nice haul from the jungle!', '野区这笔，收得漂亮！'],
    ['聽到了嗎？金幣落袋的聲音！', 'Hear those coins hit the bag?', '听见没？金币到账了！'],
    ['錢跟經驗一起拿！', 'Gold and experience in one go!', '金币经验一起收！'],
    ['下一站要往哪走？', 'Where to next?', '下一站往哪儿走？'],
    ['這趟有賺頭！', 'That trip paid off!', '这趟可赚了！'],
    ['收工！接著要抓人嗎？', 'Camp down! Time for a gank?', '刷完了！接下来抓人吗？'],
    ['野區的節奏來了！', 'That’s how you keep the jungle moving!', '野区的节奏起来了！'],
  ],
  [
    [
      '趁野怪還沒生，看看哪路能抓。',
      'Look for a gank before the camp respawns.',
      '趁野怪没刷新，看看哪路能抓。',
    ],
    ['接著刷旁邊那組，省得繞路。', 'Chain nearby camps to cut travel time.', '就近刷下一组，省点赶路时间。'],
    ['記好重生時間，下趟才不白跑。', 'Track the respawn. Save a wasted trip.', '记好刷新时间，下趟别跑空。'],
    [
      '進河道前，先看哪邊有線權。',
      'Check lane priority before entering the river.',
      '进河道前，先看哪边有线权。',
    ],
    ['刷完看血量，再決定要不要打。', 'Check health before taking a fight.', '刷完先看血量，再决定打不打。'],
  ],
  [
    ['這裡踏青還有車馬費。', 'They pay you to hike out here.', '来这儿郊游还给报路费。'],
    ['野怪重生以後，能換鄰居嗎？', 'Can monsters request new neighbors on respawn?', '野怪复活后能换个邻居吗？'],
    ['野生動物導覽，到此結束。', 'That concludes our wildlife tour.', '本次野生动物观光到此结束。'],
    ['想拍照的，下次請早。', 'Wanted a photo? Come earlier next time.', '想拍照的，下回请早。'],
  ],
  [
    ['換我打野，光認路就忙翻了。', 'I’d need a map just to clear camps.', '换我打野，光认路就够忙了。'],
    ['野怪會重生，剛才的時間不會。', 'Camps respawn. Your time doesn’t.', '野怪能刷新，时间可回不来。'],
    [
      '想繞背？先別上對面的小地圖。',
      'Going for a flank? Stay off their minimap.',
      '想绕后？先别上对面的小地图。',
    ],
    ['哪路壓最深？來，自己舉手。', 'Who’s overextended? Show of hands.', '哪路压得最深？来，自己举手。'],
  ],
)

export const pressure = pool(
  [
    ['兵都到門口了！', 'Minions on the doorstep!', '兵都到家门口了！'],
    ['來得及清掉嗎？', 'Can they clear in time?', '还来得及清吗？'],
    ['這波兵，誰敢放著不管？', 'Who dares leave this wave alone?', '这波兵谁敢不管？'],
    ['再往前一步試試看！', 'One more step. Go on!', '有本事再往前一步！'],
    ['小兵也能當主角！', 'Minions in the spotlight!', '小兵也能当主角！'],
    ['守方要怎麼接這波？', 'How does the defense answer this?', '防守方怎么接这波？'],
    ['壓得夠深！有人要跟嗎？', 'Deep push! Anyone following up?', '压得够深！有人跟进吗？'],
  ],
  [
    ['先把兵清光，拆起來就慢了。', 'Clear the wave to cut siege damage.', '先清光兵线，拆起来就慢了。'],
    [
      '別為了追人，放掉門口這波。',
      'Don’t chase and leave this wave unchecked.',
      '别光顾着追人，漏了门口这波。',
    ],
    ['兵還在，正是推進的機會。', 'Push while the minions are in range.', '趁兵线还在，抓紧推进。'],
    ['守方有範圍技就先拿來清兵。', 'Use area damage to thin the wave.', '守方有范围技能就先用来清线。'],
    [
      '留住最後一隻兵，還能多拆幾下。',
      'Keep one minion alive for extra hits.',
      '保住最后一个兵，还能多拆几下。',
    ],
  ],
  [
    ['門鈴快被按壞了。', 'Easy on that doorbell!', '门铃快按坏了。'],
    ['小兵來點名了，誰要答有？', 'Minions are taking attendance. Who’s here?', '小兵来点名了，谁来喊到？'],
    ['現在裝沒人在家有用嗎？', 'Can we still pretend nobody’s home?', '现在装没人在家还管用吗？'],
    ['請問誰把大門密碼給小兵的？', 'Who gave the minions the door code?', '谁把门锁密码告诉小兵了？'],
  ],
  [
    ['別看小兵個頭小，放著試試看。', 'Tiny little minions. Try ignoring them.', '别看小兵个头小，放着试试。'],
    ['追人很帥，回防也可以很帥。', 'Chasing looks cool. So does getting back.', '追人很帅，回防也挺帅。'],
    ['誰有範圍技？現在是才藝時間。', 'Got area damage? It’s your talent show.', '谁有范围技能？该你表演了。'],
    ['這波兵再不清，就要搶鏡了。', 'Clear that wave before it steals the show.', '这波兵再不清，就要抢镜了。'],
  ],
)

export const bossSteals = pool(
  [
    ['這個尾刀，拜託慢動作！', 'Show me that steal in slow motion!', '这记抢龙，得看慢放！'],
    ['最後一下，整個龍坑翻盤！', 'One hit turns the whole pit upside down!', '最后一下，龙坑局势全反了！'],
    ['哇，這也搶得到！', 'How do you even steal that?', '哇，这都能抢到！'],
    ['全隊都要謝謝這一擊！', 'Give it up for that last hit!', '这一击，队友都得说声谢谢！'],
    ['河道最值錢的一下！', 'What a payday off one hit!', '河道里最值钱的一下！'],
    ['有夠敢！這手我給滿分！', 'The nerve! Ten out of ten!', '胆子真大！这波我给满分！'],
    ['我差點把贏家喊反了！', 'I nearly called it for the other side!', '我差点就把赢家喊反了！'],
  ],
  [
    [
      '傷害打得多，還得拿到尾刀。',
      'Top damage means little without the last hit.',
      '伤害打得再多，也得补到最后一下。',
    ],
    ['搶完先看退路，別困在河道。', 'Find an exit before you get boxed in.', '抢完先找退路，别被堵在河道。'],
    ['這筆全隊經濟，落差可大了。', 'That’s a big swing in team gold.', '这笔团队经济，一来一回差大了。'],
    ['想防搶，得先把對手逼出射程。', 'Zone them out before the finish.', '要防抢，就得先把对手逼出射程。'],
    ['收尾的爆發要一起下。', 'Sync the burst to prevent a steal.', '收尾得把爆发伤害打在一起。'],
  ],
  [
    ['打工的跟領薪水的不同隊！', 'Wrong team got the paycheck!', '干活的和领钱的分了两队！'],
    ['這手速，連導播都要跟你學。', 'Our camera crew could use those reflexes.', '这手速，导播都得跟你学。'],
    ['龍坑的門鎖該換了。', 'Time to change the locks on that pit.', '龙坑该换把锁了。'],
    ['頒獎的，獎牌先別刻字啊。', 'Hold off engraving that medal.', '颁奖的，奖牌先别刻字啊。'],
  ],
  [
    [
      '導播，倒帶！我要看哪一格變天。',
      'Rewind! Which frame flipped the whole fight?',
      '导播，倒回去！哪一帧翻的盘？',
    ],
    [
      '龍坑只考一題，誰補到尾刀？',
      'One question on this exam. Who hit last?',
      '龙坑只考一道题，谁补到最后一下？',
    ],
    ['傷害數字很漂亮，錢呢？', 'Lovely damage numbers. Where’s the gold?', '伤害数字挺好看，钱呢？'],
    ['這個結局，連龍都猜不到吧。', 'Even the boss didn’t see that ending coming.', '这结局，连龙都猜不到吧。'],
  ],
)

export const tyrants = pool(
  [
    ['接下來，全隊都打得更痛！', 'Everybody on that side hits harder now!', '接下来，全队伤害都上来了！'],
    ['下一波團戰有看頭了！', 'Now I want to see the next teamfight!', '下波团战有看头了！'],
    ['這股火力，哪一路先試？', 'Which lane gets to test that firepower?', '这份火力，先拿哪路试试？'],
    ['暴君倒下，火氣留下！', 'The Tyrant falls. The fury stays!', '暴君倒了，火气留下了！'],
    ['六十五秒，計時開始！', 'Sixty-five seconds. Clock’s ticking!', '六十五秒，开始计时！'],
    ['還有人敢正面接招嗎？', 'Who wants to face that head-on?', '还有谁敢正面接招？'],
    ['河道這一戰，三路都受惠！', 'One river prize, power for all three lanes!', '河道这一打，三路都受益！'],
    ['前方有龍出沒，所有人立即捧腹大笑！', 'Dragon ahead! Everybody belly laugh!', '前方有龙出没，所有人立即捧腹大笑！'],
    ['暴君醒了，鬧鈴也該下班了！', 'Tyrant’s up! Give the alarm a break!', '暴君醒了，闹铃也该下班了！'],
  ],
  [
    [
      '有增傷，趁這段時間找團打。',
      'Look for a fight while the buff lasts.',
      '趁着伤害加成还在，可以找团打。',
    ],
    [
      '對面想拖，拉開距離等增益退。',
      'Give ground until their buff runs out.',
      '对手可以拉开距离，等增益结束。',
    ],
    ['消耗更痛，先磨血再開。', 'Poke hits harder. Soften them up first.', '消耗更疼，先压血线再开团。'],
    ['傷害加成拿到了，坦度可沒變。', 'Extra damage won’t make you tankier.', '伤害提上去了，身板可没变硬。'],
    [
      '帶兵進塔，拆起來也更快。',
      'Bring a wave. That buff helps siege too.',
      '带兵进塔，推塔也更快。',
    ],
    ['搶到增益，先看哪條路能推。', 'Buff secured. Which lane can they push?', '抢到增益，先看哪条路能推。'],
  ],
  [
    ['暴君的起床氣，全隊平分。', 'Now the whole team woke up cranky!', '暴君的起床气，人人有份。'],
    ['現在才約單挑，真會挑時間。', 'Bit convenient to call for a duel now.', '现在约单挑，真会挑时候啊。'],
    ['防具部門，今天要加班了。', 'Overtime for the armor department.', '护甲厂今天得加班了。'],
    ['現在申請休戰，誰會簽？', 'Who’s signing a truce right now?', '现在提停战，谁肯签字？'],
    ['暴君沒搶到賴床的名額。', 'Tyrant missed out on a lie-in.', '暴君没抢到赖床的名额。'],
  ],
  [
    ['坦克先別急，血條沒跟著變長。', 'Easy, tanks. Same health as before.', '坦克先别急，血条可没变长。'],
    ['射手多點一下，對面多退幾步？', 'One more shot. How far will they back up?', '射手多点一下，对面得退几步？'],
    [
      '對面要拖時間？我幫忙數，六十五。',
      'Stalling it out? I’ll count. Sixty-five…',
      '对面想拖时间？我帮着数，六十五。',
    ],
    ['這時候換血，數學要重算了。', 'Time to redo the math on those trades.', '这时候换血，伤害得重新算了。'],
    ['齁哈哈哈哈！這誰的起床聲？', 'Ho ho ho! Who wakes up like that?', '齁哈哈哈哈！这谁的起床声？'],
  ],
)

export const overlords = pool(
  [
    ['三路都要出先鋒啦！', 'Vanguards coming down all three lanes!', '三路都要出先锋了！'],
    ['這下要先守哪一路？', 'Which lane do you defend first?', '这下先守哪一路？'],
    ['重量級援軍要出動啦！', 'Here come the heavyweights!', '重量级援兵要出动了！'],
    ['下一波出門，排頭換人！', 'New captain at the front of the next wave!', '下一波出门，领头的换人了！'],
    ['推進的號角響了！', 'Sound the charge!', '推进的号角吹响了！'],
    ['看好兵線，重頭戲要來了！', 'Watch the lanes. Here comes the main event!', '盯紧兵线，重头戏要来了！'],
    ['三路一起壓，擋得住嗎？', 'Can they hold a three-lane push?', '三路一起压，能守住吗？'],
  ],
  [
    ['等先鋒進場再壓，拆得更快。', 'Let the Vanguards lead the siege.', '等先锋进场再压，拆得更快。'],
    [
      '先鋒拆建築特別痛，得早點清。',
      'Clear Vanguards early. They shred structures.',
      '先锋拆建筑快，得提前清。',
    ],
    ['盯好邊線，別讓先鋒單帶。', 'Watch the side lanes for stray Vanguards.', '盯住边线，别让先锋单带。'],
    [
      '三路兵線一起到，守方最難分人。',
      'Sync the waves to stretch the defense.',
      '三路线一起到，守方最难分人。',
    ],
    [
      '五十六秒內出兵，都有先鋒。',
      'Vanguards join waves for fifty-six seconds.',
      '五十六秒内出兵，都有先锋。',
    ],
  ],
  [
    ['加班主宰下班，換先鋒打卡。', 'Overlord clocks out. Vanguards clock in.', '主宰下班，先锋接班。'],
    ['守方現在學分身還來得及嗎？', 'Can the defense learn to clone itself?', '守方现在学分身还来得及吗？'],
    [
      '小兵終於能躲到別人後面了。',
      'Minions finally get to hide behind someone.',
      '小兵总算能躲在别人后面了。',
    ],
    ['三條路都得加寬了。', 'We’re going to need wider lanes.', '三条路都得拓宽了。'],
  ],
  [
    ['導播，畫面可以切三格嗎？', 'Can we get a three-way split screen?', '导播，画面能分成三块吗？'],
    [
      '先鋒走哪路？這題可以複選。',
      'Which lane gets a Vanguard? Select all that apply.',
      '先锋走哪路？这题可以多选。',
    ],
    ['守方先分路，別全擠在同一格。', 'Spread out. The minimap has corners too.', '守方先分路，别全挤在一块儿。'],
    ['邊線沒人顧，先鋒可不會客氣。', 'Leave a side lane open. See what happens.', '边线没人管，先锋可不会客气。'],
  ],
)

export const campSteals = pool(
  [
    ['這手也太快了吧！', 'How quick was that?', '这手也太快了吧！'],
    ['欸，最後一下換人了！', 'Wait! Someone else got the last hit!', '哎，最后一下换人了！'],
    ['好一手順手牽羊！', 'What a pickpocket!', '好一手顺手牵羊！'],
    ['野區這筆錢，半路被攔截！', 'Jungle payday intercepted!', '野区这笔钱，半路被截了！'],
    ['這一下，卡得剛剛好！', 'Right on the money!', '这一下，时机卡得真准！'],
    ['猜到誰能收尾了嗎？', 'Did you call that finish?', '猜中谁能收尾了吗？'],
    ['野怪都來不及認人！', 'Even the monster lost track of that one!', '野怪都没看清是谁！'],
  ],
  [
    [
      '拚尾刀，出手時機比總傷害重要。',
      'Timing beats total damage on a camp.',
      '拼最后一下，时机比总伤害重要。',
    ],
    ['少刷一組野，升級可能就慢一步。', 'Losing a camp can delay a level.', '少刷一组，升级可能就慢一步。'],
    [
      '搶完還想繼續刷？小心被包夾。',
      'Stay for another camp and risk getting surrounded.',
      '抢完还想接着刷？当心被包夹。',
    ],
    ['附近有人，爆發得留著收野。', 'Save burst for contested camps.', '附近有人，留点爆发收野。'],
    ['被搶先看兵線，別一頭追進去。', 'Check the lanes before chasing a thief.', '被抢先看兵线，别闷头追。'],
  ],
  [
    ['野區要裝門鈴了。', 'That jungle needs a doorbell.', '野区该装门铃了。'],
    ['野怪很公平，只認最後一下。', 'No favorites here. Last hit wins.', '野怪挺公平，只认最后一下。'],
    ['下次打野，記得偶爾抬個頭。', 'Look up from the camp once in a while.', '下回刷野，记得偶尔抬个头。'],
    ['剛剛誰的口袋沒拉好？', 'Who left a pocket unzipped?', '刚才谁兜里的拉链没拉好？'],
  ],
  [
    ['打野最怕的四個字，差那一下。', 'Four words junglers hate. One hit too late.', '打野最怕四个字，就差一下。'],
    ['慢動作看得清楚，也更心痛。', 'Slow motion makes it clearer. And worse.', '慢放看得更清楚，也更扎心。'],
    ['被搶先冷靜，沒視野別追。', 'Breathe. No vision, no chase.', '被抢先冷静，没视野别追。'],
    ['這下誰要重排打野路線？', 'Who’s redrawing their jungle route now?', '这下谁得重新规划刷野路线？'],
  ],
)

export const sieges = pool(
  [
    ['這座塔還能撐幾下？', 'How many more hits can it take?', '这座塔还能扛几下？'],
    ['守得下來嗎？', 'Can they hold it?', '还能守得住吗？'],
    ['塔還站著，還有機會！', 'Still standing! Still a chance!', '塔还在，就有机会！'],
    ['看塔的血條，別看我！', 'Watch the tower health, not me!', '看塔的血条，别看我！'],
    ['撐住啊，再撐一下！', 'Hang on! Just a little longer!', '顶住啊，再撑一会儿！'],
    ['這塔真的要告急了！', 'That tower is in real trouble!', '这塔真要告急了！'],
    ['現在要硬拆還是先退？', 'Commit to the tower or back off?', '现在硬拆还是先撤？'],
  ],
  [
    ['塔血再少，打人一樣痛。', 'A wounded tower still hits just as hard.', '残血塔打人可一样疼。'],
    ['先斷兵線，塔就能多撐一會。', 'Cut the wave to keep the tower up longer.', '先断兵线，给塔多争取点时间。'],
    [
      '塔下動手，當心塔轉頭打你。',
      'Hit a defender and risk drawing tower fire.',
      '塔下打人，小心塔转头打你。',
    ],
    [
      '拆塔前先看自家小兵的位置。',
      'Check minion range before hitting the tower.',
      '点塔前先看自家小兵的位置。',
    ],
    [
      '守塔站側邊，別跟兵一起中招。',
      'Stand apart from the wave to dodge splash.',
      '守塔往侧边站，别跟兵一起中招。',
    ],
  ],
  [
    ['塔要是能回城，早就回了。', 'That tower would recall if it could.', '塔要是能回城，早就回了。'],
    ['誰來扶一下？', 'Somebody prop it up!', '快来个人扶一把！'],
    ['這個門牌先用鉛筆寫。', 'Pencil in that address for now.', '这门牌号先用铅笔写吧。'],
    ['安全帽戴好，小心落磚。', 'Hard hats on. Mind the falling bricks.', '安全帽戴好，留神掉砖。'],
  ],
  [
    ['塔想退一步，地基不答應。', 'The tower would kite, but it’s rooted.', '塔想往后撤，地基不答应。'],
    ['別光看塔血，小兵剩幾隻？', 'Now count the minions. How many are left?', '别光看塔血，还剩几个兵？'],
    [
      '導播先別切，我要看它能撐多久。',
      'Stay on this shot. How long can it hold?',
      '导播先别切，看它还能撑多久。',
    ],
    ['要越塔？先講好誰扛第一下。', 'Diving? Decide who tanks the first shot.', '要越塔？先说好谁扛第一下。'],
  ],
)

export const epics = pool(
  [
    ['河道這一分，誰能拿走？', 'Who takes the prize on the river?', '河道这份大礼，谁能拿走？'],
    ['有沒有人要來搶？', 'Anyone going for the steal?', '有人要来抢吗？'],
    ['這下龍坑有戲看了！', 'Now we’ve got action in the pit!', '这下龙坑有戏看了！'],
    ['打到底，還是回頭接團？', 'Finish it or turn and fight?', '打到底，还是回头接团？'],
    ['盯緊血條，別漏看最後一下！', 'Watch that health bar! Don’t miss the finish!', '盯紧血条，别错过最后一下！'],
    ['這一隻，兩邊都想要吧？', 'Both sides want this one, right?', '这只谁不想要啊？'],
    ['誰敢來龍坑碰一碰？', 'Who dares contest the pit?', '谁敢来龙坑碰一碰？'],
  ],
  [
    ['留一招爆發收尾，別全交了。', 'Hold some burst for the finish.', '留个爆发收尾，别全交了。'],
    ['懲擊還在嗎？先算好傷害。', 'Smite ready? Check the damage.', '惩击还在吗？先算好伤害。'],
    ['坑外也要看，留意河道入口。', 'Watch the river approaches too.', '坑外也得看，留神河道入口。'],
    ['別拉太遠，脫戰會回血。', 'Don’t pull too far. It can reset and heal.', '别拉太远，脱战会回血。'],
    ['有人來搶就先把人卡在外面。', 'Zone out anyone looking for a steal.', '有人来抢就先把人挡在外面。'],
  ],
  [
    ['進龍坑前，有想過怎麼出來嗎？', 'Anyone plan the exit before going in?', '进龙坑前，想好怎么出来了吗？'],
    ['都盯著龍，誰盯對面打野？', 'Eyes on the boss. Who’s watching their jungler?', '都盯着龙，谁盯对面打野？'],
    ['旁邊的草，你最好只是草。', 'That bush had better be just a bush.', '旁边的草，你最好只是草。'],
    ['龍坑這麼小，變數倒是很多。', 'Tiny pit. Plenty of room for trouble.', '龙坑这么小，变数倒不少。'],
  ],
  [
    [
      '輔助看入口，我負責看熱鬧。',
      'Support, watch the entrance. I’ll watch the drama.',
      '辅助盯入口，我负责看热闹。',
    ],
    ['懲擊還要幾秒？現在可以講了。', 'Smite up soon? Good time to mention it.', '惩击还差几秒？现在可以说了。'],
    [
      '射手站遠點，鏡頭拍得到你。',
      'Keep your range, marksman. You’re still in frame.',
      '射手站远点，镜头拍得到你。',
    ],
    [
      '對面少一個人，草叢多看一眼。',
      'One enemy missing? Check that brush twice.',
      '对面少个人，草丛多看一眼。',
    ],
  ],
)

export const rallies = pool(
  [
    ['單挑要變熱鬧了！', 'This duel’s about to get crowded!', '这场单挑要热闹了！'],
    ['小兵有靠山了！', 'Backup for the little guys!', '小兵也有大哥罩了！'],
    ['看好下一波的排頭！', 'Watch who leads the next wave!', '看好下波领头的是谁！'],
    ['中間這顆，拿得好！', 'Big pickup in the middle!', '中间这枚符文，拿得漂亮！'],
    ['這會是決勝的一波嗎？', 'Could this be the deciding wave?', '这会是决胜的一波吗？'],
    ['下一波，要一路推到底嗎？', 'Can the next push go all the way?', '下一波能直接推到底吗？'],
    ['輪到先鋒秀一手了！', 'Let’s see what that Vanguard can do!', '该先锋露一手了！'],
  ],
  [
    ['只加派一波，別錯過了。', 'Just one reinforced wave. Make it count.', '只加强一波，别错过机会。'],
    ['等先鋒跟上，再一起推。', 'Group up with the Vanguard before pushing.', '等先锋跟上，再一起推。'],
    ['守方要留招，先把先鋒清掉。', 'Save a skill to clear the Vanguard.', '守方得留技能，先清先锋。'],
    [
      '先鋒拆得快，護送到位很關鍵。',
      'Escort the Vanguard. It shreds structures.',
      '先锋拆得快，得一路护送到位。',
    ],
    [
      '下波出兵前，先處理眼前的線。',
      'Clear the lane before reinforcements spawn.',
      '援兵出发前，先处理眼前的兵线。',
    ],
  ],
  [
    ['說好單挑的耶！', 'So much for a duel!', '说好的单挑呢！'],
    ['一條路要塞車啦！', 'One lane. Expect traffic!', '这条路怕是要堵了！'],
    ['小兵有保鑣，那誰保護塔？', 'Minions get a bodyguard. Who guards the tower?', '小兵有保镖，那谁来保塔？'],
    [
      '這位陪練，體格有點超標。',
      'That sparring partner looks a weight class up.',
      '这位陪练，体格有点超标。',
    ],
  ],
  [
    ['單挑可以帶人？先鋒算人嗎？', 'No plus-ones in duels. Do Vanguards count?', '单挑能带人？先锋算人吗？'],
    ['下一波誰帶頭？身高決定。', 'Who leads the next wave? Tallest goes first.', '下波谁带头？按个头排。'],
    ['守方大招先留著，等大咖出場。', 'Save that ult for the big entrance.', '防守方先留大招，等大个子登场。'],
    [
      '就這一波，別讓先鋒自己演完。',
      'One wave only. Don’t let the Vanguard solo it.',
      '就这一波，别让先锋唱独角戏。',
    ],
  ],
)
