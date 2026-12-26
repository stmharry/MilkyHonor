import type { Signatures } from './pool.ts'

export const backline = {
  mouse: {
    kill: [
      [
        '擊殺還加發四十五金，這誰忍得住！',
        'Forty-five extra gold for the kill! Who could resist?',
        '击杀还多给四十五金币，这谁忍得住！',
      ],
      ['先別訪問，牠在心算。', 'Hold the interview. The mouse is doing math.', '先别采访，它在心算呢。'],
      [
        '有聽到嗎？錢包在鼓掌。',
        'Hear that? A little round of applause from the wallet.',
        '听见了吗？钱包在鼓掌。',
      ],
      [
        '隊友在數人頭，牠在數金幣。',
        'The team counts kills. The mouse counts coins.',
        '队友在数人头，它在数金币。',
      ],
      ['金庫還塞得下嗎？', 'Any room left in that vault?', '金库还塞得下吗？'],
      [
        '每多一枚金幣，嘴角就再往上翹一點。',
        'The grin gets wider with every coin.',
        '每多一枚金币，嘴角就再往上翘一点。',
      ],
    ],
    ultimate: [
      ['六波金幣雨，越下越痛！', 'Six waves of coins and each one hits harder!', '六波金币雨，越下越疼！'],
      ['這種天氣，撐傘有用嗎？', 'Does an umbrella even help in this weather?', '这种天气，打伞管用吗？'],
      [
        '複利開始算了，誰還敢站著？',
        'Interest is piling up! Who dares to stand still?',
        '开始算复利了，谁还敢站着？',
      ],
      [
        '想撿錢？先想好怎麼走出去。',
        'Tempted by the gold? Plan your way out first.',
        '想捡钱？先想好怎么走出去。',
      ],
      [
        '隊友能把人留到最後一波嗎？',
        'Can the team keep anyone in there for the last wave?',
        '队友能把人留到最后一波吗？',
      ],
      ['難得這麼大方，快躲啊！', 'A rare act of generosity! Take cover!', '难得这么大方，快躲啊！'],
      ['妙哇！金幣往上噴，帳單往下掉。', 'Gold goes up. The bill comes raining down!', '妙哇！金币往上喷，账单往下掉。'],
    ],
    skill: [
      [
        '零錢撒開了，正中間最痛！',
        'Loose change flying! Watch the middle of that spread!',
        '零钱撒开了，正中间最疼！',
      ],
      ['這把硬幣，準星對著誰？', 'Who is lined up dead center for those coins?', '这把硬币，瞄的是谁？'],
      [
        '別站正中間，傷害多三成！',
        'Dead center takes thirty percent more damage!',
        '别站正中间，伤害高三成！',
      ],
      ['錢包一開，前面快閃！', 'That purse just opened! Duck!', '钱包一开，前面快躲！'],
      ['一把零錢，能刮到幾個？', 'How many can that handful of change catch?', '一把零钱，能刮到几个？'],
      [
        '平常一毛不拔，出手倒是很闊。',
        'Such a tightwad until the coins start flying.',
        '平时一毛不拔，出手倒是挺阔。',
      ],
    ],
    slot: 0,
  },
  rabbit: {
    kill: [
      [
        '對手等復活，這隻兔子等得住嗎？',
        'Can that rabbit sit still until they respawn?',
        '对手等复活，这只兔子坐得住吗？',
      ],
      [
        '兔子拿分，裁判還在起跑線！',
        'Rabbit scores! The ref’s still at the start!',
        '兔子得分，裁判还在起跑线！',
      ],
      [
        '我才喊個預備，人就倒了！',
        'I barely got past “ready” and someone went down!',
        '我才喊了声预备，人就倒了！',
      ],
      ['拿下一分，下一步往哪跳？', 'One down! Where does the rabbit hop next?', '拿下一分，下一步往哪儿跳？'],
      [
        '這種速度，慢動作拜託放兩次。',
        'At that speed we need the slow replay twice.',
        '这速度，慢放麻烦来两遍。',
      ],
      [
        '導播，終點照只拍到兩隻耳朵！',
        'All we got at the finish was two ears!',
        '导播，冲线照只拍到两只耳朵！',
      ],
    ],
    ultimate: [
      [
        '接力賽開跑，整隊就一隻兔子！',
        'A relay race with one rabbit running every leg!',
        '接力赛开跑，全队就一只兔子！',
      ],
      ['五秒三段，鏡頭跟緊了！', 'Three dashes in five seconds! Camera, keep up!', '五秒三段，镜头跟紧了！'],
      ['衝完那發普攻，誰敢硬扛？', 'Who’ll tank that shot after the dash?', '冲完那下普攻，谁敢硬扛？'],
      ['蹭個助攻，能再衝一段嗎？', 'Can an assist reset one more dash?', '蹭个助攻，能再冲一段吗？'],
      [
        '自己跑得快，還想讓別人慢！',
        'All that speed and the next shot can slow you too!',
        '自己跑得快，还想让别人慢！',
      ],
      [
        '這個變速，誰還抓得到落點？',
        'With that change of pace, who can read the landing?',
        '这下变速，谁还能预判落点？',
      ],
      ['三跳加單！植奶運動會改送件了！', 'Triple jump delivery at the Milk Games!', '三跳加单！植奶运动会改送件了！'],
    ],
    skill: [
      ['起跳！落地那發可別忘了。', 'Up we go! Remember the shot on landing.', '起跳！落地那一下可别忘了。'],
      ['前面有牆？正好練跨欄！', 'A wall? Perfect for hurdles!', '前面有墙？正好练跨栏！'],
      ['這一跳能躲掉什麼？', 'What can that little hop dodge?', '这一跳能躲掉什么？'],
      [
        '腳一離地，普攻又能打了！',
        'Feet off the ground and the next shot is ready!',
        '脚一离地，普攻又能打了！',
      ],
      [
        '這落點是要追，還是要溜？',
        'Is that landing spot for a chase or a getaway?',
        '这落点是要追，还是要溜？',
      ],
      [
        '好輕的一跳，好重的下一發！',
        'Light on the feet, heavy on the next shot!',
        '好轻的一跳，好重的下一发！',
      ],
    ],
    slot: 0,
  },
  rooster: {
    kill: [
      [
        '鬧鐘一響，怎麼有人躺下了？',
        'The alarm goes off and somebody goes to bed?',
        '闹钟一响，怎么有人躺下了？',
      ],
      ['這下可以睡到復活了。', 'Enjoy the nap until respawn.', '这下可以睡到复活了。'],
      ['早安！對面少一位！', 'Good morning! One fewer on the other side!', '早上好！对面少一位！'],
      ['這位有本錢抬頭挺胸了！', 'Now that is something to strut about!', '这下可有底气昂首挺胸了！'],
      [
        '鬧鐘還在，人先被關掉了。',
        'The alarm is still on. The player got switched off.',
        '闹钟还响着，人先被关掉了。',
      ],
      ['這聲報曉，剩下的人醒了沒？', 'Did that wake the rest of the team up?', '这一嗓子，剩下的人醒了没？'],
    ],
    ultimate: [
      [
        '吸這麼大一口氣，要叫多遠啊？',
        'That is a deep breath! How far is this call going?',
        '吸这么大一口气，要叫多远啊？',
      ],
      [
        '超遠程鬧鐘，整條線都聽好！',
        'Long-range wake-up call! Listen up down the line!',
        '超远程闹钟，整条线都听好了！',
      ],
      ['風刃會穿人，別站成一直線！', 'That gust pierces! Spread out sideways!', '风刃能穿人，别站成一条线！'],
      [
        '蓄力這一下，來得及往旁邊閃嗎？',
        'Can they sidestep it during the windup?',
        '蓄力这一下，来得及往旁边躲吗？',
      ],
      [
        '被這聲叫到，三秒都藏不住！',
        'Get caught by that call and you light up for three seconds!',
        '被这一嗓子喊到，三秒都藏不住！',
      ],
      ['這是在抓人，還是在探草？', 'Going for a pick or checking the brush?', '这是在抓人，还是在探草？'],
      ['手機鬧鈴變形了，隔壁縣也得上朝！', 'The alarm mutated! Next county, rise and shine!', '手机闹铃变形了，隔壁县也得上朝！'],
    ],
    skill: [
      [
        '翅膀一拍，請保持社交距離！',
        'One flap of the wings! Respect the personal space!',
        '翅膀一拍，请保持社交距离！',
      ],
      ['旋風能把追兵推開嗎？', 'Can that cyclone peel off a pursuer?', '旋风能把追兵推开吗？'],
      ['借過一下，低空飛行！', 'Heads up! Low-flying rooster!', '借过一下，低空飞行！'],
      [
        '這一滑，能拉開距離繼續點嗎？',
        'Can that glide make room for another shot?',
        '这一滑，能拉开距离继续点吗？',
      ],
      ['想貼臉？小心被吹走喔。', 'Get too close and you might get blown away.', '想贴脸？小心被吹走。'],
      [
        '誰說雞不會飛？這段算吧？',
        'Who says chickens cannot fly? That counts, right?',
        '谁说鸡不会飞？这段算吧？',
      ],
    ],
    slot: 1,
  },
  fish: {
    kill: [
      ['這尾魚才是來釣人的！', 'Turns out the fish was doing the fishing!', '这条鱼才是来钓人的！'],
      ['少一個人，水面安靜多了。', 'One down. Much quieter on the water now.', '少了一个人，水面安静多了。'],
      [
        '歌姬獨唱，對手只能聽了。',
        'A solo for the diva! The opponent gets to listen.',
        '歌姬独唱，对手只能听了。',
      ],
      [
        '這個高音，直接把對手唱下台！',
        'That high note blew a rival offstage!',
        '这记高音，直接把对手唱下台了！',
      ],
      ['這一尾，誰還敢說好抓？', 'Anyone still think this fish is an easy catch?', '这条鱼，谁还敢说好抓？'],
      [
        '一個退場，還有人要點安可嗎？',
        'One exit from the stage! Anyone want an encore?',
        '一位退场，还有人想听返场吗？',
      ],
    ],
    ultimate: [
      [
        '滿潮啦！不到一秒就要凍住了！',
        'High tide! Less than a second to the freeze!',
        '涨潮了！不到一秒就要冻住了！',
      ],
      [
        '快游啊！再慢就只能定格拍照了！',
        'Swim! Or hold that pose for the camera!',
        '快游啊！再慢就只能定格拍照了！',
      ],
      ['這波潮水能封住退路嗎？', 'Can that tide cut off the retreat?', '这波潮水能封住退路吗？'],
      [
        '先慢再暈，誰還捨不得交閃？',
        'A slow into a stun! Who is still saving Flash?',
        '先减速再晕，谁还舍不得交闪？',
      ],
      [
        '歌姬開唱，誰還敢站第一排？',
        'The diva’s on! Who dares stand up front?',
        '歌姬开唱，谁还敢站最前排？',
      ],
      [
        '要是凍到了，隊友跟得上嗎？',
        'If that freeze connects, can the team follow up?',
        '要是冻到了，队友跟得上吗？',
      ],
      ['神奈川衝浪奶蛙的浪，今天會結冰！', 'The Great Wave just turned into an ice rink!', '神奈川冲浪奶蛙的浪，今天会结冰！'],
    ],
    skill: [
      [
        '咻，潛下去！這一秒別想點到！',
        'Under we go! No targeting that fish for a second!',
        '嗖，潜下去！这一秒别想点到！',
      ],
      ['這一潛，能騙掉幾招？', 'How many spells can that dive bait out?', '这一潜，能骗出几个技能？'],
      ['猜猜看，下一次在哪裡冒頭？', 'Guess where the diva comes up for air!', '猜猜看，下次会在哪儿冒头？'],
      ['水底加速，追得上再說！', 'Faster underwater! Good luck keeping up!', '水下加速，追得上再说！'],
      [
        '躲招還是繞背？看在哪裡冒頭！',
        'A dodge or a flank? Watch where the fish surfaces!',
        '躲技能还是绕后？看在哪儿冒头！',
      ],
      [
        '先把招扣著，等魚浮上來！',
        'Hold that spell until the fish comes up for air!',
        '先捏着技能，等鱼浮上来！',
      ],
    ],
    slot: 1,
  },
  veil: {
    kill: [
      ['誰說皮薄的只能當獵物？', 'Who says the squishy one has to be the prey?', '谁说脆皮只能当猎物？'],
      [
        '刺客收工了，出口在哪？',
        'Job done for the assassin! Now where is the exit?',
        '刺客收工了，出口在哪儿？',
      ],
      ['這就是玻璃大砲的砲！', 'That is the cannon part of glass cannon!', '这就是玻璃大炮的炮！'],
      [
        '少了一個，誰敢上來換？',
        'One down! Who dares to trade with that much burst?',
        '倒了一个，谁敢上来换？',
      ],
      [
        '這身板我不敢玩，這傷害我想要。',
        'I want that damage. You can keep the health pool.',
        '这身板我不敢玩，这伤害我想要。',
      ],
      [
        '刺客拿分！掌聲留到脫身再給！',
        'Save the applause until the assassin gets out!',
        '刺客拿分！等脱身了再鼓掌！',
      ],
      ['紅披風要越過阿爾卑斯山，先改褲長。', 'Hem those trousers before crossing the Alps!', '红披风要越过阿尔卑斯山，先改裤长。'],
    ],
    ultimate: [
      [
        '人影一閃，交叉雙斬來了！',
        'Gone in a blink! Here comes the double crosscut!',
        '人影一闪，交叉双斩来了！',
      ],
      [
        '血越少，第二刀越要躲！',
        'The lower your health, the scarier that second cut!',
        '血越少，第二刀越得躲！',
      ],
      ['現在交閃，能逃出那個叉嗎？', 'Can a Flash get them clear of that X?', '现在交闪，能逃出那个叉吗？'],
      ['刺客消失，控制技先扣著！', 'Assassin out of reach! Save the stun!', '刺客消失，控制技能先捏着！'],
      ['這兩刀能不能換到一次刷新？', 'Can those two cuts earn a fresh dash?', '这两刀能不能换来一次刷新？'],
      [
        '盯好現身的位置，能反抓嗎？',
        'Watch the exit point! Can they catch the assassin there?',
        '盯好现身的位置，能反打吗？',
      ],
    ],
    skill: [
      ['尾鞭拉滿，誰落單了？', 'Whip drawn back! Who is out there alone?', '尾鞭拉满，谁落单了？'],
      [
        '四分之一秒，來得及扭開嗎？',
        'A quarter of a second! Can they sidestep the whip?',
        '四分之一秒，来得及扭开吗？',
      ],
      [
        '第一個被抽到的，隊友在旁邊嗎？',
        'Does the first target have backup nearby?',
        '第一个被抽中的，队友在旁边吗？',
      ],
      [
        '鞭子穿過去，後面傷害剩一半。',
        'Past the first target, the whip deals half damage.',
        '鞭子穿过去，后面伤害只剩一半。',
      ],
      [
        '要是抽中，跑速直接砍半！',
        'If that whip lands, say goodbye to half your speed!',
        '要是抽中，移速直接砍半！',
      ],
      [
        '落單又站第一個？這鞭多痛三成！',
        'Alone up front? The whip hits thirty percent harder!',
        '落单还站第一个？这鞭多疼三成！',
      ],
    ],
    slot: 1,
  },
} satisfies Record<string, Signatures>
