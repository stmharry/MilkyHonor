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
    ['少了塔掩護，收兵別站太前面。', 'Less cover now. Farm closer to home.', '少了塔掩护，吃线得往后站。'],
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
    ['店面招租，挑高無限。', 'For rent. Unlimited headroom.', '旺铺招租，抬头见天。'],
    ['塔說想放假，准了。', 'That tower just got its leave approved.', '塔想休假，这回批了。'],
  ],
  [
    ['原址適合開手搖店。', 'Great spot for a bubble tea stand.', '原址正好开家奶茶店。'],
    ['地基留著，樓上全外帶。', 'Foundation stays. Everything else to go.', '地基留下，上面全打包。'],
    ['塔打成碎冰，剛好加進奶茶！', 'Crushed tower instead of crushed ice?', '塔都敲成碎冰了，正好加奶茶里！'],
    ['這杯去冰，順便去塔。', 'No ice, hold the tower.', '这杯去冰，顺便去塔。'],
  ],
)

export const waves = pool(
  [
    ['兩邊同時起跑！', 'Both sides off the mark together!', '两边同时出发！'],
    ['小兵上路，誰先搶到線權？', 'Minions out! Who gets the push?', '小兵出门，谁先抢到线权？'],
    ['腳步聲來了，聽聽這氣勢！', 'Hear that marching beat?', '听听这脚步，多有气势！'],
    ['這波能推多遠？', 'How far can this wave go?', '这波能推到哪儿？'],
    ['換小兵來帶節奏啦！', 'Let the minions set the pace!', '轮到小兵带节奏了！'],
    ['一波兵，能換多少錢？', 'What’s this wave worth in gold?', '这波兵能吃到多少钱？'],
    ['別眨眼，盯緊這波線！', 'Eyes on the wave!', '盯紧这波兵线！'],
  ],
  [
    ['尾刀補得準，金幣拿得多。', 'Clean last hits earn extra gold.', '补好最后一下，金币拿得更多。'],
    ['先清完兵，就能先動。', 'First to clear gets the first move.', '谁先清完线，谁就能先动。'],
    ['回城前算一下兵線到哪了。', 'Time the recall around this wave.', '回城前算好兵线的位置。'],
    ['想推進就跟兵走，別衝過頭。', 'Push with the wave. Don’t outrun it.', '要推就跟着兵走，别冲太快。'],
    ['搶著換血，小心漏了尾刀。', 'Trading can cost you last hits.', '只顾换血，小心漏刀。'],
  ],
  [
    ['小兵準時打卡，全勤。', 'Minions on the march. Perfect attendance.', '小兵准点打卡，一个没少。'],
    ['這班車照樣不賣回程票。', 'Still no return tickets for the minions.', '这趟车照旧只卖单程票。'],
    ['這條路小兵閉著眼都會走。', 'They could walk that lane blindfolded.', '这条路小兵闭眼都认识。'],
    ['這麼守時，鬧鐘該緊張了。', 'My alarm clock could take notes.', '这么准时，闹钟都得拜师。'],
  ],
  [
    ['珍珠剛起鍋，一顆顆排好！', 'Fresh pearls, all lined up!', '珍珠刚出锅，排着队来了！'],
    [
      '小兵排得比買奶茶的還整齊。',
      'Minions queue better than our tea customers.',
      '小兵排得比买奶茶的还齐。',
    ],
    ['兩邊同時搖好，默契真好。', 'Both tea shakers finish in perfect sync.', '两边奶茶同时摇好，真有默契。'],
    ['兵線能續杯，奶茶可以嗎？', 'Free refills on minions. What about tea?', '兵线能续杯，奶茶能续吗？'],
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
    ['下一攤順路吃，少繞一圈。', 'Chain nearby camps to cut travel time.', '就近刷下一组，省点赶路时间。'],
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
    ['野區這張菜單會自己走。', 'The menu out here moves.', '这儿的菜还会跑。'],
    ['野生動物導覽，到此結束。', 'That concludes our wildlife tour.', '本次野生动物观光到此结束。'],
    ['想拍照的，下次請早。', 'Wanted a photo? Come earlier next time.', '想拍照的，下回请早。'],
  ],
  [
    ['這裡採茶要帶武器。', 'Tea picking takes weapons out here.', '来这儿采茶得带家伙。'],
    ['野區集點，再蓋一個茶壺章。', 'Another stamp on the jungle tea card.', '野区集点，再盖个茶壶章。'],
    ['這份加料得自己打。', 'You have to fight for these toppings.', '这份小料得自己打。'],
    ['這杯野生的，茶味特別重。', 'Wild jungle tea. Steep stuff.', '这杯是野生茶，味儿够浓。'],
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
    ['這群訪客有預約嗎？', 'Did these visitors make an appointment?', '这拨客人预约了吗？'],
    ['現在裝沒人在家有用嗎？', 'Can we still pretend nobody’s home?', '现在装没人在家还管用吗？'],
    ['請問誰把大門密碼給小兵的？', 'Who gave the minions the door code?', '谁把门锁密码告诉小兵了？'],
  ],
  [
    ['這批奶茶外送，自己會敲門。', 'This tea delivery knocks on its own.', '这批奶茶外卖，自己会敲门。'],
    ['這批小兵要內用，杯子別封！', 'Tea for here! Leave the lids off!', '这波小兵要堂食，先别封口！'],
    ['珍珠塞到吸管口啦！', 'The pearls are clogging the straw!', '珍珠都堵到吸管口了！'],
    ['要打烊了，還來排奶茶？', 'A tea rush at closing time?', '都要关店了，还来排队买奶茶？'],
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
    ['下次搶票拜託你了！', 'Buy my concert tickets next time!', '下回抢票就靠你了！'],
    ['龍坑的門鎖該換了。', 'Time to change the locks on that pit.', '龙坑该换把锁了。'],
    ['頒獎的，獎牌先別刻字啊。', 'Hold off engraving that trophy.', '颁奖的，奖杯先别刻字啊。'],
  ],
  [
    ['珍珠煮了一整鍋，被人端走啦！', 'They stole the whole pot of pearls!', '煮了一锅珍珠，连锅都让人端了！'],
    ['最後一下，杯子直接改姓！', 'One hit changed the name on the cup!', '最后一下，杯子上换名了！'],
    ['別人排隊，這邊取奶茶！', 'They queued. Somebody else got the tea!', '人家排的队，这边取的奶茶！'],
    ['這一口，吸管伸得真遠！', 'That’s one long straw!', '这根吸管伸得够远啊！'],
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
      '兵線帶進去，拆塔也吃得到加成。',
      'Bring a wave. That buff helps siege too.',
      '带兵进塔，推塔也能吃到加成。',
    ],
  ],
  [
    ['暴君的起床氣，全隊平分。', 'Now the whole team woke up cranky!', '暴君的起床气，人人有份。'],
    ['現在才約單挑，真會挑時間。', 'Bit convenient to call for a duel now.', '现在约单挑，真会挑时候啊。'],
    ['防具部門，今天要加班了。', 'Overtime for the armor department.', '护甲厂今天得加班了。'],
    ['現在申請休戰，誰會簽？', 'Who’s signing a truce right now?', '现在提停战，谁肯签字？'],
  ],
  [
    ['全隊加料，不另收費！', 'Extra toppings for the whole team!', '全队免费加料！'],
    ['這回連吸管都能戳痛人。', 'Even the straws might sting now.', '这下拿吸管戳都疼了。'],
    [
      '全隊奶茶都點特濃，誰睡得著？',
      'Extra strong tea all round. Who needs sleep?',
      '全队奶茶都要特浓，还睡得着吗？',
    ],
    ['秘方公開，茶裡多一匙火氣。', 'Secret ingredient? A spoonful of rage.', '秘方揭晓，茶里多放一勺火气。'],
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
    [
      '主宰這張奶茶單，三個地址。',
      'One tea order, three delivery addresses.',
      '主宰一单奶茶，得送三个地址。',
    ],
    ['兵線通通升大杯！', 'Time to supersize those waves!', '兵线统统升大杯！'],
    [
      '這批援軍，杯架放不下。',
      'Try fitting those reinforcements in a cupholder.',
      '这批援兵，杯托可装不下。',
    ],
    ['這麼大的珍珠，吸管得多粗？', 'What size straw fits pearls that big?', '这么大的珍珠，得用多粗的吸管？'],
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
    ['少吃一攤，升級可能就慢一步。', 'Losing a camp can delay a level.', '少刷一组，升级可能就慢一步。'],
    [
      '搶完再貪一攤，當心被包夾。',
      'Get greedy and you risk getting surrounded.',
      '抢完再贪一组，小心被包夹。',
    ],
    ['附近有人，爆發得留著收野。', 'Save burst for contested camps.', '附近有人，留点爆发收野。'],
    ['被搶先看兵線，別一頭追進去。', 'Check the lanes before chasing a thief.', '被抢先看兵线，别闷头追。'],
  ],
  [
    ['野區要裝門鈴了。', 'That jungle needs a doorbell.', '野区该装门铃了。'],
    ['冰箱貼名字也沒用。', 'So much for fridge labels.', '冰箱里贴了名也防不住。'],
    ['偷吃記得擦嘴。', 'Wipe off the crumbs!', '偷吃可得擦嘴啊。'],
    ['剛剛誰的口袋沒拉好？', 'Who left a pocket unzipped?', '刚才谁兜里的拉链没拉好？'],
  ],
  [
    ['這杯寫誰的名字啊？', 'Whose name was on that tea?', '奶茶杯上写的谁呀？'],
    ['順手還拿了吸管！', 'Even took the straw!', '吸管都顺走了！'],
    ['這顆珍珠撈得巧。', 'What a scoop on that last pearl!', '这颗珍珠捞得真巧。'],
    ['奶蓋怎麼少了一口？', 'Who skimmed the foam off my tea?', '奶盖怎么少了一口？'],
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
    ['先斷兵線，塔就能多撐一會。', 'Cut the wave to buy the tower time.', '先断兵线，给塔多争取点时间。'],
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
      '守塔站側邊，別跟兵一起吃招。',
      'Stand apart from the wave to dodge splash.',
      '守塔往侧边站，别跟兵一起吃技能。',
    ],
  ],
  [
    ['現在買保險來得及嗎？', 'Too late for insurance?', '这会儿投保还行吗？'],
    ['誰來扶一下？', 'Somebody prop it up!', '快来个人扶一把！'],
    ['這個門牌先用鉛筆寫。', 'Pencil in that address for now.', '这门牌号先用铅笔写吧。'],
    ['安全帽戴好，小心落磚。', 'Hard hats on. Mind the falling bricks.', '安全帽戴好，留神掉砖。'],
  ],
  [
    ['塔皮比封膜還薄！', 'That tower’s thinner than a bubble tea lid!', '这塔比奶茶封口膜还薄！'],
    ['吸管能當鷹架嗎？', 'Can we use straws for scaffolding?', '吸管能当脚手架吗？'],
    ['這塔搖得比雪克杯還兇！', 'That tower shakes harder than a tea shaker!', '这塔晃得比奶茶摇杯还厉害！'],
    [
      '再敲下去，冰塊都要變冰沙了。',
      'Keep pounding and we’ll have a slushie.',
      '再敲下去，冰块都要成冰沙了。',
    ],
  ],
)

export const epics = pool(
  [
    ['河道這一分，誰能拿走？', 'Who takes the prize on the river?', '河道这份大礼，谁能拿走？'],
    ['有沒有人要來搶？', 'Anyone going for the steal?', '有人要来抢吗？'],
    ['這下龍坑有戲看了！', 'Now we’ve got action in the pit!', '这下龙坑有戏看了！'],
    ['打到底，還是回頭接團？', 'Finish it or turn and fight?', '打到底，还是回头接团？'],
    ['盯緊血條，別漏看最後一下！', 'Watch that bar! Don’t miss the finish!', '盯紧血条，别错过最后一下！'],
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
    ['龍坑的門票有含意外險嗎？', 'Does pit admission include insurance?', '龙坑门票含意外险吗？'],
    ['大餐上桌，誰敢動筷？', 'Feast’s on. Who digs in?', '菜上齐了，谁敢动筷？'],
    ['旁邊的草，你最好只是草。', 'That bush had better be just a bush.', '旁边的草，你最好只是草。'],
    ['河道禁止釣魚，抓龍可以嗎？', 'No fishing. Does this count?', '河道禁止钓鱼，抓龙行吗？'],
  ],
  [
    ['最後一口誰喝？', 'Who gets the last sip?', '最后一口归谁？'],
    ['我的吸管都咬扁了。', 'I’m chewing through my straw.', '吸管都让我咬扁了。'],
    [
      '小心有人自備杯子來分茶！',
      'Watch for strangers bringing their own cups!',
      '小心有人自带杯子来分奶茶！',
    ],
    ['龍坑這壺茶，火候要抓準。', 'Timing is everything with this brew.', '龙坑这壶茶，得把握好火候。'],
  ],
)

export const rallies = pool(
  [
    ['單挑要變熱鬧了！', 'This duel’s about to get crowded!', '这场单挑要热闹了！'],
    ['小兵有靠山了！', 'Backup for the little guys!', '小兵也有大哥罩了！'],
    ['看好下一波的排頭！', 'Watch who leads the next wave!', '看好下波领头的是谁！'],
    ['中間這顆，拿得好！', 'Big pickup in the middle!', '中间这枚符文，拿得漂亮！'],
    ['這會是決勝的一波嗎？', 'Could this be the deciding wave?', '这会是决胜的一波吗？'],
    ['下一波，要一路推到底嗎？', 'Can the next push go all the way?', '下一波能一口气推到底吗？'],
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
    ['小兵請保鑣，誰付的錢？', 'Who hired the minions a bodyguard?', '小兵请保镖，谁掏的钱？'],
    [
      '這位陪練，體格有點超標。',
      'That sparring partner looks a weight class up.',
      '这位陪练，体格有点超标。',
    ],
  ],
  [
    ['一人份奶茶，給兩支吸管？', 'One milk tea, two straws?', '一人份奶茶，给两根吸管？'],
    ['下杯限定，免費加大！', 'Free upsize on the next cup only!', '仅限下一杯，免费升大杯！'],
    ['這顆珍珠大到得用湯匙撈！', 'We’ll need a spoon for that pearl!', '这颗珍珠大得用勺子捞！'],
    ['先鋒可不排隊，直接到櫃檯！', 'Straight to the tea counter. No queue!', '先锋可不排队，直奔奶茶柜台！'],
  ],
)
