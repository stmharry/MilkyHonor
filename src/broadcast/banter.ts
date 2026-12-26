import type { Words } from '../sim/types.ts'

export const exits: Words[] = [
  ['回泉水補個冰。', 'Back to the fountain for ice.', '回泉水补个冰。'],
  ['這杯算外帶。', 'Make that one to go.', '这杯算外带。'],
  ['復活倒數，免排隊。', 'Respawn timer. No appointment needed.', '复活倒数，免排队。'],
  ['吸管還插著。', 'Straw still in the cup.', '吸管还插着。'],
  ['泉水那頭，已經幫忙留位。', 'The fountain saved a seat.', '泉水那头，已经帮忙留位。'],
  ['人走了，冰塊還在轉。', 'Gone before the ice stopped spinning.', '人走了，冰块还在转。'],
]
export const solos: Words[] = [
  ['一人份，沒分杯。', 'Single serving. No sharing.', '一人份，没分杯。'],
  ['助攻欄，交白卷。', 'The assist column pleads the fifth.', '助攻栏，交白卷。'],
  ['一根吸管就夠。', 'One straw was plenty.', '一根吸管就够。'],
  ['自己點單，自己取餐。', 'Ordered and collected in person.', '自己点单，自己取餐。'],
  ['這筆賞金不必拆帳。', 'No need to split the tip.', '这笔赏金不必拆账。'],
  ['隊友只負責鼓掌。', 'The team supplied the applause.', '队友只负责鼓掌。'],
]
export const towers: Words[] = [
  ['拆掉一座，視野開闊多了。', 'Lovely view. Used to be a tower.', '拆掉一座，视野开阔多了。'],
  ['前方施工完畢，請通行。', 'Roadworks complete. Lane open.', '前方施工完毕，请通行。'],
  ['原址適合開飲料店。', 'Great spot for a tea stand.', '原址适合开饮料店。'],
  ['塔說想放假，准了。', 'That tower just got its leave approved.', '塔说想放假，准了。'],
  ['地基還在，樓上全外帶。', 'Foundation stays. Everything else to go.', '地基还在，楼上全外带。'],
  ['少了一座塔，多了一個路口。', 'One less tower. One more way in.', '少了一座塔，多了一个路口。'],
]
export const waves: Words[] = [
  ['小兵出發，沒人請假。', 'Minions on the march. Perfect attendance.', '小兵出发，没人请假。'],
  [
    '兵線準時到班，防禦塔請簽收。',
    'Fresh wave. Delivery to the nearest tower.',
    '兵线准时到班，防御塔请签收。',
  ],
  [
    '小兵又來了。這次也沒帶回程票。',
    'More minions. Still no return tickets.',
    '小兵又来了。这次也没带回程票。',
  ],
  [
    '小兵排得比取餐隊伍還整齊。',
    'The minions queue better than our customers.',
    '小兵排得比取餐队伍还整齐。',
  ],
  ['這批剛出爐，還冒著熱氣。', 'Fresh batch out. Still steaming.', '这批刚出炉，还冒着热气。'],
  ['又一班小兵，終點站是水晶。', 'All aboard. Next stop, the crystal.', '又一班小兵，终点站是水晶。'],
]
export const camps: Record<string, Words> = {
  red: ['拿到紅增益，這杯燙口。', 'Red buff. Served piping hot.', '拿到红增益，这杯烫口。'],
  blue: ['拿到藍增益，回魔續杯。', 'Blue buff. Free mana refills.', '拿到蓝增益，回魔续杯。'],
  sprite: ['收下河蟹，摸魚時間結束。', 'Crab caught slacking. Break over.', '收下河蟹，摸鱼时间结束。'],
  boar: ['收下奶豬，撲滿又重了。', 'Milk Boar down. Heavier piggy bank.', '收下奶猪，扑满又重了。'],
  wisp: ['收下奶精，茶色淡了點。', 'Cream Wisp down. Tea looks lighter.', '收下奶精，茶色淡了点。'],
}

export const jungle: Words[] = [
  ['野區開張。', 'Jungle shop is open.', '野区开张。'],
  ['打野的收據又長了一截。', 'Another line on the jungle receipt.', '打野的收据又长了一截。'],
  ['山裡的零錢最好賺？', 'Easy money in the woods?', '山里的零钱最好赚？'],
  ['這一攤先收了。', 'That stall just sold out.', '这一摊先收了。'],
  ['草叢旁邊也能集點。', 'Another stamp on the jungle loyalty card.', '草丛旁边也能集点。'],
  ['野餐籃又滿了。', 'Picnic basket topped up.', '野餐篮又满了。'],
]
export const firstBlood: Words[] = [
  ['第一杯，還沒封膜。', 'First cup. Lid still off.', '第一杯，还没封膜。'],
  ['開張了，誰去掛紅布條？', 'Open for business. Who brought the ribbon?', '开张了，谁去挂红布条？'],
  ['第一張發票，開給泉水。', 'First receipt goes to the fountain.', '第一张发票，开给泉水。'],
  ['茶還沒涼，首殺到帳。', 'First bounty while the tea is hot.', '茶还没凉，首杀到账。'],
  ['開局第一口，有點嗆。', 'Bit of a kick to that first sip.', '开局第一口，有点呛。'],
  ['第一位客人，請領號碼牌。', 'Customer number one, take a ticket.', '第一位客人，请领号码牌。'],
]
export const ambush: Words[] = [
  ['草會咬人。', 'The grass bites.', '草会咬人。'],
  ['草裡藏的可不是茶葉。', 'Those leaves had teeth.', '草里藏的可不是茶叶。'],
  ['路邊試喝，代價一條命。', 'Free roadside sample. Cost one life.', '路边试喝，代价一条命。'],
  ['這片草，剛才是不是笑了？', 'Did that bush just giggle?', '这片草，刚才是不是笑了？'],
  ['下次先用吸管探草。', 'Check the brush with a straw next time.', '下次先用吸管探草。'],
  ['等了半天，終於有人踩單。', 'All that waiting for one walk-in.', '等了半天，终于有人踩单。'],
]
export const multiKills: Words[][] = [
  [
    ['第二杯不用等。', 'No wait for the second cup.', '第二杯不用等。'],
    ['買一送一，泉水限定。', 'Two for one at the fountain.', '买一送一，泉水限定。'],
    ['一手一杯，剛剛好。', 'One in each hand. Perfect.', '一手一杯，刚刚好。'],
    ['兩個座位一起空了。', 'Two seats just opened up.', '两个座位一起空了。'],
    ['第一口還沒嚥，第二口來了。', 'Two sips without a breath.', '第一口还没咽，第二口来了。'],
    ['雙倍濃縮，今晚別想睡。', 'Double shot. Good luck sleeping.', '双倍浓缩，今晚别想睡。'],
  ],
  [
    ['第三杯得靠下巴夾。', 'Third cup tucked under the chin.', '第三杯得靠下巴夹。'],
    ['三杯連發，封膜機冒煙了。', 'Three in a row. The sealer is smoking.', '三杯连发，封膜机冒烟了。'],
    ['三人同行，一起回城。', 'Party of three, straight home.', '三人同行，一起回城。'],
    ['一杯茶，三份料。', 'One tea, three toppings.', '一杯茶，三份料。'],
    ['三張椅子，泉水併桌。', 'Pull up three chairs at the fountain.', '三张椅子，泉水拼桌。'],
    ['三連響，收銀機按不過來。', 'Three dings. The till can’t keep up.', '三连响，收银机按不过来。'],
  ],
  [
    ['四杯裝滿，提袋要破了。', 'Four cups. The bag is giving way.', '四杯装满，提袋要破了。'],
    ['四格杯架全滿。', 'All four slots in the tray are full.', '四格杯架全满。'],
    ['四個回家，誰來關店？', 'Four sent home. Who closes up?', '四个回家，谁来关店？'],
    ['四杯下肚，還喝得下嗎？', 'Four down. Room for more?', '四杯下肚，还喝得下吗？'],
    ['差一杯就能換大獎。', 'One stamp away from the grand prize.', '差一杯就能换大奖。'],
    ['四聲再見，沒空揮手。', 'Four goodbyes, no time to wave.', '四声再见，没空挥手。'],
  ],
  [
    ['五杯全包，今天這桌我請！', 'All five! This round is on me!', '五杯全包，今天这桌我请！'],
    ['一個人扛走全家桶！', 'The whole family bucket, single-handed!', '一个人扛走全家桶！'],
    ['五顆珍珠，一口吸完！', 'Five pearls in a single sip!', '五颗珍珠，一口吸完！'],
    ['集滿五點，店長親自鼓掌！', 'Five stamps! Even the manager is clapping!', '集满五点，店长亲自鼓掌！'],
    ['全桌結帳，一個人買單！', 'One hero picked up the whole tab!', '全桌结账，一个人买单！'],
    ['第五杯封膜，這張單裱起來！', 'Fifth cup sealed. Frame that receipt!', '第五杯封膜，这张单裱起来！'],
  ],
]

export const family: Words[] = [
  [
    '奶蛙說只喝一小口。池塘水位降了。',
    'Milky Frog took one little sip. The pond got shallower.',
    '奶蛙说只喝一小口。池塘水位降了。',
  ],
  [
    '奶鼠負責分帳，每個人都欠牠一顆珍珠。',
    'Milky Mouse split the bill. Somehow everyone owes a pearl.',
    '奶鼠负责分账，每个人都欠它一颗珍珠。',
  ],
  [
    '奶貓要去冰，因為冰塊都被牠撥到地上了。',
    'Milky Cat takes it without ice. The ice is on the floor.',
    '奶猫要去冰，因为冰块都被它拨到地上了。',
  ],
  [
    '奶兔外送快到什麼程度？門鈴還沒響，吸管已經插好了。',
    'Milky Rabbit delivers so fast the straw goes in before the bell rings.',
    '奶兔外卖快到什么程度？门铃还没响，吸管已经插好了。',
  ],
  [
    '奶狗聽見「走位」，叼著牽繩就來了。',
    'Tell Milky Dog to walk it off and out comes the leash.',
    '奶狗听见“走位”，叼着牵绳就来了。',
  ],
  [
    '奶魚的招牌歌，水裡聽是立體聲。',
    'Milky Fish sings in stereo if you put both ears underwater.',
    '奶鱼的招牌歌，水里听是立体声。',
  ],
  [
    '奶雞堅持清晨開店。家族群組全員靜音。',
    'Milky Rooster wants to open at dawn. The family chat is on mute.',
    '奶鸡坚持清晨开店。家族群全员静音。',
  ],
  [
    '奶粉怕下雨，一出門就結團。',
    'Milky Powder hates rain. One drop and it’s all clumps.',
    '奶粉怕下雨，一出门就结块。',
  ],
  [
    '奶瓶說自己很有分寸。瓶身上真的有刻度。',
    'Milky Bottle knows where to draw the line. It’s marked on the side.',
    '奶瓶说自己很有分寸。瓶身上真的有刻度。',
  ],
  [
    '奶蛋今天戴兩頂安全帽，說是雙黃。',
    'Milky Egg brought two helmets. Double yolk, apparently.',
    '奶蛋今天戴两顶安全帽，说是双黄。',
  ],
  [
    '奶豆去泡溫泉，老闆默默拿出了糖水。',
    'Milky Bean booked a hot spring. The host brought syrup.',
    '奶豆去泡温泉，老板默默拿出了糖水。',
  ],
  [
    '奶茶表演大變珍珠。觀眾的杯子都空了。',
    'Milk Tea made the pearls disappear. Check your cups.',
    '奶茶表演大变珍珠。观众的杯子都空了。',
  ],
  [
    '家族合照，奶蛙又跳出畫面了。',
    'Family photo retake. Milky Frog jumped out of frame again.',
    '家族合照，奶蛙又跳出画面了。',
  ],
  [
    '奶鼠說存錢要從小做起，先把找零藏起來。',
    'Milky Mouse starts small with savings. There goes the change.',
    '奶鼠说存钱要从小做起，先把零钱藏起来。',
  ],
  [
    '奶貓要求換杯子。其實牠只想要紙箱。',
    'Milky Cat ordered a new cup for the box it comes in.',
    '奶猫要求换杯子。其实它只想要纸箱。',
  ],
  [
    '奶兔說月亮上也能送。運費另計。',
    'Milky Rabbit delivers to the moon. Shipping costs extra.',
    '奶兔说月亮上也能送。运费另计。',
  ],
  [
    '奶狗看店，客人每來一次就多一個好朋友。',
    'Every customer is a new best friend on Milky Dog’s shift.',
    '奶狗看店，客人每来一次就多一个好朋友。',
  ],
  [
    '奶魚說要少冰，游起來才不會撞頭。',
    'Less ice for Milky Fish. More room to swim.',
    '奶鱼说要少冰，游起来才不会撞头。',
  ],
  [
    '奶雞練唱，隔壁整條街都省了鬧鐘。',
    'Milky Rooster rehearses. The whole street saves on alarm clocks.',
    '奶鸡练唱，隔壁整条街都省了闹钟。',
  ],
  [
    '奶粉自帶量匙，連掌聲都要兩平匙。',
    'Milky Powder would like two level scoops of applause.',
    '奶粉自带量勺，连掌声都要两平勺。',
  ],
  [
    '奶瓶一緊張就冒泡，想裝鎮定有點難。',
    'Milky Bottle bubbles under pressure. Terrible poker face.',
    '奶瓶一紧张就冒泡，想装镇定有点难。',
  ],
  [
    '奶蛋說笑話要輕一點，自己會先笑裂。',
    'Go easy on the jokes. Milky Egg cracks up first.',
    '奶蛋说笑话要轻一点，自己会先笑裂。',
  ],
  [
    '奶豆在杯底開會，議題是吸管太細。',
    'Milky Bean called a meeting at the bottom of the cup. Wider straws, please.',
    '奶豆在杯底开会，议题是吸管太细。',
  ],
  [
    '家族點了半糖，另一半被誰藏起來了？',
    'The family ordered half sugar. Who’s hiding the other half?',
    '家族点了半糖，另一半被谁藏起来了？',
  ],
]

export const ultimates: Words[] = [
  ['這一招，誰敢接？', 'Who dares catch that?', '这一招，谁敢接？'],
  ['先把杯子放穩！', 'Hang on to your cups!', '先把杯子放稳！'],
  ['壓箱底的招式亮出來了！', 'The big guns are out!', '压箱底的招式亮出来了！'],
  ['這下得看走位了！', 'Time for fancy footwork!', '这下得看走位了！'],
]
export const fights: Words[] = [
  ['吸管往哪插都能碰到人！', 'No room to swing a straw!', '吸管往哪插都能碰到人！'],
  ['誰先交出保命招？', 'Who hits the panic button first?', '谁先交出保命招？'],
  ['這桌要加椅子了！', 'Get more chairs for this table!', '这桌要加椅子了！'],
]
export const duels: Words[] = [
  ['你一拳我一拳，誰先鬆手？', 'Trading blows. Who blinks first?', '你一拳我一拳，谁先松手？'],
  ['兩根吸管搶最後一顆珍珠！', 'Two straws, one pearl left!', '两根吸管抢最后一颗珍珠！'],
  ['誰先退，誰請客？', 'First to back off buys the tea?', '谁先退，谁请客？'],
]
export const purchases: Words[] = [
  ['錢包輕了，拳頭重了。', 'Lighter wallet, heavier punches.', '钱包轻了，拳头重了。'],
  ['這張發票先留著。', 'Keep the receipt for that one.', '这张发票先留着。'],
  ['下波交手看新裝。', 'Watch that upgrade in the next fight.', '下波交手看新装。'],
]
export const escapes: Words[] = [
  ['差點就要交代了。', 'That was close.', '差点就要交代了。'],
  ['這口氣還能撐多久？', 'How long can that last sip last?', '这口气还能撑多久？'],
  ['心跳比封膜機還快。', 'My heart just skipped a beat.', '心跳比封口机还快。'],
]
export const chases: Words[] = [
  ['捧著杯底跑。', 'Running on the last sip.', '捧着杯底跑。'],
  ['再快一步就好！', 'One more burst of speed!', '再快一步就好！'],
  ['回頭看一眼都嫌慢。', 'No time to look back.', '回头看一眼都嫌慢。'],
]

export const pressure: Words[] = [
  ['誰來清線？', 'Who clears the wave?', '谁来清线？'],
  ['這批外送要敲門了。', 'Delivery at the door.', '这批外卖要敲门了。'],
  ['再不回防就得付修理費。', 'Get back or pay for repairs.', '再不回防就得付修理费。'],
]
export const scoreboard: Words[] = [
  ['點單忙不停。', 'Busy shift.', '忙着接单。'],
  ['這張成績單，家長請簽名。', 'Take that report card home.', '这张成绩单，家长请签名。'],
  ['這杯有手感。', 'A steady hand on the shaker.', '这杯有手感。'],
]
export const earnings: Words[] = [
  ['全場首富。', 'Top earner.', '全场首富。'],
  ['錢袋比誰都重。', 'Heaviest purse in the match.', '钱袋比谁都重。'],
  ['這桌最會賺。', 'Biggest payday at the table.', '这桌最会赚。'],
]
