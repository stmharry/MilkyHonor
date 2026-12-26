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
      '奶粉要挑戰單手舉獎盃。誰要來當獎盃？',
      'Milky Powder wants to lift the trophy one-handed. Who wants to be the trophy?',
      '奶粉要挑战单手举杯。谁来当奖杯？',
    ],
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
  ],
  [
    [
      '奶蛋今天戴兩頂安全帽，說是雙黃。',
      'Milky Egg brought two helmets. Double yolk, apparently.',
      '奶蛋今天戴了两顶头盔，说是双黄。',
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
      '奶瓶說自己很有分寸。瓶身上真的有刻度。',
      'Milky Bottle knows where to draw the line. It’s marked on the side.',
      '奶瓶说自己很有分寸。瓶身上还真有刻度。',
    ],
    [
      '奶雞說明天清晨練唱。家族群組全員靜音。',
      'Milky Rooster scheduled choir practice at dawn. The family chat went silent.',
      '奶鸡说明早天一亮就练嗓。家族群集体开了免打扰。',
    ],
  ],
  [
    [
      '奶鼠負責分帳，每個人都欠牠一顆珍珠。',
      'Milky Mouse split the bill. Somehow everyone owes a pearl.',
      '奶鼠负责分账，算完每人都欠它一颗珍珠。',
    ],
    [
      '奶貓的飲料要去冰。冰塊都被牠撥到地上了。',
      'Milky Cat orders every drink without ice. The ice is on the floor.',
      '奶猫的饮料要去冰。冰块全让它扒拉到地上了。',
    ],
    [
      '奶豆在杯底開會，議題是吸管太細。',
      'Milky Bean called a meeting at the bottom of the cup. Wider straws, please.',
      '奶豆在杯底开会，讨论吸管太细的问题。',
    ],
    [
      '奶魚說珍奶要少冰，游起來才不會撞頭。',
      'Less ice in Milky Fish’s bubble tea, please. More room to swim.',
      '奶鱼点饮料要少冰，游起来才不撞头。',
    ],
    [
      '家族點了半糖，另一半被誰藏起來了？',
      'The family ordered half sugar. Who’s hiding the other half?',
      '全家都点了半糖，另一半让谁藏起来了？',
    ],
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
    ['這杯的比例，記下來了。', 'Got those milk tea ratios written down.', '这杯奶茶的配比记下了。'],
    ['這份戰績配幾分糖？', 'How sweet do you take those stats?', '这份战绩配几分糖啊？'],
    ['店員問，哪個數字是冰量？', 'Which number tells me how much ice?', '店员问，哪个数是冰量？'],
    [
      '一殺加一顆珍珠，這杯你喝嗎？',
      'One pearl per kill. Would you drink it?',
      '一杀加一颗珍珠，这杯你喝吗？',
    ],
  ],
)

export const earnings = pool(
  [
    ['賺錢榜，榜首在這！', 'There’s your top earner!', '赚钱榜头名在这儿！'],
    ['下一件會出什麼？來猜！', 'Call the next item! What’s the buy?', '猜猜看，下件出什么？'],
    ['這筆錢能換到一座塔嗎？', 'Can they turn that gold into a tower?', '这笔钱能换座塔吗？'],
    ['來，鏡頭給一下裝備欄！', 'Let’s see those item slots!', '来，给个装备栏特写！'],
    ['領先這邊，能把差距拉大嗎？', 'Can they stretch that lead?', '领先这边能把差距拉开吗？'],
    ['賺錢有一套，花錢呢？', 'We’ve seen the income. How about the spending?', '会赚钱，还得看会不会花！'],
    ['下一波兵，誰能全收？', 'Who’s cashing in on the next wave?', '下波兵的钱谁能全收？'],
  ],
  [
    ['金幣得換成裝備才有戰力。', 'Gold only hits hard once you spend it.', '金币换成装备才有战斗力。'],
    [
      '算一下，還差幾波兵能合大裝？',
      'How many waves until that item comes online?',
      '再吃几波线能合出大件？',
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
  ],
  [
    ['數到手痠算職業傷害嗎？', 'Does counting coins qualify as a workout?', '数钱手酸算工伤吗？'],
    ['奶鼠說要收顧問費。', 'Milky Mouse wants a consulting fee.', '奶鼠说得收笔顾问费。'],
    ['請問這份工作還有缺嗎？', 'Are they hiring by any chance?', '请问这活儿还招人吗？'],
    ['我念的是收入，別找我借錢。', 'I just read the figures. No loans.', '我就报个数，别找我借钱。'],
  ],
  [
    ['加珍珠應該不用想了。', 'Go on, get the extra pearls.', '加份珍珠不用犹豫了。'],
    ['這能換幾杯大杯珍奶？', 'How many large bubble teas is that?', '这够换几杯大杯珍珠奶茶？'],
    ['下次訂飲料，知道找誰了。', 'Found our sponsor for the next boba run.', '下次拼奶茶，知道找谁请了。'],
    ['奶茶店要開放金幣付款了嗎？', 'Does the tea shop take gold yet?', '奶茶店能用金币结账了吗？'],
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
  ],
  [
    ['杯底那顆珍珠，浮上來了！', 'That last pearl just floated to the top!', '杯底那颗珍珠浮上来了！'],
    ['等這口回甘，值得啦！', 'That tea took its time turning sweet!', '等的就是这口回甘！'],
    ['以為見底，原來還能續杯！', 'Thought the tea was gone? Free refill!', '以为喝光了，还能续杯！'],
    [
      '這波翻身，奶茶都灑出來了！',
      'What a turnaround! There goes my milk tea!',
      '这一翻身，奶茶都洒出来了！',
    ],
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
    ['守方清掉兵線，就能拖時間。', 'Clear the wave to buy time on defense.', '防守方清掉兵线就能拖时间。'],
    ['能吃兵就好，別為追人漏經濟。', 'Don’t lose farm chasing a kill.', '别光顾着追人，把兵漏了。'],
  ],
  [
    ['金幣也會跳槽喔？', 'Even the gold switched teams!', '金币也要跳槽吗？'],
    ['第一名的椅子坐得熱嗎？', 'Will that seat stay warm for long?', '第一这位子能坐热吗？'],
    ['奶鼠，算盤先別收。', 'Leave the abacus out, Milky Mouse.', '奶鼠，算盘先别收啊。'],
    ['剛寫好的排名，橡皮擦呢？', 'I just wrote that down. Where’s my eraser?', '排名刚写好，橡皮呢？'],
  ],
  [
    ['珍奶換人請，別點錯單！', 'New leader buys the boba!', '珍珠奶茶换人请了！'],
    ['茶搖兩下，金幣就換邊了！', 'Two shakes of the tea and the lead flips!', '奶茶晃两下，金币就换边了！'],
    ['領先的那杯，杯套換顏色了！', 'The leader’s tea needs a new sleeve!', '领先那杯奶茶，杯套换色了！'],
    ['吸管轉個方向，換邊喝！', 'Spin the straw! Other side gets a sip!', '吸管转个向，换边喝！'],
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
  ],
  [
    ['放心，坐這裡不會被塔打。', 'Relax. These seats are outside tower range.', '放心，坐这儿防御塔打不着。'],
    [
      '奶蛙說別緊張。牠在跟自己講。',
      'Milky Frog says relax. He’s talking to himself.',
      '奶蛙说别紧张。它在劝自己。',
    ],
    ['看台免門票，別交閃現進來。', 'Free admission. Save your Flash.', '看台免门票，别交闪现进来。'],
    [
      '歡迎入座，草叢那排不保證安全。',
      'Welcome! Sit in the brush at your own risk.',
      '欢迎入座，草丛那排可不保安全。',
    ],
  ],
  [
    ['茶剛泡好，一起看比賽！', 'Tea’s fresh. Let’s catch the action!', '茶刚泡好，一起看比赛吧！'],
    ['歡迎入座，吸管自己拿喔！', 'Grab a seat and a straw!', '欢迎入座，吸管在手边！'],
    ['來杯半糖，配一場好比賽！', 'Half the sugar, all the action. Welcome!', '来杯半糖，配场好比赛！'],
    ['來得剛好，分你一口珍奶！', 'Perfect timing. Want some bubble tea?', '来得正好，分你一口珍珠奶茶！'],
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
  ],
  [
    ['水晶碎了，碎冰不加價！', 'Crystal shattered. Crushed ice is on the house!', '水晶碎了，碎冰免费加！'],
    ['水晶變碎冰，誰點的去冰？', 'Crystal crushed! Who ordered no ice?', '水晶成了碎冰，谁点的去冰？'],
    [
      '水晶打成碎冰，這杯敬贏家！',
      'Crystal crushed into ice! Toast the winners!',
      '水晶打成碎冰，这杯敬赢家！',
    ],
    [
      '水晶碎啦，碎冰多到能開店！',
      'Crystal shattered! Enough ice to open a tea shop!',
      '水晶碎啦，碎冰够开家奶茶店了！',
    ],
  ],
)
