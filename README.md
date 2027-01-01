# 奶蛙榮耀 · Honor of Naiwa

[開始對戰 · Play on the web](https://www.stmharry.io/MilkyHonor/)

奶氏家族登上雲端茶園。選一位英雄，跟著小兵推塔，摧毀敵方水晶。試試單中大亂鬥，十人一座橋，記得出門前先買鞋。

A mobile-first, original 3D battle arena. A seeded TypeScript match engine runs at 20 Hz, with WebGL 2 rendering and a touch, mouse, keyboard and gamepad interface. Traditional Chinese is the default. Switch languages in **帳號與設定 → 顯示 / Account & Settings → Display**. Open **Guide** from the Settings footer.

## 快速開始 · Quick start

手機和平板可直向逛大廳、試穿造型、備戰、查看天梯與選擇戰場。配對、進入房間、選角或對戰時請轉為橫向。開戰前可在轉向提示中返回大廳或取消配對。畫面未旋轉時，請關閉直向鎖定。連線對戰會繼續。轉回橫向後重新推動搖桿。

Browse Home, try on looks, edit loadouts, check the ladder and pick a battlefield in portrait, including in the installed app. Turn your phone or tablet sideways to start matchmaking, join a room, draft or play. Before play, the rotation screen lets you go home or cancel a search. If the screen stays upright, turn off Orientation Lock. Online matches keep running. Move the stick again after turning back. Spectator TV and desktop mouse windows work in either orientation.

手机和平板可竖屏逛大厅、试穿造型、备战、查看天梯和选择战场。匹配、进入房间、选角或对战时请转为横屏。开战前可在旋转提示中返回大厅或取消匹配。若画面未旋转，请关闭竖排方向锁定。联机对战会继续。转回横向后重新推动摇杆。

### 選擇玩法 · Pick a mode · 选择玩法

在大廳橫滑技能下方的頭像列預覽英雄，放手選定金圈中的英雄，也可直接點選其他頭像。拖曳英雄可旋轉，輕點會打招呼。點名字旁的四菱形可依分路挑選 18 位英雄。從上方的捷徑查看戰績、備戰與造型。橫向時，右側由上而下是「對戰」、「排位賽 S1」，再來是「加入房間」和「觀戰」。直向時，「對戰」與「排位賽 S1」並排在頭像列下方。

- **對戰** → 選擇戰場，再選 **單人 AI** 或 **自訂房間**，設定難度後點 **開始對戰** 或 **建立房間**。經典峽谷可選分路。單挑可自選雙方英雄，對手預設為隨機。按 **再來一局** 會保留上一局的對手。單中大亂鬥預設 **線上配對**，點 **組隊** 或 **開始配對**。按返回、Esc 或手把 B 回大廳。
- **對戰 → 單挑 → 單人 AI → 訓練營** 可離線試招。點 DPS 旁的靶心，領取 5,000 蛙幣、升級或把木樁的護甲與魔防調成 0、100 或 200。開啟零冷卻可無限使用法力，技能最快每 0.25 秒施放一次。關閉後可測試實際出裝。停手 3 秒，木樁回滿血並清空連招。練習不計入排位或戰績，也不發獎勵。
- **排位賽** 可用 Google 登入，選首選、次選分路或補位，再點 **開始配對**。訪客可玩單機排位練習，也能從單中大亂鬥點 **線上配對**。
- **加入房間** 可輸入 4–6 位英數房號（預設四位數）或點選開放房間。網頁版會自動連到官方伺服器。已登入的玩家使用帳號暱稱，訪客使用設定中的暱稱，留白則顯示英雄名。點 **觀戰** 開啟導播台。

Drag the portrait row below the skills to preview heroes. Release to choose the hero in the gold ring, or tap another portrait to center it. Tap the four diamonds beside the name to browse all 18 by lane. Drag the hero to turn, tap to salute or tap any skill for details. Use the shortcut strip for Record, Loadout and Looks. In landscape and on desktop, find **Battle** above **Ranked S1** on the right. In portrait they sit side by side below the portraits. **Join Room** and **Watch** share the row beneath them.

- **Battle** opens Classic Canyon (5v5), ARAM (5v5) and Duel (1v1). Select **Solo → Play** or **Custom → Create Room** on any map. Both use your spell and AI level. Classic also lets you choose a lane. In solo Duel, pick both heroes or leave the opponent on Random. **Play Again** keeps the same matchup. ARAM defaults to **Online** with **Party** and **Find Match**. Return with Back, Esc or B.
- **Battle → Duel → Solo → Practice Sandbox** works offline. Tap the target beside DPS to add 5,000 gold, level up or set both defenses to 0, 100 or 200. Turn on 0 CD for unlimited mana and a 0.25-second skill cooldown. Turn it off to test your build’s actual cooldowns. After three seconds without a hit, the dummy refills its HP and the meter clears. Practice leaves rank, history and rewards unchanged.
- **Ranked** opens Season 1. Sign in with Google, choose primary and secondary lanes or Fill and tap **Find Match**. Guests can select **Ranked practice** or use **Battle → ARAM → Find Match**.
- **Join Room** accepts 4–6 letters or digits, or a tap on an open room. Hosts generate four digits by default. The badge counts available rooms. The official game and Pages use the same server. Signed-in players use their claimed nickname. Guests use their name from Settings or their hero’s name if blank. **Watch** opens the broadcast desk.
- **Share Invite** in a custom room or party opens the system share sheet, copies the link or lets you select it manually. A `?join=0042` link on `/` or `/play.html` opens Join with all four digits filled in. Party links also include `party=aram` or `party=ranked`. The game removes the shared code from the URL as it opens. A room QR also fills in the code. Tap **Join** to confirm. Neither link can override the server or your name.

在大厅横滑技能下方的头像栏预览英雄，松手选定金圈中的英雄，也可直接点击其他头像。拖动英雄可旋转，轻点会打招呼。点名字旁的四菱形可按分路挑选 18 位英雄。从上方的快捷栏查看战绩、备战和造型。横屏时，右侧从上到下是“对战”、“排位赛 S1”，然后是“加入房间”和“观战”。竖屏时，“对战”和“排位赛 S1”并排在头像栏下方。

**对战** → 选择战场，再选 **单人 AI** 或 **自定义房间**，设置难度后点 **开始对战** 或 **创建房间**。经典峡谷可选分路。单挑可自选双方英雄，对手默认为随机。按 **再来一局** 会保留上一局的对手。单中大乱斗默认 **在线匹配**，点 **组队** 或 **开始匹配**。**排位赛** 登录 Google 后可选首选与次选分路或补位，游客可玩单机排位练习。**加入房间** 可输入 4–6 位字母或数字房号（默认四位数字）或点选开放房间。网页版会自动连接官方服务器。已登录的玩家使用账号昵称，游客使用设置中的昵称，留空则显示英雄名。**观战** 打开导播台。

**对战 → 单挑 → 单人 AI → 训练营** 可离线试招。点 DPS 旁的靶心，领取 5,000 蛙币、升级或把木桩的护甲与魔防调成 0、100 或 200。开启零冷却可无限使用法力，技能最快每 0.25 秒施放一次。关闭后可测试实际出装。停手 3 秒，木桩回满血并清空连招。练习不计入排位或战绩，也不发奖励。

### 線上配對 · Matchmaking · 在线匹配

在「排位賽」或「單中大亂鬥」單排，或用四位組隊碼邀好友組成最多五人的隊伍。跨段位配對，隊友不拆隊。十人立刻配對，兩到九人等 10 秒，單人等 15 秒，空位由 AI 補齊。開啟「至少兩位真人」會等到另一位玩家，空位仍由 AI 補齊。排隊中可逛造型間與備戰，配對成功後有 12 秒接受。排位每回合有 15 秒，先選英雄再確認禁用或鎖定。斷線可從大廳重連。

Queue solo or form a party of up to five using a four-digit party code. Players of every tier can meet immediately. Parties stay together. A full lobby starts its ready check immediately. Two to nine humans wait 10 seconds and one waits 15 seconds. **Wait for another player** requires at least two people. AI fills the remaining seats at the group's level. Browse Looks or Loadouts while waiting. Accept within 12 seconds by touch, click, Enter, Space or controller A. B declines. Repeated declines trigger a 20-second cooldown. Accepted players keep priority if the check fails. In Ranked, select a hero and confirm the ban or lock-in within 15 seconds. ARAM gives 20 seconds to roll or swap. Use **Rejoin ranked match** on Home after a disconnect.

可单排或用四位组队码邀请好友，最多五人。跨段位匹配，队伍不会拆散。十人立即匹配，两到九人等 10 秒，单人等 15 秒，空位由 AI 补齐。开启“至少两位真人”会等到另一位玩家，空位仍由 AI 补齐。排队中可逛造型间和备战，匹配成功后有 12 秒接受。排位每回合有 15 秒，先选英雄再确认禁用或锁定。断线可从大厅重连。

### 對戰提示 · Match tips · 对战提示

The first match shows three short tips for movement, aiming and quick buys. Dismiss them with × or choose **Settings → Controls → Replay Tips**. During play this restarts the tips immediately. On Home it enables them for your next game.

On the victory or defeat screen, **Continue** opens the full report. **Play Again** skips the report and records the same result once. A solo Duel keeps your opponent. A custom game returns to its room. A solo search requeues with the same choices. Party members have ten minutes to regroup on the same server. The first to return leads the new party and starts its search.

**分享戰績卡 · Share Match Card · 分享战绩卡** creates a 1200 × 675 PNG on your device. Tap the share icon on the outcome or report screen to open a supported phone’s share sheet or download the file. The card includes your in-game nickname, hero, stats and build. It works offline.

**Friends & Gifts** sits beside Account on Home. Sign in, choose a unique nickname and enter a friend's exact nickname (case insensitive), or tap **Add Friend** on a signed-in teammate within 30 minutes of a match. Accept a request or send one back to connect. Only mutual friends see each other's live status and rank. Choose **Invite Friends** next to Share in a room or party. Invitations expire after one minute.

Send each friend 20 free coins once a day. Claim up to five envelopes per day in **Gift Box**. Unclaimed coins carry over. To send a cosmetic, open **Gift** on a friend or **Gift to Friend** in the Wardrobe. Confirm the recipient, optional note and price. You can pay for up to five gifts per day. The recipient owns the item immediately, even before opening it. Earned rewards stay exclusive. All daily limits reset at 00:00 UTC.

- In Classic 5v5 choose a lane and follow the dashed minimap route. Push your lane’s towers in order. Take red for a burning slow, blue for mana and shorter cooldowns, Tyrant for a team buff or Overlord for three lanes of vanguards.
- While waiting to respawn, the 3D field fades to gray. Tap **死亡回顧 / Death recap** below the countdown for a breakdown of the last eight seconds. The shop, minimap and ARAM hand stay in color.
- In 1v1 destroy the outer tower before the crystal. Enter tower range behind your minions. Striking an enemy hero draws tower fire.
- Step into side brush to hide. In Classic and Duel, collect a rune to restore health and mana. In duels it turns gold at 6m 30s, calling in a vanguard with the next wave. Attacking can reveal you.
- Spend 蛙幣 anywhere in Classic and Duel. ARAM limits trading to the start of each life and time spent dead. Tap an offer below the minimap on the left while holding the joystick. Use 預購 to reserve two items. Gold badges mark their components. A third selection replaces the second, and each order clears on purchase. Browsing, pre-orders and trades keep your place in the shelf. Switching categories or build presets takes you back to the top. Component purchases reduce the upgrade price, and the six slots support selling and active equipment.
- If your browser requires input for sound, tap once or press a key. Open **帳號與設定 / Account & Settings** on Home to set your name. The three other tabs also work during a match. **音訊 / Audio** controls music, effects, voices and track selection. **顯示 / Display** changes language, style, rendering quality and the FPS readout. Fullscreen and app installation appear here when available. **操作 / Controls** has solo AI difficulty, vibration, targeting and touch layout. Guide is available from every tab. Hits follow the action across your screen. A run of hits on the same enemy climbs in pitch and a critical hit adds a short bass thump.
- On HTTPS, wait for **可離線遊玩** or **Offline ready** before disconnecting. The worker verifies the core install before activation. Local bot matches need no room server.
- Home, Wardrobe, draft and room previews show a hero immediately. The selected hero's sculpted detail downloads in the background. Up to six verified models stay cached for this version. Heroes you haven't visited still work offline with their usual outfits and animations.
- Home, rooms, drafts and the spectator view load separately. Offline installation saves them all. When an update arrives during a match, players and spectators stay until the finish or until they leave. The player’s result is saved before the automatic reload.

### 單中大亂鬥 · ARAM

一座花園長橋，十位英雄。每人能重抽兩次，把換下的英雄留在隊伍候補席。換候補不扣次數。離開泉水後，陣亡或重生時才能再買賣裝備。別走回家等回血，帶隊友去吃發光的治療神壇。

**抽強化**　開局 3 級，之後 7、11、15 級各有一次三選一。點小牌扇或按 **U** 展開。**×2** 表示有兩手牌在等你。按 **1、2、3** 選牌，點標題可收起。只要保持連線，留到下次陣亡再選也行。每局可按「重抽」或 **4** 換整手牌兩次，與選英雄的次數分開。點戰績板上的強化圖示，可查看即時加成。陣亡自動展開，重生保留展開或收起的狀態。斷線由電腦接手時，它會在約一秒後代選。

**抽强化**　开局 3 级，之后 7、11、15 级各有一次三选一。听到提示音后，点小牌扇或按 **U** 展开。**×2** 表示有两手牌等你选。按 **1、2、3** 选牌，点标题收起。保持连接时没有倒计时，每局可按“重抽”或 **4** 换整手牌两次，与选英雄的次数分开。点战绩板上的强化图标，可查看实时加成。阵亡自动展开，重生保留展开或收起的状态。断线由电脑接手时，它会在约一秒后代选。

- **Draw** lights up with a chime at levels 3, 7, 11 and 15. Tap the badge or press **U** to open or fold. Click a card or press **1**, **2** or **3** to pick. Hands wait while you play. **×2** means two draws are ready. Pick the silver hand first, then the two gold hands and finally the prismatic hand. Cards open at the starting gate, on death and for draws within six seconds of respawn or while still in the fountain after a death. Respawning keeps the hand as you left it. Opening Death Recap or the shop folds it. A bot taking over a disconnected seat picks after about one second.
- **Reroll** replaces all three cards with fresh choices of the same tier. You have two rerolls per match across all four hands, separate from the two hero rerolls. Tap **Reroll** or press **4** while a hand is open. Watch the × counter under the score. Tap a player's augment icons on the scoreboard to see their bonuses update. Tap again to close.
- **With a controller** use D-pad Left to open, Left/Right to browse, A on Switch to confirm and B to fold. Move left from card one to reach Reroll. Use ZL or ZR with a fresh horizontal stick tilt to open on one sideways Joy-Con. With a pair, the left stick still moves your hero while choosing. A folded hand leaves attacks, skills and active items available.
- **瘋帽奶昔** 每杯 500 蛙幣，裝滿六格也能買。帽子繼續往上疊，名字、血條和實際頂數留在英雄頭頂。

- **Cappa Milkshake** costs 500 gold at the top of the recommended build. Each hat adds 8 attack damage, 12 ability power, 75 HP and 1.2% movement speed. Speed tops out at +36%. Other bonuses keep stacking. Hats survive respawns, use no gear slots and appear in quick buy after six finished items. Mad Hatter doubles the bonuses and gives one hat per hero kill or assist.
- **Scoreboard and spectator TV** show everyone’s hats and upgrades. The 3D stack shows up to 22 hats and a glowing crown for taller stacks. The name, HP, mana and actual count stay at head height while the stack rises behind them.
- Each side draws five different heroes. The two sides may draw the same hero. Each seat gets two rerolls. A reroll puts your former hero on the shared bench. Swaps are free and leave the outgoing hero there for a teammate. Solo bots contribute two opening swaps.
- Push through two towers to break the enemy crystal. Start with 1,050 gold. Every second grants 16 gold and 13 XP before item bonuses. New waves follow every 14 seconds. After eight minutes both teams send a vanguard with each wave. New waves speed up gradually until they march 50% faster at ten minutes.
- Buy and sell until you first leave the fountain each life, or while dead. You can still plan purchases at any time. There is no recall or fountain healing. Four shrines open at 18 seconds and recharge 32 seconds after use. A pickup restores 24% HP and 32% mana, with half that benefit for nearby allies within 4.6 metres.
- ARAM is unranked. Completed LAN rounds count toward the host's party board. The TV director and commentator follow shrine contests, team fights and the final push.

### 電腦隊友 · Playing with bots · 电脑队友

經典峽谷的電腦隊友看得到哪裡，就守到哪裡。外塔和二塔通常有一到兩人回防，高地塔有兩到三人。近的用走的，遠的分批回城。同樣是對抗路奶蛙，這一局可能先回防，下一局可能帶兵換塔。想集結或撤退時，用隊伍信號叫附近的隊友。

In Classic, bots respond to threats the team can see. One or two usually cover an outer or inner tower and two or three cover high ground. Nearby defenders walk back and distant ones recall in stages. Your Clash Frog might cover the tower in one match and push a wave into the enemy base in the next. Use team signals to call nearby bots to gather or retreat.

经典峡谷的电脑队友只会应对队伍视野内的威胁。外塔和二塔通常有一到两人回防，高地塔有两到三人。近的走过去，远的分批回城。同样是对抗路奶蛙，这一局可能先回防，下一局可能带兵换塔。想集结或撤退时，用队伍信号叫附近的队友。

### 難度 · Difficulty · 难度

Choose **入門 / Novice** for more time to aim and shop. These bots react late, favor minions, aim without leading, attack less often and avoid clutch spell and item activations. Normal remains the default. Change difficulty on the battlefield screen, in **設定 → 操作 / Settings → Controls** or at the top of the ranked or ARAM draft. The level and stat adjustments follow you between solo modes. Changing it mid-match applies to your next match. A new room inherits the selected difficulty. Further changes by the host apply only to that room. Bonuses use the complete hero build, including equipment and Arcana.

| 難度 · Level | Human HP, attack, magic power | Bot HP, attack, magic power | Bot armor and magic resistance |
|---|---|---|---|
| 入門 · Novice | +20% | −20% | Base |
| 簡單 · Easy | +10% | −10% | Base |
| 標準 · Normal | Base | Base | Base |
| 困難 · Hard | Base | +15% | +10% |

All permanent bot seats on both teams use the bot column. A bot covering a disconnected human keeps the human stats. Gaining levels and changing equipment preserve your fractions of health and mana.

## 出裝方案 · Equipment

**技能急速**　技能急速沒有上限。以冷卻 8 秒的 Q 為例，總計 100 點時變 4 秒。若這套裝備包含奶蛙添飯碗，再扣掉固定的 0.5 秒，剩下 3.5 秒。每點急速也讓被動回魔提高 0.5%。點技能資訊看各招冷卻。

**Skill Haste** has no cap. At 100 total points an 8-second Q takes 4 seconds. If that build includes Milky Frog’s Rice Bowl, its flat reduction brings Q down to 3.5 seconds. Each point also adds 0.5% passive mana regeneration. Open Skills to see the current time for each ability.

**技能急速**　技能急速没有上限。以冷却 8 秒的 Q 为例，总计 100 点时变 4 秒。若这套装备包含奶蛙添饭碗，再扣除固定的 0.5 秒，剩下 3.5 秒。每点急速也让被动回蓝提高 0.5%。点技能信息查看各招冷却。

67 件成裝共用原有的 17 件配件。點英雄下方的裝備列，或到 **備戰 → 出裝** 選四套方案之一。想邊打邊回血就選「高吸血續航」。敵人太會回血時，切換到「斷療」。自己排過的六件裝備會保留在「自訂」。

經典模式換路時，推薦方案會配合分路調整打野或遊走裝，自訂的六件照舊。普攻與技能吸血各以 55% 為限，打小兵、野怪或分身只有四成效果。想清兵可選滾燙熱奶烤爐，想在敵人身旁久戰則選吸血防裝。詳見[裝備數值與實測](docs/equipment.md)。

點商店上方的血滴，就能依吸血數值由高到低看所有吸血成裝。再點劍，只留下同時增加物攻的裝備。再點一次圖示可取消，切換分類會清除篩選。窄螢幕可左右滑動圖示。

经典模式换路时，推荐方案会按分路调整打野或游走装，自定义的六件照旧。普攻与技能吸血各以 55% 为限，打小兵、野怪或分身只有四成效果。想清兵可选滚烫热奶烤炉，想在敌人身旁久战则选吸血防装。详见[装备数值与实测](docs/equipment.md)。

点商店上方的血滴，按吸血数值从高到低查看所有吸血成装。再点剑，只留下同时增加物攻的装备。再点一次图标可取消，切换分类会清除筛选。窄屏可以左右滑动图标。

- **Before a match**, open the six slots below a hero or go to **備戰 → 出裝 / Loadouts → Items**. Each hero has four builds for each arena. In Classic the recommendations follow your lane, including when the host reassigns a seat. The third counters healing and the fourth specializes in lifesteal and spell vamp. Tap any slot to reorder or replace an item. This saves a personal build across modes. Switching presets keeps that build under **自訂 / Custom**.
- **During a match**, tap your gold below the minimap and open **推薦 / Build**. Switching plans changes the next quick buys for this game only. You keep your equipment, gold and both pre-orders. Keep holding the joystick to move while shopping. Tap ✕ or outside the shop to close.
- **Filter gear** with the icons above the shop. Tap the blood drop for all 11 vamp items across categories, sorted by the higher of lifesteal and spell vamp. Add the sword for gear with both vamp and attack damage. The latest filter controls the sort and each card shows its value. Tap a filter again to remove it. Change category or tap the crossed-out funnel to clear all filters.
- **Controller** · Press Up on the first row of items. Move between stats with Left and Right, press A to toggle and Down to return to the shelf. On narrow screens you can swipe the icons horizontally.
- **At six slots**, select the item you want to give up. Each shortcut shows the extra coins needed after 60% sale credit. Tap a replacement to complete the trade in one action. A rejected trade keeps your original gear. The four options are One-Second Preserver, Regenerative Eggshell, Milky Frog’s Puff Sac and Gilded Egg Timer. An eggshell that has revived you twice can still be traded out.
- **Active gear** shares one button and a cooldown. Clothesline Bow extends basic range against units other than structures. Puff Sac trades current health for a shield and attack power. Spring restores health and mana to you and the nearby ally with the lowest health percentage among those missing health or mana. It stays ready if everyone is full. Night Lens reveals nearby hidden enemies. The two passive support auras leave the active slot free.
- **Healing** from skills, lifesteal, shrines and regeneration follows the same multipliers. 重傷 / Grievous reduces healing by 40% for 2.5 seconds. Repeated hits refresh it. Phoenix increases healing by 10% to 25% with missing health. Both effects multiply.
- **高吸血續航 / High Vamp** uses basic-attack lifesteal or spell vamp on physical and magical abilities. Each rate caps at 55% before healing modifiers. Minions, monsters and clones give 40% of normal vamp. Structures and secondary damage give none. Bloodsipper turns excess basic lifesteal into a five-second shield worth up to 10% of max health. The ARAM Overheal Shield raises that shared limit to 15%. See the [equipment guide and measurements](docs/equipment.md).
- **After two revives**, the Eggshell becomes an empty shell. Tap its slot to trade it in for Preserver. Selling and rebuying equipment keeps the same cooldown, and a second Eggshell cannot restore those revives.

## 準備與排位 · Loadouts and ranked

**戰報與圖表**　對局中點比分看兩隊擊殺與經濟。結算後，戰報的綠線表示我方經濟領先，紅線表示落後，斷線期間留白。在「圖表」點選指標，長條以全場最高值為準，百分比是個人占全隊的比例。「全場」保留完整數字。手把用 L / R 換頁，方向鍵選指標，按 A 確認。對戰紀錄的走勢從左到右，最右邊是最近一場。

**Reading the charts** · Tap the score during a match to compare kills and gold. In Report, green is a gold lead, red is a deficit and gaps mean samples were missed. In Charts, bars use the highest player value in the match. Percentages show each player's share of their team total. Towers measures structure damage. Teams has the full table. Use L / R to switch tabs, then the D-pad and A to select a metric. The latest match is on the right of the form and KDA graphs in Match history.

**战报与图表**　对局中点比分查看双方击杀与经济。结算后，战报的绿线表示我方经济领先，红线表示落后，断线期间留白。在“图表”选择指标，条形图以全场最高值为准，百分比是个人占全队的比例。“全场”保留完整数字。手柄用 L / R 翻页，方向键选择指标，按 A 确认。对战记录的趋势从左到右，最右边是最近一场。

- **銘文 / Arcana** offers three slots and four presets. Changes apply independently of your equipment plan.
- In **排位賽 → 單機排位練習**, ban one hero, call a lane and pick a hero. The other side bans one too. The draft finds nine distinct AI picks that cover both sides’ five roles. Check the final lineup, change a spell, equip owned cosmetics, edit the build or switch heroes before entering. Changing the AI level keeps the current bans and picks.
- **Season 1** uses the host's results. A win adds one star. A loss costs one star above zero unless 100 protection absorbs it. MVP or SVP earns 20 protection and an underdog win earns 15 more. Inactivity or disconnection longer than 60 seconds forfeits a winning star and disables loss protection. **Leaderboard** shows the top 50 and your own position after a completed game.
- **Ranked practice** has separate stars and protection. A practice win grants 25 protection and a loss without a shield grants 10. Advance every five stars from Bronze to Supreme King.
- On a sign-in server, accounts earn 100 wardrobe coins for a win and 50 for a loss. Guests can claim the last match from its result screen. Hosts with sign-in disabled use local rewards and purchases for the original catalog. This balance is separate from in-match gold. Results compare your six stats with the match leaders. Teamfight participation is the percentage of team kills you joined.
- In **造型 / Looks**, try any of 17 coatings with one head, face and back or neck piece. Drag the hero to turn, tap for a pose, or try one of six presets. The price covers only pieces you still need. **僅看已擁有 / Owned only** also limits random outfits.
- **造型 / Looks** in setup, ranked, ARAM and room lobbies equips unlocked pieces without spending coins. Changing an outfit in a room sends a fresh pick and clears your ready flag.
- Rank, the last 20 matches, looks, Arcana and builds save automatically in this browser. Older accessories move into their matching slots. Each origin keeps a separate guest save, including Pages, LAN and Tailscale. If the browser blocks storage or the save is unreadable, new progress lasts for this session only.

### 每日任務與英雄熟練度 · Daily missions and hero mastery · 每日任务与英雄熟练度

伺服器對戰每日首勝自動加送 80 金幣。每天 UTC 零時更新三項任務，當日到「設定 → 帳號」領取。每場英雄熟練度加 40 XP，勝利及 MVP 或 SVP 各加 20 XP。訪客獎勵與熟練度只保存在此裝置，訓練場不計入。

In **Settings → Account**, claim each completed mission before 00:00 UTC. Three fresh goals appear at reset. Your first win of the day automatically pays 80 extra coins. A completed match grants 40 XP for the hero you played, plus 20 for a win and 20 for MVP or SVP. Emerald Novice starts at 0 XP, Sapphire Adept at 100, Amethyst Expert at 350 and Gold Master at 900.

Signed-in progress comes from completed matches on the account host. Practice Sandbox and AFK results earn no daily or mastery credit. Guest progress stays on this device. Signing in from Results can still claim the base match reward alone.

服务器对战每日首胜自动加送 80 金币。每天 UTC 零时更新三项任务，当日到“设置 → 账号”领取。每场英雄熟练度加 40 XP，胜利及 MVP 或 SVP 各加 20 XP。游客奖励与熟练度只保存在此设备，训练场不计入。

### 專屬造型與回城 · Signatures and recalls · 专属造型与回城

在「造型 → 專屬」選英雄並預覽招式特效。「回城」的四款新特效全英雄通用。訪客可試穿，登入後可用金幣解鎖。首次線上完賽送「破曉初光」。S1 最高達 5、10、15 星分別送「銀霧流光」、「S1 榮耀」回城、奶蛙「蓮池蛙皇」。線上十勝也能領蛙皇。在排位賽或戰績查看進度。

Open **Wardrobe → Signature** to preview skill colors for Frog, Dog, Sigma, Mai, Cat and Veil. Replay a channel and its arrival burst in **Recall**. A signature fits its own hero. Each recall works on all 18. Guests can preview everything. Sign in to buy the five paid signatures for 1,200 coins each and three recalls for 480 each. A room host must be able to verify your account to show these items and milestone rewards.

Check **Ranked** or **Record** for permanent rewards. The first completed online game grants First Light. S1 peaks of 5, 10 and 15 stars unlock Silver Mist, the Season 1 Glory recall and Frog’s Pond Sovereign respectively. Ten online wins also unlock Pond Sovereign. Only games settled by the account host count. Practice, guest claims and AFK results do not advance these milestones.

在“造型 → 专属”选择英雄并预览招式特效。“回城”的四款新特效全英雄通用。访客可试穿，登录后可用金币解锁。首次在线完赛送“破晓初光”。S1 最高达到 5、10、15 星分别送“银雾流光”、“S1 荣耀”回城、奶蛙“莲池蛙皇”。在线十胜也能领蛙皇。在排位赛或战绩查看进度。

### 帳號與雲端同步 · Account and cloud saves · 账号与云端同步

在大廳右上角點齒輪或頭像，開啟「帳號與設定」。訪客可設定本機暱稱。用 Google 登入即可同步蛙幣、段位、造型、備戰與最近 20 場戰績。新帳號首次登入加贈 300 金幣，保留原有訪客造型與練習進度。金幣與新造型由伺服器結算。訪客可免費試穿，結算時點「Google 登入領取」可領當場獎勵。離線時照常儲存，連線後自動同步，也可點「立即同步」。登出會回到本機訪客存檔。登入後請選擇 1 至 14 個字的專屬暱稱，或擲骰子取得建議。確認後才會顯示在房間、公開戰報與賽季排行榜。可在「帳號」改名，舊名隨即開放使用。詳見[隱私權政策](https://honor-of-naiwa.stmharry.io/privacy)。

Tap the gear or your portrait at the top right of Home. **Account & Settings** opens on **Account**. Guests can set a local nickname here. The dot on a signed-in portrait shows sync status. A new account receives 300 welcome coins once, on top of its 180 starting coins. First sign-in carries over existing guest looks, loadouts and practice progress. Guest coins stay in the guest save. The host prices unlocks and settles account rewards. Guest previews and all 18 heroes remain free. Changes save locally and sync after reconnecting. **Sync now** pulls the latest progress. Signing out restores the original guest save and keeps a separate local copy of the account. After signing in, choose a unique nickname of 1–14 characters or roll for a suggestion. Only claimed account names are reserved. Capitalization and Unicode compatibility variants count as the same name. Your choice appears in rooms, public reports and season standings. Rename in **Account** to update your devices and release your old name. The game never assigns your Google name automatically.

在大厅右上角点齿轮或头像，打开“账号与设置”。游客可设置本机昵称。用 Google 登录即可同步蛙币、段位、造型、备战和最近 20 场战绩。新账号首次登录加赠 300 金币，保留原有游客造型和练习进度。金币与新造型由服务器结算。游客可免费试穿，结算时点“Google 登录领取”可领当场奖励。离线时照常保存，联网后自动同步，也可点“立即同步”。退出登录后回到本机游客存档。登录后请选择 1 至 14 个字的专属昵称，或掷骰子获取建议。确认后才会显示在房间、公开战报和赛季排行榜。可在“账号”改名，旧名随即开放使用。

## 奶氏家族點名歌 · Music

**啟動與切換 App**　喇叭亮起時，點一下開啟聲音。手把按鍵也會嘗試啟動音訊，部分瀏覽器仍需要觸控或點擊。切到其他 App 時音樂會暫停。回來後若仍然安靜，輕點一下畫面即可從原處播放。

**Starting and returning** · Tap the glowing speaker to enable sound. A controller press also requests playback, though some browsers still require a tap or click. Music pauses when you switch apps. If the game stays silent on return, tap once to resume where you left off.

**启动与切换应用**　扬声器亮起时，点一下开启声音。手柄按键也会尝试启动音频，部分浏览器仍需要触控或点击。切换到其他应用时音乐会暂停。回来后若仍然没有声音，轻点一下屏幕即可从原处播放。

**結算樂**　水晶破裂時，勝方聽「全員凱旋」，敗方聽「雨中散會」。觀戰台會等到自己的畫面分出勝負。開頭的銅管或長號只響一次，之後循環播放點名歌。結算樂支援靜音與音量調整，再戰或回大廳便恢復原本選曲。

**Result music** · The score follows the crystal. Players hear Victory Parade or Rain Check, and spectators hear Victory Parade when their delayed view reaches the result. Only the body repeats. Rematching or leaving restores your playlist or chosen song. The music volume and mute controls apply throughout.

**结算乐**　水晶破裂时，胜方听「全员凯旋」，败方听「雨中散会」。观战台会等到自己的画面分出胜负。开头的铜管或长号只响一次，之后循环播放点名歌。结算乐支持静音与音量调节，再战或回大厅会恢复原本的选曲。

輕點大廳播放原版點名歌。開啟 **設定 → 音訊 → 背景音樂** 可選自動輪播，或指定一首歌重複播放。「下一首」會保留目前的模式。離線安裝內含原版、Lo-Fi、古風、電音及兩首結算樂。其餘十首第一次連線播放後就能離線收聽。

**世界巡迴 · 1.10**　先聽「印度寶萊塢舞曲」開頭的西塔琴滑音，再換「日本和風祭典」的三味線。七首新編曲都保留點名與應答的節奏。更新會記住你的選曲。每首新版第一次播放時需連線，之後就能離線聽。

The original vocal starts when the browser permits playback. In an installed web app, a single tap can grant permission. On devices that support playback sessions this can pause other media. Muting or leaving the game releases that request. **Settings → Audio → Soundtrack** offers 14 tracks, including Big Band Swing, Funk, Bhangra, Matsuri, Eurobeat, Salsa and a Celtic jig. Auto Rotate keeps separate positions for the lobby and battle. Pick a song to loop it across scenes and reloads. **Next Track** advances in the current mode. When you switch away, playback pauses. If iOS keeps the session suspended on return, tap once.

**World Tour · 1.10** brings seven new performances of the roll call. Listen to the sitar slide into the first Bhangra call, the whistle take the fiddle's part in the jig, or the Eurobeat finale step up a whole tone at 0:36. The [listening guide](docs/art.md) gives the tempos and instrumentation. Updates keep your song choice. Play each new recording online once to save it again.

Once **Offline ready** appears, the original, lo-fi, canyon orchestra, dance mix and both result themes work offline. Play another song online once to save it on this device. If a locked song isn’t available offline, a core song plays until the connection returns. The LAN kit includes all 14 songs and both result themes.

**世界巡回 · 1.10**　在 **设置 → 音频 → 背景音乐** 里选「印度宝莱坞舞曲」，听西塔琴的滑音，再换「日本和风祭典」的三味线。七首新编曲都保留了点名和应答的节奏。更新会记住你的选曲。每首新版首次播放时需要联网，之后就可以离线听。

## 英雄語音 · Hero voices

奶皮子有十六段「黃鼠狼討封」語音，選角與大招各五段，擊殺六段。奶蛙、奶粉、小奶蛙與西格瑪奶蛙各有七段語音。奶兔有六段，包含完整的 6.60 秒選角歌聲。奶雞有十九段。奶麥的六段錄音包含本尊的呼嚕聲。豆奶的選角、大招與擊殺語音各有六段。每位英雄的三組語音各自隨機排序，第一句就有變化。每組播完一輪才會重排，前後不會連播同一句。「正在深度思考中……已思考零點三秒，建議直接開送。」進入 **設定 → 音訊 → 英雄語音** 可單獨關閉。音效音量和靜音也會影響英雄語音。

Nine heroes have recordings in every UI language, including Mai’s own snores. All 18 retain their combat sounds. Tap a portrait on the home screen or pick a hero in a room or ranked draft. Your own ultimate and hero kills trigger short lines. A takedown during a shout waits until it finishes. Switch off **Hero voices** under **Settings** to keep other effects.

The game installs 93 recordings. Rooster has seven selection lines, six ultimates and six takedowns. Soy has six takes for each cue. From the first pick, each hero’s selection, ultimate and takedown lines shuffle independently. You hear every take once per cycle, and the next cycle opens with a different take. Switching heroes, muting and starting a rematch all preserve your place. Veil asks for divine recognition in five selection lines, five ultimate calls and six takedowns. Music drops to 82% of the lobby level in battle, then dips by 5 dB for voice lines, takedowns and the crystal finale. Overlapping cues share one dip. Playback works offline without credentials, microphone access or calls to a speech provider. Live spectator commentary defaults to on and has its own voice controls.

## Controls

In **Settings → Controls** on Home or during a match, choose **Lowest HP %** (default), **Lowest HP** or **Nearest**. The gold ring marks the current target. Tap an enemy portrait to lock on and tap it again to unlock. Manual skill aim takes precedence. Basic attacks favor targets already within reach before pursuing a rival.

Choose a floating or fixed stick, Compact, Standard or Large buttons, and a cancel gesture. The default floating stick starts neutral under your thumb. With distance cancellation, drag outside the dashed ring until it turns red. Return inside before releasing to cast. The browser saves these choices immediately.

On supported devices the screen stays awake during matchmaking, room setup, drafts, play and TV. Returning to idle Home or hiding the app releases the lock. Battery mode and reduced motion disable the brief camera response to critical hits, ultimate hits and takedowns.

**泉水開局結界** · 單挑 3 秒，經典峽谷 5 秒，單中大亂鬥 7 秒。可以先買裝，在光圈內移動，也可以按住搖桿等「全軍出擊！」。閃現和位移會停在光圈邊緣，開場後一秒出兵。 房內全員更新後，等大家載入戰場才開始倒數，最多等 35 秒。觀戰者不影響開局。

**泉水开局结界** · 单挑 3 秒，经典峡谷 5 秒，单中大乱斗 7 秒。可以先买装备，在光圈内移动。电脑也会先买装备，开闸后才出发。一秒后出兵。 房内全员更新后，等大家加载战场才开始倒数，最多等 35 秒。观战者不影响开局。

**Opening gate** · Spend the first 3 seconds in Duel, 5 in Classic or 7 in ARAM at the fountain. Buy gear and move inside the glowing ring. Hold your stick or set a destination to walk through on release. Flash and dashes stop at the boundary and still use their cooldowns. Bots start moving at the signal. The first wave leaves one second later. When all players support the loading check, the host waits up to 35 seconds for players to load before the countdown starts. Spectators can join at any time.

On desktop, drag the portrait row, scroll horizontally or use Shift + wheel to browse. Click any visible portrait to select it. Press **←** or **→** to select the previous or next hero, including across the ends of the list. Drag the 3D character to turn it.

| Action | Touch | Desktop | Standard gamepad |
| --- | --- | --- | --- |
| Move | Drag on the left | WASD or right-click ground | Left stick |
| Aim and cast | Drag a skill, release to cast | Hold Q, E or R and move pointer. Shift+W also activates skill 2 | RB, LB or LT and right stick |
| Cancel | Release on the cross or outside the ring, depending on Controls | Escape | B |
| Attack | Hold the big sword | Space or right-click target | A or RT |
| Last hit / push | Small buttons around attack | X / V | X / Y |
| Live stats | Tap ⓘ or open the shop | C toggles the compact panel on wide, non-touch displays | Open Skills |
| Spell | Spell icon | Tap D, or Shift+D while moving. Hold D for rightward movement | D-pad up |
| Heal / recall / item | Bottom row | F / B / G | D-pad down / left / right |
| Team signals | Tap the right speech bubble or drag from it. Tap the minimap to mark a location | P, arrows, Enter. Escape closes | |
| Overhead sticker | Tap the smile and choose, or hold and flick | T then 1–4. Escape cancels | |
| Peek, lock, shop | Drag map, tap enemy portrait or shop | Same with mouse | Menu opens shop |
| Score, pause | Tap score or settings | Tab, Escape | R3 shows scores |

### Joy-Con 與手把 · Controllers

先在系統配對，開啟遊戲分頁並按一下手把再放開。點手把圖示，選「測試按鍵」即可看兩支搖桿和實際收到的按鍵。雙手把用方向鍵或左搖桿移動游標，**A** 選擇、**B** 返回、**L/R** 切換分頁。在大廳按 **L/R** 換英雄，或選中中央頭像後按左右。左右調整音量或選項，右搖桿捲動內容。按 **A** 編輯暱稱或房號，用鍵盤輸入，按 **B** 結束輸入。**+** 可直接開始、準備、鎖定或再戰。對戰中 **A** 普攻、**B** 取消瞄準。**−** 和 **L3** 快買，**+** 開店，**R3** 看戰績，再向左可選技能或設定。單支請橫握，依圖示上標的實體按鍵操作。

Pair in the operating system, focus the game tab and press and release a button. Use HTTPS or open the host on `http://127.0.0.1:7865/`. Browsers can withhold gamepads on plain HTTP from another machine. A Mac can present the pair as **Joy-Con (L/R)** or separate halves. The game combines compatible halves automatically. A single half works sideways with SL and SR on top.

Open the controller badge on Home, in battlefield selection, in a room, during a draft, in the wardrobe or on TV. In battle you can also tap the badge. **Test inputs** shows the buttons and stick directions the game receives. Press both confirm and back to leave the test or click **Button guide**. Testing consumes controller input. A network match keeps running, so check your pairing on Home first.

若「測試按鍵」亮起的字母和實體按鍵不同，點「校準 ABXY」，依序按下並放開 **A、B、X、Y**。完成後，選單與對戰立即套用。點「重設預設」恢復瀏覽器的預設配置。

If the wrong letter lights up in **Test inputs**, choose **Calibrate ABXY**. Press and release **A**, **B**, **X**, then **Y**. This browser remembers the mapping for that controller layout. **Restore defaults** clears it. On paired Joy-Cons, **A** confirms or attacks, **B** backs out or cancels aim, **X** pre-orders or pushes towers and **Y** opens inventory or last-hits.

若“测试按键”亮起的字母和实体按键不同，点“校准 ABXY”，依次按下并松开 **A、B、X、Y**。完成后，菜单和对战立即生效。点“恢复默认”可重置。双手柄用 **A** 确认或普攻，**B** 返回或取消瞄准。

| With two Joy-Cons or a Switch Pro | Physical buttons |
| --- | --- |
| Move menu focus / select / back | D-pad or left stick / A / B |
| Adjust sliders and selectors | Left or right. A opens a picker. Use up or down to leave the row. |
| Edit nickname or room code | A to edit, type on the keyboard, then B to end editing |
| Switch tabs or categories / scroll | L or R / right stick |
| Start, ready, lock in or rematch | + |
| Battlefield selection | L or R switches maps. A selects a play mode. Press + for the gold action or B to return to Home. |
| Home shortcuts | L or R cycles heroes. With the center portrait selected, left and right do the same. X opens abilities. In the ARAM draft X rerolls. |
| Move / aim | Left stick / right stick. Release the skill button to cast. A centered right stick uses your movement direction. |
| Attack / last hit / push | ZR or A / Y / X |
| Skill 1 / skill 2 / ultimate / cancel | R / L / ZL / B |
| Spell / heal / recall / equipment | ↑ / ↓ / ← / → |
| Quick buys 1 and 2 / scoreboard | − and L3 / R3. Move left from Close to reach abilities and settings. |
| Open or close shop / previous or next category | + / L or R |
| Navigate / pre-order / inventory | D-pad or left stick / X / Y |
| Buy, sell or swap / close | A or ZR / B |

With six items equipped, press **Y**, select a slot, then press **↑** to focus the swap choices. The highlighted button shows the next transaction. **A** on the slot sells it. **A** on a swap replaces the item in one transaction. On Xbox or PlayStation, follow the matching prompts for that controller.

The driver uses the [Gamepad API](https://www.w3.org/TR/gamepad/). Its orientation handling accounts for [Chromium's sideways mapping](https://chromium.googlesource.com/chromium/src/%2B/HEAD/device/gamepad/nintendo_controller.cc) and the [Nintendo simple report](https://github.com/dekuNukem/Nintendo_Switch_Reverse_Engineering/blob/master/bluetooth_hid_notes.md#input-0x3f). Native pairing and browser input are separate steps. Button and vibration support vary by browser.

### 畫質與操作回饋 · Match feedback

躲入草叢，英雄會染上葉影。出手或被看見時恢復原色。敵塔轉向你時，射程圈會轉紅，光束直指目標。連續擊殺三、四、五人以上，名字旁會依序出現 +120、+160、+200 蛙幣。戰績表與觀戰席也看得到賞金。迷霧中只公開連殺數，不公開位置。

Leaf shade marks a concealed hero. It clears when you attack or become visible. A red range circle and a beam warn that a tower has turned on you. Three, four and five or more kills in a row put +120, +160 and +200 coins on your head. The scoreboard and TV show the bounty through fog. Your location stays hidden.

躲入草丛，英雄会染上叶影。出手或被看见时恢复原色。敌塔转向你时，射程圈会转红，光束直指目标。连续击杀三、四、五人以上，名字旁会依次出现 +120、+160、+200 蛙币。战绩表与观战席也看得到赏金。迷雾中只公开连杀数，不公开位置。

在「設定 → 顯示」打開「顯示 FPS」可在對戰時查看幀率。支援震動的裝置可另開「擊殺與施放技能時震動」。兩項預設都關閉。靜音時不震動。技能回復時會亮起一圈，開啟系統的減少動態效果可關閉動畫。

在峽谷茶園過河時，淺水裡看得見石階。單挑場的湖心石臺和單中大橋的金色日輪都標出交戰中心。蓮花塔血量越低，裂痕和火花越明顯。

在「設定 → 顯示」可將幀率上限從預設的 60 FPS 改為 30 FPS，操作和對戰計時不變。自動畫質會在持續掉幀時逐步調低解析度，減少水面細節、落葉和陰影。畫面穩定後會逐步恢復。想看清遠景可以選「精緻」，長時間遊玩可選「省電」。

Look for the submerged steps in the tea gardens, the stone platform in the lagoon and the golden sun at the center of the bridge. Cracks and sparks show how close a lotus tower is to falling.

In **Settings → Display**, choose a **30 FPS** or **60 FPS** cap (default 60). Input still updates on every browser frame and the simulation runs at 20 Hz. Auto steps down resolution, water detail, leaf density and shadows during sustained slowdowns, then restores them as performance recovers. Choose Detail for distant scenery or Battery for longer sessions.

在峡谷茶园过河时，浅水里看得见石阶。单挑场的湖心石台和单中大桥的金色日轮都标出交战中心。莲花塔血量越低，裂痕和火花越明显。

在“设置 → 显示”可将帧率上限从默认的 60 FPS 改为 30 FPS，操作和对战计时不变。自动画质会在持续掉帧时逐步调低分辨率，减少水面细节、落叶和阴影。画面稳定后会逐步恢复。想看清远景可以选「精致」，长时间游玩可选「省电」。

In **Settings → Display**, enable **Show FPS** to see the frame rate during a match. On supported devices **Vibrate on kills & casts** requests a 10 ms tap when the game confirms your skill cast or hero kill. A connected controller with dual rumble can pulse for confirmed ultimates, enemy hero kills, towers and the crystal finale. Both switches start off. Mute also silences vibrations. The ready ring follows the device's reduced motion preference, and screen readers announce which skills are ready.

The room badge shows round-trip time. Green means under 40 ms, amber means 40–100 ms and red means over 100 ms. If **重新連線中… / Reconnecting…** appears, leave the match open while the client tries to recover your seat. The badge returns when fresh match data arrives.

### 隊伍訊號 · Talk to your team

點右邊的對話泡泡，選擇集合、撤退、敵人消失或進攻野區首領。按住拖到圖示上再放開也行。輕點小地圖可標記位置，按住或拖動則移動鏡頭。點 **快訊** 後試試「卡腳塞！沒鞋！」。

Use **Gather**, **Retreat** or a boss call to direct nearby AI teammates for 13 seconds. Bots still protect their base and avoid unsafe fights. A minimap marker, **Enemy missing** and the six chat phrases leave the latest order in place. Living heroes can use chat. Tactical calls remain available during respawn.

Allies see markers and hear cues in their own client. The opposing team cannot read your signals. The full spectator view sees both teams, and each team camera sees its own calls. The host accepts only preset IDs and the coordinates of a minimap tap. Each seat starts with four calls and recovers one every two seconds.

### 隊伍協作 · Team play

- 技能、召喚師技能、裝備主動技與治療可以提前 0.18 秒按，金環表示已排隊。隊友頭像的亮點代表大招已就緒。大招或召喚師技能冷卻超過 1.5 秒時，點按可通報隊友。點計分板上敵方的召喚師技能，是你判斷對方剛用過。經典 6:00、亂鬥 4:00 起，可在設定中發起投降，隊友斷線或由 AI 接管時可提早發起。
- Tap up to 0.18 seconds early to queue a skill, spell, active item or heal. A gold ring confirms the tap. A lit dot on an ally's portrait means their ultimate is ready. With over 1.5 seconds left, tap R or Spell to tell your team the wait. Alt/Shift-click to call ready. Tap an enemy's spell on Scoreboard to **report** that they used it. The call reflects your judgment.
- With two or more human seats on your team, open Settings or type `/ff` after 6:00 in Classic or 4:00 in ARAM. You can start early if AI takes over for a teammate. Vote within 20 seconds using the buttons or Y/N. The team can retry 90 seconds after a failed vote. The private room host can select a player to remove them or transfer control, shuffle teams before a deal or draft, and remind unready players every five seconds. On Results → Teams, give each other player one like or tap Add friend on another signed-in player.
- 技能、召唤师技能、装备主动技与治疗可以提前 0.18 秒按，金环表示已排队。队友头像的亮点代表大招已就绪。大招或召唤师技能冷却超过 1.5 秒时，点按可通报队友。点击计分板上敌方的召唤师技能，是你判断对方刚用过。经典 6:00、乱斗 4:00 起，可在设置中发起投降，队友断线或由 AI 接管时可提早发起。

### 表情輪盤 · Overhead stickers

在「設定 → 操作」從八張貼圖中選四張。先選位置，再選貼圖。點右側笑臉或按住滑向貼圖。隊友、看得見你的對手和觀眾都能看到。自動表情預設開啟，拿下一血、團滅對手或獲勝時會慶祝。

In **Settings → Controls**, choose a slot and one of eight stickers. Choosing one already equipped swaps the two slots. Your four choices and **Auto-emote** stay on this device. In a match, tap or flick from the smile beside Team Signals, or press **T** then **1–4**. A sticker follows the visible hero for 2.6 seconds on player and TV screens. Rivals lose sight of it when you hide. First blood, an ace and victory trigger automatic celebrations by default. All stickers share a 2.5-second cooldown.

在“设置 → 操作”中从八张贴纸里选四张。先选位置，再选贴纸。点右侧笑脸或按住滑向贴纸。队友、看得见你的对手和观众都能看到。自动表情默认开启，拿下一血、团灭对手或获胜时会庆祝。

## 同桌對戰 · MacBook Pro host

**Updating the host** · Finish active games, stop the old host with Control+C and run `git pull --ff-only` followed by `npm ci` in your source checkout. Start the host again. **Reload any pre-1.4.1 HTTP tab once** on each phone or TV to install the update checker. Update all players and spectator screens together for room protocol v19. Rooms require 2.19.0 or newer. Existing profiles carry over.

Version 1.8 reuses verified files from the previous offline installation. Let the update finish while online before going offline. From 1.4.1 onward the home screen, lobby and idle spectator desk check for releases on reconnect, when the tab comes back into view and every 30 seconds while visible. A release on the website you opened refreshes the page automatically. HTTPS waits for its verified offline cache first. A room hosted elsewhere can request a check. If that website has no matching update yet, wait for it to catch up or tap **重新整理更新 / Reload to update**. If the host is older, update the host too.

On the MacBook Pro, open Terminal in this checkout or in an extracted LAN kit with Node.js 22.13 or newer and npm installed. Run one command.

```sh
npm run lan
```

The prebuilt LAN kit can start offline. A first run from the source checkout needs internet for npm packages. In a source checkout the launcher builds the browser app and a portable Node server. Subsequent starts reuse unchanged builds. On macOS it holds an idle sleep assertion with `caffeinate` while running. Leave the lid open and allow incoming connections for Node in the macOS firewall prompt. Stop with Ctrl+C.

1. Connect all phones to the same trusted Wi-Fi as the Mac. Scan the terminal QR or open the printed **Players** link, typically `http://<Mac-IP>:7865/`. Use the numeric address if Bonjour is unavailable. Open this link directly on each device. The Pages app connects to the official service, so open the printed LAN link to play on your Mac.
2. Set a nickname in **Account & Settings → Account**. Guests can leave it blank to use their hero’s name instead. Open **對戰 / Battle**, choose a map and select **自訂房間 / Custom → 建立房間 / Create Room**. Guests can scan the room QR or use **加入房間 / Join Room** to pick a host listing or enter four digits, including leading zeroes. After scanning, tap **Join** to enter. Change your nickname in Account before opening the room.
3. Pick a team and seat. Classic includes lane selection and optional bans. Duel uses a fixed lane. In ARAM, ready up for a draw, choose a spell and loadout, then ready up again. Once every guest is ready, the host starts the game. AI fills empty seats. A disconnected phone hands control to a bot and can reclaim its seat from the same tab for up to 90 seconds in a match or 20 seconds in the lobby. Leaving deliberately releases the seat.
4. For the big screen, open [觀戰 / Watch on the host](http://localhost:7865/?spectate=1) or the printed **Broadcast** URL on a TV. The operator can pin a room with `?spectate=1&room=0123` or follow successive matches automatically.

### 禁選與重賽 · Draft and rematch

同房玩家都在線且已回到房間時，房主可在禁選或發牌前切換戰場。超過兩人時無法改為單挑。換圖後房號不變，請重新準備。房主可以調整電腦難度。經典峽谷開啟 **輪流禁選** 後，雙方各禁一名英雄，再按分路輪流選角。每手 18 秒。結算點 **再來一局**，即可保留座位回到同一間房。房主可讓 **雙方換邊**，重新準備後開戰。

- Before bans or the ARAM deal, the host can switch maps at the top of the room. Everyone must be connected and back in the lobby. The code stays the same. Check your new seat and ready up again. A Duel can hold two people.
- In ARAM, pick a team and a numbered seat. When all guests are ready, the host deals five heroes per side. Reroll or swap with your bench, check your skills, edit your build and select a spell. Ready up again to start. A rematch gets a new draw and fresh dice.
- In Classic 5v5, turn on **Draft** before readying up. The first player on each team bans one hero. The ten seats take turns picking unique heroes. An empty seat chooses immediately and a human turn expires after 18 seconds. When the lineup is locked, the host starts.
- After the match, tap **Play again** to return to the same code. Wait for everyone to return or leave. Choose the next difficulty, optionally swap sides and ready up again. A delayed TV feed still shows the full ending when players return early.
- The top-right readout combines network status with optional FPS. Latency is green below 40 ms, yellow from 40 through 100 ms and red above 100 ms. Green dots mark allies with ready ultimates on the scoreboard and minimap. During respawn open **死亡回顧 / Death recap** for a breakdown of the last eight seconds of incoming damage.

If a phone cannot connect, check that the Mac and phone use the same network and that the access point allows devices to communicate. Use `PORT=7870 npm run lan` to change ports. With both builds ready, `npm run lan -- --no-build` skips rebuilding. A private LAN can run entirely offline once built. Ordinary LAN HTTP supports live play. Browser installation and the offline cache require HTTPS or localhost. The text invite remains selectable if browser clipboard permission is unavailable.

Rooms are intended for people on a trusted network. The host binds all interfaces by default and exposes room codes and names to local participants. Avoid forwarding the port to the public Internet. Use `HOST=127.0.0.1 npm run lan` for a local-only session.

In LAN mode the server accepts direct IPs, single-label hostnames, its own machine name, Bonjour (`.local`), `.lan`, `.home.arpa` and Tailscale (`.ts.net`). For a private reverse proxy with its own DNS name, pass exact names without schemes or ports, for example `MILKY_HOSTS=arena.example.org,arena2.example.org npm run lan`. Unknown domain names receive HTTP 421. Browser connections still require the game’s own origin, the published Pages origin or a local development origin.

## 觀戰與播報 · Broadcast

- Players receive a team-filtered update every 50 ms. The phone follows every stick turn immediately. It sends starts, stops and sharp turns straight away and combines small adjustments on the wire. The first frame of a ready attack, cast, blink, heal, recall or purchase can play before the reply. The server decides damage, cooldowns, inventory, gold and match results. If a stun or target change prevents a move, the client corrects its position.
- **0s 直播 / Live** is the default. The TV can see both teams, so keep it away from players or choose **10s 延遲 / Delay** on the desk or match HUD. A delayed feed plays the final ten seconds before the report. ARAM hides team hands and bench swaps from the TV until the match starts.
- Use 全圖, 藍方 or 紅方 for full or team visibility. Click a portrait or use 1–9 and 0 to track a hero. Drag to pan, pinch or scroll to zoom, and tap 自動導播 to resume following fights and objectives.
- 觀戰台和直播畫面都可以切換「自動、均衡主播、戰術分析、冷面吐槽、說書戲劇」。主播與賽評接話時，字幕標籤會跟著換。 Choose **Auto**, **Balanced**, **Analyst**, **Deadpan** or **Storyteller** on the desk or live HUD. Auto picks one style per match. The TV remembers your setting.
- The two casters follow shutdown payouts, hat stacks, augments, key purchases, revives and lane pressure. During a fight the lead calls each play as it happens. The analyst can react to a triple kill, steal or reversal, with at least 14 seconds between these reactions. Both players and spectators see the crystal overload, burst and settle before the report.
- **語音播報 / Voice is on by default.** When configured, Fish Audio is tried first. If the TV blocks autoplay, choose **點一下開啟聲音 / Tap for sound** or press a key to hear the buffered clip. Use the speaker button on the desk or match HUD to mute commentary, or open [text-only TV](http://localhost:7865/?spectate=1&voice=0) to skip voice requests from the outset. The host receives the callout, language, speaker and mood. Ticker and voice can use human nicknames. Bots use hero names.
- The voice button identifies the current source. **Fish** means Fish Audio, **Neural** means Microsoft Edge speech, and **System** means the browser's Web Speech API. Text stays available if playback fails.
- A big play can interrupt an explanation. The lead comes in on the left as the analyst fades on the right. Shared voices and Web Speech take turns. Combat skips the usual pause and drops any unspoken reply. Queued filler expires after 1.5 seconds. Ten-second TV keeps the audio and ticker behind the same delay, even if the host has already prepared the call. Muting, leaving or changing delay clears both voices.
- The report shows a gold curve with event pins, a highlights timeline, MVP and SVP in Classic and ARAM, the winner in Duel, player statistics and all final item slots. Export JSON to keep a copy before the next match. Reports can contain the participants’ display names.

Each match shuffles new scripts in Traditional Chinese, Simplified Chinese and English. Listen for play-by-play, tactical reads, friendly ribbing, sideline banter and signature reactions for all 18 heroes. A return kill can settle a score. The desk also calls human rivalries, shutdowns, deathless streaks and tight finishes. Voice pace and pitch follow the game across eight moods. During quieter stretches the desk rotates between lane pressure, tower counts, river objectives, current heroes and statistics. The ticker shows exact earnings. Speech rounds to hundreds and skips most wave numbers. Gold updates are at least 38 seconds apart, KDA 43 seconds and waves 55 seconds.

### 今晚聚會戰績榜 · Party leaderboard

讓電視開著 `?spectate=1` 並選擇「自動跟場」。有第一份戰報後，場間每八秒輪播 MVP、勝率、單場傷害、單場擊殺、連殺殿堂與對戰紀錄。點選名字或一場對戰可重看戰報、查看經濟曲線和匯出 JSON。下一局開打自動切回比賽。戰績依主機當地時間凌晨四點換日。

Leave the TV on **Auto-follow**. After a finished game, an unattended report gives way to the party board after 18 seconds. Standings rotate every eight seconds. Pick a category to pause, or press **Play** to resume. With reduced motion enabled, rotation starts paused. Pick a name to see a related report or open **History** to choose a game. The next match takes over automatically. A TV pinned to one room stays with that room.

- The host keeps up to **200 completed LAN games** across restarts at `~/.local/share/milky-honor/matches.json`. Solo games and unfinished rooms stay out of the archive. Only one running host should write to this account’s archive. To keep this session in memory and leave the existing file untouched, start with `MILKY_HISTORY=off npm run lan`.
- Standings reset at **04:00 in the host’s local time**. The archive stays available. Signed-in players on the account host are grouped by an opaque game ID. Guests are grouped separately by nickname, ignoring case. Two seats sharing an account or two guests with the same name are excluded from that game's individual rankings. A seat that began with a person still counts after AI takeover. Bot-only seats do not rank.
- Anyone who can reach the host can read the reports, including names, match times, builds and results. Use a trusted network and names everyone is happy to share. The host exposes read-only `GET /history`, `GET /history?id=<report-id>` and `GET /leaderboard`. They work from the host and the [Pages TV screen](https://www.stmharry.io/MilkyHonor/?spectate=1) connected to that host over WSS. The offline cache excludes these responses. No match data is published with the static site.

主機將最近 200 場已完成的連線戰報存到使用者家目錄。能連到主機的人都可查閱暱稱和成績，請只在可信任的網路開房。使用 `MILKY_HISTORY=off npm run lan` 可改成只在記憶體保留本次戰報。

### Optional Fish Audio commentary

On Cloudflare, Fish Audio requires a listed TV viewer or room host. See the [edge speech settings](docs/cloudflare.md). LAN hosts keep their local provider settings.

The host tries **Fish Audio → Edge-TTS → Web Speech**. Without a Fish key it goes directly to [Edge-TTS](https://github.com/Migushthe2nd/MsEdgeTTS). If neither online service can synthesize the line, the browser tries a matching system voice. Install a local voice for offline commentary.

On a secure page with WebCodecs Opus and AudioWorklet support, a TV can start speaking while the host is still receiving a sentence. The host streams 20 ms mono packets from `/tts/live` for `s3-pro`. Other models, older hosts and browsers without those APIs use the existing MP3 route. Plain HTTP on another LAN device generally uses MP3. A TV that joins a line in progress hears it from the beginning.

Configure the **host only**. On a Mac, add `KEY=VALUE` lines to `~/.env` or `.env` in the folder where you run `npm run lan`. Restart the host to apply changes. Existing environment variables take priority, followed by the working directory file, then the home file. An explicitly empty key disables Fish. For the installed Linux service, use the service user's home file.

| Variable | Purpose |
| --- | --- |
| `TTS_CACHE_DIR` | Private MP3 and Opus cache folder. Defaults to `~/.cache/milky-honor/tts/`. Use `off` to disable disk caching. |
| `FISH_BURST_CALLS` | Maximum Fish attempts per rolling 10 minutes. Defaults to 300. |
| `FISH_DAILY_CALLS`, `FISH_DAILY_CHARS` | Maximum Fish attempts and UTF-8 input bytes per rolling 24 hours. Defaults are 3,000 attempts and 250,000 bytes. The existing `CHARS` setting now counts bytes, including delivery directions. |
| `FISH_AUDIO_API_KEY` | Your private Fish Audio key. Leave it out to use Edge directly. |
| `FISH_AUDIO_MODEL` | Defaults to `s3-pro`. An explicit `s1` or `s2-pro` selection is respected. |
| `FISH_AUDIO_LATENCY` | MP3 uses `balanced` by default, or `normal`. Live PCM uses `low`. |
| `FISH_AUDIO_VOICE` | One 32-digit hexadecimal reference ID or a comma-separated list. The first voice leads. Omit for the built-in male lead, or set to `off` or empty to use the model’s own voice. |
| `FISH_AUDIO_VOICE_TW`, `FISH_AUDIO_VOICE_CN`, `FISH_AUDIO_VOICE_EN` | Lead overrides for Taiwanese Mandarin, mainland Mandarin and English. An empty value or `off` skips the automatic lead for that language. An explicitly configured shared voice still applies. |
| `FISH_AUDIO_COHOST` | Analyst reference for every mood. Accepts a comma-separated list. Set to `off` or an empty value to disable the automatic Fish analyst. |
| `FISH_AUDIO_COHOST_TW`, `FISH_AUDIO_COHOST_CN`, `FISH_AUDIO_COHOST_EN` | Optional co-host choices for each language. |

Both casters and all rooms share the limits in one host process. Set any limit to `0` to stop new Fish calls. Each dispatched clause uses one call slot. The byte counter includes the full text, directions and separators, even if synthesis fails. Memory and disk hits and requests shared in flight use no additional quota. Each TV steers its own uncached live fights, with up to five clauses per fight. On a Node host, counters reset on restart and are independent per machine.

When Fish cannot serve a new line, the host tries Edge, then the browser can use a system voice. Look for `[tts] Fish -> Edge` in the host logs. The host warns at most once per reason every 30 seconds. The reason identifies the exhausted limit (`budget-burst`, `budget-daily-calls` or `budget-daily-chars`) or a provider failure (`auth`, `quota`, `timeout`, `upstream` or `invalid-mp3`). Only the reason and applicable HTTP status appear.

On every host including macOS, the Fish request uses simplified character forms and spaces between Latin letters or digits and CJK text. For example, `Harry擊倒豆奶` becomes `Harry 击倒豆奶` in the speech request. The ticker, names, UI, Taiwanese vocabulary and other voice providers keep their original wording.

With a Fish key alone, the male lead calls the action and a Taiwanese Mandarin female voice provides analysis. The automatic analyst steps aside if she is already the lead. To customize the pair, supply a co-host ID or extra voices in any voice list. This replaces the automatic choice across all languages. Each language uses its own co-host or list extras first, then the shared co-host or shared list extras. Edge supplies the analyst when no Fish co-host is available. Assign the same ID to both roles for sequential playback in a single voice. When several co-hosts are available, the same words select the same one for all viewers.

The optional `speaker` on `POST /tts` defaults to `lead`. Send `cohost` for the analyst. The optional `mood` accepts `calm`, `analytic`, `dry`, `somber`, `tense`, `playful`, `shock` or `hype`. Older clients that send just `lang` and `text` receive calm delivery. The host adds the direction for each model, using parentheses with S1 and brackets with newer models. The cache distinguishes language, role, resolved voice, mood and text. `X-Voice` identifies the provider and an opaque voice token. Web Speech uses the same mood if the network fails. Browser support for pitch varies.

**Privacy.** Local rooms stay on your LAN or tailnet. The public cloud host shares rooms and match reports online. With spectator speech enabled, Fish Audio can receive the callout text including nicknames and use your account’s quota. Edge sends the line to Microsoft. The fallback system voice may use online services depending on your device. Use `?spectate=1&voice=0` for text-only commentary. Use a trusted network and keep the key out of client files, shared archives and source control. Each host keeps up to 240 clips or 24 MiB in memory, shares simultaneous requests and skips Fish for five minutes after an authentication or quota error. Edge pairs YunJhe with HsiaoChen for Taiwan, Yunjian with Xiaoxiao for mainland Mandarin and Guy with Jenny for US English. No Python installation is needed.

For faster replays between rounds and after restarting the host, a private disk cache stores up to 2,000 recordings or 128 MiB across both formats. Clips have hashed filenames and **may contain spoken nicknames**. Only matching language, role, voice, mood and text reuse a clip. If the folder is unavailable, the game uses memory alone. To clear saved commentary, stop the host and remove its cached `.mp3` and `.opus` files. Changing `TTS_CACHE_DIR` leaves earlier clips in place.

## 雲端對戰 · Cloud hosting · 云端对战

在[雲端主機](https://honor-of-naiwa.stmharry.io/)開房，朋友用同一網址輸入四位數房號。房間和戰報公開，請用暱稱。僅需在主機設定 `FISH_AUDIO_API_KEY`，即可啟用男主播和女解說。

Open the [cloud host](https://honor-of-naiwa.stmharry.io/) or the [Pages game](https://www.stmharry.io/MilkyHonor/) on each device. Both connect to the official room service automatically. Rooms and reports on this host are public. Choose a nickname. For a private match, use a local host or Tailscale.

在[云端主机](https://honor-of-naiwa.stmharry.io/)开房，朋友用同一网址输入四位数房号。房间和战报公开，请使用昵称。主机只需设置 `FISH_AUDIO_API_KEY` 就能启用男主播和女解说。

Production runs on Cloudflare Workers serving both [honor-of-naiwa.stmharry.io](https://honor-of-naiwa.stmharry.io/) and its [cf.honor-of-naiwa.stmharry.io](https://cf.honor-of-naiwa.stmharry.io/) alias from the same four Workers, `milky-db` D1 database and private `milky-assets` R2 bucket. Pages uses the production room service. Check [host health](https://honor-of-naiwa.stmharry.io/health) for the current version. Deployments are manual and require explicit authorization: from a clean, built checkout of the target commit, run `npm run deploy:cf -- --all --dry-run` and `npm run deploy:cf -- --all`, then verify with `npm run verify:cf -- --assets --rooms`. See the [Cloudflare guide](docs/cloudflare.md) for local Workers, tests, rolling slot updates, per-network IPv6 `/64` quotas, `dead-letters/` settlement recovery and secrets.

For a self-hosted public Node or [Docker](Dockerfile) server, set `MILKY_PUBLIC=1` and `MILKY_HOSTS=arena.example.org`. Public mode accepts only the configured hostnames, advertises the first one over HTTPS in `/lan`, and groups clients by socket peer address. The container mounts `/data` as a private persistent volume (`HOME=/data`, `TTS_CACHE_DIR=/data/tts`, accounts in `/data/accounts`) and drops privileges before starting Node.

On a public host, each client network (IPv4 address or IPv6 `/64` on Cloudflare; socket peer address on Node) can hold 16 lobby WebSockets and create three hosted public rooms at once. On Cloudflare, idle guest lobby sockets close after 5 minutes, per-client Fish Audio usage is capped at 25% of the daily call and byte budgets, and provider auth or quota errors apply a shared cooldown across isolates. On Node, `MILKY_MAX_ROOMS` sets the host limit from 1 to 128, defaulting to 12 public or 64 LAN rooms, and directory, history and standings share a per-IP allowance of 30 reads with five more each second.

Public TV clients receive a fresh `ttsToken` in the WebSocket `hello` when they supply an allowed `Origin`. After the server accepts the spectator, send the token as `X-TTS-Token` on `POST /tts` or offer `mh-tts-v1` followed by `tts.<token>` as WebSocket subprotocols on `/tts/live` from the same origin and client network. Only the first protocol is echoed. Keep credentials out of URLs. Leaving the audience ends access immediately. A TV that disconnects while watching gets up to 60 seconds to finish its report. Reconnect after changing networks. A token grants no room permissions.

Send the UTF-8 JSON body within five seconds and keep it at or below 2 KiB. Public speech allows a burst of 12 requests per client and refills at 1.2 per second across both routes. The host accepts up to four live speech connections per client network and 32 in total. Each connection can carry four active lines. Keep each command at or below 2 KiB. LAN hosts still accept ordinary local speech requests without a token. The TV accepts up to 512 KiB per voice clip.

### Google 登入設定 · Optional Google sign-in

在主機設定下列三個環境變數，並在 Google 登記完整的 HTTPS 回呼網址。缺少任一項時登入入口會隱藏，訪客對戰不受影響。請勿將密鑰放進網頁、建置參數或版本庫。

1. Register a Google web client with the exact redirect URI `https://honor-of-naiwa.stmharry.io/auth/google/callback` (and `https://cf.honor-of-naiwa.stmharry.io/auth/google/callback` for the Cloudflare alias). For a private self-hosted deployment use the first HTTPS hostname in `MILKY_HOSTS`. The host serves the policy in all three game languages at `/privacy`.
2. Set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and a separate, persistent random `AUTH_SESSION_SECRET` in the server environment only. Omitting any one hides sign-in. The button uses the local [Google branding asset](https://developers.google.com/identity/branding-guidelines). The game loads no provider scripts.
3. On Cloudflare Workers, set those secrets on `honor-of-naiwa-edge` only; accounts and sessions live in `milky-db`. For a self-hosted Node or Docker server, use a single process and a private persistent volume. `AUTH_DATA_DIR` defaults to `$HOME/accounts` (`/data/accounts` in Docker). Keep it outside the website. The service creates the directory with mode `0700` and files with `0600`. It issues 30-day sessions that can be revoked by signing out. Guest LAN and Tailscale hosts need no Google configuration.

## Private Tailscale hosting and Pages

On a Mac with [Tailscale Serve](https://tailscale.com/docs/reference/tailscale-cli/serve) set up, keep `npm run lan` running. In another terminal, inspect `tailscale serve status` and choose a free HTTPS port. For example, on a free 9445 listener use the following.

```sh
tailscale serve --bg --https=9445 http://127.0.0.1:7865
```

Open the printed HTTPS URL on each device in the same tailnet. There, select **Battle → Custom → Create Room**, **Join Room** or **Watch**. Only Spectator TV offers a separate server address. Approve local network access if the browser requests it. Local bot play stays available when no server is connected. To remove that specific listener, use `tailscale serve --https=9445 off`.

For a persistent Linux host with user systemd, `npm run deploy:server` builds, stages and checks a private LAN release. `npm run deploy:tailnet` also sets up a dedicated private Tailscale Serve port. The defaults are `PORT=7865` and `TAILSCALE_PORT=9445`. Adding a new Serve listener needs Tailscale operator access. If the CLI reports access denied, the LAN service stays available. Have the machine administrator add just that private listener, then rerun the deployment to verify it. The installer refuses conflicting listeners, a public Funnel on the target port, unmanaged service files and upgrades during active rooms. Check `systemctl --user status milky-honor.service`. Stop and disable the process with `systemctl --user disable --now milky-honor.service`. Remove the specific Serve listener separately. Keep the host signed in or enable user lingering for operation after logout.

## Development

Use Node.js 22.13 or newer. The local game has no runtime CDN dependency.

```sh
npm ci
npm run dev
```

- `npm test` runs the deterministic engine, game rules, art, UI, transport and server tests.
- `npm run build` typechecks and builds a relocatable site under `dist/`. The service worker is production-only.
- `npm run test:updates` switches two real builds under an isolated local server. It checks HTTP and offline updates, room version errors, reload guards and match completion for both the player and spectator. Set `MOBILE_WEBKIT=1` to use WebKit.
- `npm run test:battlefields` runs two browser profiles through saved choices, direct ranked draft, local discovery, code entry, map switching and remote host confirmation. Use `MOBILE_WEBKIT=1` or `MOUSE=1` and `SIZE=1280x800` to vary input and viewport.
- `npm run test:layout` captures the home, settings, preparation, draft, room, match and TV screens in all three languages. Repeat with `MOBILE_WEBKIT=1 SHOTS=test-results/layout-webkit`. Filter a focused run with `LANGS=en SCREENS=lobby,draft VIEWS=landscape,inset,portrait,installed`. Each image has a JSON report with target bounds, hit tests and potential overflows.
- `npm run test:desktop` covers four mouse viewports from 1280 × 800 to 1920 × 1080. [Desktop checks](AGENTS.md#desktop-layout-checks) describe how to compare two builds with the local review gallery. Run `npm run test:desktop-controls` for the carousel and six controller layouts and `npm run test:target-locks` for a five-opponent visibility and lock-on test. Both support `MOBILE_WEBKIT=1`.
- `npm run test:split` checks that the TV standings can open without loading the 3D engine, inspects player and spectator requests, stops the origin and starts a bot match offline. `npm run test:feel` checks the control settings, readiness, vibration requests and reconnecting a room on narrow screens. Set `MOBILE_WEBKIT=1` to use WebKit.
- See [Performance measurements](docs/performance.md) for the launch, rematch, frame, audio and simulation benchmarks and their reproduction steps.
- After building, run `npm run test:map-review` for the three-map camera tour, `npm run test:first-contact` for enemy and wave entry, and `npm run test:bounties` for the scoreboard and spectator feed. The [rendering checks](docs/performance.md#rendering-checks) include maximum zoom, all quality modes, WebKit, resource disposal and the crowded bridge.
- `npx playwright install webkit` and `npm run test:webkit` check all hero circles and the gallery in mobile WebKit at 393×852 and 852×393, plus the duel controls. These are browser emulations.
- `npx playwright install chromium` installs the browser for `npm run test:browser` after a build. Set `CHROMIUM` to an existing executable if preferred.
- `npm run test:finale` checks the 2.4-second winning sequence in an isolated browser fixture. It captures the overload, impact, aftermath and final panel for both players and spectators.
- `npm run test:audio-start` checks offline audio after the first speaker tap, a frozen launch clock and two interrupted returns. It measures nonzero output and checks for duplicate songs. Set `MOBILE_WEBKIT=1` for mobile WebKit. The hardware mute switch needs an actual device.
- `npm run test:sfx` checks all 45 [credited effects](docs/sound-credits.md), an offline byte range, synthesized sounds during load, and a full-volume ten-hero mix. `npm run test:music` checks all 14 tracks, rotation, lock, offline fallback and cached byte ranges. Set `MOBILE_WEBKIT=1` to repeat either run in mobile WebKit.
- `npm run test:response` holds incoming packets in Chromium or mobile WebKit, checks first-paint audio and buttons in a real room, then releases the replies to check cooldowns and duplicate sounds. Run it after a build.
- `npm run measure:deadlines` samples 240 live scheduler deadlines with two local player streams and eight bots. It reports lateness at the start of room processing, excluding simulation, transport and display time. Run `npm run measure:deadlines -- 600` for 30 seconds.
- `npm run test:handles` checks onboarding, rewards, conflicts and renames on three screen sizes. `npm run test:room-transition` checks cancellation, retry and entry from a room shortcut. `npm run test:official-room` intercepts Pages connections to verify room routing and nicknames. `npm run test:room-entry` checks the layout with empty and populated lists.
- `npm run test:queue` checks two Chromium clients from ARAM queue to first combat snapshots. `npm run test:account` and `npm run test:guest-wallet` cover sign-in, practice, ladder, unlocks and one-time rewards with a local Google fixture.
- `npm run measure:traffic` samples two minutes of seeded 5v5 player snapshots. It reports binary payload bytes against the v2.16.2 JSON baseline and a separate 25 Hz input trace. WebSocket framing and transport overhead are excluded. See [traffic measurements](docs/architecture.md#reproducing-the-traffic-measurement) for a direct comparison.
- `npm run test:control-setup` checks saved and paused controls. `npm run test:combat-touch` checks the wheel and simultaneous touches. `npm run test:combat-priority` verifies target priority and portrait locks in a loopback room. Each supports `MOBILE_WEBKIT=1`.
- `npm run test:signals` checks the right-edge menu, emote wheel, map gestures and simultaneous joystick input. `npm run test:signal-party` checks two teammates in different languages over a real room connection. Both accept `MOBILE_WEBKIT=1` to run in WebKit. The simultaneous two-touch sequence uses Chromium.
- `npm run test:party` plays through a real LAN draft, death recap, settlement, side swap and second match in two touch browsers. Use `MOBILE_WEBKIT=1` for WebKit. The local test harness triggers a lethal exchange and a crystal fall on the server.
- `npm run test:pad-navigation` walks the menus, game pickers, volume sliders, switches, nested dialogs, drafts, TV desk and controller hand-off. `npm run test:pad-rooms` drives two players and an observer through a 5v5 room, the scoreboard, live TV, results and rematch. Both accept `MOBILE_WEBKIT=1`.
- `npm run test:pads` drives simulated Gamepad API samples through a real room, including controller detection, aiming, both quick buys, shop transactions, reconnect, results and rematch. Repeat with `MOBILE_WEBKIT=1` for mobile WebKit. This exercises browser integration without measuring physical hardware.
- `npm run test:touch` exercises a simultaneous two-finger purchase and measures the HUD at nine viewport sizes in Classic and Duel.
- `npm run test:equipment` opens an existing v1 save, changes plans, scrolls the shelves, buys all six slots and exchanges all four replacements through a test WebSocket host. Use `GEAR_LANG=en` or `GEAR_LANG=cn` to change language. Chromium uses touch swipes. `MOBILE_WEBKIT=1` uses native smooth scrolling and touch taps in iPhone emulation.
- `npm run test:shop-scroll` checks unchanged native scroll offsets and button identity through selection, pre-order, purchase and sale on a touch client.
- `npm run test:vamp` measures the shop and quick buys on desktop, compact screens and simulated phone safe areas. It buys all seven new items, then checks healing and an overheal shield from real basic attacks in a loopback match. The same browser and language options apply.
- `npm run test:build-plan` checks persisted equipment, component prices and pre-orders. `npm run test:meta` exercises ranked draft, Arcana, wardrobe and automatic saves. `npm run test:wardrobe` checks try-on, purchase, quick switches and two-player sync on touch or with `MOUSE=1`. `npm run test:settlement` accelerates a full match with an AI controlling the player seat in an isolated test entry point.
- `npm run test:art` renders multi-angle and 50° field captures in `test-results/`. `npm run portraits` generates the roster portraits from the rigs. `npm run fonts` refreshes licensed Han subsets after new translations.
- `npm run test:portrait` checks the 18 projected models and the rotation screen with shortened WebKit viewport and phone safe areas. `npm run test:rotation` exercises the lock request, its failure paths, trilingual cover, controller safety, live room movement and spectator exemptions. Repeat the latter with `MOBILE_WEBKIT=1`.
- `npm run test:controls` walks the game pickers, sliders, switches and text fields. Set `MOUSE=1` for a desktop window or `COMPACT=1` for a short landscape phone. Use arrows to change values, Enter or A to choose, Escape or B to dismiss.
- After building both client and server, `npm run package:lan` makes a portable LAN ZIP and checksum under `test-results/distribution/`. It includes the game, launcher, bundled host and licenses. Extract it anywhere with Node.js and npm installed.
- `npm run build:server`, then `npm run test:host` and `npm run test:rooms` check the launcher, listener safety, two connected players, a simulated link loss, bot takeover, rejoin and a spectator. `SITE=http://<host>:7865/ npm run test:rooms` targets an existing server. Add `FULL=1` to exercise ten independent 5v5 players plus a delayed spectator.
- `npm run test:bridge` takes a real ARAM seat through four hands with touch, keyboard, Joy-Con and mouse. It checks pending counts, the death recap, respawn, the full inventory, TV and nameplate positions at 0, 10, 25 and 50 hats. Set `BRIDGE_LANG=tw` or `BRIDGE_LANG=cn` to check a Chinese locale. `MODE=aram FULL=1 npm run test:rooms` verifies ten players, reconnect and a delayed observer.
- `npm run test:augments` checks two hand rerolls, live stack counters, tap-to-read bonuses and spectator updates in a real ARAM room. Set `MOBILE_WEBKIT=1` for mobile WebKit.
- `npm run test:brawl` checks the ARAM battlefield card, solo draft, shopping restrictions and live HUD. `npm run test:aram-party` checks two touch clients, a shared bench, loadouts, death purchase, history and rematch. Use `MOBILE_WEBKIT=1` for mobile WebKit. `MODE=aram FULL=1 npm run test:rooms` exercises all ten LAN seats. `MODE=aram npm run test:broadcast` follows a full bridge match.
- `npm run measure:tts-live` compares the first non-silent mixer output from a local MP3 and a stream of the same recording. It checks wire bytes, cache replay, caster handoff, cancellation and Edge fallback. Use `MOBILE_WEBKIT=1` for WebKit. The default run is offline. `LIVE_FISH=1` spends two provider calls. Adding `WARM_FISH=1` spends one more to measure an established connection.
- `npm run test:tv-voice` checks the live feed, autoplay restrictions, a local MP3 response, voice badges and mute across clock changes. It makes no external speech requests. Use `MOBILE_WEBKIT=1` to check WebKit.
- `npm run test:tv-continuity` drives a WebSocket duel and immediate rematch with a local recording. It checks full Web Audio playback through a kill and victory, pauses between calls, and explicit mute. Use `MOBILE_WEBKIT=1` for mobile WebKit.
- `npm run test:multiplayer` drives two browser clients in Classic and Duel, including a QR decode, saved builds and purchases. Set `MOBILE_WEBKIT=1` to run both clients in WebKit with iPhone emulation. `SLOW_START=1 MODE=classic npm run test:multiplayer` pauses the first draw for 27 seconds on one loopback client and checks that both players retain their original sockets and seats.
- `npm run test:broadcast` follows a real match to the downloadable report. Set `SMOKE=1` for just the live controls. Set `NEURAL=1` to include a live speech request after the simulated 503 fallback check.
- `npm run test:halftime` rehearses the rotating standings, archived reports, exports and live handoff in an isolated host. Set `MOBILE_WEBKIT=1` for touch WebKit. After building the client and server, `npm run test:history-restart` plays a full round in a temporary home and checks the bundled host after two restarts.
- `npm run test:commentary` samples the three broadcast languages in one shared match without calling speech providers. Add `NAMES=1` to the broadcast browser test to follow a human ultimate into the ticker and voice.
- `npm run measure:voice-cache` times 100 fresh-instance reads from a warm filesystem and 100 memory hits on an 18 KiB synthetic fixture. These timings exclude HTTP, provider latency, decoding and playback.
- `npm run test:private-host` checks the container entrypoint, restricted runtime user and private data permissions in an offline Docker container. It requires a local copy of the runtime base image.
- `npm run test:public-tv` checks invite confirmation, spectator authorization and audio playback on loopback using a local recording. It makes no speech provider calls.
- `npm run test:steering` checks multi-kills and reversals with local providers. `npm run test:stereo` measures live interruptions and reactions at the mixer output. `npm run test:delayed-tv` checks the full ten-second feed for early audio or ticker entries. Set `MOBILE_WEBKIT=1` for WebKit.
- `npm run test:voice-restart` requests one real call with a fictional nickname, launches a second host process with provider access blocked and compares the MP3 and voice label. This can consume Fish quota.
- `npm run test:voices` requests three live sample lines from the built host, verifies repeat responses and decodes non-silent MPEG audio in Chromium. This can consume Fish quota when configured. Set `TTS_LANG=tw` for one line and `TTS_PROVIDER=fish` to require Fish. Use `TTS_LANG=tw TTS_MOODS=all npm run test:voices` to check all eight deliveries, or set `TTS_MOODS=hype,calm` for two. To test Edge independently, run `FISH_AUDIO_API_KEY='' TTS_PROVIDER=edge npm run test:voices`.
- [Engine and module contracts](docs/architecture.md), [art provenance](docs/art.md) and [release notes](CHANGELOG.md).

### Recording new hero lines

The game ships with finished clips. Building and playing never invoke the generator. The [scripts and cue IDs](src/art/voices.ts) are shared with the [recording tool](scripts/hero-voices.mjs).

- Run `npm run voices:check` for a local decode, level and duration check with FFmpeg. Set `FFMPEG` to its executable path if needed. The unit suite checks each MPEG frame without FFmpeg.
- To author a new cast, use FFmpeg with libmp3lame and a [private cast file](scripts/voice-cast.ts) outside this project. Supply a distinct authorized voice for each synthesized hero, the exact game transcripts, acting directions, pace and pitch. Hero recordings have no fallback to the TV commentators. Keep voice references, source recordings and credentials private.
- Put `FISH_AUDIO_API_KEY` in your private home `~/.env`. Run `npm run voices:generate -- --blueprint "$CAST" --hero=cat --cue=select` with `CAST` set to the file path. Omit both filters to rebuild the bank. Fish Audio s3-pro can charge for every new request. The tool reuses matching takes in a private `.hero-takes` directory beside the cast file. Add `--cache-only` to prevent all requests or `--force` with a specific hero and cue to redo one take.
- A local PCM WAV or MP3 and its SHA-256 can replace a generated source. A mastered clip is copied exactly. Pin the supplied 奶蛙, 奶粉, 小奶蛙 and 西格瑪奶蛙 recordings as masters when regenerating a bank. The tool checks all numbered alternates without processing them. A verified CC0 effect plays after a 45 ms gap if the complete file fits in 2.30 seconds. Listen through the final clips and check the [production notes](docs/art.md) before distributing a new bank.
- Run `npm run test:skill-copy` after building to check the localized ability dialogs, combat panels, death recap and accessible controls. Add `MOBILE_WEBKIT=1` for WebKit.
- `npm run test:voice-play` instruments real Web Audio sources and tests the offline recordings, saved preferences, solo and LAN casts, queued takedown, and cooldowns. Add `MOBILE_WEBKIT=1` for WebKit.

## Pages release

The project site uses relative URLs at `/MilkyHonor/`. Enable GitHub Pages on the root of this repository's `gh-pages` branch. Build the release from a clean commit on `main`. Run `npm run publish:pages -- --with-main` to push `main`, the annotated version tag and `gh-pages` atomically. Plain `npm run publish:pages` requires `main` to be pushed already. Run `npm run verify:pages` after propagation. It compares the entry points and asset digests with the local release. No personal-site files or DNS settings are changed.
