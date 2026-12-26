import type { Words } from '../sim/types.ts'

export const exits: Words[] = [
  ['回泉水補個冰。', 'Back to the fountain for ice.', '回泉水补个冰。'],
  ['這杯算外帶。', 'Make that one to go.', '这杯算外带。'],
  ['復活倒數，免排隊。', 'Respawn timer. No appointment needed.', '复活倒数，免排队。'],
  ['吸管還插著。', 'Straw still in the cup.', '吸管还插着。'],
  ['泉水那頭，已經幫忙留位。', 'The fountain saved a seat.', '泉水那头，已经帮忙留位。'],
  ['人走了，冰塊還在轉。', 'Gone before the ice stopped spinning.', '人走了，冰块还在转。'],
  ['回去順便幫我拿張紙巾。', 'Grab me a napkin on the way back.', '回去帮我捎张纸巾。'],
  ['先坐，這杯慢慢喝。', 'Take a seat. Sip slowly.', '坐会儿吧，这杯慢慢喝。'],
  ['畫面怎麼突然去色了？', 'Who turned the color off?', '画面怎么变黑白了？'],
  ['這一趟，泉水直達。', 'Express service to the fountain.', '这班车直达泉水。'],
]
export const solos: Words[] = [
  ['一人份，沒分杯。', 'Single serving. No sharing.', '一人份，没分杯。'],
  ['助攻欄直接留白。', 'The assist column gets a day off.', '助攻栏放假了。'],
  ['一根吸管就夠。', 'One straw was plenty.', '一根吸管就够。'],
  ['自己點單，自己取餐。', 'Ordered and collected in person.', '自己点单，自己取餐。'],
  ['這筆賞金不必拆帳。', 'No need to split the tip.', '这笔赏金不必拆账。'],
  ['掌聲不用分一半。', 'Take the whole bow.', '掌声全归一人。'],
  ['從搖茶到封膜，全包。', 'One pair of hands ran the shop.', '从摇茶到封口，一人全包。'],
  ['單人套餐，吃得真乾淨。', 'A meal for one. Clean plate.', '单人餐吃了个精光。'],
  ['這段重播，鏡頭好切。', 'Easy job for the replay crew.', '这段回放可好剪了。'],
  ['一對一，帳算得真清楚。', 'Settled that one face to face.', '一对一，当面结清。'],
]
export const towers: Words[] = [
  ['拆掉一座，視野開闊多了。', 'Lovely view. Used to be a tower.', '拆掉一座，视野开阔多了。'],
  ['前方施工完畢，請通行。', 'Roadworks complete. Lane open.', '前方施工完毕，请通行。'],
  ['原址適合開飲料店。', 'Great spot for a tea stand.', '原址适合开饮料店。'],
  ['塔說想放假，准了。', 'That tower just got its leave approved.', '塔说想放假，准了。'],
  ['地基還在，樓上全外帶。', 'Foundation stays. Everything else to go.', '地基还在，楼上全外带。'],
  ['少了一座塔，多了一個路口。', 'One less tower. One more way in.', '少了一座塔，多了一个路口。'],
  ['導航可以更新了。', 'Time to update the map.', '导航该更新了。'],
  ['塔下集合？地點改一下。', 'Meet at the tower? New plan.', '塔下集合？换个地儿吧。'],
  ['店面招租，挑高無限。', 'For rent. Unlimited headroom.', '旺铺招租，抬头见天。'],
  ['以後下雨少個地方躲了。', 'One less spot to wait out the rain.', '这下少了个躲雨的地方。'],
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
  ['這條路小兵閉著眼都會走。', 'They could walk that lane blindfolded.', '这条路小兵闭眼都认识。'],
  ['兩邊一起出餐，默契真好。', 'Both kitchens in perfect sync.', '两边同时出餐，够默契。'],
  ['小兵不看紅綠燈的喔。', 'Minions don’t stop for red lights.', '小兵过马路可不看灯。'],
  ['換班了，便當帶了沒？', 'Shift change. Packed your lunch?', '换班啦，带饭盒了吗？'],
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
  ['野區這張菜單會自己走。', 'The menu out here moves.', '这儿的菜还会跑。'],
  ['這趟踏青有賺頭。', 'A hike that pays!', '郊游还能赚外快。'],
  ['下次來記得帶購物袋。', 'Bring a shopping bag next time.', '下次记得带个购物袋。'],
  ['這裡採茶要帶武器。', 'Tea picking takes weapons out here.', '来这儿采茶得带家伙。'],
]
export const firstBlood: Words[] = [
  ['第一杯，還沒封膜。', 'First cup. Lid still off.', '第一杯，还没封膜。'],
  ['開張了，誰去掛紅布條？', 'Open for business. Who brought the ribbon?', '开张了，谁去挂红布条？'],
  ['第一張發票，開給泉水。', 'First receipt goes to the fountain.', '第一张发票，开给泉水。'],
  ['茶還沒涼，首殺到帳。', 'First bounty while the tea is hot.', '茶还没凉，首杀到账。'],
  ['開局第一口，有點嗆。', 'Bit of a kick to that first sip.', '开局第一口，有点呛。'],
  ['第一位客人，請領號碼牌。', 'Customer number one, take a ticket.', '第一位客人，请领号码牌。'],
  ['零比零，保鮮期到了。', 'So much for zero zero.', '零比零，过保质期了。'],
  ['收銀機終於開嗓了！', 'First ring of the register!', '收银机终于响了！'],
  ['這場的第一筆，用紅筆記。', 'First entry. Use red ink.', '头一笔，拿红笔记上。'],
  ['第一聲乾杯，有人先倒了。', 'First toast, and someone’s down.', '刚喊干杯就倒了一位。'],
]
export const ambush: Words[] = [
  ['草會咬人。', 'The grass bites.', '草会咬人。'],
  ['草裡藏的可不是茶葉。', 'That’s no tea plant!', '草里可没藏茶叶。'],
  ['路邊試喝，代價一條命。', 'Free roadside sample. Cost one life.', '路边试喝，代价一条命。'],
  ['這片草，剛才是不是笑了？', 'Did that bush just giggle?', '这片草，刚才是不是笑了？'],
  ['下次先用吸管探草。', 'Check the brush with a straw next time.', '下回先拿吸管探探草。'],
  ['這家店只做路過的生意。', 'Walk-ins only at this shop.', '这家店专等路过的客人。'],
  ['這盆栽要收過路費。', 'That shrub charges a toll.', '这丛草还收过路费呢。'],
  ['誰把地雷種進茶園？', 'Who mined the tea garden?', '谁在茶园里埋了雷？'],
  ['園藝課沒教這個。', 'They skipped this in gardening class.', '园艺课可没教这招。'],
  ['草一動，心跳漏一拍。', 'One rustle. My heart stopped.', '草一动，心都提起来了。'],
]
export const multiKills: Words[][] = [
  [
    ['第二杯不用等。', 'No wait for the second cup.', '第二杯直接上。'],
    ['買一送一，泉水限定。', 'Two for one at the fountain.', '买一送一，泉水限定。'],
    ['一手一杯，剛剛好。', 'One in each hand. Perfect.', '一手一杯，刚刚好。'],
    ['兩個座位一起空了。', 'Two seats just opened up.', '两个座位一起空了。'],
    ['第一口還沒嚥，第二口來了。', 'Two sips without a breath.', '第一口还没咽，第二口来了。'],
    ['雙倍濃縮，今晚別想睡。', 'Double shot. Good luck sleeping.', '双倍浓缩，今晚别想睡。'],
    ['兩張單，訂書機釘一起。', 'Staple those two receipts together.', '两张单子订一块儿。'],
    ['雙人座，剛好靠窗。', 'Table for two by the window.', '双人位正好靠窗。'],
    ['第二聲比回音還快。', 'Two kills before the echo!', '第二声比回音还快。'],
    ['這組吸管是成雙的。', 'Those straws come in pairs.', '这吸管还成对送呢。'],
  ],
  [
    ['第三杯得靠下巴夾。', 'Third cup tucked under the chin.', '第三杯得靠下巴夹。'],
    ['三杯連發，封膜機冒煙了。', 'Three in a row. The sealer is smoking.', '三杯连发，封膜机冒烟了。'],
    ['三人同行，一起回城。', 'Party of three, straight home.', '三人组团回泉水。'],
    ['一杯茶，三份料。', 'One tea, three toppings.', '一杯茶加三样料。'],
    ['三張椅子，泉水併桌。', 'Pull up three chairs at the fountain.', '三张椅子，泉水拼桌。'],
    ['三連響，收銀機按不過來。', 'Three dings. The till can’t keep up.', '三连响，收银机按不过来。'],
    ['三杯茶，借一隻手！', 'Three drinks. Lend me a hand!', '三杯了，谁来搭把手！'],
    ['第三聲，觀眾會跟著數了！', 'By three, we’re all counting along!', '数到三，观众都跟着喊了！'],
    ['帽子拿來，這叫帽子戲法！', 'Somebody get a hat for that trick!', '帽子戏法，帽子呢？'],
    ['三連拍，張張都能當封面！', 'Three shots. Three magazine covers!', '三连拍，张张能上封面！'],
  ],
  [
    ['四杯裝滿，提袋要破了。', 'Four cups. The bag is giving way.', '四杯装满，提袋要破了。'],
    ['四格杯架全滿。', 'All four slots in the tray are full.', '四格杯架全满。'],
    ['四個回家，誰來關店？', 'Four sent home. Who closes up?', '四个回家，谁来关店？'],
    ['四杯下肚，還喝得下嗎？', 'Four down. Room for more?', '四杯下肚，还喝得下吗？'],
    ['差一杯就能換大獎。', 'One stamp away from the grand prize.', '差一杯就能换大奖。'],
    ['四聲再見，沒空揮手。', 'Four goodbyes, no time to wave.', '四声再见，没空挥手。'],
    ['四個人，剛好一桌麻將！', 'Four down. That’s a mahjong table!', '四位凑齐，能开桌麻将了！'],
    ['四連響，跟得上節拍嗎？', 'Four beats. Still keeping time?', '连响四声，跟得上拍吗？'],
    ['四個角都蓋到章了！', 'All four corners stamped!', '四个角全盖上章了！'],
    ['四張單，印表機喘一下！', 'Four receipts. Let the printer breathe!', '四张小票，让机器歇会儿！'],
  ],
  [
    ['五杯全包，今天這桌我請！', 'All five! This round is on me!', '五杯全包，今天这桌我请！'],
    ['一個人扛走全家桶！', 'The whole family bucket, single-handed!', '一个人扛走全家桶！'],
    ['五顆珍珠，一口吸完！', 'Five pearls in a single sip!', '五颗珍珠，一口吸完！'],
    ['集滿五點，店長親自鼓掌！', 'Five stamps! Even the manager is clapping!', '集满五点，店长亲自鼓掌！'],
    ['全桌結帳，一個人買單！', 'One hero picked up the whole tab!', '全桌结账，一个人买单！'],
    ['第五杯封膜，這張單裱起來！', 'Fifth cup sealed. Frame that receipt!', '第五杯封膜，这张单裱起来！'],
    ['五根手指，都數完了！', 'Five kills! That’s a whole hand!', '五根手指刚好数完！'],
    ['五杯連成一排，拍照先！', 'Five in a row. Get the camera!', '五杯摆一排，先拍个照！'],
    ['一口氣數到五，換你們喊！', 'I counted five. Your turn to scream!', '一口气数到五，该你们喊了！'],
    ['五連到手，招牌換這道！', 'Five straight! That’s the new house special!', '五连到手，招牌菜换这道！'],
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
  ['招牌菜，趁熱看！', 'House special, coming right up!', '招牌菜上桌啦！'],
  ['這招要加收特效費嗎？', 'Do those effects cost extra?', '这特效得加钱吧？'],
  ['這招值幾顆星？', 'How many stars for that one?', '这招你给几颗星？'],
  ['輪到對面答題了！', 'What’s the answer to that?', '对面怎么接招？'],
  ['眨眼就虧了！', 'Don’t blink on this one!', '眨眼可就亏了！'],
  ['好戲得看下一秒！', 'Watch the follow-up!', '下一秒才是看点！'],
]
export const fights: Words[] = [
  ['吸管往哪插都能碰到人！', 'No room to swing a straw!', '吸管往哪儿插都碰得到人！'],
  ['誰先交出保命招？', 'Who hits the panic button first?', '谁先交出保命招？'],
  ['這桌要加椅子了！', 'Get more chairs for this table!', '这桌要加椅子了！'],
  ['這鍋煮得真滾！', 'That pot’s boiling over!', '这锅可开了！'],
  ['先看誰站得住！', 'Who holds their ground?', '看谁能站得住！'],
  ['走位空間按公分算！', 'Every inch counts in there!', '走位得按厘米算！'],
  ['這杯誰在搖啊？', 'Who’s shaking this thing?', '谁在摇这杯奶茶啊？'],
  ['小地圖都要擠爆了！', 'That minimap’s getting crowded!', '小地图快挤不下了！'],
  ['這桌有人要先離席嗎？', 'Who’s leaving the table first?', '这桌谁先走人？'],
  ['等一下，我要倒帶！', 'Hang on, I need a rewind!', '等会儿，我得看回放！'],
]
export const duels: Words[] = [
  ['你一拳我一拳，誰先鬆手？', 'Trading blows. Who blinks first?', '你一拳我一拳，谁先松手？'],
  ['兩根吸管搶最後一顆珍珠！', 'Two straws, one pearl left!', '两根吸管抢最后一颗珍珠！'],
  ['誰先退，誰請客？', 'First to back off buys the tea?', '谁先退，谁请客？'],
  ['這桌暫時不併桌。', 'No room for a third here.', '这桌暂时不拼桌。'],
  ['有來有往，禮數真周到。', 'How polite. Always returning the favor.', '有来有往，还挺讲礼貌。'],
  ['這球誰先接不住？', 'Who drops the ball first?', '这球谁先接不住啊？'],
  ['等他們打完，茶都涼了吧？', 'Will my tea go cold first?', '打完这场，茶都凉了吧？'],
  ['誰先露出破綻？', 'Who leaves an opening?', '谁先卖个破绽？'],
  ['一人一邊，桌子撐得住嗎？', 'Can that table take the pounding?', '一人一边，桌子还好吗？'],
  ['這桌我來當裁判，哨子呢？', 'Someone hand me a referee’s whistle!', '这桌谁当裁判啊？'],
]
export const purchases: Words[] = [
  ['錢包瘦了，裝備欄胖了。', 'Slimmer wallet, fuller inventory.', '钱包瘪了，装备栏鼓了。'],
  ['這張發票先留著。', 'Keep the receipt for that one.', '这张发票先留着。'],
  ['下波交手看新裝。', 'Watch that upgrade in the next fight.', '下波交手看新装。'],
  ['快拆封，我想看！', 'Time for the unboxing!', '快拆箱，让我看看！'],
  ['這件配什麼飲料？', 'What tea goes with that?', '这件配哪款茶？'],
  ['新裝上身，走兩步看看。', 'Give us a little runway walk.', '新装备穿上，走两步瞧瞧。'],
  ['老闆笑得好燦爛。', 'Look at that shopkeeper grin.', '老板笑开了花。'],
  ['這筆刷下去，聲音真好聽。', 'Love the sound of that checkout.', '这付款声，真好听。'],
  ['這件值得開個展示櫃。', 'Put that in the display case.', '这件值得摆进橱窗。'],
  ['要不要順便辦會員？', 'How about a loyalty card?', '顺便办张会员卡吗？'],
]
export const escapes: Words[] = [
  ['泉水先別叫號！', 'Hold that fountain reservation!', '泉水先别叫号啊！'],
  ['剩這一口，夠用嗎？', 'Can they stretch that last sip?', '就剩这口了，够吗？'],
  ['心跳比封膜機還快。', 'My heart just skipped a beat.', '心跳比封口机还快。'],
  ['先別急著鬆口氣。', 'Hold that sigh of relief.', '先别急着松口气啊。'],
  ['這條血線，我不敢眨眼。', 'I can’t blink at that health bar.', '这血条看得我不敢眨眼。'],
  ['手心的汗都能裝半杯。', 'My palms are sweating buckets.', '手心的汗够装半杯了。'],
  ['這血條得用放大鏡看。', 'Get me a magnifying glass!', '看血条得用放大镜了。'],
  ['這口氣，拜託撐住！', 'Hang in there, please!', '这口气可得撑住！'],
  ['我的茶先放旁邊。', 'Putting my tea down for this.', '我先把茶放下。'],
  ['誰把呼吸鍵按暫停了？', 'Are we all holding our breath?', '谁把呼吸按暂停了？'],
]
export const chases: Words[] = [
  ['捧著杯底跑。', 'Running on the last sip.', '捧着杯底跑。'],
  ['再快一步就好！', 'One more burst of speed!', '再快一步就行！'],
  ['回頭看一眼都嫌慢。', 'No time to look back.', '回头看一眼都嫌慢。'],
  ['這單外送也太趕了！', 'That’s one rush delivery!', '这单外卖催得也太急了！'],
  ['鞋帶現在不能鬆！', 'Those laces better hold!', '鞋带千万别开！'],
  ['借過，煞車不見了！', 'Make way! No brakes!', '让一让，刹不住了！'],
  ['這段要不要計時？', 'Anyone got a stopwatch?', '这段要掐个表吗？'],
  ['下一步往哪切？', 'Which way do they turn?', '下一步往哪儿拐？'],
  ['差幾步才追得到？', 'How many steps to close that gap?', '还差几步能追上？'],
  ['這趟算不算有氧？', 'Does this count as cardio?', '这算有氧运动吗？'],
]

export const pressure: Words[] = [
  ['誰來清線？', 'Who clears the wave?', '谁来清线？'],
  ['這批外送要敲門了。', 'Delivery at the door.', '这批外卖要敲门了。'],
  ['再不回防就得付修理費。', 'Get back or pay for repairs.', '再不回防就得付修理费。'],
  ['這排客人可沒耐心。', 'That line looks impatient.', '这队客人可等不了。'],
  ['門鈴要被按壞了。', 'Easy on that doorbell!', '门铃快按坏了。'],
  ['誰去拉一下鐵門？', 'Someone pull the shutters down!', '谁去拉下卷帘门？'],
  ['這批小兵想內用。', 'These minions want to dine in.', '这波小兵要堂食。'],
  ['留個位置給守家的！', 'Leave room for the defense!', '给守家的留点位置！'],
  ['現在打烊還來得及嗎？', 'Can we still close up early?', '现在关店还来得及吗？'],
  ['別讓小兵自己選位子。', 'Don’t let them seat themselves!', '别让小兵自己挑座儿。'],
]
export const scoreboard: Words[] = [
  ['這場算打卡了吧？', 'That counts as clocking in, right?', '这算打卡成功了吧？'],
  ['這張成績單，家長請簽名。', 'Take that report card home.', '这张成绩单，家长请签名。'],
  ['這杯的比例，記下來了。', 'Got those ratios written down.', '这杯的配比先记下。'],
  ['這排數字，有故事喔。', 'There’s a story in those numbers.', '这行数字有故事啊。'],
  ['這張單要貼上冰箱嗎？', 'Does that go on the fridge?', '这张单子往冰箱上贴吗？'],
  ['記分板比我會算。', 'Glad the board does the math.', '计分板算得比我快。'],
  ['這份戰績配幾分糖？', 'How sweet do you take those stats?', '这份战绩配几分糖啊？'],
  ['重播要從哪裡看起？', 'Where do we start the replay?', '回放从哪儿看起呢？'],
  ['數字記好了，等一下抽考。', 'Remember those. Quiz later.', '记住了啊，待会儿抽查。'],
  ['這一欄值得畫個圈。', 'Circle that line for me.', '这一栏值得圈起来。'],
]
export const earnings: Words[] = [
  ['賺錢榜，榜首在這。', 'There’s your top earner.', '赚钱榜头名在这儿。'],
  ['數到手痠算職業傷害嗎？', 'Is coin counting a wrist workout?', '数钱手酸算工伤吗？'],
  ['這串數字，聽起來好貴。', 'That even sounds expensive.', '这串数字听着就贵。'],
  ['下次揪團購就找這位。', 'Found our next group order sponsor.', '下回拼单就找这位。'],
  ['這個算盤撥得真順。', 'That abacus is humming.', '这小算盘打得真溜。'],
  ['金幣也有集點卡嗎？', 'Do gold coins earn loyalty points?', '金币也能攒积分吗？'],
  ['這張薪資單借我看一下。', 'Can I peek at that pay stub?', '工资条借我瞅一眼。'],
  ['收銀機認得這個聲音。', 'That till knows a regular.', '收银机都认得这位了。'],
  ['數錢要不要幫忙？', 'Need a hand counting that?', '数钱要帮忙吗？'],
  ['加珍珠應該不用想了。', 'Go on, get the extra pearls.', '加份珍珠不用犹豫了。'],
]

export const aces: Words[] = [
  ['泉水包場，外客止步！', 'Private party at the fountain!', '泉水坐满了，谢绝拼桌！'],
  ['整隊一起看倒數！', 'Count down together, team!', '全队一起读秒，真齐心！'],
  ['場上連個收杯子的都沒留！', 'Nobody left to clear the table!', '杯子谁收啊，人都没了！'],
  ['這張團體照得回泉水拍！', 'Team photo at the fountain!', '全家福改去泉水拍了！'],
  ['防守要靠小兵代班了！', 'Minions, you’re on defense!', '守家的活儿交给小兵了！'],
  ['整排頭像，黑白列印！', 'Team portraits, now in grayscale!', '全队头像一键黑白！'],
  ['對面語音現在聊什麼？', 'How’s that team chat going?', '对面队聊还好吗？'],
  ['這下誰來顧店？', 'Who’s minding the shop now?', '店里还有人看门吗？'],
  ['對面集體切到觀眾席！', 'The other team just got front row seats!', '对面全员进了观众席！'],
  ['這桌連椅子都收了！', 'Chairs up. That table’s done!', '这桌可以收摊了！'],
]

export const shutdowns: Words[] = [
  ['連殺到這裡，句點好大！', 'That streak ended with a bang!', '好大的句号，连杀断了！'],
  ['這杯沒辦法再續了。', 'No more refills on that one.', '这杯续不了啦。'],
  ['手感正燙，碰上冰塊。', 'Hot streak, meet ice.', '手正热呢，一盆冰水！'],
  ['連殺紀錄，按下儲存。', 'Save that streak for the scrapbook.', '连杀数字可以截图了。'],
  ['這台得分機終於卡紙了。', 'The scoring machine finally jammed.', '这台人头打印机卡纸了。'],
  ['這波氣勢，誰拔的插頭？', 'Who pulled the plug on that run?', '这股劲儿让谁给掐了？'],
  ['連殺喊到我都要換氣了。', 'I can finally catch my breath.', '总算能喘口气再报数了。'],
  ['這張長單總算結了。', 'That tab’s finally closed.', '这一长串总算结账了。'],
  ['連續劇今天播到這裡。', 'That’s the season finale.', '连杀连续剧，今天就播到这儿。'],
  ['數字停了，掌聲別停！', 'The count stops. Keep clapping!', '连杀停了，掌声接上！'],
]

export const bossSteals: Words[] = [
  ['別人排隊，這邊取餐！', 'They queued. Somebody else collected!', '人家排的队，这边取的餐！'],
  ['煮了一整鍋，被人端走啦！', 'Somebody walked off with the whole pot!', '好家伙，连锅端走了！'],
  ['這一口，吸管伸得真遠！', 'That’s one long straw!', '这根吸管够长的啊！'],
  ['最後一下，直接改姓！', 'One hit changed the name on the cup!', '最后一下，杯子上换名了！'],
  ['河道這筆帳，要怎麼算？', 'Who’s picking up that river tab?', '河道这笔账可怎么算啊？'],
  ['打工的跟領薪水的不同隊！', 'Wrong team got the paycheck!', '干活的和领钱的分了两队！'],
  ['這個尾刀，值得慢動作！', 'Show me that steal in slow motion!', '这记抢龙得慢放！'],
  ['鍋蓋一掀，主菜呢？', 'Lift the lid and the main course is gone!', '揭开锅盖，硬菜哪儿去了？'],
  ['龍坑的門鎖要換了。', 'Time to change the locks on that pit.', '龙坑该换把锁了。'],
  ['下次搶票拜託你了！', 'Buy my concert tickets next time!', '下回抢票就靠你了！'],
]

export const tyrants: Words[] = [
  ['全隊加料，不另收費！', 'Extra toppings for the whole team!', '全队免费加料！'],
  ['暴君的起床氣，全隊平分。', 'Now the whole team woke up cranky!', '暴君的起床气，人人有份。'],
  ['下一拳，記得算加成。', 'Factor in a little extra punch.', '下一拳可得算上加成。'],
  ['這壺茶，越打越有勁！', 'That brew’s got a kick!', '这壶茶喝着带劲！'],
  ['全隊都喝濃的，誰睡得著？', 'Double shots all round. Who needs sleep?', '全队都点特浓，还睡得着吗？'],
  ['增益有期限，趁熱用！', 'That buff’s on a timer. Drink up!', '增益会过期，趁热用！'],
  ['這回連吸管都能戳痛人。', 'Even the straws might sting now.', '这下拿吸管戳都疼了。'],
  ['暴君請客，整隊升級大杯。', 'Free upsizes, courtesy of the Tyrant.', '暴君买单，全队升杯！'],
  ['趁增益還在，敢開團嗎？', 'Time to pick a fight?', '趁着增益还在，敢开团吗？'],
  ['配方公開，多加一匙火氣。', 'Secret ingredient? A spoonful of rage.', '秘方揭晓，多放一勺火气。'],
]

export const overlords: Words[] = [
  ['三路先鋒，外送出單！', 'Vanguards ordered for all three lanes!', '三路先锋，外卖接单！'],
  ['加班主宰下班，換先鋒打卡。', 'Overlord clocks out. Vanguards clock in.', '主宰下班，先锋接班。'],
  ['防禦塔要不要先請假？', 'Can towers call in sick?', '防御塔能请病假吗？'],
  ['小兵等到大學長了！', 'Here comes the varsity squad!', '小兵的大哥要来了！'],
  [
    '這次送來的，杯架放不下。',
    'Try fitting those reinforcements in a cupholder.',
    '这批援兵，杯托可装不下。',
  ],
  ['三條路，先守哪條？', 'Which lane do you defend first?', '三路来货，先接哪路？'],
  ['兵線要換大杯囉！', 'Time to supersize those waves!', '兵线也能免费升杯！'],
  ['主宰這張單，三個地址。', 'One order, three delivery addresses.', '主宰一单要送三家。'],
  ['守線的，袖子捲起來！', 'Defenders, roll up those sleeves!', '守线的准备干活了！'],
  ['先鋒敲門可不用手指。', 'Vanguards don’t knock gently.', '先锋敲门可不讲客气。'],
]

export const comebacks: Words[] = [
  ['剛剛誰說要提早收攤？', 'Who said anything about closing early?', '刚才谁说要收摊来着？'],
  ['杯底那顆珍珠，浮上來了！', 'That last pearl just floated to the top!', '杯底的珍珠翻上来了！'],
  ['這本帳，倒著看才對！', 'Try reading that ledger upside down!', '这账本得倒过来看了！'],
  ['追到車尾，順便超車！', 'Caught the bus and passed it!', '追上车尾，顺手超了个车！'],
  ['等這口回甘，值得啦！', 'Now that’s worth the wait!', '等的就是这口回甘！'],
  ['劇本先借我，結局要擦掉。', 'Pass the script. I need an eraser.', '剧本拿来，结局得重写。'],
  ['補完差額，還有找！', 'Closed the gap with change to spare!', '填完坑，手里还有余钱！'],
  ['以為見底，原來還能續。', 'Thought that was empty? Free refill!', '以为喝光了，还能续上！'],
  ['剛才的上坡路，沒白爬！', 'That climb just paid off!', '刚才那段坡没白爬！'],
  ['這波翻身，茶都灑出來了！', 'What a turnaround! There goes my tea!', '这一个翻身，茶都洒了！'],
]

export const leadChanges: Words[] = [
  ['帳本請翻面。', 'Flip that ledger over.', '账本翻个面吧。'],
  ['領先的位置，換人坐了。', 'New face at the head of the table.', '头把交椅换人坐了。'],
  ['這筆帳，誰算得到？', 'Who budgeted for that?', '这笔账谁算得到啊？'],
  ['招牌得轉個方向。', 'Turn that sign around.', '招牌该往另一边挂了。'],
  ['算盤珠子撥到另一邊。', 'That tipped the scales!', '算盘珠子拨到另一头了。'],
  ['這回輪到誰請客？', 'Whose turn to buy a round?', '现在轮到谁买单了？'],
  ['排頭換人，隊伍別跟錯。', 'New line leader. Keep up!', '领队换了，可别跟错人。'],
  ['金幣也會跳槽喔？', 'Even the gold switched teams!', '金币也要跳槽吗？'],
  ['第一名的椅子坐得熱嗎？', 'Will that seat stay warm for long?', '第一这位子能坐热吗？'],
  ['收銀台那邊，重印一下！', 'Cashier, we need a reprint!', '收银台再打张新单！'],
]

export const victories: Words[] = [
  ['水晶碎了，碎冰不加價！', 'Crystal shattered. Crushed ice is on the house!', '水晶碎了，碎冰免费加！'],
  ['水晶變碎冰，誰點的去冰？', 'Crystal crushed! Who ordered no ice?', '水晶成了碎冰，谁点的去冰？'],
  ['水晶敲成碎冰，乾杯！', 'The crystal’s in pieces. Cheers!', '水晶敲成碎冰，干杯啦！'],
  ['水晶炸出滿場碎冰，收工！', 'The crystal just exploded! That’s a wrap!', '水晶炸成满地碎冰，收工！'],
  ['水晶碎啦，快拿桶子接碎冰！', 'Crystal shattered. Get the ice bucket!', '水晶碎了，快拿桶接碎冰！'],
  ['水晶打成碎冰，封杯封王！', 'Crystal crushed. A toast to the champs!', '水晶打成碎冰，这杯敬冠军！'],
  [
    '水晶碎啦，碎冰多到能開店！',
    'Crystal shattered! Enough ice to open a shop!',
    '水晶碎啦，碎冰够开家店了！',
  ],
  ['水晶裂成碎冰，這聲好脆！', 'Hear that crunch? There goes the crystal!', '水晶裂成碎冰，听这声儿多脆！'],
  [
    '水晶成了碎冰，冰箱塞不下！',
    'Crystal smashed! That won’t fit in the freezer!',
    '水晶成了碎冰，冰柜都装不下！',
  ],
  ['整顆水晶刨成碎冰，完美收尾！', 'Crystal to crushed ice. What a finish!', '水晶刨成碎冰，漂亮收尾！'],
]

export const welcomes: Words[] = [
  ['來，前排幫你留好了！', 'Come on in. Saved you a front row seat!', '来啦，前排给你留着呢！'],
  ['茶剛泡好，一起看比賽！', 'Tea’s fresh. Let’s catch the action!', '茶刚泡好，一起看比赛吧！'],
  ['歡迎入座，吸管自己拿喔！', 'Grab a seat and a straw!', '欢迎入座，吸管在手边！'],
  ['嗨，今天想幫哪邊加油？', 'Hey there! Who are we cheering for?', '嗨，今天给哪边加油呀？'],
  ['靠過來一點，這裡看得清楚！', 'Scoot over here. Great view!', '往这边坐，看得清楚！'],
  ['來杯半糖，配一場好比賽！', 'Half the sugar, all the action. Welcome!', '来杯半糖，配场好比赛！'],
  ['杯子碰一下，準備看戲囉！', 'Clink those cups. Enjoy the show!', '碰个杯，准备看好戏啦！'],
  ['坐這邊，加油不用小聲！', 'Sit by me. Cheering’s encouraged!', '坐这儿，敞开嗓子喊！'],
  ['歡迎光臨，坐下來看一場吧！', 'Welcome in! Staying for the match?', '欢迎光临，坐下看一局吧！'],
  ['來得剛好，分你一口珍奶！', 'Perfect timing. Want some bubble tea?', '来得正好，分你一口珍珠奶茶！'],
]

export const campSteals: Words[] = [
  ['這杯寫誰的名字啊？', 'Whose name was on that?', '杯子上写的谁呀？'],
  ['手一伸，少一份。', 'Blink and it’s gone.', '一伸手，没了一份。'],
  ['野區要裝門鈴了。', 'That jungle needs a doorbell.', '野区该装门铃了。'],
  ['順手還拿了吸管！', 'Even took the straw!', '吸管都顺走了！'],
  ['偷吃記得擦嘴。', 'Wipe off the crumbs!', '偷吃可得擦嘴啊。'],
  ['野餐籃看緊一點！', 'Guard those picnic baskets!', '看好自家野餐篮！'],
  ['這算跨區取餐嗎？', 'Quite a trek for takeout!', '这算跨区自提吗？'],
  ['這顆珍珠撈得巧。', 'What a scoop!', '这颗珍珠捞得真巧。'],
  ['冰箱貼名字也沒用。', 'So much for fridge labels.', '贴了名也防不住啊。'],
  ['這筆算誰的午餐費？', 'Who’s expensing that lunch?', '这顿饭找谁报销？'],
]

export const sieges: Words[] = [
  ['塔皮比封膜還薄！', 'That tower’s paper thin!', '这塔比杯盖还薄！'],
  ['誰來扶一下？', 'Somebody prop it up!', '快来个人扶一把！'],
  ['再敲就要掉磚了！', 'Mind the falling bricks!', '再敲就掉砖啦！'],
  ['修理班趕得上嗎？', 'Where’s the repair crew?', '维修队来得及吗？'],
  ['這棟還能撐幾下？', 'How many hits left?', '这楼还能扛几下？'],
  ['先別在塔下擺攤！', 'Don’t set up shop underneath!', '塔底下可别摆摊！'],
  ['吸管能當鷹架嗎？', 'Can straws hold that up?', '吸管能当脚手架吗？'],
  ['現在買保險來得及嗎？', 'Too late for insurance?', '这会儿投保还行吗？'],
  ['守得住就幫塔加薪！', 'Hold on for a raise!', '守住就给塔涨工资！'],
  ['拆遷隊先等等！', 'Hold that wrecking ball!', '拆迁队先慢点！'],
]

export const epics: Words[] = [
  ['最後一口誰喝？', 'Who gets the last sip?', '最后一口归谁？'],
  ['河道有沒有人探頭？', 'Anyone peeking from the river?', '河道有人冒头吗？'],
  ['這鍋要顧好火候。', 'Don’t let that pot boil over.', '这锅得盯紧火候。'],
  ['小心有人來分杯！', 'Watch for uninvited guests!', '小心有人来蹭一口！'],
  ['坑外也要看喔！', 'Watch the edges of that pit!', '坑外也得盯着！'],
  ['大餐上桌，誰敢動筷？', 'Feast’s on. Who digs in?', '菜上齐了，谁敢动筷？'],
  ['留一招收尾嗎？', 'Saving something for the finish?', '留招收尾吗？'],
  ['這杯得雙手捧。', 'Two hands for this one.', '这杯得用两只手端。'],
  ['草裡有沒有伏筆？', 'Any surprises in that brush?', '草里会有惊喜吗？'],
  ['我的吸管都咬扁了。', 'I’m chewing through my straw.', '吸管都让我咬扁了。'],
]

export const rallies: Words[] = [
  ['說好單挑的耶！', 'So much for a duel!', '说好的单挑呢！'],
  ['小兵有靠山了。', 'Backup for the little guys!', '小兵也有大哥罩了。'],
  ['這張單加大囉！', 'Make that a large!', '这单升大杯啦！'],
  ['守塔的要忙了。', 'Tower duty just got harder.', '守塔的有活干了。'],
  ['這位幫手挺佔位。', 'Better make some elbow room.', '这帮手可挺占地方。'],
  ['先鋒可不排隊喔。', 'Straight to the front of the line!', '先锋可不排队啊。'],
  ['單人套餐多一副餐具！', 'A second fork for the solo meal!', '单人餐多了双筷子！'],
  ['兵線請了個保鑣。', 'Minions hired a bodyguard.', '兵线请了位保镖。'],
  ['這波記得跟緊喔！', 'Stay close to the big guy!', '这波可别掉队啊！'],
  ['一條路要塞車啦！', 'One lane. Expect traffic!', '这条路怕是要堵了！'],
]
