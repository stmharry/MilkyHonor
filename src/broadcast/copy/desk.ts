import { pool } from './pool.ts'

export const family = pool(
  [
    [
      '奶蛙教我數連拳。一、二，第三拳把麥克風打飛啦！',
      'Milky Frog taught me to count punches. One, two, there goes the mic!',
      '奶蛙教我数连拳。一、二，第三拳把话筒打飞了！',
    ],
    [
      '奶魚要帶大家唱副歌，河岸這邊準備好了嗎？',
      'Milky Fish is taking the chorus. Riverbank, can we hear you?',
      '奶鱼领唱副歌，河边的朋友们准备好了吗？',
    ],
    [
      '奶兔要跟攝影師賽跑，你猜攝影師得先跑幾秒？',
      'How much of a head start does our camera crew need to beat Milky Rabbit?',
      '奶兔要跟摄像师赛跑，你说摄像师得先跑几秒？',
    ],
    [
      '小奶蛙第一次當主播，試音就喊了三次漂亮！',
      'Little Milky Frog on mic check. What a play! What a play! What a play!',
      '小奶蛙头一回当解说，试麦就喊了三声好操作！',
    ],
    [
      '奶雞說加油要用丹田。來，後排的，換你們了！',
      'Milky Rooster says cheer from the gut. Back row, let’s hear it!',
      '奶鸡说加油得气沉丹田。来，后排的朋友喊一个！',
    ],
    [
      '奶豆把自己彈上看台，說要親自帶人浪！',
      'Milky Bean bounced into the stands to start the wave in person!',
      '奶豆把自己弹上看台，亲自带头玩人浪！',
    ],
    [
      '奶狗一聽到加油聲，尾巴就開始幫忙打拍子！',
      'Every time the crowd chants, Milky Dog keeps the beat with that tail!',
      '只要一听见助威声，奶狗的尾巴就跟着打拍子！',
    ],
    [
      '奶貓選精彩重播有個原則。一定要有慢動作回頭！',
      'Milky Cat has one rule for highlights. Show the turn in slow motion!',
      '奶猫挑精彩回放就一条。回头那一下必须给慢镜头！',
    ],
    [
      '奶粉一叉腰，對面打人都小力了。這姿勢我也要學！',
      'Milky Powder strikes a pose and enemies hit softer. Teach me that one!',
      '奶粉一叉腰，对面打人都没劲了。这招我也要学！',
    ],
    ['奶蛙的立牌傳到第幾間學校了？這一棒交給看台！', 'Who has the Milky Frog campus cutout? Pass it to the stands!', '奶蛙的立牌传到第几所学校了？这一棒交给看台！'],
    ['聽！植奶運動會的百米決賽，連裁判都在追奶兔！', 'Even the ref is chasing Milky Rabbit in the hundred meters!', '听！植奶运动会的百米决赛，连裁判都在追奶兔！'],
    ['奶蛋來主持選擇你的奶伴，兩個選項都是牠！', 'Pick a Milkmate, says Milky Egg. Both choices are Egg!', '奶蛋来主持选择你的奶伴，两个选项都是它！'],
    ['奶蛙找到媽媽了！尋親隊，今天換你們坐第一排！', 'Milky Frog found Mom! Front row seats for the search party!', '奶蛙找到妈妈了！寻亲队，今天换你们坐第一排！'],
    ['奶豆要撐竿跳！竿還在原地，豆先飛了！', 'Milky Bean takes the pole vault! The pole never left the ground!', '奶豆要撑竿跳！竿还在原地，豆先飞了！'],
    ['美術館開門！蒙娜麗蛙笑了，傳給下一位看！', 'The gallery is open! Mona Froga smiled. Pass it on!', '美术馆开门！蒙娜丽蛙笑了，传给下一位看！'],
    ['全網呼叫奶家人！聽得到的捧著肚子喊一聲！', 'Calling all Milkmates! Hands on bellies, let me hear you!', '全网呼叫奶家人！听得到的捧着肚子喊一声！'],
    ['黃色三幻神點名！奶蛙、牛來、肥嘟嘟袋鼠！', 'Roll call for the golden trio! Milky Frog, Niu Lai and Chubby Roo!', '黄色三幻神点名！奶蛙、牛来、肥嘟嘟袋鼠！'],
  ],
  [
    [
      '奶蛙站著不動兩秒，看似發呆，下一拳可是會緩速的。',
      'Milky Frog stands still for two quiet seconds. That next punch slows you.',
      '奶蛙停手站两秒，看着像发呆，下一拳可带减速。',
    ],
    [
      '跟奶魚賽跑，別讓牠挑場地。牠在河道會加速。',
      'Never let Milky Fish pick the racetrack. That river gives a speed boost.',
      '跟奶鱼赛跑可别让它挑场地。它在河道里有加速。',
    ],
    [
      '奶鼠撒錢，別往正中間搶。那裡挨一下最痛。',
      'When Milky Mouse sprays coins, step aside. The center hits hardest.',
      '奶鼠撒钱可别往正中间挤。那儿伤害最高。',
    ],
    [
      '奶蛙翻滾那一秒先忍住，打下去小心被反暈。',
      'Give Milky Frog a second after the roll. Hit too soon and you risk a stun.',
      '奶蛙翻滚那一秒先停手，贴脸打容易被反晕。',
    ],
    [
      '奶魚一潛水就點不到了。大招留到牠冒頭再交。',
      'Can’t target Milky Fish underwater. Save that ult until the fins pop up.',
      '奶鱼潜水就选不中了。大招等它露头再交。',
    ],
    [
      '奶鼠的金幣雨越下越痛。撿零錢的事，等雨停再說。',
      'Milky Mouse’s coin showers hit harder each time. Save the change for later.',
      '奶鼠的金币雨一波比一波疼。捡钱的事，等雨停再说。',
    ],
    ['奶蛙學期末考，塔下誰先進？答小兵的同學一百分！', 'Milky Frog finals. Who dives first? Full marks for minions!', '奶蛙学期末考，塔下谁先进？答小兵的同学一百分！'],
    ['豆奶的限奶酶要疊滿三層。第三口，附近一起中毒。', 'Soy Milk needs three doses. The third poisons the whole group.', '豆奶的限奶酶要叠满三层。第三口，附近一起中毒。'],
    ['奶魚的神奈川大浪要結冰了，別擠在圈裡拍照。', 'Milky Fish freezes the Great Wave. Skip the group photo in there.', '奶鱼的神奈川大浪要结冰了，别挤在圈里拍照。'],
    ['奶雞第四下鬧鈴變形，站在旁邊也會被吵醒。', 'Milky Rooster hits snooze three times. The fourth wakes the neighbors.', '奶鸡第四下闹铃变形，站在旁边也会被吵醒。'],
    ['奶屎的草叢地雷有味道，繞道走能省一個淨化。', 'Milky Poo has scented mines. A detour could save your Cleanse.', '奶屎的草丛地雷有味道，绕道走能省一个净化。'],
    ['選奶蛙還是奶蛋？一個砸進場，一個保你再起！', 'Milky Frog or Milky Egg? One dives, one revives!', '选奶蛙还是奶蛋？一个砸进场，一个保你再起！'],
    ['選奶蛙還是豆奶？前面出拳，後面熬湯，兩個都要。', 'Milky Frog or Soy Milk? A punch and soup to go, please.', '选奶蛙还是豆奶？前面出拳，后面熬汤，两个都要。'],
  ],
  [
    [
      '奶蛋說想要護盾就靠過來。射手，聽到沒？',
      'Milky Egg says to come closer for a shield. Did the marksman hear that?',
      '奶蛋说想要护盾就靠过来。射手，听见没？',
    ],
    [
      '奶貓自告奮勇顧滑鼠。滑鼠現在下落不明。',
      'Milky Cat offered to watch my mouse. The mouse is missing.',
      '奶猫主动帮我看着鼠标。现在鼠标下落不明。',
    ],
    [
      '奶狗聽到要練走位，叼著牽繩就來了。',
      'I said we’d work on footwork. Milky Dog brought the leash.',
      '奶狗一听要练走位，立马把牵引绳叼来了。',
    ],
    [
      '奶瓶普攻三下就能補血。前排數得比牠還認真。',
      'Milky Bottle heals on every third basic attack. The front line counts aloud.',
      '奶瓶普攻三下就能回血。前排数得比它还认真。',
    ],
    [
      '奶雞說明天清晨練唱。家族群組全員靜音。',
      'Milky Rooster scheduled choir practice at dawn. The family chat went silent.',
      '奶鸡说明早天一亮就练嗓。家族群集体开了免打扰。',
    ],
    ['最唐的晚餐還沒開席，奶鼠已經把帳分六期了。', 'Dinner has yet to start and Milky Mouse has split the bill six ways.', '最唐的晚餐还没开席，奶鼠已经把账分六期了。'],
    ['說好的星月奶蛙夜，月亮被誰拿去當技能指示圈了？', 'Starry Frog Night lost its moon. Who used it as an aim marker?', '说好的星月奶蛙夜，月亮被谁拿去当技能指示圈了？'],
    ['輪到桌子跳繩了。導播，你先把我的水拿走。', 'The desk is skipping rope next. Can somebody grab my water?', '轮到桌子跳绳了。导播，你先把我的水拿走。'],
    ['這才是賽博誦經，五個人一起念等我大招。', 'A digital chant. Five voices, all saying wait for my ult.', '这才是赛博诵经，五个人一起念等我大招。'],
    ['選奶蛙還是奶茶？等一下，怎麼多了三個選項？', 'Milky Frog or Milk Tea? Wait, who added three more choices?', '选奶蛙还是奶茶？等一下，怎么多了三个选项？'],
  ],
  [
    [
      '奶鼠滑完攻速會變快。導播，慢動作靠你了。',
      'Milky Mouse fires faster after a slide. Good luck keeping up, camera crew.',
      '奶鼠滑完攻速会变快。导播，慢镜头就靠你了。',
    ],
    [
      '奶貓最愛幫人拍背。拍一下，暴擊。',
      'Milky Cat loves a good pat on the back. Critical hit.',
      '奶猫就爱拍人后背。拍一下，暴击。',
    ],
    [
      '奶豆滾過來了怎麼辦？站成一排就能一起飛。',
      'Milky Bean rolling your way? Line up if you’d all like a flying lesson.',
      '奶豆滚过来怎么办？站成一排就能一起上天。',
    ],
    [
      '奶魚的水箭會穿人。躲隊友後面，剛好湊一對。',
      'Hide behind a teammate and Milky Fish can hit you both with one arrow.',
      '奶鱼的水箭能穿人。躲队友后面，正好凑一对。',
    ],
    [
      '我們主播台也有分工。我喊開，搭檔喊退。',
      'We split duties on the desk. I call the engage. My partner calls retreat.',
      '解说席也有分工。我喊开团，搭档喊撤。',
    ],
    ['二零二四年十月二日，星野畸變起源。奶蛙笑到今天。', 'That October second filter gave Milky Frog a permanent grin.', '二零二四年十月二日，星野畸变起源。奶蛙笑到今天。'],
    ['奶蛙向日葵會轉頭。太陽在哪？攝影機那邊。', 'Sunflowers follow the sun. Milky Frog follows the camera.', '奶蛙向日葵会转头。太阳在哪？摄像机那边。'],
    ['看台在玩合成大奶蛙。兩張我的票能合成包廂嗎？', 'The stands are merging frogs. Can I merge two tickets into a suite?', '看台在玩合成大奶蛙。两张我的票能合成包厢吗？'],
    ['流動性奶龍今天到哪一站？校園立牌接力還沒停。', 'Where’s the roaming dragon today? The campus cutout relay goes on.', '流动性奶龙今天到哪一站？校园立牌接力还没停。'],
    ['豆奶的論文題目，限奶酶制裁噬奶體的DNA。', 'Soy Milk wrote a thesis on enzymes versus dairy virus DNA.', '豆奶的论文题目，限奶酶制裁噬奶体的DNA。'],
  ],
)

export const scoreboard = pool(
  [
    ['導播，下一波跟緊這位！', 'Camera crew, stick with this one!', '导播，下波镜头跟紧这位！'],
    ['猜猜看，哪一欄會先跳？', 'Which number ticks up next?', '猜猜看，哪一栏会先变？'],
    ['這名字，大家先記起來！', 'Remember that name, folks!', '大伙儿记住这个名字！'],
    ['這一欄值得畫個圈！', 'Circle that line for me!', '这栏得画个圈！'],
    ['來點掌聲，讓本人聽到！', 'Make some noise for that player!', '来点掌声，让选手听见！'],
    ['下波還能再添一筆嗎？', 'Can they add to that in the next fight?', '下波还能再添一笔吗？'],
    ['換你當教練，這表現給幾分？', 'Coach, what grade are we giving that?', '你当教练，这表现打几分？'],
  ],
  [
    ['再看拆塔貢獻，才看得完整。', 'Check tower damage for the full picture.', '再看推塔贡献才全面。'],
    ['走位躲掉幾招，這裡看不出來。', 'That stat line leaves out the dodges.', '走位躲了几招，面板可看不出。'],
    [
      '還得對照裝備，才知道能不能打。',
      'Check the builds before picking a fight.',
      '能不能打，还得对比装备。',
    ],
    ['下次交手，留意進場時機。', 'Watch the timing on the next engage.', '下波交手，留意进场时机。'],
    ['想抓這位，先騙出保命招。', 'Want that pick? Bait out the escape first.', '想抓这位，先骗掉保命技能。'],
  ],
  [
    ['這張成績單，家長請簽名。', 'Get a parent to sign that report card.', '这张成绩单，家长签个字。'],
    ['數字記好了，等一下抽考。', 'Remember those numbers. Quiz later.', '记住这几个数，待会儿抽查。'],
    ['小兵想問，牠的戰績呢？', 'A minion would like to see its stats.', '小兵问，它的战绩呢？'],
    ['這行念完，數學老師放心了。', 'My math teacher can relax now.', '念完这行，数学老师放心了。'],
  ],
  [
    ['幫忙擋招算哪一欄？', 'Which column counts hits taken for teammates?', '帮人挡技能算哪一栏？'],
    ['我喊得這麼大聲，沒助攻喔？', 'All that yelling and I get no assist?', '我喊这么大声，没助攻吗？'],
    ['下波誰敢先找這位單挑？', 'Any volunteers for a duel?', '下波谁敢找这位单挑？'],
    ['戰績先收，別擋到走位！', 'Stats down! I want to see the footwork!', '面板先收了，别挡着看走位！'],
  ],
)

export const earnings = pool(
  [
    ['賺錢榜，榜首在這！', 'There’s your top earner!', '赚钱榜头名在这儿！'],
    ['下一件會出什麼？來猜！', 'Guess the next item!', '猜猜看，下件出什么？'],
    ['這筆錢能換到一座塔嗎？', 'Can they turn that gold into a tower?', '这笔钱能换座塔吗？'],
    ['來，鏡頭給一下裝備欄！', 'Let’s see those item slots!', '来，给个装备栏特写！'],
    ['領先這邊，能把差距拉大嗎？', 'Can they stretch that lead?', '领先这边能把差距拉开吗？'],
    ['發育有了，打團呢？', 'Great farm. How about the teamfight?', '发育有了，团战呢？'],
    ['下一波兵，誰能全收？', 'Who’s cashing in on the next wave?', '下波兵的钱谁能全收？'],
    ['妙哇！挖到金礦啦！', 'Frogtastic! They struck gold!', '妙哇！挖到金矿啦！'],
  ],
  [
    ['有經濟，裝備也要跟上。', 'Check if the items match the income.', '经济上来了，装备也得跟上。'],
    [
      '算一下，還差幾波兵能合大裝？',
      'How many waves until that item comes online?',
      '再清几波线能合出大件？',
    ],
    [
      '先看等級，有錢也怕差一等。',
      'Check levels too. One level can swing it.',
      '还得看等级，差一级就可能打不过。',
    ],
    ['別為了多賺一點賠上一波兵。', 'Don’t drop a wave for loose change.', '别贪小钱亏掉一波线。'],
    [
      '大裝先成形，就有機會搶節奏。',
      'Finish an item first and force the issue.',
      '先做出大件就有机会抢节奏。',
    ],
    ['再算一題，還差幾刀出大件？', 'How many last hits to the next big buy?', '再算一题，还差几刀出大件？'],
  ],
  [
    ['數到手痠算職業傷害嗎？', 'Does counting coins qualify as a workout?', '数钱手酸算工伤吗？'],
    ['奶鼠說要收顧問費。', 'Milky Mouse wants a consulting fee.', '奶鼠说得收笔顾问费。'],
    ['請問這份工作還有缺嗎？', 'Are they hiring by any chance?', '请问这活儿还招人吗？'],
    ['我念的是收入，別找我借錢。', 'I just read the figures. No loans.', '我就报个数，别找我借钱。'],
    ['錢還在包裡，立牌先漲價了。', 'Their cutout just got more expensive.', '钱还在包里，立牌先涨价了。'],
  ],
  [
    ['刺客看完，會想找誰？', 'Who catches the assassin’s eye now?', '刺客看完，想去找谁？'],
    ['小兵說，這也有牠一份功勞。', 'The minions would like some credit.', '小兵说，这也有它一份功劳。'],
    ['錢再多，走位還是得自己來。', 'Gold won’t dodge skill shots for you.', '钱再多，走位还得靠自己。'],
    ['下波要比裝備還是比手速？', 'Next fight, better items or faster hands?', '下波拼装备还是拼手速？'],
    ['這筆錢能合成幾隻大奶蛙？', 'How many giant frogs can that buy?', '这笔钱能合成几只大奶蛙？'],
  ],
)

export const comebacks = pool(
  [
    ['落後那麼多，還真追過去了！', 'From that far down to out in front!', '落后那么多，还真追过去了！'],
    ['剛剛誰說沒機會了？', 'Who counted them out?', '刚才谁说没机会了？'],
    ['一路追到反超，掌聲給下去！', 'From behind to the lead! Give it up!', '一路追到反超，掌声在哪儿！'],
    ['這口氣，終於吐出來了！', 'Now you can breathe again!', '这口气总算顺过来了！'],
    [
      '這段重播，我要從落後開始看！',
      'Run that back from the biggest deficit!',
      '这段回放，从落后最多那儿放！',
    ],
    ['這才叫打不倒！', 'That’s how you stay in a game!', '这就叫打不垮！'],
    ['扛過來了，接下來敢壓嗎？', 'They weathered the storm. Time to push?', '扛过来了，接下来敢压吗？'],
    ['這波非常安迪！比分翻過來啦！', 'That was peak Andy! What a turn!', '这波非常安迪！比分翻过来啦！'],
    ['逆轉考滿分，交卷！', 'Full marks for the comeback!', '逆转考满分，交卷！'],
  ],
  [
    ['剛追回來，別急著越塔。', 'Back in front. No need to dive.', '刚追回来，先别急着越塔。'],
    ['先把兵線推出去，穩住優勢。', 'Push the wave out to secure that lead.', '先把线推出去，稳住优势。'],
    ['輪到對面急了，等他先出手。', 'Let the other side force a play now.', '轮到对面着急了，等他先动手。'],
    [
      '反超之後，先看大招轉好沒。',
      'Check those ult timers before pressing on.',
      '反超之后，先看大招好了没。',
    ],
    ['能逼回城，就有空檔拆塔。', 'Force a recall and look for tower damage.', '能逼回城，就有空挡磨塔。'],
    ['先別忙著加冕，看下一波兵！', 'Save the crown. Watch that next wave!', '先别忙着加冕，看下一波兵！'],
  ],
  [
    ['劇本借我一下，結局得擦掉。', 'Pass the script. I need an eraser.', '剧本借我，结局得重写。'],
    ['追到車尾，順便超車！', 'Caught the bus and passed it!', '追上车尾，顺手超了个车！'],
    ['奶蛙，你下巴掉了。', 'Milky Frog, pick your jaw up.', '奶蛙，下巴收一收。'],
    [
      '先別播片尾曲，還有下一集！',
      'Hold the credits! We’ve got another episode!',
      '片尾曲先停停，还有下一集！',
    ],
    ['剛才誰說穩了？錯了蛙！', 'Who called it early? Oops, frog!', '刚才谁说稳了？错了蛙！'],
  ],
  [
    ['追過去啦！誰還坐得住？', 'Back on top! Who’s still sitting down?', '反超了！谁还坐得住？'],
    ['說要冷靜的那位，麥克風拿遠點。', 'Whoever yelled stay calm, back off the mic.', '喊冷静的那位，麦拿远点。'],
    ['換你指揮，趁勢開團嗎？', 'Your call. Force a fight while they’re reeling?', '换你指挥，趁势开团吗？'],
    ['這下換哪邊不敢探草了？', 'Who’s afraid to check the brush now?', '这下换哪边不敢探草了？'],
    ['蒙娜麗蛙都換邊笑了。', 'Even Mona Froga switched sides.', '蒙娜丽蛙都换边笑了。'],
  ],
)

export const leadChanges = pool(
  [
    ['領先換邊，這下有得看了！', 'The lead flips! Now we’ve got a game!', '领先换边，这下有看头了！'],
    ['換人領跑，能守多久？', 'New leader! How long can they hold on?', '换人领跑，能守多久？'],
    ['金幣一算，超車啦！', 'Count it up! They’ve edged ahead!', '金币一算，超车了！'],
    ['下一波會不會又換邊？', 'Could it flip again next wave?', '下波会不会又换回来？'],
    ['剛才還在追，現在換人追了！', 'Now the chaser gets chased!', '刚才还在追，现在换人追了！'],
    ['看經濟欄，位置對調了！', 'Look at the gold! They’ve traded places!', '看经济栏，位置对调了！'],
    ['換到前面了，敢不敢踩油門？', 'Out in front! Do they hit the gas?', '冲到前面了，敢不敢加速？'],
  ],
  [
    ['經濟反超，裝備也跟上了嗎？', 'Ahead in gold. Ahead in items too?', '经济反超，装备也跟上了吗？'],
    ['搶到線權，才好把差距拉開。', 'Get lane priority to widen the gap.', '抢到线权才好拉开差距。'],
    [
      '先看血量，再決定要不要壓。',
      'Check health bars before pushing that lead.',
      '先看血量，再决定要不要压。',
    ],
    ['守方清掉兵線，就能拖時間。', 'Clear the wave to stall the push.', '防守方清掉兵线就能拖时间。'],
    ['追人之前，先想想會漏幾隻兵。', 'Don’t lose farm chasing a kill.', '追人之前，先想想会漏几个兵。'],
  ],
  [
    ['金幣也會跳槽喔？', 'Even the gold switched teams!', '金币也要跳槽吗？'],
    ['第一名的椅子坐得熱嗎？', 'Will that seat stay warm for long?', '第一这位子能坐热吗？'],
    ['奶鼠，算盤先別收。', 'Leave the abacus out, Milky Mouse.', '奶鼠，算盘先别收啊。'],
    ['剛寫好的排名，橡皮擦呢？', 'I just wrote that down. Where’s my eraser?', '排名刚写好，橡皮呢？'],
  ],
  [
    ['欸，我才眨個眼就換人了！', 'I blinked and we’ve got a new leader!', '哎，我才眨了下眼就换人了！'],
    ['兩邊加油團，換你們交手！', 'Fan sections, your turn to clash!', '两边助威团，轮到你们交手了！'],
    ['領先了！誰敢先踩進河道？', 'New leader! Who steps into the river first?', '反超了！谁敢先进河道？'],
    ['我要講快一點，怕又換邊。', 'Better talk fast before it flips again.', '我得说快点，怕又换边。'],
  ],
)

export const welcomes = pool(
  [
    ['來，前排幫你留好了！', 'Come on in. Saved you a front row seat!', '来啦，前排给你留着呢！'],
    ['嗨，今天想幫哪邊加油？', 'Hey there! Who are we cheering for?', '嗨，今天给哪边加油呀？'],
    ['藍方紅方，來比一下音量！', 'Blue fans, red fans, who’s louder?', '蓝方红方，比比谁嗓门大！'],
    ['剛進來的朋友，一起看操作！', 'Just tuning in? Let’s see those moves!', '刚来的朋友，一起看操作！'],
    ['坐這邊，加油不用小聲！', 'Sit by me. Cheering’s encouraged!', '坐这儿，敞开嗓子喊！'],
    [
      '老朋友新朋友，一起喊起來！',
      'First time or longtime fan, let’s hear you!',
      '新朋友老朋友，一起喊起来！',
    ],
    ['今天誰會打出招牌操作？', 'Who’s got a signature play for us today?', '今天谁能秀出招牌操作？'],
    ['報告！奶蛙就位，麥也開了！', 'Frog reporting in! The mic is live!', '报告！奶蛙就位，麦也开了！'],
    ['全網呼叫奶家人，開打啦！', 'Calling all Milkmates! Game on!', '全网呼叫奶家人，开打啦！'],
  ],
  [
    [
      '一起看兵線，誰能先推先動？',
      'Watch the wave with me. Who gets first move?',
      '一起看兵线，谁能先清先动？',
    ],
    [
      '看比賽有一招，先瞄小地圖。',
      'Here’s a viewing tip. Start with the minimap.',
      '看比赛有一招，先瞄小地图。',
    ],
    ['來猜猜，誰會先交保命招？', 'Call it now. Who burns an escape first?', '来猜猜，谁会先交保命技能？'],
    [
      '跟我看走位，注意誰在騙招。',
      'Watch the footwork. Who’s baiting a spell?',
      '跟我看走位，注意谁在骗技能。',
    ],
    ['想看懂換血？先看小兵有幾隻。', 'Want to read a trade? Count the minions.', '想看懂换血？先数数小兵。'],
    ['選擇你的奶伴，先看他去哪路！', 'Pick a Milkmate. Watch their lane first!', '选择你的奶伴，先看他去哪路！'],
  ],
  [
    ['放心，坐這裡不會被塔打。', 'Relax. These seats are outside tower range.', '放心，坐这儿防御塔打不着。'],
    [
      '奶蛙說別緊張。牠在跟自己講。',
      'Milky Frog says relax. He’s talking to himself.',
      '奶蛙说别紧张。它在劝自己。',
    ],
    ['走道在左邊，閃現省下來。', 'Aisle’s on the left. Save your Flash.', '过道在左边，省个闪现。'],
    [
      '歡迎入座，草叢那排不保證安全。',
      'Welcome! Sit in the brush at your own risk.',
      '欢迎入座，草丛那排可不保安全。',
    ],
    ['不是奶家人的不讓進？我帶了票！', 'Milkmates only? I brought tickets!', '不是奶家人的不让进？我带了票！'],
  ],
  [
    ['來得正好，幫我盯一下側邊！', 'Right on time! Watch the flank for me!', '来得正好，帮我盯着侧翼！'],
    ['坐我旁邊，開團記得叫我！', 'Sit here. Nudge me when they engage!', '坐我旁边，开团记得叫我！'],
    ['歡迎！今天想看誰秀走位？', 'Welcome! Whose footwork are we watching?', '欢迎！今天想看谁秀走位？'],
    ['剛來的當裁判，我有偏心嗎？', 'New here? Be honest. Do I sound biased?', '刚来的评评理，我偏心了吗？'],
    ['先說好，笑到發抖別怪鏡頭。', 'If the camera shakes, I’m laughing.', '先说好，笑到发抖别怪镜头。'],
  ],
)

export const victories = pool(
  [
    ['水晶爆開，掌聲給贏家！', 'The crystal explodes! Applause for the winners!', '水晶爆开，掌声送给赢家！'],
    ['聽這聲音，水晶碎啦！', 'Hear that crack? The crystal just shattered!', '听这声儿，水晶碎了！'],
    [
      '水晶炸裂，這一刻盡情喊吧！',
      'Crystal blown apart! Let me hear you roar!',
      '水晶炸裂，这一刻尽情欢呼吧！',
    ],
    ['最後一下，水晶應聲而碎！', 'One last hit and the crystal shatters!', '最后一击，水晶应声而碎！'],
    ['水晶碎滿地，漂亮收尾！', 'Crystal in pieces! What a finish!', '水晶碎了一地，漂亮收尾！'],
    [
      '水晶崩了，兩邊都值得掌聲！',
      'The crystal crumbles! Cheers for both sides!',
      '水晶崩了，掌声送给双方！',
    ],
    ['水晶炸開那一幕，再來一次！', 'Show me that crystal exploding again!', '水晶炸开的瞬间，再放一遍！'],
    ['水晶碎了！奶破龍加冕典禮開始！', 'Crystal down! Crown the Milk Emperor!', '水晶碎了！奶破龙加冕典礼开始！'],
    ['水晶炸開！這波非常安迪！', 'Crystal burst! Peak Andy right there!', '水晶炸开！这波非常安迪！'],
  ],
  [
    [
      '水晶碎了，回頭看最後一波兵。',
      'Crystal shattered! Let’s review that last wave.',
      '水晶碎了，回头看最后一波线。',
    ],
    [
      '水晶打爆！能拆家就別追人。',
      'Crystal smashed! Take the base over the chase.',
      '水晶打爆！能拆家就别追人。',
    ],
    [
      '水晶炸了，防線從哪裡破的？',
      'Crystal blown apart! Where did the defense crack?',
      '水晶炸了，防线从哪儿破的？',
    ],
    [
      '水晶碎了！人頭數決定不了勝負。',
      'Crystal shattered! Kills alone don’t win games.',
      '水晶碎了！人头数决定不了胜负。',
    ],
    [
      '水晶爆了！這波進場值得細看。',
      'Crystal explodes! Watch that last approach closely.',
      '水晶爆了！这波进场值得细看。',
    ],
    ['兵到塔倒，水晶交卷，一百分！', 'Wave in. Tower out. Crystal down. Full marks!', '兵到塔倒，水晶交卷，一百分！'],
  ],
  [
    ['水晶碎了，掃把誰拿？', 'Crystal shattered! Who’s got the broom?', '水晶碎了，谁去拿扫帚？'],
    [
      '水晶炸了，保固有含這個嗎？',
      'Crystal exploded! Does the warranty cover that?',
      '水晶炸了，这个在保修范围内吗？',
    ],
    [
      '水晶碎成這樣，拼圖高手請上場。',
      'Crystal in pieces! Any puzzle fans here?',
      '水晶碎成这样，拼图高手请出列。',
    ],
    ['水晶爆了，奶貓說牠沒碰。', 'Crystal smashed! Milky Cat denies everything.', '水晶炸了，奶猫说它没碰。'],
    ['水晶說錯了蛙，重考得等下一局。', 'Crystal flunked. Resit next game!', '水晶说错了蛙，重考得等下一局。'],
  ],
  [
    ['水晶爆啦！我可以眨眼了嗎？', 'Crystal down! Can I blink now?', '水晶炸了！我能眨眼了吗？'],
    ['水晶碎了！最後一下誰打的？', 'Crystal gone! Who landed the final hit?', '水晶碎了！最后一下谁打的？'],
    ['水晶爆了！小兵也來鞠個躬！', 'Crystal down! Minions, take a bow!', '水晶炸了！小兵也来谢个幕！'],
    ['水晶碎啦！換看台放大招！', 'Crystal shattered! Crowd, let’s hear your ult!', '水晶碎了！轮到看台放大招！'],
    ['水晶的碎光，剛好畫成星月奶蛙夜。', 'Crystal dust paints a Starry Frog Night.', '水晶的碎光，刚好画成星月奶蛙夜。'],
  ],
)
