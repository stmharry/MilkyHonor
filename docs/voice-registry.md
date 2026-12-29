# Voice registry

This authoring record tracks the voices in the game and the scripts approved for recording. Keep provider IDs, links and configuration out of `src/` and the client `dist/`. Store credentials, working files and synthesis responses privately. Record each change here with its voice link, model and complete cue scripts. Retain older entries when a voice is replaced.

## Champions

Counts show the 93 installed takes. Since v2.14.6, each hero’s selection, ultimate and takedown recordings shuffle independently from the first play. The numbers below identify files. The nine uncurated heroes each retain a single source take per cue from the [earlier cast](#historical-fish-audio-sessions). Their Fish references identify the archived recordings, which stay outside the build and offline cache. The [playback list](../src/art/voices.ts) controls which heroes can speak. In total, 93 of 120 source recordings ship.

| Hero ID | Name | Source | Fish `reference_id` | Model | Persona | Select | Ultimate | Kill |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `frog` | 奶蛙 | Supplied recording | — | — | Dry family callouts and three laughs | 2 | 2 | 3 |
| `powder` | 奶粉 | Supplied recording | — | — | Feminine pitch and formant treatment of the seven dry takes | 2 | 2 | 3 |
| `bean` | 奶豆 | Placeholder/Uncurated | [`5b5564a32f924a4b9eb8cccea278b7a1`](https://fish.audio/m/5b5564a32f924a4b9eb8cccea278b7a1/) | `s2-pro` | Runaway boulder | 0 | 0 | 0 |
| `sigma` | 西格瑪奶蛙 | Supplied recording | — | — | Four converted calls and three pitch-shifted laughs | 2 | 2 | 3 |
| `dog` | 奶狗 | Placeholder/Uncurated | [`503013043cbc42858ea127e947ba27d8`](https://fish.audio/m/503013043cbc42858ea127e947ba27d8/) | `s2-pro` | Eager delivery pup | 0 | 0 | 0 |
| `cat` | 奶貓 | Placeholder/Uncurated | [`5debefd7faa24582b1505c52bbaa5830`](https://fish.audio/m/5debefd7faa24582b1505c52bbaa5830/) | `s2-pro` | Taunting ambusher | 0 | 0 | 0 |
| `mouse` | 奶鼠 | Placeholder/Uncurated | [`8736912cd32f4a3ca2ab5bf81b3c532c`](https://fish.audio/m/8736912cd32f4a3ca2ab5bf81b3c532c/) | `s2-pro` | Payment reminders | 0 | 0 | 0 |
| `rabbit` | 奶兔 | Supplied recording | — | — | Express delivery and a long musical selection | 2 | 2 | 2 |
| `rooster` | 奶雞 | Supplied recordings and Fish Audio | [`e4642e5edccd4d9ab61a69e82d4f8a14`](https://fish.audio/m/e4642e5edccd4d9ab61a69e82d4f8a14/) | `s3-pro` | 坤學, a trainee taking over the farm lane | 7 | 6 | 6 |
| `fish` | 奶魚 | Placeholder/Uncurated | [`7ae14f3534c44874b4f64db631ede0d6`](https://fish.audio/m/7ae14f3534c44874b4f64db631ede0d6/) | `s2-pro` | Operatic river elder | 0 | 0 | 0 |
| `soy` | 豆奶 | Fish Audio | [`33f931ec7a8749c88cda37f1100a4809`](https://fish.audio/m/33f931ec7a8749c88cda37f1100a4809/) | `s3-pro` | 豆包, a sweet and unfailingly polite AI assistant | 6 | 6 | 6 |
| `tea` | 奶茶 | Placeholder/Uncurated | [`16b146c18d094772af2039ef1a01b8e0`](https://fish.audio/m/16b146c18d094772af2039ef1a01b8e0/) | `s2-pro` | Chatty robot and its doubles | 0 | 0 | 0 |
| `little` | 小奶蛙 | Supplied recording | — | — | The family calls in a smaller voice, Seed-VC option A | 2 | 2 | 3 |
| `egg` | 奶蛋 | Placeholder/Uncurated | [`cee81314a30647ac9a22b402705bfabd`](https://fish.audio/m/cee81314a30647ac9a22b402705bfabd/) | `s2-pro` | Strict leave officer | 0 | 0 | 0 |
| `veil` | 奶皮子 | Fish Audio | [`f85988f885d546299e294e02079c89f4`](https://fish.audio/m/f85988f885d546299e294e02079c89f4/) | `s3-pro` | 黃鼠狼討封, a weasel seeking divine recognition | 5 | 5 | 6 |
| `bottle` | 奶瓶 | Placeholder/Uncurated | [`b3da22166d054961ad148a9c236e5b4c`](https://fish.audio/m/b3da22166d054961ad148a9c236e5b4c/) | `s2-pro` | Automated emergency desk | 0 | 0 | 0 |
| `trickster` | 奶屎 | Placeholder/Uncurated | [`f96426a3ea3047db803a7405ba35602c`](https://fish.audio/m/f96426a3ea3047db803a7405ba35602c/) | `s2-pro` | Onion trap in the Baoshan dialect | 0 | 0 | 0 |
| `mai` | 奶麥 | Supplied recording | — | — | Snoring, bath time and a toy | 2 | 2 | 2 |

## Fish Audio scripts

Each filename is relative to `public/voices/<hero>/`. Take one uses the bare cue. Take two adds `-2` before `.mp3`, and higher numbers follow in order. Record the words in Traditional Chinese before any synthesis-only text normalization.

### 奶皮子 · `veil` · v2.14.1

These 16 takes replace the seven supplied clips. The readings keep their original pitch and pace, including the pause before the black screen joke.

黃鼠狼討封 · `s3-pro` · [`f85988f885d546299e294e02079c89f4`](https://fish.audio/m/f85988f885d546299e294e02079c89f4/)

| File | Script |
| --- | --- |
| `select.mp3` | 老鄉，你看我像人，還是像神？ |
| `select-2.mp3` | 你看我像黃仁勳，還是馬斯克？ |
| `select-3.mp3` | 老鄉別走，你看我像不像 Faker？ |
| `select-4.mp3` | 欸，你看我像皮衣，還是像皮草？ |
| `select-5.mp3` | 你看我像野王，還是像提款機？ |
| `ultimate.mp3` | 快說！我像不像神？！ |
| `ultimate-2.mp3` | 沒封我？那我先封你喉！ |
| `ultimate-3.mp3` | 老鄉，這題答錯要扣血的！ |
| `ultimate-4.mp3` | 還敢說我像黃鼠狼？！剪了你！ |
| `ultimate-5.mp3` | 快封我為仙！不然別想回泉水！ |
| `kill.mp3` | 我看你……倒挺像黑屏的。 |
| `kill-2.mp3` | 謝謝老鄉送的人頭，功德圓滿！ |
| `kill-3.mp3` | 哼，誰叫你說我像個大傻子！ |
| `kill-4.mp3` | 這就是不配合討封的下場。 |
| `kill-5.mp3` | 修仙太累，還是搶人頭快。 |
| `kill-6.mp3` | 下次記得說像黃仁勳！ |

### 豆奶 · `soy`

豆包 · `s3-pro` · [`33f931ec7a8749c88cda37f1100a4809`](https://fish.audio/m/33f931ec7a8749c88cda37f1100a4809/)

The three unnumbered takes from v1.5.0 are unchanged. In v2.14.2 the same polite assistant delivers 15 new answers with unshakable confidence.

| File | Script |
| --- | --- |
| `select.mp3` | 我是豆奶，請問有什麼可以幫您？ |
| `select-2.mp3` | 這個問題問得非常深刻！您真是太有洞察力了！ |
| `select-3.mp3` | 這不是對線，而是……一次深層次的靈魂博弈！ |
| `select-4.mp3` | 正在深度思考中……已思考零點三秒，建議直接開送。 |
| `select-5.mp3` | 好的！以下從三個維度，為您系統性地拆解怎麼贏。 |
| `select-6.mp3` | 作為一個大語言模型，我無法評價您的操作，但建議重開。 |
| `ultimate.mp3` | 最直白、最直接、一針見血！ |
| `ultimate-2.mp3` | 底層邏輯、頂層設計、全面賦能，給我喝！ |
| `ultimate-3.mp3` | 這不是毒湯，而是為您量身定制的端到端解決方案！ |
| `ultimate-4.mp3` | 深度思考完成！這鍋幻覺，請各位慢用！ |
| `ultimate-5.mp3` | 總而言之、綜上所述、言而總之——全體蒸發！ |
| `ultimate-6.mp3` | 算力拉滿！十萬 Token 廢話直接灌頂！ |
| `kill.mp3` | 對不起，剛才編錯了，下次還敢！ |
| `kill-2.mp3` | 您說得完全正確！您剛剛確實沒了！ |
| `kill-3.mp3` | 如果您對本次擊殺滿意，別忘了點讚或重新生成喔！ |
| `kill-4.mp3` | 溫馨提示：本場傷害由 AI 生成，僅供參考，不構成復活建議。 |
| `kill-5.mp3` | 您還需要我幫您把這波陣亡，總結成三點複盤嗎？ |
| `kill-6.mp3` | 抱歉，您的血條已超出我的上下文視窗。 |

### 奶雞 · `rooster` · v2.14.3

坤學 · `s3-pro` · [`e4642e5edccd4d9ab61a69e82d4f8a14`](https://fish.audio/m/e4642e5edccd4d9ab61a69e82d4f8a14/)

The two opening introductions, first ultimate and first takedown are the four unchanged recordings from v1.9.0. Their labels below identify the supplied takes. Fish Audio voices the 15 new spoken lines.

| File | Script or supplied cue |
| --- | --- |
| `select.mp3` | 全民製作人們大家好，練習兩年半的奶雞報到！ |
| `select-2.mp3` | 喜歡唱、跳、打野、籃球，Music！ |
| `select-3.mp3` | 這把走下路，我喜歡補兵、拉扯、推塔、打籃球——Music！ |
| `select-4.mp3` | 中分頭、背帶褲，這把輸出我全包，記住！ |
| `select-5.mp3` | 對面小黑子，開局就敢不 Ban 我？ |
| `select-6.mp3` | 隊友請荔枝一點，等我發育兩年半就能 Carry！ |
| `select-7.mp3` | 想蹲我草叢？食不食油餅啊！ |
| `ultimate.mp3` | 哎呦你幹嘛哈哈喲 |
| `ultimate-2.mp3` | 再多站一秒就會爆炸——跨圖一記鐵山靠！ |
| `ultimate-3.mp3` | 迎面殘血的你，讓我如此蠢蠢欲動！ |
| `ultimate-4.mp3` | 這波團戰，給對面全員發律師函警告！ |
| `ultimate-5.mp3` | 香精煎魚？香翅撈飯？遠程吃我一記坤拳！ |
| `ultimate-6.mp3` | 躲塔下幹嘛——哎呦，照樣把你穿成串！ |
| `kill.mp3` | 雞你太美！ |
| `kill-2.mp3` | 黑子說話！剛剛公頻不是挺會叫的嗎？ |
| `kill-3.mp3` | 再敢往前點就會融化，回泉水冷靜一下吧！ |
| `kill-4.mp3` | 樹枝六六六，這個人頭真愛粉先收下了！ |
| `kill-5.mp3` | 發育兩年半，秒你只要零點五秒！ |
| `kill-6.mp3` | 律師函已經寄到對面水晶了，順便幫你點投降！ |

## Supplied recordings

These labels identify the supplied takes in filename order. Treat them as cue descriptions. Use the original masters. A cue can contain music or an effect instead of a spoken script.

| Heroes | Select | Ultimate | Kill |
| --- | --- | --- | --- |
| `frog`, `powder`, `little`, `sigma` | 1. 嘎嘎滴辣蝦！<br>2. 喔啦甘巴爹！ | 1. 安迪？<br>2. 卡腳塞！ | 1. 齁哈哈哈哈！<br>2. 安迪？ followed by laughter<br>3. Echoing laugh |
| `rabbit` | 1. Full 6.60 s selection master, 39,600 bytes<br>2. Alternate selection | 1. Primary<br>2. Alternate | 1. Primary<br>2. Alternate |
| `rooster` | 1. Primary introduction<br>2. Alternate introduction | 1. Primary reaction | 1. Primary call |
| `veil` (retired after v2.14.0) | 1. Nothing personal, kid.<br>2. Alternate selection | 1. お前はもう死んでいる。何ぃ？！<br>2. Alternate ultimate | 1. HASAGI!<br>2–3. Alternate takedowns |
| `mai` | 1. 打呼<br>2. 打呼後汪兩聲 | 1. 洗澡時尖叫，水花四濺<br>2. 鼾聲加速，撲通落水 | 1. 玩具吱一聲，繼續打呼<br>2. 狗狗在幹嘛？ |

## Live broadcast announcers

The defaults in [server/env.ts](../server/env.ts) apply unless a host supplies its own voice configuration. The announcers speak live text assembled by the [booth](../src/broadcast/booth.ts) from [desk calls](../src/broadcast/desk-lines.ts), [field calls](../src/broadcast/field-lines.ts) and the [localized scripts](../src/broadcast/copy/). They have no fixed champion takes.

| Role | Fish `reference_id` | Model | Use |
| --- | --- | --- | --- |
| Lead caster | [`93b2e60807e346c0ab19ead0cdec28f5`](https://fish.audio/m/93b2e60807e346c0ab19ead0cdec28f5/) | `s3-pro` | Play-by-play and major calls |
| Cohost / analyst | [`959b9a533d984b9a92af0c101a92118f`](https://fish.audio/m/959b9a533d984b9a92af0c101a92118f/) | `s3-pro` | Analysis and replies |

The previous cohost default was [`1593f893ae4943448d0123ed72b28524`](https://fish.audio/m/1593f893ae4943448d0123ed72b28524/) on `s3-pro` from v2.5.1 through v2.5.5.

## Historical Fish Audio sessions

### v1.3.0 · Individual cast

The [v1.3.0 scripts](https://github.com/stmharry/MilkyHonor/blob/v1.3.0/src/art/voices.ts) used `s2-pro`. Each row gives the final reference for all three recordings. Titles reproduce the cast sheet. These rows also identify the archived source takes for uncurated champions.

| Hero | Original cast title | Fish `reference_id` | Select | Ultimate | Kill |
| --- | --- | --- | --- | --- | --- |
| `frog` | mj | [`8a8b9f4e961a4c98b71f6a7f5cabd3b6`](https://fish.audio/m/8a8b9f4e961a4c98b71f6a7f5cabd3b6/) | 嘎嘎滴辣蝦！ | 安迪？ | 俺滴蝦呢？ |
| `powder` | 东北猛女 | [`8ff60fcbaa8748429da6ae4708d40e61`](https://fish.audio/m/8ff60fcbaa8748429da6ae4708d40e61/) | 咋又是左手套！ | 都過來！包餃子！ | 哎呀，露餡兒了。 |
| `bean` | 企鹅咕咕嘎嘎 | [`5b5564a32f924a4b9eb8cccea278b7a1`](https://fish.audio/m/5b5564a32f924a4b9eb8cccea278b7a1/) | 卡腳塞！煞不住！ | 蹦、蹦、完蛋啦！ | 喔，你是煞車。 |
| `sigma` | 怪物音 | [`d9dc9d29393344519f4e855f8f9e1137`](https://fish.audio/m/d9dc9d29393344519f4e855f8f9e1137/) | 哥，你睡了七年。 | 你沒卡。我按的。 | 現在才痛喔？ |
| `dog` | 元气男孩 | [`503013043cbc42858ea127e947ba27d8`](https://fish.audio/m/503013043cbc42858ea127e947ba27d8/) | 汪！丟我！丟我！ | 開門！我是包裹！ | 欸，換你裝死喔？ |
| `cat` | 无所事事 | [`5debefd7faa24582b1505c52bbaa5830`](https://fish.audio/m/5debefd7faa24582b1505c52bbaa5830/) | 摸一下，手留下！ | 一、二、三。拆。 | 氣不氣，小哥哥？ |
| `mouse` | 台灣女廣告bule | [`8736912cd32f4a3ca2ab5bf81b3c532c`](https://fish.audio/m/8736912cd32f4a3ca2ab5bf81b3c532c/) | 恭喜！您被扣款啦！ | 分六期！越繳越多！ | 妙哇！死後照扣！ |
| `rabbit` | 古怪声音01-男 | [`520688680dd1417b93951fff3cdcc776`](https://fish.audio/m/520688680dd1417b93951fff3cdcc776/) | 全網呼叫奶家人！ | 一跳！二跳！三跳加單！ | 本人不在，墓碑代收。 |
| `rooster` | 老太监 | [`e3869f2b5a0b45e484775cf02a165c53`](https://fish.audio/m/e3869f2b5a0b45e484775cf02a165c53/) | 鬧鈴變形，朕請假。 | 上朝啦！ | 准你長眠。 |
| `fish` | 长者戏腔 | [`7ae14f3534c44874b4f64db631ede0d6`](https://fish.audio/m/7ae14f3534c44874b4f64db631ede0d6/) | 誰往河裡擱薑絲！ | 進圈，急凍保鮮！ | 喲，挺新鮮。 |
| `soy` | 熊猫-四川方言 | [`6aa04b8d327247b1bc0b9ed4b6fd0a37`](https://fish.audio/m/6aa04b8d327247b1bc0b9ed4b6fd0a37/) | 這鍋湯，咋在瞪我？ | 自己人補！外人吐！ | 限奶酶，夠味吧？ |
| `tea` | 吵吵机器人 | [`16b146c18d094772af2039ef1a01b8e0`](https://fish.audio/m/16b146c18d094772af2039ef1a01b8e0/) | 歡迎歡迎，歡迎我！ | 三個我！全炸啦！ | 謝謝謝謝，炸見！ |
| `little` | 咕咕嘎嘎合并 | [`245436f980594ed0978129bc01679fe5`](https://fish.audio/m/245436f980594ed0978129bc01679fe5/) | 你先說，我原創！ | 戲弄壁諾機！ | 欸，這招我不學。 |
| `egg` | 老人 | [`cee81314a30647ac9a22b402705bfabd`](https://fish.audio/m/cee81314a30647ac9a22b402705bfabd/) | 選擇你的奶伴！ | 死掉要先請假。 | 嗯，准假。 |
| `veil` | 低沉气泡音 | [`966a0dc36e3040c2a4a1c4fec995cb96`](https://fish.audio/m/966a0dc36e3040c2a4a1c4fec995cb96/) | 我進門了。脖子還沒。 | 領口，開到腳。 | 褲子也要留？ |
| `bottle` | 趣味提示音 | [`b3da22166d054961ad148a9c236e5b4c`](https://fish.audio/m/b3da22166d054961ad148a9c236e5b4c/) | 您好，急救請按奶。 | 您已加奶，加蓋。 | 抱歉，餘命不足。 |
| `trickster` | 云南保山板桥话 | [`f96426a3ea3047db803a7405ba35602c`](https://fish.audio/m/f96426a3ea3047db803a7405ba35602c/) | 嘿嘿，來拔蔥啊！ | 一棵蔥，連環轟！ | 捧腹大笑！ |

Two earlier `s2-pro` auditions used the same cue text as the corresponding row above. Dog used [`2f32be441e4c468eac6ddb09d46c8ac1`](https://fish.audio/m/2f32be441e4c468eac6ddb09d46c8ac1/) and Trickster used [`bbe5fc5e5b5c44adbb076e7141d8d095`](https://fish.audio/m/bbe5fc5e5b5c44adbb076e7141d8d095/). The released cast used their replacements.

### v1.4.1 · Recasts

The [re-recording](https://github.com/stmharry/MilkyHonor/commit/96db0c9) kept the three v1.3.0 scripts for each hero and used `s2-pro`.

| Hero | Fish `reference_id` | Select | Ultimate | Kill |
| --- | --- | --- | --- | --- |
| `frog` | [`d370c3f10a90472f8fb307319fe8c798`](https://fish.audio/m/d370c3f10a90472f8fb307319fe8c798/) | 嘎嘎滴辣蝦！ | 安迪？ | 俺滴蝦呢？ |
| `soy` | [`33f931ec7a8749c88cda37f1100a4809`](https://fish.audio/m/33f931ec7a8749c88cda37f1100a4809/) | 這鍋湯，咋在瞪我？ | 自己人補！外人吐！ | 限奶酶，夠味吧？ |

Frog moved to the supplied family recordings in v1.5.0. Soy kept the same voice for the new AI assistant scripts above and moved to `s3-pro`.

### v0.8.0 · Shared voice

The [first 51 scripts](https://github.com/stmharry/MilkyHonor/blob/1a5a934/src/art/voices.ts) used `s2-pro`. The [recording tool](https://github.com/stmharry/MilkyHonor/blob/1a5a934/scripts/hero-voices.mjs) selected the configured Traditional Chinese voice or the shared voice. The actual reference has not been verified.
