import { tr } from '../../i18n.ts'
import type { Lang, Words } from '../../sim/types.ts'
import type { BoothStyle, Mood } from '../types.ts'

export type Beat =
  | 'open' | 'first' | 'kill' | 'ambush' | 'multi' | 'ace' | 'revenge' | 'bounty'
  | 'shutdown' | 'tower' | 'base' | 'boss' | 'steal' | 'lead' | 'comeback' | 'augment'
  | 'hats' | 'gear' | 'wounds' | 'save' | 'quiet' | 'pressure' | 'rune' | 'end'

type Style = Exclude<BoothStyle, 'auto'>
type Line = [mood: Exclude<Mood, 'hype' | 'shock'>, ...words: Words]
type Pool = readonly [Line, ...Line[]]

// The lead owns the names and the score. A beat alone says nothing about
// who is still standing, even on a kill or a steal.
const replies: Record<Beat, Record<Style, Pool>> = {
  open: {
    balanced: [
      ['calm', '我想看第一波怎麼打。', 'I want to see that first trade.', '我想看第一波怎么打。'],
      ['playful', '你猜誰先忍不住？', 'Who do you think goes for it first?', '你猜谁先忍不住？'],
      ['tense', '好，先看誰敢往前站。', 'All right, who steps up first?', '好，先看谁敢往前站。'],
    ],
    analyst: [
      ['analytic', '先看誰能搶到先手。', 'Watch who gets the first move.', '先看谁能抢到先手。'],
      ['calm', '第一波兵，推快還是慢慢吃？', 'Shove the first wave or take it slow?', '第一波兵，快推还是慢慢补？'],
      ['analytic', '開局我會盯著草叢看。', 'I’m watching the brush on the way out.', '开局我会盯着草丛看。'],
    ],
    deadpan: [
      ['dry', '我先說，我坐這裡最安全。', 'Safest seat in the house, right here.', '先说好，我坐这儿最安全。'],
      ['dry', '先說好，第一個倒的也算家人。', 'First one down is still family.', '说好了，第一个倒的也算家人。'],
      ['playful', '今天誰負責探草？', 'Who’s on brush duty today?', '今天谁负责探草？'],
    ],
    storyteller: [
      ['calm', '我在等誰先點名。', 'Who gets called out first?', '我在等谁先点名。'],
      ['playful', '一家人，今天得分兩邊站。', 'One family, and we’re picking sides.', '一家人，这会儿得分两边站。'],
      ['tense', '第一個照面，誰會讓路？', 'When they meet, who gives way?', '第一次碰面，谁会让路？'],
    ],
  },
  first: {
    balanced: [
      ['playful', '好，這下開張了。', 'And we’re on the board.', '好，这下开张了。'],
      ['tense', '第一分有了，能回敬一分嗎？', 'Can they answer that first kill?', '第一分有了，能还一个吗？'],
    ],
    analyst: [
      ['analytic', '先看這一趟會漏多少兵。', 'How much farm does that death cost?', '先看这趟会漏多少兵。'],
      ['calm', '看誰先做出下一件裝。', 'Now watch who finishes the next item.', '我会看下一件装备谁先出。'],
    ],
    deadpan: [
      ['dry', '和平到此為止。', 'There goes the truce.', '和平到此为止。'],
      ['dry', '第一張回家的票，送出了。', 'First ticket home, right there.', '這是今天第一張單程票。'],
    ],
    storyteller: [
      ['playful', '這下有名字可以記了。', 'There’s a name to remember.', '这下有名字可以记了。'],
      ['somber', '誰都不想第一個倒。', 'Nobody wants to be first to fall.', '谁都不想第一个倒。'],
    ],
  },
  kill: {
    balanced: [
      ['calm', '嗯，這一下就夠了。', 'Yeah, that’ll do it.', '嗯，这一下够了。'],
      ['tense', '還有機會換回來嗎？', 'Is there a trade on the table?', '还有机会换回来吗？'],
      ['somber', '哎，這趟得從頭走了。', 'Ouch. Long walk back.', '哎，这趟得从头走了。'],
      ['analytic', '再看一眼兵線在哪。', 'Let’s check where the wave is.', '再看一眼兵线在哪儿。'],
      ['playful', '這一分我替你記上。', 'I’ll put that one on the board.', '这一分我替你记上。'],
      ['calm', '我想再看一次最後那下。', 'I’d love another look at that last hit.', '我想再看一遍最后那下。'],
      ['tense', '先別切走，還會打嗎？', 'Stay with this. Is there more?', '先别切走，还会打吗？'],
      ['somber', '可惜，這次沒能撐住。', 'Ah, couldn’t quite hold on.', '可惜，这回没能撑住。'],
    ],
    analyst: [
      ['analytic', '值不值得，得看掉多少兵。', 'Count the lost minions before we call it.', '值不值，得看漏多少兵。'],
      ['calm', '我先看復活時間。', 'First thing I check is the death timer.', '我先看复活时间。'],
      ['analytic', '這一波能換到塔傷嗎？', 'Can that turn into tower damage?', '这波能打到塔吗？'],
      ['tense', '再追的話，代價呢？', 'What would a chase cost here?', '再追的话，代价呢？'],
      ['analytic', '看下一波兵會停在哪裡。', 'Watch where the next waves meet.', '看下一波兵会停在哪儿。'],
      ['calm', '這波交了多少招才收掉？', 'How much did they spend for that kill?', '这波交了多少技能才收掉？'],
      ['analytic', '算上趕路，得離場一陣子。', 'Add the walk back to that timer.', '算上赶路，得离场一阵子。'],
      ['analytic', '再看看兩邊的裝備差。', 'Let’s compare items after that.', '再看看两边的装备差距。'],
    ],
    deadpan: [
      ['dry', '這次回家，沒讀條。', 'No channel time on that trip home.', '这次回家，没读条。'],
      ['dry', '泉水，準備接人。', 'Fountain, you’ve got company.', '泉水，准备接人。'],
      ['playful', '趁現在，看看商店。', 'Time to check the shop.', '趁现在，看看商店。'],
      ['dry', '血條說，今天就到這裡。', 'The health bar called it a day.', '血条说，今天就到这儿。'],
      ['dry', '可以喝口水了。小口的。', 'Time for a sip. A small one.', '可以喝口水了。小口的。'],
      ['calm', '這段回放，家裡看就好。', 'Let’s keep that replay in the family.', '这段回放，自家人看看就好。'],
      ['dry', '倒數完，當沒這回事。', 'Respawn and pretend it never happened.', '倒数完，当没这回事。'],
      ['dry', '這就叫安全送達。', 'Safe delivery. Right to spawn.', '这就叫安全送达。'],
    ],
    storyteller: [
      ['somber', '換我，這下也會記很久。', 'That one would stick with me too.', '换我，这下也得记很久。'],
      ['tense', '下一回，還敢這樣打嗎？', 'Do you take that fight again?', '下一回，还敢这么打吗？'],
      ['playful', '這筆帳可以先記著。', 'Save that one for the rematch.', '这笔账可以先记着。'],
      ['calm', '我想聽聽倒下那邊怎麼說。', 'I’d love to hear the other side of that.', '我想听听倒下那边怎么说。'],
      ['somber', '等復活的時候，最容易想那一下。', 'That last hit replays while you wait.', '等复活的时候，最容易想起那一下。'],
      ['playful', '晚點吃飯，這段一定要聊。', 'That’s coming up at dinner.', '等会儿吃饭，这段一定得聊。'],
      ['tense', '這會是轉折嗎？', 'Could that be the turning point?', '这会是转折点吗？'],
      ['calm', '下次見面，心情可不一樣了。', 'The next meeting will feel different.', '下次见面，心情可不一样了。'],
    ],
  },
  ambush: {
    balanced: [
      ['tense', '原來要看的是那片草。', 'Ah, that was the brush to watch.', '原来要看的是那片草。'],
      ['calm', '這種先手很難躲。', 'That’s a tough opener to dodge.', '这种先手很难躲。'],
    ],
    analyst: [
      ['analytic', '探草那一招，值得留。', 'Worth saving a skill to check brush.', '探草的技能，值得留。'],
      ['analytic', '看得越晚，越難反應。', 'Lose sight and you lose time to react.', '看得越晚，越难反应。'],
    ],
    deadpan: [
      ['dry', '草叢說它只負責保密。', 'The grass keeps a good secret.', '草丛说它只负责保密。'],
      ['dry', '那片草，有住戶。', 'That patch of grass has tenants.', '那片草，有住户。'],
    ],
    storyteller: [
      ['somber', '再經過這裡，難免會多看一眼。', 'You’ll look twice next time you pass.', '再经过这儿，难免会多看一眼。'],
      ['playful', '下回換誰躲在裡面？', 'Who gets to hide there next time?', '下回换谁躲在里面？'],
    ],
  },
  multi: {
    balanced: [
      ['tense', '這幾下接得真快。', 'That was quick. Back to back.', '这几下接得真快。'],
      ['playful', '你數到哪了？', 'How many did you count?', '你数到哪儿了？'],
    ],
    analyst: [
      ['analytic', '復活時間也可能很接近。', 'Those respawns could come close together.', '复活时间也可能很接近。'],
      ['calm', '先算人數，再決定推多深。', 'Check the numbers before pushing deeper.', '先算人数，再决定推多深。'],
    ],
    deadpan: [
      ['dry', '同一個名字，貼上就好。', 'Same name. Just copy and paste.', '同一个名字，粘贴就行。'],
      ['playful', '慢一點，我還在畫正字。', 'Slow down, I’m still making tally marks.', '慢一点，我还在画正字。'],
    ],
    storyteller: [
      ['tense', '又是這個名字。', 'There’s that name again.', '又是这个名字。'],
      ['calm', '一段回放就能剪出精華了。', 'That’s a highlight reel in one fight.', '一段回放就能剪出集锦了。'],
    ],
  },
  ace: {
    balanced: [
      ['tense', '這下得看兵線了。', 'Now it’s all about the waves.', '这下得看兵线了。'],
      ['somber', '一個都沒能留下來。', 'Nobody left on that side.', '一个都没能留下来。'],
    ],
    analyst: [
      ['analytic', '第一個復活的還要多久？', 'How long until the first respawn?', '第一个复活的还要多久？'],
      ['tense', '兵線要是太遠，就未必能拆。', 'If the wave’s too far out, the base may hold.', '兵线要是太远，就未必能拆。'],
    ],
    deadpan: [
      ['dry', '全家到齊，在泉水集合。', 'Family reunion at the fountain.', '全家到齐，在泉水集合。'],
      ['dry', '可以一起看倒數了。', 'Now they can count down together.', '可以一起看倒计时了。'],
    ],
    storyteller: [
      ['somber', '最難熬的是只能看著。', 'Having to watch is the hardest part.', '最难熬的是只能看着。'],
      ['tense', '還等得到下一次交手嗎？', 'Will they get another fight?', '还能等到下一次交手吗？'],
    ],
  },
  revenge: {
    balanced: [
      ['playful', '對，又是這兩位。', 'Yep, those two again.', '对，又是这两位。'],
      ['calm', '這回換邊拿分。', 'Point goes the other way this time.', '这回换边拿分。'],
    ],
    analyst: [
      ['analytic', '兩次交手，差別出在哪？', 'What changed between those two fights?', '两次交手，差别在哪儿？'],
      ['calm', '我想比一下兩次的起手。', 'I’d compare how those fights started.', '我想比一下两次的起手。'],
    ],
    deadpan: [
      ['dry', '回禮收到了，還要回嗎？', 'Gift returned. Do we send another?', '回礼收到了，还得回吗？'],
      ['dry', '好，兩邊都可以存圖了。', 'Now both can save a screenshot.', '好，两边都可以存图了。'],
    ],
    storyteller: [
      ['playful', '這兩位，誰肯先說算了？', 'Which of those two will let it go first?', '这两位，谁肯先说算了？'],
      ['tense', '我已經在等下次碰面了。', 'I can’t wait for those two to meet again.', '我已经在等下次碰面了。'],
    ],
  },
  bounty: {
    balanced: [
      ['calm', '嗯，這筆賞金得算進去。', 'Right, factor in that bounty.', '嗯，这笔赏金得算进去。'],
      ['tense', '有賞金，這一分就更值錢了。', 'A bounty makes that kill worth more.', '有赏金，这一分就更值钱了。'],
    ],
    analyst: [
      ['analytic', '算交換，得連賞金一起算。', 'Price the bounty into the trade.', '算交换，得连赏金一起算。'],
      ['analytic', '有賞金的時候，一換一也有價差。', 'With a bounty, even a trade can pay off.', '有赏金的时候，一换一也有差价。'],
    ],
    deadpan: [
      ['dry', '連殺還附帶標價。', 'A streak comes with a price tag.', '连杀还附带标价。'],
      ['dry', '這數字，商店看了會笑。', 'The shop likes that number.', '这数字，商店看了会笑。'],
    ],
    storyteller: [
      ['calm', '連殺越亮眼，越容易被盯上。', 'A good run puts a target on your back.', '连杀越亮眼，越容易被盯上。'],
      ['playful', '有了賞金，連老朋友都會心動。', 'Even an old friend might be tempted.', '有了赏金，连老朋友都会心动。'],
    ],
  },
  shutdown: {
    balanced: [
      ['calm', '好，連殺停在這裡。', 'So that’s where the streak ends.', '好，连杀停在这儿。'],
      ['somber', '可惜，沒能再添一筆。', 'Ah, no more to add to that run.', '可惜，没能再添一笔。'],
    ],
    analyst: [
      ['analytic', '連殺歸零，裝備還在。', 'Streak’s gone. The items stay.', '连杀清零，装备还在。'],
      ['calm', '這一下，經濟差變了多少？', 'How far did that move the gold gap?', '这一下，经济差变了多少？'],
    ],
    deadpan: [
      ['dry', '好，這個數字不用再改了。', 'Well, we can stop counting.', '好，这个数字不用再改了。'],
      ['dry', '連殺服務暫停一次。', 'Streak service interrupted.', '连杀服务暂停一次。'],
    ],
    storyteller: [
      ['somber', '打出這一串，不容易啊。', 'It took a lot to put that run together.', '打出这一串，可不容易。'],
      ['playful', '連殺的跟終結的，都記一下。', 'Remember the run and who stopped it.', '连杀的和终结的，都记一下。'],
    ],
  },
  tower: {
    balanced: [
      ['calm', '下次退到這裡，就沒塔了。', 'No more tower cover on that retreat.', '下次退到这儿，就没塔了。'],
      ['tense', '這條路，能再推多遠？', 'How much farther can that push go?', '这条路，还能推多远？'],
      ['analytic', '再來看守方在哪裡接兵。', 'Watch where the defense meets the wave.', '接着看防守方在哪儿接兵。'],
    ],
    analyst: [
      ['analytic', '少一座塔，清線得先看視野。', 'Down a tower, check vision before clearing.', '少一座塔，清线得先看视野。'],
      ['calm', '這裡沒了塔，站位得改。', 'Time to adjust the spacing.', '这儿没了塔，站位得改。'],
      ['analytic', '這裡少了塔，探草就更重要了。', 'Brush checks matter more without that tower.', '这里少了塔，探草就更重要了。'],
    ],
    deadpan: [
      ['dry', '這裡以後不能躲雨了。', 'There goes the shelter from the rain.', '这里以后不能躲雨了。'],
      ['dry', '集合地點，請重新選。', 'Please update your meeting point.', '集合地点，请重新选。'],
      ['playful', '路是寬了，心裡有點空。', 'More room. Less comfort.', '路是宽了，心里有点空。'],
    ],
    storyteller: [
      ['somber', '回家的路上，少了一站。', 'One less stop on the way home.', '回家的路上，少了一站。'],
      ['tense', '守方下一波想在哪裡打？', 'Where will the defense make a stand?', '防守方下一波想在哪儿打？'],
      ['calm', '下次走到這裡，得靠自己了。', 'That tower won’t bail anyone out again.', '下次走到这儿，得靠自己了。'],
    ],
  },
  base: {
    balanced: [
      ['tense', '兵線離水晶還有多遠？', 'How far is the wave from the crystal?', '兵线离水晶还有多远？'],
      ['tense', '這裡能守住嗎？', 'Can the defense hold here?', '这儿能守住吗？'],
    ],
    analyst: [
      ['analytic', '清得掉兵，才有時間喘。', 'Clear the wave to buy breathing room.', '清掉兵线，才能喘口气。'],
      ['tense', '守家得留一招清兵。', 'Save a spell for the wave on defense.', '守家得留个技能清兵。'],
    ],
    deadpan: [
      ['dry', '門都開了，還是別請進吧。', 'Door’s open. I’d skip the welcome.', '门都开了，还是别请进吧。'],
      ['dry', '水晶，遠遠看就好。', 'Best admire that crystal from a distance.', '水晶，远远看看就好。'],
    ],
    storyteller: [
      ['tense', '這一步再退，就到家了。', 'One more step back and you’re home.', '这一步再退，就到家了。'],
      ['somber', '換我在守，最怕聽到小兵的腳步。', 'On defense, I’d dread those little footsteps.', '换我来守，最怕听到小兵的脚步。'],
    ],
  },
  boss: {
    balanced: [
      ['calm', '好，下一步往哪走？', 'All right, where to next?', '好，下一步往哪儿走？'],
      ['tense', '河道的事算完了嗎？', 'Are we done in the river yet?', '河道这边算完了吗？'],
    ],
    analyst: [
      ['analytic', '拿完要轉線，先看哪路兵近。', 'Check the nearest wave before rotating.', '拿完要转线，先看哪路兵近。'],
      ['calm', '我會看另一邊能換到什麼。', 'What can the other side take in return?', '我会看另一边能换到什么。'],
    ],
    deadpan: [
      ['dry', '河裡今天少一張嘴。', 'One less mouth to feed in the river.', '河里今天少一张嘴。'],
      ['dry', '這一筆，算河道收入。', 'Put that under river income.', '这一笔，算河道收入。'],
    ],
    storyteller: [
      ['calm', '回頭看，這一刻可能很關鍵。', 'We may look back on that moment.', '待会儿回头看，这一刻可能很关键。'],
      ['tense', '下一波，誰敢先開？', 'Who’s willing to take the next fight?', '下一波，谁敢先开？'],
    ],
  },
  steal: {
    balanced: [
      ['tense', '就看最後那一下。', 'It all came down to that last hit.', '就看最后那一下。'],
      ['somber', '哎，差點就到手了。', 'Oh, so close to securing it.', '哎，差点就到手了。'],
    ],
    analyst: [
      ['analytic', '這就是為什麼要先封入口。', 'That’s why you screen off the entrances.', '这就是为什么要先封入口。'],
      ['calm', '血量越低，越得防那一手。', 'Low health? Watch for the steal.', '血量越低，越得防那一手。'],
    ],
    deadpan: [
      ['dry', '打了半天，名字是別人的。', 'All that work, and the other team gets the credit.', '打了半天，名字是别人的。'],
      ['dry', '最後一下，請了外援。', 'They outsourced the last hit.', '最后一下，请了外援。'],
    ],
    storyteller: [
      ['somber', '換我丟掉這個，今晚會一直想。', 'I’d be replaying that loss all night.', '换我丢了这个，今晚会一直想。'],
      ['playful', '這一幕，兩邊一定各有說法。', 'You’ll hear two versions of that story.', '这一幕，两边肯定各有说法。'],
    ],
  },
  lead: {
    balanced: [
      ['calm', '對，現在換這邊在前面。', 'Right, the lead has changed hands.', '对，现在换这边领先。'],
      ['tense', '能把差距再拉開嗎？', 'Can they stretch that lead?', '能把差距再拉开吗？'],
      ['analytic', '看下一波能不能守住。', 'Let’s see if it lasts through the next wave.', '看下一波能不能守住。'],
    ],
    analyst: [
      ['analytic', '這些錢，多少已經換成裝備？', 'How much of that gold is in items?', '这些钱，多少已经换成装备？'],
      ['calm', '再看塔數，兩邊差多少？', 'Now compare the tower count.', '再看塔数，两边差多少？'],
      ['analytic', '多這筆錢，能早一波出裝嗎？', 'Does that buy an item a wave earlier?', '多这笔钱，能早一波出装吗？'],
    ],
    deadpan: [
      ['dry', '領先這位置，換人坐了。', 'New occupant in first place.', '领先这位置，换人坐了。'],
      ['dry', '帳本翻面了。', 'Flip the ledger over.', '账本翻面了。'],
      ['playful', '先別寫死，鉛筆借我。', 'Let me put that down in pencil.', '先别写死，铅笔借我。'],
    ],
    storyteller: [
      ['tense', '追上來了，守得住嗎？', 'They caught up. Can they stay ahead?', '追上来了，守得住吗？'],
      ['calm', '這下換另一邊追了。', 'Now the chase goes the other way.', '这下换另一边追了。'],
      ['playful', '看來領先也得輪流。', 'Taking turns out in front, then.', '看来领先也得轮流。'],
    ],
  },
  comeback: {
    balanced: [
      ['playful', '還真給追過去了。', 'They’ve actually pulled ahead.', '还真给追过去了。'],
      ['tense', '好，這個領先能留多久？', 'So how long can they hang on to it?', '好，这个领先能留多久？'],
    ],
    analyst: [
      ['analytic', '錢追過了，兵線跟得上嗎？', 'Ahead in gold. Are the waves in place?', '经济反超了，兵线跟得上吗？'],
      ['calm', '換我，會先看裝備再開。', 'I’d check items before forcing a fight.', '换我，会先看装备再开。'],
    ],
    deadpan: [
      ['dry', '現在改口，還來得及嗎？', 'Too late to change my pick?', '现在改口，还来得及吗？'],
      ['dry', '重播先留著，免得有人不信。', 'Keep the replay in case we need proof.', '回放先留着，免得有人不信。'],
    ],
    storyteller: [
      ['playful', '我就愛看這種追法。', 'That’s the kind of comeback I love.', '我就爱看这种追法。'],
      ['tense', '最難的，說不定是守住這一刻。', 'Holding on might be the hardest part.', '最难的，说不定是守住这一刻。'],
    ],
  },
  augment: {
    balanced: [
      ['calm', '好，這張我想看實戰。', 'I want to see that pick in action.', '好，这张我想看实战。'],
      ['playful', '換成你，也會選這張嗎？', 'Would you have picked that one too?', '换成你，也会选这张吗？'],
      ['analytic', '再看看跟裝備怎麼搭。', 'Let’s see how that fits the build.', '再看看跟装备怎么搭。'],
    ],
    analyst: [
      ['analytic', '有了這張，出裝順序要改嗎？', 'Does that change what they build next?', '有了这张，出装顺序要改吗？'],
      ['calm', '我會把英雄跟卡放在一起看。', 'I’d judge that pick by the hero it’s on.', '我会把英雄跟卡放在一起看。'],
      ['analytic', '補弱點，還是把強項放大？', 'Cover a weakness or lean into a strength?', '补短板，还是把强项放大？'],
    ],
    deadpan: [
      ['dry', '選定了。另外兩張就別想了。', 'Best forget the other two now.', '选好了。另外两张就别想了。'],
      ['playful', '這張我也想拿，能借嗎？', 'I wanted that one. Can I borrow it?', '这张我也想拿，能借吗？'],
      ['dry', '選好了。這張不用另外付錢。', 'Good choice. No extra charge.', '选好了。这张不用另外付钱。'],
    ],
    storyteller: [
      ['playful', '同一個英雄，這下有新玩法了。', 'Same hero, a new way to play.', '同一个英雄，这下有新玩法了。'],
      ['tense', '下次碰面，對面會記得這張嗎？', 'Will the other side remember that pick?', '下次碰面，对面会记得这张吗？'],
      ['calm', '我想知道這張會在哪一波出彩。', 'Which fight will make that pick shine?', '我想知道这张会在哪一波出彩。'],
    ],
  },
  hats: {
    balanced: [
      ['playful', '好，鏡頭往上一點。', 'Tilt the camera up a little.', '好，镜头往上一点。'],
      ['calm', '別光看帽子，看看血量。', 'Check the health under that hat.', '别光看帽子，看看血量。'],
      ['playful', '你看，帽子也算戰力。', 'See? Hats count as firepower.', '你看，帽子也算战力。'],
    ],
    analyst: [
      ['analytic', '對，帽子不佔裝備格。', 'Right, no item slot needed.', '对，帽子不占装备栏。'],
      ['calm', '這一頂連生命都加。', 'That hat adds health too.', '这一顶连生命值都加。'],
      ['analytic', '物攻跟法強，兩邊都有加。', 'That boosts both attack and spell power.', '物攻和法强，两边都有加。'],
    ],
    deadpan: [
      ['dry', '裝備格很省，頭頂就難說。', 'Saves inventory space. Costs headroom.', '装备栏很省，头顶就难说。'],
      ['dry', '橋上風大，按好。', 'Windy bridge. Hold that down.', '桥上风大，按好。'],
      ['playful', '這算身高嗎？', 'Does that count toward height?', '这算身高吗？'],
      ['dry', '帽子有加防曬嗎？', 'What’s the sun protection on that?', '帽子加防晒吗？'],
    ],
    storyteller: [
      ['playful', '賽後合照，這位站後面。', 'Back row for the family photo, please.', '赛后合影，这位站后面。'],
      ['calm', '這下遠遠就認得出來了。', 'I’d know that silhouette anywhere.', '这下远远就认得出来了。'],
      ['playful', '贏了的話，帽子也有獎嗎？', 'If they win, does the hat get a medal?', '赢了的话，帽子也有奖吗？'],
    ],
  },
  gear: {
    balanced: [
      ['analytic', '下一波換血，看看差多少。', 'Watch the difference on the next trade.', '下一波换血，看看差多少。'],
      ['calm', '嗯，這件得記一下。', 'Yeah, keep an eye on that item.', '嗯，这件得记一下。'],
      ['playful', '接下來你會補哪件？', 'What would you build next?', '接下来你会补哪件？'],
    ],
    analyst: [
      ['analytic', '看對面要不要跟著換裝。', 'Will the other side adjust the build?', '看对面要不要跟着换装。'],
      ['calm', '這時候開打，先比裝備。', 'Compare items before taking a fight here.', '这时候开打，先比装备。'],
      ['analytic', '現在換血得重新算了。', 'Time to rethink those trades.', '现在换血得重新算了。'],
    ],
    deadpan: [
      ['dry', '錢沒不見，穿在身上了。', 'The gold’s right there. They’re wearing it.', '钱没丢，穿身上了。'],
      ['dry', '這筆開銷，找對面報帳。', 'Send the bill to the other side.', '这笔钱，记对面账上。'],
      ['playful', '好，商店先得一分。', 'Point to the shopkeeper.', '好，商店先得一分。'],
    ],
    storyteller: [
      ['calm', '下回交手，多了個變數。', 'One more twist for the next meeting.', '下回交手，多了个变数。'],
      ['playful', '這件是特地為誰準備的？', 'Who did they have in mind for that one?', '这件是特地为谁准备的？'],
      ['tense', '對面會不會留意到這件？', 'Will the other side spot that purchase?', '对面会不会留意到这件？'],
    ],
  },
  wounds: {
    balanced: [
      ['tense', '這下還能補回多少？', 'How much can they heal back now?', '这下还能回多少血？'],
      ['somber', '哎，現在補一口都要算。', 'Every bit of healing counts here.', '哎，现在每一口奶都得算。'],
    ],
    analyst: [
      ['analytic', '能補回多少，決定能站多前面。', 'How far up can you play on that healing?', '能回多少血，决定能站多靠前。'],
      ['calm', '下次換血，先算能回多少。', 'Factor healing into the next trade.', '下次换血，先算能回多少。'],
    ],
    deadpan: [
      ['dry', '血條的事，我建議先補再說。', 'My medical opinion? Heal first.', '血条的事，我建议先补再说。'],
      ['dry', '這時候，補血的都算親人。', 'Anyone with a heal is family now.', '这时候，能加血的都算亲人。'],
    ],
    storyteller: [
      ['somber', '這時候最想聽到有人說能補。', 'You’d love to hear someone call a heal.', '这时候最想听到有人说能奶。'],
      ['tense', '換成你，會退這一步嗎？', 'Would you take a step back here?', '换成你，会退这一步吗？'],
    ],
  },
  save: {
    balanced: [
      ['tense', '這一下，來得及嗎？', 'Was that in time?', '这一下，来得及吗？'],
      ['playful', '我剛才都忘了呼吸。', 'I was holding my breath there.', '我刚才都忘了呼吸。'],
    ],
    analyst: [
      ['analytic', '能多撐一下，就可能等到下一招。', 'A second could buy one more cast.', '能多撑一下，就可能等到下个技能。'],
      ['calm', '有時候拉開一點就夠了。', 'Sometimes a little space is enough.', '有时拉开一点就够了。'],
    ],
    deadpan: [
      ['dry', '我先把那口氣吸回來。', 'Let me catch my breath first.', '我先喘口气。'],
      ['dry', '這個心跳，算我今天運動過了。', 'That’s my cardio for the day.', '这心跳，算我今天运动过了。'],
    ],
    storyteller: [
      ['tense', '這種時候，一秒有夠長。', 'A second feels so long right there.', '这时候，一秒可真长。'],
      ['somber', '再多給一點時間就好。', 'Just a little more time, please.', '再多给一点时间就好。'],
    ],
  },
  quiet: {
    balanced: [
      ['calm', '好，讓我看一眼小地圖。', 'Let me glance at the minimap.', '好，让我看一眼小地图。'],
      ['analytic', '你會先看兵線，還是裝備？', 'What do you check first, waves or items?', '你会先看兵线，还是装备？'],
      ['playful', '趁現在，你猜誰先動手？', 'Quick prediction. Who goes first?', '趁现在，你猜谁先动手？'],
      ['calm', '嗯，我想再看一下走位。', 'I want another look at the footwork.', '嗯，我想再看一下走位。'],
      ['tense', '越安靜，我越想看草叢。', 'When it gets quiet, I watch the brush.', '越安静，我越想看草丛。'],
      ['calm', '我倒想知道下一波要怎麼接。', 'I wonder how they’ll play the next wave.', '我倒想知道下一波要怎么接。'],
      ['analytic', '來，兩邊的等級比一下。', 'Let’s compare levels for a moment.', '来，两边的等级比一下。'],
      ['playful', '說到這裡，你會想上場嗎？', 'So, tempted to jump in yourself?', '说到这儿，你想上场吗？'],
    ],
    analyst: [
      ['analytic', '清線快一點，就能先選位置。', 'Clear first and you get first pick of spots.', '清线快一点，就能先挑位置。'],
      ['calm', '我會留一招，等對面走近。', 'I’d hold a skill until they step up.', '我会留个技能，等对面走近。'],
      ['analytic', '往前走之前，先找退路。', 'Find a way out before stepping in.', '往前走之前，先找退路。'],
      ['analytic', '想搶草叢，兵線能放掉多少？', 'How much farm is brush control worth?', '想抢草丛，能放掉多少兵？'],
      ['calm', '補最後一下，也是出手的空檔。', 'A last hit can leave you open.', '补最后一下，也会露出破绽。'],
      ['analytic', '要是把招交給兵，誰來防先手？', 'Spend a spell on minions and what’s left?', '技能交给小兵，拿什么防先手？'],
      ['calm', '兩邊的攻擊距離，可以比一下。', 'Worth comparing attack ranges here.', '两边的攻击距离，可以比一下。'],
      ['analytic', '要是有位移，先想辦法騙掉。', 'If they’ve got a dash, bait it out.', '要是有位移，先想办法骗掉。'],
    ],
    deadpan: [
      ['dry', '小兵倒是準時上班。', 'The minions are always on time.', '小兵都知道准时上班。'],
      ['playful', '你探草會用技能，還是用臉？', 'Brush check. Spell or face?', '你探草用技能，还是用脸？'],
      ['dry', '我的走位，通常是跟著小兵。', 'Me? I let the minions go first.', '我的走位，通常是跟着小兵。'],
      ['dry', '這時候喝水，最容易錯過擊殺。', 'Take a sip and you miss a kill.', '这时候喝水，最容易错过击杀。'],
      ['calm', '換我上，先找商店在哪。', 'I’d still be looking for the shop.', '换我上，先找商店在哪儿。'],
      ['dry', '草不會咬人。裡面另計。', 'Grass won’t bite. The locals might.', '草不会咬人。里面另算。'],
      ['dry', '這段時間，算小兵的鏡頭。', 'Let’s give the minions some airtime.', '这段时间，算小兵的镜头。'],
      ['playful', '你先猜，我負責賽後答對。', 'You predict. I’ll be right after the game.', '你先猜，我负责赛后答对。'],
    ],
    storyteller: [
      ['calm', '有時候，最難的是忍住不打。', 'Sometimes the hard part is holding back.', '有时候，最难的是忍住不打。'],
      ['playful', '一家人裡，誰最藏不住心事？', 'Who in this family has the worst poker face?', '一家人里，谁最藏不住心事？'],
      ['tense', '我在等那個先往前走的人。', 'I’m waiting for someone to take that step.', '我在等那个先往前走的人。'],
      ['calm', '你說誰最有耐心？', 'Who’s got the most patience here?', '你觉得谁最有耐心？'],
      ['playful', '平常越熟，越知道怎麼騙招。', 'Old friends know just how to bait you.', '平时越熟，越知道怎么骗技能。'],
      ['tense', '下一次照面，誰會先改打法？', 'Who changes it up when they meet again?', '下次碰面，谁会先换打法？'],
      ['calm', '每一波小兵，都有機會當主角。', 'Any wave could be the one to win it.', '每一波小兵，都有机会当主角。'],
      ['playful', '我想聽聽兩邊現在各自在想什麼。', 'I’d love to hear both sides right now.', '我想听听两边现在各自在想什么。'],
    ],
  },
  pressure: {
    balanced: [
      ['tense', '這波來得及清嗎？', 'Can they clear in time?', '这波来得及清吗？'],
      ['analytic', '先盯著小兵看。', 'Keep an eye on those minions.', '先盯着小兵看。'],
      ['calm', '看看這一波能磨掉多少血。', 'Let’s see how much damage that wave gets.', '看看这一波能磨掉多少血。'],
    ],
    analyst: [
      ['analytic', '清兵比追人要緊。', 'Clear the wave before chasing.', '清兵比追人要紧。'],
      ['tense', '能在下一波趕到前清乾淨嗎？', 'Can they clear before the next wave joins?', '能在下一波赶到前清干净吗？'],
      ['analytic', '守方要小心，清兵時容易吃招。', 'Clearing can leave the defense open.', '防守方要小心，清兵时容易吃技能。'],
    ],
    deadpan: [
      ['dry', '小兵也是來贏的。', 'The minions came to win too.', '小兵也是来赢的。'],
      ['dry', '這群客人，不請也來。', 'These guests don’t wait for an invitation.', '这群客人，不请也来。'],
      ['playful', '小兵敲門，方便開一下嗎？', 'Minions at the door. Anyone home?', '小兵敲门，方便开一下吗？'],
    ],
    storyteller: [
      ['tense', '會不會是小兵立大功？', 'Will the minions be the heroes here?', '会不会是小兵立大功？'],
      ['calm', '鏡頭給小兵，這段看他們的。', 'Let’s follow the little guys for a bit.', '镜头给小兵，这段看他们的。'],
      ['somber', '守的人，最怕再來一波。', 'On defense, you dread that next wave.', '守的人，最怕再来一波。'],
    ],
  },
  rune: {
    balanced: [
      ['calm', '這樣能多撐多久？', 'How much time does that buy?', '这样能多撑多久？'],
      ['analytic', '這個位置，下次還值得爭。', 'That spot’s worth contesting next time.', '这个位置，待会儿还值得争。'],
    ],
    analyst: [
      ['analytic', '記一下時間，下次可以提早卡位。', 'Time that pickup to get there early next time.', '记下时间，下次可以提前卡位。'],
      ['calm', '先拿到，對面就少一個選擇。', 'That takes an option away from the other side.', '先拿到，对面就少一个选择。'],
    ],
    deadpan: [
      ['dry', '這個別排隊，排到就沒了。', 'Don’t queue. It’ll be gone by your turn.', '这个不用排队，排到就没了。'],
      ['dry', '下次請早，真的要早。', 'Come back early. Very early.', '下次请早，真得早。'],
    ],
    storyteller: [
      ['playful', '下一回，誰會先來等？', 'Who’ll be waiting there next time?', '下一回，谁会先来等？'],
      ['tense', '為了這個位置，值得打一場嗎？', 'Is that spot worth a fight?', '为了这个位置，值得打一场吗？'],
    ],
  },
  end: {
    balanced: [
      ['playful', '恭喜，也謝謝兩邊。', 'Congratulations, and well played to both sides.', '恭喜，也谢谢两边。'],
      ['calm', '好，這一局就到這裡。', 'And that’s the game. Well played.', '好，这一局就到这里。'],
    ],
    analyst: [
      ['calm', '我想回頭看最後一波兵。', 'I’d go back to that final wave.', '我想回头看看最后一波兵。'],
      ['analytic', '回看這場，你會先看哪一波？', 'Which play would you review first?', '回看这场，你会先看哪一波？'],
    ],
    deadpan: [
      ['dry', '現在可以放心喝水了。', 'It’s safe to take a sip now.', '现在可以放心喝水了。'],
      ['playful', '好，現在又是一家人了。', 'All right, we’re family again.', '好，现在又是一家人了。'],
    ],
    storyteller: [
      ['playful', '你說，誰會先開口約下一局？', 'Who asks for a rematch first?', '你说，谁会先开口约下一局？'],
      ['calm', '贏的好好慶祝，輸的下回再來。', 'Enjoy the win. Run it back sometime.', '赢的记得庆祝，输的下回再打回来。'],
    ],
  },
}

// Reuse the whole take, including delivery, across plays and booth styles.
const surprise: Pool = [
  ['tense', '我的天。', 'Oh my.', '我的天。'],
  ['tense', '這也行？', 'No way.', '这也行？'],
]
const admiration: Pool = [
  ['playful', '漂亮。', 'So good.', '漂亮。'],
  ['playful', '好一手。', 'What a play.', '好一手。'],
]
const reactions: Partial<Record<Beat, Pool>> = {
  first: admiration,
  multi: admiration,
  ace: surprise,
  shutdown: surprise,
  steal: surprise,
  comeback: admiration,
  hats: [
    ['dry', '很合身。', 'Nice fit.', '很合身。'],
    ['playful', '好看耶。', 'Looks good.', '好看啊。'],
  ],
}

function pick(lang: Lang, pool: Pool, index: number) {
  const offset = index % pool.length
  const [mood, ...words] = pool[offset < 0 ? offset + pool.length : offset]
  return { text: tr(lang, words), mood }
}

export function reply(lang: Lang, style: Style, beat: Beat, index: number): { text: string; mood: Mood } {
  return pick(lang, replies[beat][style], index)
}

export function reaction(lang: Lang, beat: Beat, index: number): { text: string; mood: Mood } | undefined {
  const pool = reactions[beat]
  return pool && pick(lang, pool, index)
}
