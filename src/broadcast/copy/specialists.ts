import type { Signatures } from './pool.ts'

export const specialists = {
  soy: {
    kill: [
      ['這劑量算得剛剛好！', 'Now that is how you measure a dose!', '这剂量算得刚刚好！'],
      ['副作用是回泉水。', 'Side effects include a trip to the fountain.', '副作用是回泉水。'],
      [
        '這招的危險性，對面示範完了。',
        'That concludes our lab safety demonstration.',
        '这招的危险性，对面演示完了。',
      ],
      [
        '煉金術師拿下一分，實驗成功！',
        'Point to the alchemist! Experiment successful!',
        '炼金术士拿下一分，实验成功！',
      ],
      ['解藥呢？喔，來不及了。', 'Where is the antidote? Oh. Too late.', '解药呢？哦，来不及了。'],
      ['收頭的時機也算進公式了嗎？', 'Was that timing in the formula too?', '收割的时机也算进公式了吗？'],
    ],
    ultimate: [
      [
        '隊友回血，對手中毒，這招認人耶！',
        'Heals allies, poisons foes. Clever spell!',
        '队友回血，对手中毒，这招还认人呢！',
      ],
      [
        '藥效四秒，誰敢留在裡面打？',
        'Four seconds of poison. Who dares stay in?',
        '药效四秒，谁敢留在里面打？',
      ],
      [
        '每半秒跳一次，盯好兩邊血條！',
        'Watch both health bars tick every half second!',
        '每半秒跳一次，盯紧双方血条！',
      ],
      [
        '想切後排，得先繞過毒區嗎？',
        'Is there a flank around that poison field?',
        '想切后排，得先绕过毒区吗？',
      ],
      [
        '同一招，兩邊的血條反著跑！',
        'One spell, health bars going opposite ways!',
        '同一招，两边血条反着走！',
      ],
      ['能把對手困在毒區多久？', 'How long can they pin someone in the poison?', '能把对手困在毒区多久？'],
      ['限奶酶制裁噬奶體，自己人還能補！', 'Enzymes for the enemy. Seconds for the team!', '限奶酶制裁噬奶体，自己人还能补！'],
    ],
    skill: [
      ['藥瓶飛了，快看落點！', 'Vial in the air! Watch where it lands!', '药瓶飞了，看落点！'],
      ['這是毒藥，別伸手接啊！', 'That’s poison! Hands down, everyone!', '这是毒药，别伸手接啊！'],
      [
        '濺到就跑不快了，躲得掉嗎？',
        'That splash can slow you. Can they sidestep it?',
        '溅到就跑不快了，能躲开吗？',
      ],
      ['這一下能疊滿三層嗎？', 'Will that hit stack the third dose?', '这一下能叠满三层吗？'],
      ['這個落點能封住退路嗎？', 'Can that vial cut off the escape?', '这个落点能封住退路吗？'],
      ['有毒，易碎，偏偏用丟的！', 'Toxic. Fragile. Naturally, we throw it!', '有毒，易碎，还非得用扔的！'],
    ],
    slot: 0,
  },
  tea: {
    kill: [
      ['魔術可以是假的，人頭是真的！', 'Smoke and mirrors, very real kill!', '魔术可以是假的，人头是真的！'],
      [
        '大變活人，直接變回泉水！',
        'For the next trick, a disappearing opponent!',
        '大变活人，直接变回泉水！',
      ],
      ['這下連血條都變不見了。', 'Even the health bar vanished.', '这下连血条都变没了。'],
      [
        '我看重播也不一定看得懂這招。',
        'I might need the slow replay to catch that trick.',
        '这手戏法看回放都不一定看得懂。',
      ],
      [
        '魔術師還沒謝幕，對手先退場。',
        'The opponent left before the magician could take a bow.',
        '魔术师还没谢幕，对手先退场。',
      ],
      [
        '誰說障眼法只能騙人，還能拿分啊！',
        'Give the illusionist a point for showmanship!',
        '谁说障眼法只能骗人，还能拿分啊！',
      ],
    ],
    ultimate: [
      [
        '三個分身圍一圈，往哪裡走？',
        'Three doubles in a ring! Which way is out?',
        '三个分身围一圈，往哪儿走？',
      ],
      [
        '一點二秒，要拆分身還是先跑？',
        'One point two seconds. Clear the doubles or run?',
        '一点二秒，打分身还是先跑？',
      ],
      [
        '這三個都是假的，都會爆喔！',
        'All three are fakes. All three can blow!',
        '这三个都是假的，都会爆啊！',
      ],
      [
        '倒數開始，能剩幾個分身引爆？',
        'Clock is ticking. How many doubles will live to burst?',
        '倒计时开始，能剩几个分身引爆？',
      ],
      [
        '這個三角形，站中間壓力好大。',
        'I would hate to be in the middle of that triangle.',
        '这三角形，站中间压力可大了。',
      ],
      [
        '魔術表演，請跟舞台保持距離。',
        'For this trick, please stand well back from the stage.',
        '魔术表演，请和舞台保持距离。',
      ],
      ['選擇你的奶伴？這三個都會炸！', 'Pick your Milkmate? All three explode!', '选择你的奶伴？这三个都会炸！'],
    ],
    skill: [
      ['盯緊本尊，別眨眼！', 'Eyes on the original. No blinking!', '盯紧真身，别眨眼！'],
      [
        '你敢把大招交給眼前這個嗎？',
        'Would you bet your ult on that being the real one?',
        '你敢把大招交给眼前这个吗？',
      ],
      [
        '導播，你確定有跟對人？',
        'Are we sure the camera is following the right one?',
        '导播，你确定跟对人了？',
      ],
      [
        '分身也會發出波浪，注意角度！',
        'Clones mirror the wave. Watch the angles!',
        '分身也会发出波浪，注意角度！',
      ],
      [
        '位置一換，你還認得出來嗎？',
        'Could you spot it if they swapped places?',
        '位置一换，你还能认出来吗？',
      ],
      [
        '猜錯本尊，這波要追到哪裡去？',
        'Pick the wrong one and where does that chase end?',
        '猜错真身，这波得追到哪儿去？',
      ],
    ],
    slot: 0,
  },
  little: {
    kill: [
      ['小學徒出師啦！', 'The apprentice just graduated!', '小学徒出师啦！'],
      [
        '誰再叫一聲小不點試試看？',
        'Anyone still feeling brave enough to say shorty?',
        '谁再叫一声小不点试试？',
      ],
      ['這麼小一隻，收頭這麼狠！', 'Tiny frog, absolutely ruthless finish!', '这么小一只，收割这么狠！'],
      ['教練，這隻可以跳級了吧？', 'Coach, can this one skip a grade?', '教练，这只可以跳级了吧？'],
      ['這下換誰跟誰學啊？', 'Hang on, who is teaching whom here?', '这下换谁跟谁学啊？'],
      ['來，全場一起呱一聲！', 'Let me hear the whole crowd croak for that one!', '来，全场一起呱一声！'],
    ],
    ultimate: [
      [
        '兩招都轉好了，先踩還是先學？',
        'Both spells ready! Stomp first or copy first?',
        '两招都好了，先踩还是先学？',
      ],
      [
        '四秒鐘，山谷陪你再喊一遍！',
        'Four seconds of echoes! Even the valley wants an encore!',
        '四秒钟，山谷陪你再喊一遍！',
      ],
      [
        '躲得過第一腳，第二腳呢？',
        'If you dodge one stomp, can you dodge the echo?',
        '躲得开第一脚，第二脚呢？',
      ],
      [
        '誰敢在這時候給小學徒示範大招？',
        'Who dares show the apprentice an ult right now?',
        '谁敢这时候给小学徒示范大招？',
      ],
      [
        '回音不用花魔，這算盤打得好！',
        'Free echoes! The kid knows how to stretch a mana bar.',
        '回声不耗蓝，这小算盘打得好！',
      ],
      [
        '四秒能塞幾招？我來數！',
        'How many casts fit in four seconds? Let me count!',
        '四秒能塞几招？我来数！',
      ],
      ['戲弄壁諾機！安可不用再點一次！', 'Pinocchio’s encore machine! No second tap needed!', '戏弄壁诺机！安可不用再点一次！'],
    ],
    skill: [
      ['等一下，這是幾號鞋？', 'Hold on. What shoe size is that?', '等等，这穿多大码的鞋？'],
      ['看到腳印就要動了！', 'See the footprint? That is your cue to move!', '看到脚印就得动了！'],
      ['這一腳能送幾個上天？', 'How many can that stomp send flying?', '这一脚能送几个上天？'],
      ['每升一級，鞋子就得換一雙。', 'New level, new shoes. Every single time.', '每升一级，鞋就得换一双。'],
      [
        '才半秒多一點，來得及走出去嗎？',
        'Just over half a second. Can they walk out in time?',
        '才半秒多一点，来得及走出去吗？',
      ],
      [
        '這腳要是踩中，誰來接控制？',
        'If that stomp lands, who can keep them locked down?',
        '这脚要是踩中，谁来接控制？',
      ],
    ],
    slot: 0,
  },
  egg: {
    kill: [
      [
        '蛋沒手，怎麼還能收頭啊？',
        'No hands. How does an egg even land the last hit?',
        '蛋都没手，怎么还能收人头啊？',
      ],
      [
        '兩邊一碰，先碎的居然不是蛋！',
        'Something cracked, and somehow it was the other guy!',
        '两边一碰，先碎的居然不是蛋！',
      ],
      ['坦克拿頭，這顆蛋有夠派！', 'Kill for the tank! One tough egg!', '坦克拿头，这颗蛋够横的！'],
      ['這蛋殼到底有多硬啊？', 'What exactly is that shell made of?', '这蛋壳到底有多硬啊？'],
      [
        '說好幫忙扛，連尾刀都扛了。',
        'Takes the hits. Takes the last hit too.',
        '说好帮忙扛，连最后一下都包了。',
      ],
      [
        '誰說蛋只會挨打，站出來！',
        'Who said eggs were easy to beat? Show yourself!',
        '谁说蛋只会挨打，站出来！',
      ],
    ],
    ultimate: [
      [
        '蛋殼裡藏了第二條命，用得上嗎？',
        'A second life in that shell! Will they need it?',
        '蛋壳里藏了第二条命，用得上吗？',
      ],
      [
        '復活印記五秒，要不要換人打？',
        'Five seconds on the revive mark. Time to switch targets?',
        '复活印记五秒，要不要换个人打？',
      ],
      [
        '現在打死，馬上四成血站起來喔！',
        'Drop them now and they pop right back up at forty percent!',
        '现在打死，马上四成血站起来啊！',
      ],
      [
        '這份保險五秒就過期，抓好時間！',
        'That policy expires in five seconds. Time it right!',
        '这份保险五秒就过期，掐好时间！',
      ],
      [
        '頂著印記，敢不敢再往前一步？',
        'With that mark on, do you dare step a little closer?',
        '顶着印记，敢不敢再往前一步？',
      ],
      [
        '同一個對手，準備好打兩次了嗎？',
        'Ready to fight the same hero twice?',
        '同一个对手，准备好打两次了吗？',
      ],
      ['選好了奶伴，死亡假單當場撕掉。', 'Partner picked. Request to die denied.', '选好了奶伴，死亡假条当场撕掉。'],
    ],
    skill: [
      ['蛋殼外借，限時三秒！', 'Shells on loan for three seconds!', '蛋壳外借，限时三秒！'],
      ['這面盾能罩到幾個隊友？', 'How many teammates are in reach of that shield?', '这面盾能罩住几个队友？'],
      [
        '一顆蛋的殼，夠分給整隊耶！',
        'One shell with enough to go around for the whole team!',
        '一颗蛋的壳，够分给全队啊！',
      ],
      [
        '盾開了，要硬敲還是等三秒？',
        'Shield up! Crack it now or wait three seconds?',
        '盾开了，硬敲还是等三秒？',
      ],
      [
        '這蛋血越厚，借出去的殼越硬！',
        'The more health on that egg, the tougher those shields!',
        '这蛋血越厚，分出去的壳越硬！',
      ],
      [
        '趁蛋殼還在，能往前壓多少？',
        'How far can they push while that shell holds?',
        '趁蛋壳还在，能往前压多少？',
      ],
    ],
    slot: 0,
  },
  bottle: {
    kill: [
      [
        '急診今天也負責送人回泉水。',
        'The night shift now runs a shuttle to the fountain.',
        '急诊今天还负责送人回泉水。',
      ],
      [
        '補師拿頭，誰還敢喊缺輸出？',
        'The healer gets the kill! Still short on damage?',
        '辅助拿头，谁还敢说缺输出？',
      ],
      [
        '救人這麼熟，收人也這麼熟？',
        'Just as good at taking lives as saving them!',
        '救人这么熟练，收人也这么熟练？',
      ],
      [
        '這血條也歸護理站管喔？',
        'The nurse is in charge of enemy health bars too?',
        '这血条也归护士站管啊？',
      ],
      ['夜班才是狠角色！', 'Never mess with the night shift!', '夜班才是狠角色！'],
      ['這一位，等復活再掛號。', 'Next patient, please check in after you respawn.', '这位，等复活再挂号。'],
    ],
    ultimate: [
      [
        '燈亮了，這波大補能翻盤嗎？',
        'Lights on! Can that big heal turn the fight?',
        '灯亮了，这波抬血能翻盘吗？',
      ],
      [
        '補血、套盾，還有三秒減傷！',
        'Heal, shield and three seconds of damage reduction!',
        '回血、套盾，还有三秒减伤！',
      ],
      ['這條救命繩，能拉到幾個人？', 'How many can that lifeline reach?', '这根救命绳，能拉到几个人？'],
      ['整間急診室都搬來了！', 'They brought the whole emergency room!', '整个急诊室都搬来了！'],
      [
        '傷害少四分之一，還要繼續打嗎？',
        'A quarter less damage. Do you keep firing?',
        '伤害少四分之一，还要接着打吗？',
      ],
      [
        '有這盞燈撐腰，敢回頭打了嗎？',
        'With those lights on, do they turn and fight?',
        '有这盏灯撑腰，敢回头打了吗？',
      ],
      ['全網呼叫奶家人！團體急救到了！', 'Calling all Milkmates! Group care is here!', '全网呼叫奶家人！集体急救到了！'],
    ],
    skill: [
      [
        '免控零點八秒，能救命嗎？',
        'Eight tenths of a second to shrug off stuns! Enough to live?',
        '免控零点八秒，能救命吗？',
      ],
      ['解控跟補血，一次看完診。', 'Cleanse and heal in a single visit.', '解控加回血，一次看完诊。'],
      [
        '把脈還能解嘲諷，這脾氣治得好。',
        'Even taunts wash off. Great for anger management.',
        '把脉还能解嘲讽，这脾气治得好。',
      ],
      [
        '下一手控制，要不要先扣著？',
        'Do you hold the next stun until that wears off?',
        '下一手控制，要不要先捏着？',
      ],
      [
        '一趟只能看一位，誰掛到號了？',
        'One patient at a time. Who got the appointment?',
        '一趟只能看一位，谁挂上号了？',
      ],
      [
        '解控請按奶交了，對面要抓空檔嗎？',
        'Press Milk to Cleanse is down. Time to stun?',
        '解控请按奶交了，对面要抓空当吗？',
      ],
    ],
    slot: 0,
  },
  trickster: {
    kill: [
      [
        '這個人頭，隔著螢幕都聞得到。',
        'I can smell that kill through the screen.',
        '这个人头，隔着屏幕都闻得到。',
      ],
      [
        '有味青年拿分，掌聲，還有開窗！',
        'A point for the man of scents! Clap, then open a window!',
        '有味青年拿分，鼓掌，顺便开窗！',
      ],
      ['這下誰還笑得出來？我可以。', 'Who is laughing now? Well, me.', '这下谁还笑得出来？我能。'],
      ['這招夠損，我喜歡！', 'That was filthy. I loved it!', '这手够损，我喜欢！'],
      ['重播可以，拜託別附味道。', 'Run the replay. Spare us the smell.', '回放可以，千万别带味儿。'],
      [
        '恭喜對手，泉水那邊空氣好多了。',
        'Good news for the victim. Fresher air at the fountain.',
        '恭喜对手，泉水那边空气好多了。',
      ],
      ['先捧腹大笑。等等，別吸太大口。', 'Belly laugh! Careful how deep you breathe.', '先捧腹大笑。等等，别吸太大口。'],
    ],
    ultimate: [
      ['半秒後開花，快找出口！', 'Half a second to bloom! Find a way out!', '半秒后开花，快找出口！'],
      [
        '先炸一圈，還有幾顆雷會跟上？',
        'One big blast coming! How many mines will follow?',
        '先炸一圈，还有几颗雷会跟上？',
      ],
      [
        '地上要是還有雷，就得一顆顆算！',
        'Any mines left out there go off one by one!',
        '地上要是还有雷，就得一颗颗算！',
      ],
      [
        '閃得過花，閃得過埋的雷嗎？',
        'Dodge the bloom, sure. What if the exit is mined?',
        '躲得开花，躲得开埋的雷吗？',
      ],
      [
        '這花要是炸到，腿可要慢兩秒！',
        'Get caught in that bloom and you slow down for two seconds!',
        '这花要是炸到，腿可得慢两秒！',
      ],
      [
        '這種花，我建議站上風處欣賞。',
        'Best to admire this particular flower from upwind.',
        '这种花，建议站上风口欣赏。',
      ],
      ['奶蛙放屁，怎麼整片草都響了！', 'One frog fart and the whole lawn goes off!', '奶蛙放屁，怎么整片草都响了！'],
    ],
    skill: [
      [
        '雷埋好了，誰要第一個探路？',
        'Mine planted. Any volunteers to go first?',
        '雷埋好了，谁来第一个探路？',
      ],
      [
        '零點六秒後，這裡就不能亂踩了。',
        'In six tenths of a second, watch your step!',
        '零点六秒后，这儿可不能乱踩了。',
      ],
      ['看不到雷，聞得到嗎？', 'You cannot see the mine. Can you smell it?', '看不见雷，闻得着吗？'],
      [
        '這顆要等人踩，還是留給大招引爆？',
        'Will a foot set that one off, or the ult?',
        '这颗等人踩，还是留给大招引爆？',
      ],
      [
        '踩到要暈一秒，還想抄近路嗎？',
        'One wrong step and a full second stunned. Still in a hurry?',
        '踩到得晕一秒，还想抄近路吗？',
      ],
      [
        '香雷放草裡，味道還能多留十五秒。',
        'In brush, that scent can linger fifteen seconds longer.',
        '香雷埋草里，味儿还能多留十五秒。',
      ],
    ],
    slot: 0,
  },
} satisfies Record<string, Signatures>
