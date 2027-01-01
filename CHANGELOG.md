# 奶蛙榮耀 · Releases

## 2.25.0 · 2027-01-01

- 電視觀眾或目前的房主只要有一人登入獲授權的帳號，電視就能使用 Fish Audio 旁白。其他觀眾仍可收聽 Edge 旁白。用電子郵件驗證資格的玩家，更新後請重新登入一次。
- TV commentary uses Fish Audio when the viewer or current host signs in with an eligible account. Other viewers get Edge commentary. Sign in again once after updating if your access is based on your verified email.
- 电视观众或当前房主只要有一人登录获授权的账号，电视就能使用 Fish Audio 解说。其他观众仍可收听 Edge 解说。用电子邮箱验证资格的玩家，更新后请重新登录一次。
- 遊戲素材改由 CDN 直接提供，房間列表可在同一地區共用兩秒，排行榜改用索引查詢。配對仍共用一個全球佇列，房號仍是四位數字。
- The CDN now serves game assets directly. Nearby players share room listings for two seconds, and the leaderboard uses an index. Matchmaking keeps one global pool and room codes stay at four digits.
- 游戏资源改由 CDN 直接提供，房间列表可在同一地区共享两秒，排行榜改用索引查询。匹配仍共用一个全球队列，房号仍是四位数字。

## 2.24.1 · 2027-01-01

- 自訂房與配對房共用每個網路三間房的上限。同一網路的隊友參加同一場配對只算一間。房間查驗登入狀態時若遇到暫時性錯誤，會在下次例行檢查時再試。
- Custom and matchmade rooms now share a three-room limit per network. Players on the same network count once per match. Rooms retry temporary sign-in check failures at the next scheduled check.
- 自定义房与匹配房共用每个网络三间房的上限。同一网络的队友参加同一场匹配只算一间。房间查验登录状态时若遇到临时错误，会在下次例行检查时重试。

## 2.24.0 · 2027-01-01

- 同一個 Wi-Fi 下的玩家各自計算帳號請求次數。配對優先在多數玩家所在的區域開房，結算失敗也能逐人重試。
- Players on shared Wi-Fi now have separate account limits. Matchmaking favors the region most players share, and a failed reward can retry independently.
- 同一个 Wi-Fi 下的玩家各自计算账号请求次数。匹配优先在多数玩家所在的区域开房，结算失败也能逐人重试。

## 2.23.1 · 2027-01-01

- 正式站與測試站共用 Cloudflare 登入和房間路由設定。遊戲與隱私權頁面允許載入 Cloudflare 網頁分析。
- Prepared sign-in and room routing for both Cloudflare hosts. The game and privacy pages now allow Cloudflare Web Analytics.
- 正式站与测试站共用 Cloudflare 登录和房间路由设置。游戏与隐私页面允许加载 Cloudflare 网页分析。

## 2.23.0 · 2026-12-31

- Cloudflare 測試站開放單挑、經典與大亂鬥，支援斷線重連及延遲觀戰。房間更新時，進行中的對戰留在原伺服器。
- Cloudflare staging supports Duel, Classic and ARAM with reconnection and delayed TV. Room updates send new games to the new version while existing matches finish on their original server.
- Cloudflare 测试站开放单挑、经典与大乱斗，支持断线重连和延迟观战。房间更新时，进行中的对战留在原服务器。

## 2.22.2 · 2026-12-31

- 撤回 2.22.1 的造型更新，西格瑪奶蛙、奶貓和豆奶恢復原本的模型、動作和頭像。
- Reverted the 2.22.1 redesigns of Sigma, Cat and Soy, restoring their original models, animations and portraits.
- 撤回 2.22.1 的造型更新，西格玛奶蛙、奶猫和豆奶恢复原本的模型、动作和头像。

## 2.22.1 · 2026-12-31

- 西格瑪奶蛙抱臂亮相，奶貓收起前爪歪頭看你，豆奶換上俐落短髮，露出奶油色小肚肚。三位英雄的模型、頭像和飾品都同步更新。
- Sigma folds his arms, Cat tilts her head over tucked paws, and Soy shows off a short bob and a cream belly. All three have new models, portraits and refitted accessories.
- 西格玛奶蛙抱臂亮相，奶猫收起前爪歪头看你，豆奶换上利落短发，露出奶油色小肚肚。三位英雄的模型、头像和饰品都同步更新。

## 2.22.0 · 2026-12-31

- 選角時隨時能看技能，已選或禁用的英雄也能查看。輪流選角要確認才會鎖定，大亂鬥也能先看候補再交換。
- Check Skills from any hero picker, even for picked or banned heroes between turns. Confirm a turn-based pick to lock it in, or browse the ARAM bench before swapping.
- 选角时随时能看技能，已选或禁用的英雄也能查看。轮流选角要确认才会锁定，大乱斗也能先看候补再交换。

## 2.21.3 · 2026-12-31

- 高速跑動時，延遲的更新不再把英雄往回拉。貼牆滑行、點地轉彎更順，觀戰也能跟上。
- Late updates no longer pull fast heroes backwards. Wall slides, click-to-move turns and spectator playback are smoother.
- 高速跑动时，延迟的更新不再把英雄往回拉。贴墙滑行、点地转弯更顺，观战也能跟上。

## 2.21.2 · 2026-12-31

- 加入房間時，輸入四位房號或點選開放房間即可。需要設定暱稱時才會提示。
- Join by entering four digits or tapping an open room. The game asks for a nickname only when your account needs one.
- 加入房间时，输入四位房号或点选开放房间即可。需要设置昵称时才会提示。

## 2.21.1 · 2026-12-30

- 一血打斷戰術分析時，賽評會輕聲收尾，主播立刻接手。三殺、搶龍或逆轉時，偶爾能聽見賽評驚呼。十秒延遲轉播會先備好語音，等畫面追上才播。
- First Blood now cuts in as the analyst trails off. Listen for a second voice on triple kills, boss steals and reversals. Ten-second TV prepares calls early and holds them until the play appears.
- 一血打断战术分析时，解说会轻声收尾，主播立即接手。三杀、抢龙或逆转时，偶尔能听见解说惊呼。十秒延迟转播会提前备好语音，等画面跟上才播。

## 2.21.0 · 2026-12-30

- 電視主播能一口氣從雙殺喊到五殺，戰況逆轉也能馬上改口。搶龍、終結連殺和大亂鬥高帽都有新鋪陳，冷面笑匠和說書人也學會了在哪裡停頓。
- TV casters can follow a double kill all the way to a penta in one rising call and react when the fight turns. Deadpan and Storyteller now change delivery mid-line for steals, shutdowns, comebacks and towering ARAM hats.
- 电视解说能一口气从双杀喊到五杀，战况逆转也能马上改口。抢龙、终结连杀和大乱斗高帽都有新铺垫，冷面笑匠和说书人也学会了在哪儿停顿。

## 2.20.3 · 2026-12-30

- 經典模式改在載入時準備戰場著色器。大螢幕降低畫質時，迷霧與血條也會跟著調整解析度。
- Classic prepares field shaders during loading. On large screens, fog and health bars now scale down with the battlefield.
- 经典模式改在加载时准备战场着色器。大屏幕降低画质时，迷雾与血条也会跟着调整分辨率。

## 2.20.2 · 2026-12-30

- 經典戰場的自動與精緻畫質恢復更清晰的地磚。高解析度手機降低精緻模式的繪製負擔，保留每幀更新的陰影。
- 首頁切換英雄與大亂鬥開場會先準備著色器。戰鬥設定改用深色背景，單人暫停時停止重繪戰場。
- Auto and Detail restore sharper Classic paving. On high-density phones, Detail draws fewer pixels and still updates shadows every frame.
- Home prepares shaders before hero swaps, and ARAM prepares them before the opening hand. Battle Settings dims the field and pauses redraws in Solo.
- 经典战场的自动与精致画质恢复更清晰的地砖。高分辨率手机降低精致模式的绘制负担，保留每帧更新的阴影。
- 首页切换英雄与大乱斗开场会先准备着色器。战斗设置改用深色背景，单人暂停时停止重绘战场。

## 2.20.1 · 2026-12-30

- 自動畫質在團戰掉幀時會先降低解析度，保留動態陰影。快速移動鏡頭或英雄消失時，陰影立即更新。
- 減少戰場迷霧、血條與大亂鬥橋面景物的繪製負擔。回到首頁或造型間會恢復完整解析度。
- When fights slow down, Auto lowers resolution first and keeps moving shadows. A quick pan or a hero leaving sight refreshes shadows immediately.
- Fog, health bars and ARAM scenery take less work to draw. Home and Looks return to full resolution after battle.
- 自动画质在团战掉帧时会先降低分辨率，保留动态阴影。快速移动镜头或英雄消失时，阴影立即更新。
- 减少战场迷雾、血条与大乱斗桥面景物的绘制负担。回到首页或造型间会恢复完整分辨率。

## 2.20.0 · 2026-12-30

- 觀戰台支援即時語音串流，主播不用等整句生成就能開口。多台觀戰裝置共用同一次合成。
- 靜音或換場時，語音會快速淡出。不支援串流的瀏覽器仍可播放 MP3。
- TV casters can start speaking before the sentence finishes generating. TVs watching the same play share one synthesis.
- Muting or changing feeds fades out the voice. Browsers without streaming support still play MP3.
- 观战台支持实时语音流，主播不用等整句生成就能开口。多台观战设备共用同一次合成。
- 静音或切换画面时，语音会快速淡出。不支持流式播放的浏览器仍可播放 MP3。

## 2.19.0 · 2026-12-30

- 技能、召喚師技能、裝備主動技與治療可提前按。隊友頭像顯示大招狀態，點按即可通報冷卻。
- 新增投降表決、斷線與接管通知。房主可換隊、移交房主、移除玩家或提醒準備，結算時可按讚與加好友。
- Queue a cast, spell, active item or heal just before it becomes available. Ally portraits show ultimate readiness. Tap to call cooldowns.
- Vote to surrender and see who AI takes over for. Hosts can shuffle, transfer, kick and remind. Give likes and add friends on Results.
- 技能、召唤师技能、装备主动技与治疗可提前按。队友头像显示大招状态，点按即可通报冷却。
- 新增投降表决、断线与接管通知。房主可换队、移交房主、移除玩家或提醒准备，结算时可点赞与加好友。

## 2.18.0 · 2026-12-30

- 對戰只繪製鏡頭附近的地形，重用固定景物的陰影，並減輕團戰時的繪圖負擔。
- 自動畫質切換時沿用同一組著色器。精細模式、大廳與造型展示保留原有解析度上限。
- Battles draw nearby terrain, reuse shadows from fixed scenery and use lighter hero models in teamfights.
- Auto reuses the same shaders when quality changes. Detail, Home and Looks retain their previous resolution limits.
- 对战只绘制镜头附近的地形，复用固定景物的阴影，并减轻团战时的绘图负担。
- 自动画质切换时沿用同一组着色器。精细模式、大厅与外观展示保留原有分辨率上限。

## 2.17.0 · 2026-12-30

- 對戰與觀戰改用二進位傳輸。經典 5 對 5 測試中，每位玩家每秒接收的對戰資料從 33.9 KB 降至約 1.5 KB。
- 房間通訊協定升至 v18。主機、玩家與觀戰裝置請一起更新至 2.17.0，原有進度會保留。
- Matches and spectator TV now use binary messages. In the Classic 5v5 trace, each player received about 1.5 KB/s of match data, down from 33.9 KB/s.
- Room protocol v18 requires hosts, players and spectators to update together to 2.17.0. Existing profiles carry over.
- 对战与观战改用二进制传输。经典 5 对 5 测试中，每位玩家每秒接收的对战数据从 33.9 KB 降至约 1.5 KB。
- 房间通信协议升至 v18。主机、玩家与观战设备请一起更新至 2.17.0，原有进度会保留。

## 2.16.2 · 2026-12-30

- 修正奶雞穿上「全脂乳牛」時斑點邊緣的鋸齒。大廳、造型間與對戰中的 12 款配色與 6 款專屬造型都改用逐像素繪製。
- 在造型間切換配色時沿用同一套著色器，保留英雄的眼睛、胸前白毛與臉部花紋。
- Smoothed the jagged edges on Rooster’s cow spots. Home, Wardrobe and battles now draw all 12 prints and six signature patterns per pixel.
- Switching colors in Wardrobe reuses the same shader and keeps eyes, bibs and facial markings intact.
- 修复奶鸡穿上“全脂乳牛”时斑点边缘的锯齿。大厅、造型间与对战中的 12 款配色与 6 款专属造型都改用逐像素绘制。
- 在造型间切换配色时沿用同一套着色器，保留英雄的眼睛、胸前白毛与面部花纹。

## 2.16.1 · 2026-12-30

- 「加入房間」只需輸入四位房號或點選開放房間。網頁版會自動連上官方伺服器，邀請連結只會帶入房號。
- 建房與加入共用帳號暱稱。訪客使用設定中的暱稱，留白時顯示英雄名。
- Enter four digits or tap an open room. Pages connects to the official server automatically. An invitation fills in the code and waits for you to join.
- Creating and joining use your account nickname. Guests use the name in Settings or their hero’s name if blank.
- “加入房间”只需输入四位房号或点选开放房间。网页版会自动连接官方服务器，邀请链接只会填入房号。
- 创建和加入房间共用账号昵称。游客使用设置中的昵称，留空时显示英雄名。

## 2.16.0 · 2026-12-30

- 大廳新增「好友與禮物」。輸入完整暱稱或在賽後加隊友，互加後就能查看段位、上線狀態，邀請好友加入房間或組隊。
- 每天可免費送每位好友 20 金幣，最多領取五份。從好友名單或造型間送出造型與留言，收禮人拆開後就能直接裝備。
- Add friends by nickname or after a match. Mutual friends can see rank and live status, send invitations and join a room or party from Home.
- Send 20 free coins per friend each day and claim up to five envelopes. Gift a look with a note from Friends or Wardrobe. Open it in Gift Box and equip it in one tap.
- 大厅新增“好友与礼物”。输入完整昵称或在赛后添加队友，互加后就能查看段位、在线状态，邀请好友加入房间或组队。
- 每天可免费送每位好友 20 金币，最多领取五份。从好友列表或造型间送出造型与留言，收礼人拆开后就能直接装备。

## 2.15.8 · 2026-12-30

- 貼圖與對話泡泡跟著英雄頭頂移動，穿過兵線時位置穩定。英雄離開視野時，貼圖也會消失。
- 橫向與直向畫面的笑臉按鈕都固定在原位。小螢幕的一血橫幅也為貼圖留了空間。
- Stickers and speech bubbles stay above moving heroes as waves pass. Stickers disappear when the hero leaves vision.
- The emote button stays put in portrait and landscape as targets and ARAM cards change. Short screens leave room for the first-blood sticker.
- 贴纸和对话气泡跟着英雄头顶移动，穿过兵线时位置稳定。英雄离开视野时，贴纸也会消失。
- 横屏和竖屏的笑脸按钮都固定在原位。小屏幕的一血横幅也为贴纸留出了空间。

## 2.15.7 · 2026-12-30

- 雙主播實況的 Fish Audio 預設額度提高至每 10 分鐘 300 次、每 24 小時 3,000 次及 250,000 字元。
- 主機可用 `FISH_BURST_CALLS` 調整短期限額。轉用 Edge 時只記錄原因與適用的 HTTP 狀態碼。Fly 設定改為 `performance-1x`、2 GB 記憶體。
- Live commentary now allows 300 Fish Audio calls per rolling 10 minutes and 3,000 calls or 250,000 characters per rolling 24 hours, whichever daily limit comes first.
- Hosts can tune `FISH_BURST_CALLS`. Rate-limited Edge fallback warnings show only the reason and applicable HTTP status. The Fly configuration requests `performance-1x` with 2 GB of RAM.
- 双主播实况的 Fish Audio 默认额度提高至每 10 分钟 300 次、每 24 小时 3,000 次及 250,000 个字符。
- 主机可用 `FISH_BURST_CALLS` 调整短期限额。转用 Edge 时只记录原因与适用的 HTTP 状态码。Fly 配置改为 `performance-1x`、2 GB 内存。

## 2.15.6 · 2026-12-30

- 伺服器對戰每日首勝自動加送 80 金幣。每日三項任務於 UTC 零時更新，點大廳亮起的設定標記即可領取。
- 英雄熟練度徽章登上大廳、選角和載入畫面。結算可看升級進度，帳號頁列出最熟練的三位英雄。
- The first win of each UTC day earns 80 extra coins. Claim three rotating missions in Account. Signed-in awards come from the match host and guest progress stays on this device.
- Four mastery crests appear on Home, in draft and during loading. Results show XP and promotions. Account lists your top three heroes.
- 服务器对战每日首胜自动加送 80 金币。每日三项任务于 UTC 零时更新，点大厅亮起的设置标记即可领取。
- 英雄熟练度徽章登上大厅、选角和加载画面。结算可看升级进度，账号页列出最熟练的三位英雄。

## 2.15.5 · 2026-12-30

- 「設定 → 操作」可從八張家族貼圖中裝備四張。點笑臉或按住滑選，鍵盤按 T 再按 1–4。
- 一血、團滅與勝利會自動慶祝。貼圖跟著英雄，躲進草叢也會一起隱藏。房主、玩家與觀戰端請一起更新。
- Choose four of eight stickers in Settings → Controls. Tap the smile, flick to a sticker or press T then 1–4.
- Auto-emotes celebrate first blood, an ace and victory. Stickers follow visible heroes on the field and TV. Update all devices for room protocol v17.
- “设置 → 操作”中可从八张家族贴纸里装备四张。点笑脸或按住滑选，键盘按 T 再按 1–4。
- 一血、团灭与胜利会自动庆祝。贴纸跟着英雄，躲进草丛也会一起隐藏。房主、玩家与观战端请一起更新。

## 2.15.4 · 2026-12-30

- 經典與大亂鬥依評分頒發金冠 MVP、銀冠 SVP，每人最多兩枚勳章。單挑標出勝者。
- 勝敗畫面與戰報可一鍵分享 1200 × 675 戰績卡。離線也能用，電腦直接下載 PNG。
- Classic and ARAM award gold MVP and silver SVP crowns and up to two medals per player. Duel highlights the winner.
- Tap Share Match Card on the outcome or report. The 1200 × 675 PNG works offline and downloads directly on desktop.
- 经典与大乱斗按评分颁发金冠 MVP、银冠 SVP，每人最多两枚勋章。单挑标出胜者。
- 胜负画面与战报可一键分享 1200 × 675 战绩卡。离线也能用，电脑直接下载 PNG。

## 2.15.3 · 2026-12-30

- 從「對戰 → 單挑 → 單人 AI」進入離線訓練營。帶上常用造型與銘文，練習不計入戰績或排位。
- 木樁會顯示每秒傷害、連招總傷害和上次命中。可調整雙防、加錢買裝、升級，或開啟零冷卻與無限法力。
- Open Practice Sandbox from Battle → Duel → Solo. Take your hero and loadout offline without affecting match history, rank or rewards.
- Track DPS, combo total and the last hit. Change the dummy’s defenses, buy gear, level up and compare free casts with your build’s real cooldowns.
- 从“对战 → 单挑 → 单人 AI”进入离线训练营。带上常用造型与铭文，练习不计入战绩或排位。
- 木桩会显示每秒伤害、连招总伤害和上次命中。可调整双防、加钱买装、升级，或开启零冷却与无限法力。

## 2.15.2 · 2026-12-30

- 房間和組隊都能分享邀請連結。勝敗畫面可直接再來一局，登入後還能加隊友為好友。
- 顯示設定可選 30 或 60 FPS。切回遊戲時會放開搖桿、恢復音效並檢查連線。首場提示可在「操作」重播。
- Share room and party links. Choose Play Again on the victory or defeat screen, or sign in before a match to save teammates as friends.
- Choose 30 or 60 FPS in Display. Returning to the game releases held controls, resumes audio and checks the connection. Replay first-match tips in Controls.
- 房间和组队都能分享邀请链接。胜负画面可直接再来一局，登录后还能加队友为好友。
- 显示设置可选 30 或 60 FPS。切回游戏时会松开摇杆、恢复音效并检查连接。首场提示可在“操作”重播。

## 2.15.1 · 2026-12-29

- 「設定 → 操作」可選血量比例最低、血量最低或距離最近。金圈標出目標，點頭像鎖定，手動瞄準優先。
- 搖桿位置、按鍵大小和取消手勢可隨時調整。對戰與觀戰時螢幕保持喚醒。新增按鍵回彈、提示音與輕微命中震感。
- Settings → Controls adds Lowest HP %, Lowest HP and Nearest. A gold ring marks the target. Tap a portrait to lock on or drag to aim manually.
- Change stick mode, button size and cancel gesture mid-match. Supported screens stay awake during play and TV. Buttons spring back, actions tick and big hits nudge the camera.
- “设置 → 操作”可选血量比例最低、血量最低或距离最近。金圈标出目标，点头像锁定，手动瞄准优先。
- 摇杆位置、按键大小和取消手势可随时调整。对战与观战时屏幕保持唤醒。新增按键回弹、提示音与轻微命中震感。

## 2.15.0 · 2026-12-29

- 技能急速無上限，回魔也加快。先套用急速，再扣固定秒數。技能面板即時顯示各招冷卻，商店預覽合成後的淨增減。
- 大亂鬥新增超頻時鐘、靈光乍現、永動發條與終極狂潮。秘術衝拳改為普攻命中時全技能冷卻減少 1.25 秒。連線請全員更新至通訊協定 v16。
- Skill Haste stacks without a cap and speeds up mana regeneration. Flat seconds come off last. Skills shows live cooldowns and the shop previews net upgrades.
- ARAM adds Overclock, Eureka, Perpetual Windup and Axiom Surge. Mystic Punch now refunds 1.25s per basic hit on all three skills. Update hosts, players and TV together for protocol v16.
- 技能急速无上限，回蓝也加快。先应用急速，再扣固定秒数。技能面板实时显示各招冷却，商店预览合成后的净增减。
- 大乱斗新增超频时钟、灵光乍现、永动发条与终极狂潮。秘术冲拳改为普攻命中时全技能冷却减少 1.25 秒。联机请全员更新至通信协议 v16。

## 2.14.6 · 2026-12-29

- 每位英雄的選角、大招與擊殺語音各自隨機排序，第一句就有變化。每輪播完才重排，前後不連播同一句。
- 換角、靜音或再戰都保留播放進度。開戰前會優先載入下一句大招語音。
- Selection, ultimate and takedown lines shuffle independently for each hero from the first play. Every take plays once per cycle, with no repeats at the boundary.
- Switching heroes, muting and starting a rematch preserve your place. The next ultimate line loads first.
- 每位英雄的选角、大招与击杀语音各自随机排序，第一句就有变化。每轮播完才重排，前后不连播同一句。
- 换角、静音或再战都保留播放进度。开战前会优先加载下一句大招语音。

## 2.14.5 · 2026-12-29

- 備戰、商店、技能與大亂鬥強化統一屬性配色。商店會先扣掉合成材料，預覽實際增減。
- 點技能資訊即可查看即時屬性。寬螢幕電腦按 C 顯示或收起屬性表，推塔改用 V。
- Loadouts, Shop, skills and ARAM augments now share stat colors. Shop previews show the net gain or loss after consuming components.
- Open Skills to see live stats. On wide desktops, press C to toggle the compact panel. V now targets structures.
- 备战、商店、技能与大乱斗强化统一属性配色。商店会先扣掉合成材料，预览实际增减。
- 点技能信息即可查看实时属性。宽屏电脑按 C 显示或收起属性表，推塔改用 V。

## 2.14.4 · 2026-12-29

- 連線穩定時，其他英雄的移動顯示延遲會從 100 毫秒逐步降至 78 毫秒。網路波動時自動增加緩衝。
- 小幅轉向的等待時間縮短至 16 毫秒。放招、鬆手與急轉仍立即送出，觀戰節奏不變。
- On steady connections, the movement buffer for other heroes drops from 100 to 78 ms. It grows again when packets arrive in bursts.
- Small turns now wait 16 ms on a steady connection. Casts, releases and sharp turns still send immediately. TV timing stays the same.
- 连接稳定时，其他英雄的移动显示延迟会从 100 毫秒逐步降至 78 毫秒。网络波动时自动增加缓冲。
- 小幅转向的等待时间缩短至 16 毫秒。放招、松手与急转仍立即发送，观战节奏不变。

## 2.14.3 · 2026-12-29

- 奶雞新增十五段坤學語音。「發育兩年半，秒你只要零點五秒！」
- 選角七段、大招六段、擊殺六段，各自從原版開始輪播。保留四段原音，十九段都能離線播放。
- Rooster has 15 new lines. “Two and a half years of farming. Half a second to take you out.”
- The four original recordings lead three independent rotations. All seven selections, six ultimates and six takedowns play offline.
- 奶鸡新增十五段坤学语音。“发育两年半，秒你只要零点五秒！”
- 选角七段、大招六段、击杀六段，各自从原版开始轮播。保留四段原音，十九段都能离线播放。

## 2.14.2 · 2026-12-29

- 豆奶新增十五段語音。「正在深度思考中……已思考零點三秒，建議直接開送。」
- 選角、大招和擊殺各有六段，從原版開始各自輪播。十八段都能離線播放。
- Soy has 15 new lines. “Thinking deeply… After 0.3 seconds of thought, I recommend feeding.”
- Selection, ultimate and takedown lines each cycle through six takes, starting with the unchanged original. All 18 play offline.
- 豆奶新增十五段语音。“正在深度思考中……已思考零点三秒，建议直接开送。”
- 选角、大招和击杀各有六段，从原版开始各自轮播。十八段都能离线播放。

## 2.14.1 · 2026-12-29

- 奶皮子帶著十六段「黃鼠狼討封」語音上場。選角與大招各五段，擊殺六段。「老鄉，你看我像人，還是像神？」
- 對戰前會載入英雄的整套語音。即使大招台詞比較長，擊殺台詞也會等他說完再接上。離線也能聽到。
- Veil has 16 new lines about a weasel seeking divine recognition. Five play on selection, five on ultimate casts and six on takedowns.
- The game preloads each hero’s full rotation. Takedown lines wait for longer ultimates to finish, even offline.
- 奶皮子带着十六段“黄鼠狼讨封”语音上场。选角与大招各五段，击杀六段。“老乡，你看我像人，还是像神？”
- 对战前会载入英雄的整套语音。即使大招台词比较长，击杀台词也会等他说完再接上。离线也能听到。

## 2.14.0 · 2026-12-29

- 全部選單統一採用奶蛙臻享的青玉與黃銅配色。「顯示」移除風格選項，原有存檔與設定保留。
- 橫向大廳右側由上而下排列「對戰」與「排位賽 S1」，讓英雄有更多轉身空間。直向仍並排，兩種方向都能在下方加入房間或觀戰。
- All menus now use Naiwa Prestige. The style picker has been removed from Display. Your saves and other settings carry over.
- Battle sits above Ranked S1 on the right in landscape and on desktop, giving heroes more room to turn. Portrait keeps them side by side. Join Room and Watch sit below both layouts.
- 全部菜单统一采用奶蛙臻享的青玉和黄铜配色。“显示”移除风格选项，原有存档和设置保留。
- 横屏大厅右侧从上到下排列“对战”和“排位赛 S1”，让英雄有更多转身空间。竖屏仍并排，两种方向都能在下方加入房间或观战。

## 2.13.0 · 2026-12-29

- 大廳右上角的頭像與齒輪合併成「帳號與設定」。訪客可改本機暱稱，登入後可在同一頁改名、查看同步狀態。
- 音訊、顯示和對戰設定分組排列，安裝入口移到「顯示」。對戰中保留三個分頁。開啟視窗不再出現瀏覽器外框，手把游標照常顯示。
- Tap the gear or your portrait to open Account & Settings. Edit a guest nickname or a signed-in name and check cloud sync in one place.
- Audio, Display and Battle now group related controls. Find installation under Display. Matches keep these three tabs. Dialogs open without browser outlines and the controller cursor stays visible.
- 大厅右上角的头像与齿轮合并为“账号与设置”。游客可改本机昵称，登录后可在同一页改名、查看同步状态。
- 音频、显示和对战设置分组排列，安装入口移到“显示”。对战中保留三个标签页。打开窗口不再出现浏览器外框，手柄光标照常显示。

## 2.12.1 · 2026-12-29

- 在經典和奶蛙臻享大廳，按住任一英雄頭像拖曳，整排頭像都會保持等距。放開後，選中的英雄會對準金環。
- Drag from any Home portrait in Classic or Prestige. The portraits stay evenly spaced, and the selected hero snaps to the gold ring on release.
- 在经典和奶蛙臻享大厅，按住任一英雄头像拖动，整排头像都会保持等距。松开后，选中的英雄会对准金环。

## 2.12.0 · 2026-12-29

- 大廳、造型間、選角和房間試穿都能看見 18 位英雄的細雕模型。轉轉奶狗，看看耳朵的摺痕和胸前那撮毛。
- 英雄一登場就能轉身、試穿。細節在背景載入，最多離線保留六款。對戰沿用原本的輕量模型。
- All 18 heroes have sculpted models on Home, in the Wardrobe, during draft and in room previews. Turn Milky Dog to see his folded ears and the curl in his chest fur.
- Spin and dress a hero immediately while finer details load. Up to six sculptures stay available offline. Matches keep their lightweight models.
- 大厅、造型间、选角和房间试穿都能看见 18 位英雄的精雕模型。转转奶狗，看看耳朵的褶皱和胸前那撮毛。
- 英雄一登场就能转身、试穿。细节在后台加载，最多离线保留六款。对战沿用原来的轻量模型。

## 2.11.0 · 2026-12-29

- 奶狗四腳站穩，歪頭搖尾巴。轉到側面可以看到新修的鼻尖、笑嘴和耳朵。頭像也換好了。
- 全部 18 位英雄在大廳、造型間和選角時都有更圓滑的輪廓與柔和棚光。房間裡打開「造型」，也能拖曳轉身試穿。
- Milky Dog stands on all four paws, tilts his head and wags his tail. Turn him sideways to see the new muzzle, grin and folded ears. His portrait is new too.
- All 18 heroes get smoother silhouettes and studio lighting on Home, in the Wardrobe and during draft. Open Looks in a room to turn your hero and try on gear.
- 奶狗四脚站稳，歪头摇尾巴。转到侧面可以看到新修的鼻尖、笑嘴和耳朵。头像也换好了。
- 全部 18 位英雄在大厅、造型间和选角时都有更圆滑的轮廓与柔和棚光。房间里打开“造型”，也能拖动转身试穿。

## 2.10.0 · 2026-12-28

- 大亂鬥新增 30 張強化，共 53 張。每局可重抽整手牌兩次，按「重抽」或數字 4，與選英雄的次數分開。
- 比分下方、戰績板與觀戰台同步顯示層數。電腦會搭配出裝選牌，主播也會播報疊層。房主、玩家與觀戰台請一起升級到通訊協定 v15。
- ARAM adds 30 augments for a pool of 53. Tap **Reroll** or press **4** to redraw all three cards twice per match, separate from hero rerolls.
- Track live stacks below the score, on the scoreboard and on TV. Bots draft around their builds and casters call out milestones. Update hosts, players and TV together for room protocol v15.
- 大乱斗新增 30 张强化，共 53 张。每局可重抽整手牌两次，按“重抽”或数字 4，与选英雄的次数分开。
- 比分下方、战绩板与观战台同步显示层数。电脑会搭配出装选牌，主播也会播报叠层。房主、玩家与观战台请一起升级到通信协议 v15。

## 2.9.1 · 2026-12-28

- 「設定 → 顯示 → 介面風格」可試用奶蛙臻享。大廳、造型間與選單即時換裝，每台裝置各自記住選擇，預設仍是經典。
- 大亂鬥開局、陣亡或剛重生時會自動展開新牌。重生不打斷選牌。延遲和 FPS 合併在右上角，讓出死亡回顧的位置。
- Try Naiwa Prestige in **Settings → Display → Interface Style**. Home, Wardrobe and menus change instantly. Each device remembers its choice and starts in Classic.
- ARAM cards open at the gate, on death and for new draws just after respawn. Respawning leaves your choice open or folded. Ping and FPS now share one top-right readout clear of Death Recap.
- “设置 → 显示 → 界面风格”可试用奶蛙臻享。大厅、造型间与菜单即时换装，每台设备各自记住选择，默认仍是经典。
- 大乱斗开局、阵亡或刚重生时会自动展开新牌。重生不打断选牌。延迟和帧率合并在右上角，让出死亡回顾的位置。

## 2.9.0 · 2026-12-28

- 奶蛙、奶狗、西格瑪奶蛙、奶麥、奶貓與奶皮子各有專屬傳說造型和招式特效。到造型間轉一圈，試搭塗裝、配件和四款全英雄通用的回城特效。
- 登入後首次線上完賽送「破曉初光」。S1 最高達白銀、黃金、鉑金，依序永久解鎖「銀霧流光」、「S1 榮耀」回城與「蓮池蛙皇」。線上十勝也能領蛙皇。房間與觀戰請一併更新至 v14。
- Frog, Dog, Sigma, Mai, Cat and Veil each get a legendary signature with matching skill effects. Turn them on the Wardrobe stage, mix in coatings and accessories, and preview four new recalls for all 18 heroes.
- Sign in and finish an online game for First Light. Reach S1 Silver for Silver Mist, Gold for the Glory recall and Platinum or ten online wins for Pond Sovereign. Keep every reward after a rank drop. Update players, hosts and TV together for room protocol v14.
- 奶蛙、奶狗、西格玛奶蛙、奶麦、奶猫与奶皮子各有专属传说造型和招式特效。到造型间转一圈，试搭涂装、配件和四款全英雄通用的回城特效。
- 登录后首次在线完赛送“破晓初光”。S1 最高达到白银、黄金、铂金，依次永久解锁“银雾流光”、“S1 荣耀”回城与“莲池蛙皇”。在线十胜也能领蛙皇。房间与观战请一并更新至 v14。

## 2.8.5 · 2026-12-28

- 大廳英雄轉一圈也能維持大小與中心位置，長尾巴也能完整入鏡。
- 英雄名稱與技能緊貼底座下方。橫滑下方的頭像列可即時預覽，放手選定金圈中的英雄，也可直接點選頭像。
- Home heroes now keep the same scale and center through a full turn, with room for ears and tails.
- The name and skills sit directly under the hero. Drag or scroll the portrait row below to preview heroes, then release to select. Tap any portrait to bring it into the gold ring.
- 大厅英雄转一圈也能保持大小和中心位置，长尾巴也能完整入镜。
- 英雄名称和技能紧贴底座下方。横滑下方的头像栏可实时预览，松手选定金圈中的英雄，也可直接点击头像。

## 2.8.4 · 2026-12-28

- 大廳英雄站上更大的舞台。點兩側頭像或橫拖底座換角，戰績、備戰與造型移到上方。
- 選好戰場後可選單人 AI 或自訂房間。單中大亂鬥預設線上配對，也可先組隊。
- Heroes take center stage on Home. Tap a neighboring portrait or drag across the podium to switch. Record, Loadout and Wardrobe sit at the top.
- Choose Solo or Custom on any map. ARAM opens on Online with Party and Find Match.
- 大厅英雄站上更大的舞台。点两侧头像或横拖底座换角，战绩、备战和造型移到上方。
- 选好战场后可选单人 AI 或自定义房间。单中大乱斗默认在线匹配，也可先组队。

## 2.8.3 · 2026-12-28

- 登入後選擇專屬暱稱，即時查重，也能擲骰子取名。帳號改名會同步更新房間、戰報與賽季排行榜。
- 建立房間、透過邀請加入或賽後返回時，可直接查看連線進度或取消。
- Claim an available game name after sign-in or roll for one. Renaming in Account updates rooms, reports and season standings across devices.
- Creating, joining by invitation or returning to a room now shows a cancellable connection screen without flashing the setup form.
- 登录后选择专属昵称，实时查重，也能掷骰子取名。账号改名会同步更新房间、战报和赛季排行榜。
- 创建房间、通过邀请加入或赛后返回时，可直接查看连接进度或取消。

## 2.8.2 · 2026-12-28

- 直向也能選戰場。轉向提示可返回大廳或取消配對，安裝提示與排隊狀態共用一列。
- 排位賽先選英雄再確認禁用或鎖定。線上賽季與排位練習分開顯示，選單、按鈕與中文字體統一。
- Pick a battlefield in portrait. Return home or cancel a search from the rotation screen. Install and queue notices share one row.
- Preview a ranked ban or pick before confirming. Season and practice ranks are distinct throughout the updated menus, with shared controls and fuller Chinese font coverage.
- 竖屏也能选战场。旋转提示可返回大厅或取消匹配，安装提示与排队状态共用一行。
- 排位赛先选英雄再确认禁用或锁定。在线赛季与排位练习分开显示，菜单、按钮与中文字体统一。

## 2.8.1 · 2026-12-28

- 大廳支援直向瀏覽。轉動英雄、試穿造型、調整出裝、查戰績與天梯，瀏覽器和安裝版都能用。
- 選擇戰場、配對、進房、選角與對戰時才提示橫向。英文名稱改為 Honor of Naiwa，原有存檔和設定保留。
- Browse Home, spin heroes, try on looks, edit loadouts and check records or the ladder in portrait in the browser and installed app.
- Landscape starts at battlefield selection, matchmaking, room entry, draft or play. The English title is now Honor of Naiwa. Saves and preferences carry over.
- 大厅支持竖屏浏览。转动英雄、试穿造型、调整出装、查战绩与天梯，浏览器和安装版都能用。
- 选择战场、匹配、进房、选角与对战时才提示横屏。英文名称改为 Honor of Naiwa，原有存档和设置保留。

## 2.8.0 · 2026-12-28

- 第 1 賽季排位與單中大亂鬥開放線上配對。選分路、揪好友同隊，逛造型間也能等開戰。
- 排位可重連、查天梯。新帳號送 300 金幣，訪客可在結算時登入領當場獎勵，舊造型保留。
- Season 1 Ranked and guest ARAM matchmaking support parties of up to five. Browse Looks and Loadouts while you wait.
- Rejoin live ranked games and check the top 50. New accounts keep existing looks and get 300 coins. Guests can claim a match reward at sign-in.
- 第 1 赛季排位与单中大乱斗开放在线匹配。选分路、邀好友同队，逛造型间也能等开战。
- 排位可重连、查天梯。新账号送 300 金币，游客可在结算时登录领当场奖励，旧造型保留。

## 2.7.0 · 2026-12-28

- 在大廳或設定用 Google 登入，跨裝置同步蛙幣、段位、造型、備戰與近期戰績。訪客仍可離線遊玩，登出即回到原有進度。
- 帳號面板可改暱稱、查看同步時間與隱私權政策。登入後改名，聚會戰績榜仍會認得你。
- Sign in with Google from Home or Settings to sync coins, rank, looks, loadouts and recent matches across devices. Guest play stays available offline. Sign out to return to your guest save.
- Change your nickname, check the last sync or read the privacy policy in Account. The party board keeps your results together when you rename yourself.
- 在大厅或设置用 Google 登录，跨设备同步蛙币、段位、造型、备战与近期战绩。游客仍可离线游玩，退出登录即可回到原有进度。
- 账号面板可改昵称、查看同步时间与隐私政策。登录后改名，聚会战绩榜仍会认得你。

## 2.6.0 · 2026-12-28

- 造型間推出 15 款塗裝、18 件配飾和 6 套穿搭。頭、臉、背頸可分開搭配，拖曳轉身試穿，一次解鎖缺少的單品。
- 備戰、徵召、大亂鬥和房間可快速換裝。進度自動儲存在本機，舊配飾會自動歸位。連線請一併更新至協定 v12。
- Mix 15 coatings and 18 accessories across three slots, try six presets or roll a random look. Turn the hero and unlock missing pieces together.
- Switch looks in setup, draft and rooms. Progress saves automatically in this browser, including older looks. Update every connected screen to protocol v12.
- 造型间推出 15 款涂装、18 件配饰和 6 套穿搭。头、脸、背颈可分开搭配，拖动转身试穿，一次解锁缺少的单品。
- 备战、征召、大乱斗和房间可快速换装。进度自动保存在本机，旧配饰会自动归位。联机请一起更新至协议 v12。

## 2.5.10 · 2026-12-28

- 支援安裝的瀏覽器會在大廳頂端顯示提示。iPhone 和 iPad 可查看兩步驟教學。關閉後不再提醒，也可從「設定 → 對戰」安裝。
- Install from the Home banner in supported browsers. On iPhone and iPad, follow the two steps to add the game to your Home Screen. Dismiss once or return through Settings → Gameplay.
- 支持安装的浏览器会在大厅顶部显示提示。iPhone 和 iPad 可查看两步操作说明。关闭后不再提醒，也可从“设置 → 对战”安装。

## 2.5.9 · 2026-12-28

- 會戰時血條和名牌固定在頭頂，自己的名牌永遠在最上層。水晶炸裂後可欣賞勝敗畫面，按「繼續」才查看戰績。
- 開場預載招式特效與聲音，手機技能欄對齊並防止 iOS 連點叫出放大鏡。單挑、峽谷、大亂鬥分別在 3、5、7 秒開門。連線請一起更新至協定 v11。
- Nameplates stay above champions in a crowd, with yours on top. After the crystal shatters, press Continue to see your stats.
- Skills and audio warm up before combat. Mobile cooldowns align and rapid taps guard against the iOS loupe. Duel, Classic and ARAM now open at 3, 5 and 7 seconds. Update all room devices to protocol v11.
- 团战时血条和名牌固定在头顶，自己的名牌始终在最上层。水晶炸裂后可欣赏胜败画面，按“继续”才查看战绩。
- 开场预载技能特效与声音，手机技能栏对齐并防止 iOS 连点唤出放大镜。单挑、峡谷、大乱斗分别在 3、5、7 秒开门。联机请一起更新至协议 v11。

## 2.5.8 · 2026-12-28

- 公開房的語音播報會核對觀戰身分、來源網站與 IP。切換網路後，請重新連線。
- 邀請連結會先顯示要連線的主機。離線修復會驗證檔案，匯入存檔前也會檢查實際大小。
- Public commentary checks spectator status, site origin and IP address. Reconnect after changing networks.
- Invites show the destination before connecting. Offline repairs verify downloaded files and save imports check byte size before parsing.
- 公开房的语音播报会核对观战身份、来源网站与 IP。切换网络后，请重新连接。
- 邀请链接会先显示要连接的主机。离线修复会验证文件，导入存档前也会检查实际大小。

## 2.5.7 · 2026-12-28

- 公開房間的邀請改用主機的 HTTPS 網址。連線和開房上限依玩家 IP 分開計算。
- 觀戰播報會驗證連線。付費語音達到上限後，已快取的語音仍可播放，新台詞改用 Edge。
- Public invites use the host’s HTTPS address. Connection and room limits apply separately to each client IP.
- TV commentary checks the live connection. At the paid speech limit, cached clips still play and new lines use Edge.
- 公开房间的邀请改用主机的 HTTPS 网址。连接和开房上限按玩家 IP 分开计算。
- 观战播报会验证连接。付费语音达到上限后，已缓存的语音仍可播放，新台词改用 Edge。

## 2.5.6 · 2026-12-28

- 修正首次開啟 App 時背景音樂無聲的問題。喇叭亮起時，點一下就能開啟聲音。手把按鍵也會嘗試喚醒音訊。
- 雙人播報的預設副播改用「新遊戲解說」，主播和自訂音色保持不變。
- Fixed silent music at app launch. Tap the glowing speaker to enable sound. A fresh controller press also requests playback.
- Fish Audio now uses the new game commentator as the default analyst. The lead and custom voices stay the same.
- 修复首次打开应用时背景音乐无声的问题。扬声器亮起时，点一下就能开启声音。手柄按键也会尝试唤醒音频。
- 双人播报的默认副播改用「新游戏解说」，主播和自定义音色保持不变。

## 2.5.5 · 2026-12-27

- 進入大廳、選角、觀戰和戰場時，進度條會顯示載入階段與百分比。開戰前能看到英雄預熱數量，連線對戰會標明正在等候其他玩家。
- 下載新版離線資源時，另有進度條顯示已驗證的檔案比例。對戰中仍會等到結算才更新。
- Loading screens show real milestones from module loading to the first frame. Track heroes as they warm up and see when the room is waiting for other players.
- A second meter tracks verified offline resources. An update during a match still waits for the result.
- 进入大厅、选角、观战和战场时，进度条会显示加载阶段与百分比。开战前能看到英雄预热数量，联机对战会标明正在等待其他玩家。
- 下载新版离线资源时，另有进度条显示已验证的文件比例。对战中仍会等到结算才更新。

## 2.5.4 · 2026-12-27

- 新增雲端主機，朋友在不同網路也能用四位數房號對戰。主機重啟後保留戰報。
- Fish Audio 只需設定金鑰就有男主播和女解說，兩人的聲音都可自訂。
- Play across networks with a four-digit code on the new Fly.io host. Match reports survive a restart.
- A Fish Audio key now enables both commentators. Hosts can still choose either voice.
- 新增云端主机，朋友在不同网络也能用四位数房号对战。主机重启后保留战报。
- Fish Audio 只需设置密钥就有男主播和女解说，两人的声音都可以自定义。

## 2.5.3 · 2026-12-27

- 修正 Safari 與 Chrome 的 Joy-Con 按鍵。雙手把用 A 確認或普攻，B 返回或取消瞄準，X 推塔，Y 補刀。
- 在手把指南點「校準 ABXY」，依序按下並放開四個鍵。瀏覽器會記住設定，也能一鍵重設。
- Fixed Joy-Con letters in Safari and Chrome. With a pair, A confirms or attacks, B goes back or cancels aim, X pushes towers and Y last-hits.
- Choose Calibrate ABXY in the controller guide and press each button in turn. The setting survives reloads and can be reset.
- 修正 Safari 和 Chrome 的 Joy-Con 按键。双手柄用 A 确认或普攻，B 返回或取消瞄准，X 推塔，Y 补刀。
- 在手柄指南点“校准 ABXY”，依次按下并松开四个键。浏览器会记住设置，也能一键重置。

## 2.5.2 · 2026-12-27

- 池畔拳王登場。奶蛙一拳打上分頁、主畫面、啟動畫面與轉播台。換成圓形圖示，眼睛和拳頭也都在框內。
- Milky Frog punches through the new tab, home screen, launch and TV icons. The Android version leaves room for both eyes and the fist under a circular mask.
- 池畔拳王登场。奶蛙一拳打上标签页、主屏幕、启动画面与转播台。换成圆形图标，眼睛和拳头也都在框内。

## 2.5.1 · 2026-12-27

- 單挑訓練場可從 18 位英雄中自選雙方，也能隨機配對或鏡像對決。按「再來一局」保留原班人馬。
- 觀戰台啟用 Fish Audio 後，預設由台灣腔女聲擔任賽評。自訂搭檔與停用設定照舊。
- Pick both heroes in solo Duel, mirror your pick or draw a random opponent. Play Again keeps the matchup.
- Fish Audio now pairs the lead with a Taiwanese Mandarin female analyst by default. Custom voices and opt-outs still take priority.
- 单挑训练场可从 18 位英雄中自选双方，也能随机配对或镜像对决。点“再来一局”保留原班人马。
- 观战台启用 Fish Audio 后，默认由台湾腔女声担任解说。自定义搭档与停用设置照旧。

## 2.5.0 · 2026-12-27

- 第 18 位英雄奶麥登場。打野、對抗路都能玩，三次命中撕出棉花，穿草再撲能嚇跑更多人。洗完澡，記得離隊友遠一點。
- 加入六段奶麥錄音、四種毛色與雙人播報。房間升級至通訊協定 v10，主機、手機與觀戰台請一起更新。
- Milky Mai joins jungle and clash. Tear out stuffing on the third hit, dash through brush for a stronger fear, then keep moving through four sprays and a final knockback.
- Six recordings include Mai’s own snores. Try four coat tints and listen for both casters. Update the host, players and TV together for room protocol v10.
- 第 18 位英雄奶麦登场。打野、对抗路都能玩，命中三次撕出棉花，穿草再扑能吓跑更多人。洗完澡，记得离队友远一点。
- 加入六段奶麦录音、四种毛色与双人播报。房间升级至通信协议 v10，主机、手机与观战台请一起更新。

## 2.4.0 · 2026-12-27

- 主播與賽評輪流接話，關鍵時刻能短暫搭腔。兩人用同一個聲音時會等對方說完，字幕也跟著換人。
- 在觀戰台選均衡、戰術、冷面或說書，也能每局自動挑。平時聊賞金、出裝、保命和高帽，搶到主宰再激動。
- Two casters trade calls and share brief reactions. The speaker badge follows the floor. Shared voices wait their turn.
- Choose Balanced, Analyst, Deadpan, Storyteller or Auto. Hear the story behind a bounty, a clutch save or a 23-hat stack.
- 主播和评述轮流接话，关键时刻会短暂搭腔。同一声音按顺序播报，字幕跟着换人。
- 观战台可选均衡、战术、冷面、说书或自动。平时聊悬赏、装备、保命和高帽，抢到主宰再激动。

## 2.3.0 · 2026-12-27

- 打野就拿勺，遊走就帶隊。經典模式換路時，四套預設出裝會配合新分路調整。自訂的六件和銘文會照原樣保留。
- 普攻與技能吸血各自上限 55%。打小兵、野怪或分身只有四成效果。斷供剪與警戒斑更早買得起，重傷持續 2.5 秒，減療 40%。
- 逐一核對 88 件裝備。合成保留零件屬性或明確轉換，護盾各自到期。烤爐清兵更快，烙鐵打野更痛，同隊只有一位輔助可領額外經濟。
- Change lanes in Classic and all four preset builds follow your new job. Your personal six items and Arcana stay as you saved them.
- Basic lifesteal and spell vamp each cap at 55%. Minions, monsters and clones return 40% of the usual healing. Milky Ration Shears and Warning Spots cost less and cut healing by 40% for 2.5 seconds.
- We checked all 88 items. Upgrades retain or explicitly convert component stats, and shields expire independently. Scalding Milk Oven clears waves faster, Dairy Brand burns monsters harder and only one support per team earns the extra income.
- 打野就拿勺，游走就带队。经典模式换路时，四套预设出装会按新分路调整。自定义的六件和铭文会原样保留。
- 普攻与技能吸血各自上限 55%。打小兵、野怪或分身只有四成效果。断供剪与警戒斑更早买得起，重伤持续 2.5 秒，减疗 40%。
- 逐一核对 88 件装备。合成保留零件属性或明确转换，护盾各自到期。烤炉清兵更快，烙铁打野更疼，同队只有一位辅助可领额外经济。

## 2.2.0 · 2026-12-27

- 茶園樹影落回石階，荷塘看得見錦鯉，雲橋換上翹角青瓦。走進草叢會撥開葉片，藏好時身上泛綠，出手或被發現就會恢復原色。命中特效不再洩露隱身對手的位置。
- 開戰前分批準備雙方造型、小兵與特效。房內全員更新後，開局倒數會等大家載入，最多 35 秒。防禦塔鎖定你時會亮起紅圈與光束，倒下後留下冒煙的碎石。
- 三連擊破起，頭上、計分板和觀戰台會標出賞金。終結對手額外獲得 120、160 或 200 蛙幣，播報會顯示實得賞金。
- Tree shadows fall across the tea gardens, koi dart between lotus pads and jade roofs rise above the clouds. Brush parts as you enter. A green tint shows when you’re concealed and clears when you attack or get spotted. Impact effects no longer give away a hidden opponent’s position.
- The match prepares both teams’ outfits, waves and effects before first contact. Updated rooms wait up to 35 seconds for players to load before the countdown starts. A red ring and beam warn you when a tower locks on. Fallen towers leave smoking rubble.
- Three consecutive kills put a bounty on your nameplate, the scoreboard and TV. The shutdown announcement shows the extra 120, 160 or 200 coins earned.
- 茶园树影落回石阶，荷塘看得见锦鲤，云桥换上翘角青瓦。走进草丛会拨开叶片，藏好时身上泛绿，出手或被发现就会恢复原色。命中特效不再泄露隐身对手的位置。
- 开战前分批准备双方造型、小兵与特效。房内全员更新后，开局倒数会等大家加载，最多 35 秒。防御塔锁定你时会亮起红圈与光束，倒下后留下冒烟的碎石。
- 三连击破起，头上、计分板和观战台会标出赏金。终结对手额外获得 120、160 或 200 蛙币，播报会显示实得赏金。

## 2.1.0 · 2026-12-27

- 大廳改為匹配對戰、排位賽和加入房間／觀戰。排位卡顯示段位、星數和保星進度。房間徽章顯示這台主機可加入的房間數量。
- 戰場只選一次。選好分路、召喚師技能和 AI 難度就能單人開戰或建立多人房間。單中大亂鬥先擲骰選角。手把用 L／R 切換戰場，B 回大廳。
- 房主可在禁選或發牌前切換地圖，保留房號與玩家。換圖後請重新準備。通訊協定升至 v9，主機、玩家和觀戰裝置請一起更新。
- Home now has Battle, Ranked and Join room / Watch. See your rank, stars, protection progress and open rooms at a glance.
- Pick a map once for solo play or hosting. Set your lane, spell and AI difficulty, or roll a team in ARAM. Use L and R to switch maps and B to go back.
- Hosts can change maps before the draft or ARAM deal. Players keep their room code and ready up again. Update the host, players and TV together for protocol v9.
- 大厅改为匹配对战、排位赛和加入房间／观战。排位卡显示段位、星数和保星进度。房间徽章显示这台主机可加入的房间数量。
- 战场只选一次。选好分路、召唤师技能和 AI 难度就能单人开战或建立多人房间。单中大乱斗先掷骰选角。手柄用 L／R 切换战场，B 返回大厅。
- 房主可在禁选或发牌前切换地图，保留房号与玩家。换图后请重新准备。通信协议升至 v9，主机、玩家和观战设备请一起更新。

## 2.0.0 · 2026-12-27

- 峽谷茶園多了層層石壁、涉水石階和野區祭壇。單挑場移到湖上白石臺，單中大橋換上朱漆樓閣、金色日輪和雲海。三張地圖的道路、草叢和碰撞範圍維持原樣。
- 看蓮花塔的裂痕和火花就能判斷損傷。小兵整隊繪製，河面波光、銀杏和薄霧在顯示晶片上飄動。自動畫質會依負載調整陰影、解析度和特效。
- 在窄視窗開啟音訊設定，選曲按鈕會用整行顯示曲名。
- Cross the terraced tea gardens on half-submerged steps, duel on a marble causeway or fight beneath red pavilions on the Sunweave Viaduct. Roads, brush and collision boundaries are unchanged.
- Lotus towers crack and spark as they take damage. Minions render in batches. Water, ginkgo leaves and mist animate on the GPU. Auto adjusts shadows, resolution and effects as frame times change.
- In narrow windows, the track picker in Audio settings now uses the full row for the song title.
- 峡谷茶园多了层层石壁、涉水石阶和野区祭坛。单挑场移到湖上白石台，单中大桥换上朱漆楼阁、金色日轮和云海。三张地图的道路、草丛和碰撞范围维持原样。
- 看莲花塔的裂痕和火花就能判断损伤。小兵整队绘制，河面波光、银杏和薄雾在显示芯片上飘动。自动画质会根据负载调整阴影、分辨率和特效。
- 在窄窗口打开音频设置，选曲按钮会用整行显示曲名。

## 1.17.1 · 2026-12-27

- 橫向大廳把排位、備戰、造型和存檔移到標誌旁，留出英雄介紹的空間。到「設定 → 對戰」、排位徵召或單中選角調整 AI 難度，房間仍由房主設定。
- 陣亡時只有戰場轉灰，商店、小地圖和強化卡維持彩色。復活倒數下方可展開八秒傷害回顧。復活或進入水晶結局立即恢復原色，觀戰不受影響。
- Landscape Home puts the four shortcuts beside the logo, clear of the hero bio. Set solo AI difficulty in Settings → Gameplay or either draft. Room hosts keep their own setting.
- When you fall, only the battlefield fades to gray. Open the eight-second damage breakdown under the respawn timer. The shop, map, cards and spectator TV stay in color. Full color returns as soon as you respawn or the finale starts.
- 横向大厅把排位、备战、造型和存档移到标志旁，留出英雄介绍的空间。到「设置 → 对战」、排位征召或单中选角调整 AI 难度，房间仍由房主设置。
- 阵亡时只有战场转灰，商店、小地图和强化卡维持彩色。复活倒数下方可展开八秒伤害回顾。复活或进入水晶结局立即恢复原色，观战不受影响。

## 1.17.0 · 2026-12-27

- 手機與平板改為橫向遊玩。支援的裝置會嘗試鎖定橫向。直向時停止移動並提醒旋轉，連線不中斷。觀戰電視與桌面滑鼠不受影響。
- 分路、難度、造型、選角、備戰和音樂共用遊戲選單。音量滑桿與設定開關支援觸控、鍵盤及手把。暱稱、房號與存檔保留輸入法和貼上功能。
- Touch devices request landscape orientation. Turning upright releases movement and shows a rotation guide while the room stays connected. Desktop mouse windows and spectator TV remain unrestricted.
- Game menus replace system dropdowns throughout the lobby, loadouts and drafts. Drag the volume controls, use keyboard arrows or steer with a controller. Text fields retain IME, paste and selection.
- 手机和平板改为横向游玩。支持的设备会尝试锁定横向。竖屏时停止移动并提示旋转，联机不中断。观战电视与桌面鼠标不受影响。
- 分路、难度、造型、选角、备战和音乐共用游戏菜单。音量滑块与设置开关支持触控、键盘及手柄。昵称、房号与存档保留输入法和粘贴功能。

## 1.16.0 · 2026-12-27

- 戰報新增兩隊比較和經濟差走勢。在「圖表」切換輸出、承傷、經濟、治療與推塔，查看每位英雄的數值與隊內占比。全場明細也加上長條圖。
- Compare team totals and track the gold lead in Report. Charts shows exact totals and team shares for five metrics on one player scale. Teams keeps every column, with bars behind the numbers.
- The scoreboard compares kills and gold in real time. Ranked record shows recent form and KDA after two matches. An interrupted connection leaves a gap in the gold graph.
- 战报新增双方对比和经济差走势。在“图表”切换输出、承伤、经济、治疗与推塔，查看每位英雄的数值与队内占比。全场明细也加上条形图。对局中可比较击杀与经济，排位记录可查看近期胜负与 KDA。

## 1.15.1 · 2026-12-27

- 切換 App 時會先記住樂曲進度，再暫停音訊。回到遊戲時會檢查聲音是否真的在播放。若系統中斷後沒有恢復，輕點畫面就會重新連接音訊。
- The game checks whether the audio clock actually advances after an app switch. One tap can reconnect music, voices and combat effects after a stalled interruption. Old decodes can no longer hold up the next song or voice.
- 切换应用时先记住乐曲进度，再暂停音频。回到游戏后会检查声音是否真的在播放。如果中断后没有恢复，轻点屏幕即可重新连接音频。

## 1.15.0 · 2026-12-27

- 大亂鬥升級時只亮起「抽強化」，連線中不會限時代選。陣亡展開牌面，重生收起。帽子再高，名字和血條都留在頭頂。
- ARAM now signals pending cards with a small Draw badge, a chime and a queue count. Tap it, press U or use D-pad Left. Hands wait through combat, open on death and fold on respawn. A bot taking over a disconnected seat picks after one second.
- Hero names, health, mana and hat counts follow the hero’s head, even with a stack taller than the screen. The death recap, Draw and quick buys have separate space on small phones.
- The shopping countdown is 6 seconds in Duel, 10 in Classic and 15 in ARAM. Bots shop before moving. The first wave follows one second after the gate opens.
- Update room hosts, players and TVs together for protocol v8. Older clients predict a different gate time.
- 大乱斗升级时只亮起「抽强化」，连接中不再限时代选。阵亡展开，重生收起。名字和血条留在头顶。单挑、峡谷、大乱斗分别有 6、10、15 秒准备时间。

## 1.14.0 · 2026-12-27

- The same hero can now take different roles in a fight, even across the two sides of a mirror match. Each team draws five distinct playstyles. Replay the same draft, seed and inputs to get the same decisions.
- Bots respond to visible attacks on every tower. One or two rotate to an outer or inner tower, two or three cover high ground, and more rush to defend the crystal. Nearby defenders walk back. Distant ones stagger their recalls.
- Junglers can open at either buff, gank after one to three camps or steal a buff while ahead. Roamers cover mid, farm and jungle. Teams vary when they group and can keep one or two side lanes pushing.
- Frontliners peel, ranged heroes clear waves, assassins flank and supports cover allies. Bots vary their retreat thresholds, cast timing, dodges and equipment while retaining role gear and counters. Tea’s decoys still draw fire, and opponents weigh their reduced attack power when deciding to retreat.
- ARAM bots vary their positioning, shrine detours, augment picks and hat purchases.
- In long Duels, bots clear the path for their rally vanguard. Ranged attackers keep a covered crystal in reach and disengage if their escort falls.

## 1.13.1 · 2026-12-27

- Fixed Safari's “Update download incomplete” warning on Mac LAN hosts when Finder copied `.DS_Store` files into a build. The offline installer now excludes hidden files and Windows desktop metadata.

## 1.13.0 · 2026-12-27

- The desktop hero stage, wardrobe and draft now leave room for the character and the controls. Scroll the hero portraits with the mouse wheel or use the arrow keys to wrap around.
- Rooms give both teams, lane names, spells, invitations and ARAM reserves more space. Settings, saves and match reports scale to the window.
- The minimap, quick buys, skill arc and controller hints scale together. The left-side shop keeps its three panes and gives item art, attributes, preorders, component trees and full-inventory swaps more room.
- The desktop controller guide shows battle, shop and menu commands side by side. On compact screens, look for the scroll hint when more commands are available.
- Rival portraits load during the opening countdown. When someone enters a bush, the remaining lock buttons keep their portraits and selection.
- The ARAM hand, scoreboards and spectator views are easier to read across laptop and full HD screens. Match rules, saves and room protocol v7 carry over.

## 1.12.0 · 2026-12-27

- ARAM now starts at level 3. Draw three cards at levels 3, 7, 11 and 15 and pick one each time. The 23 upgrades include Mad Hatter, Colossus Frog and Rapid Reload.
- Buy a Cappa Milkshake for 500 gold to stack hats and permanent stats. A full inventory leaves room for more hats. The scoreboard and TV show every player's count and upgrades.
- Choose with touch, mouse, number keys or a controller. The server handles choices, deadlines and bot picks. Update the host, phones and TV together for protocol v7. Duel and Classic retain their previous rules.
- Controller hints now clear the difficulty and shop rules in compact ARAM rooms, even when the roster scrolls behind the footer.

## 1.11.0 · 2026-12-27

- Added two arrangements of the family roll call for victory and defeat. Spectator audio follows the visible result, including on delayed feeds. Both themes install offline.
- Filter all finished equipment by ten attributes. Combine filters, read the latest stat on each card and keep your place through purchases and pre-orders.
- Press Up from the first shelf row to use the new filters with a controller.

## 1.10.2 · 2026-12-26

- Widened the blue jungle crossing from 1.23 to 3.8 units and adjusted its three reflections. Cleared misleading gaps in all three arenas and sealed the narrow pockets behind border rocks.
- Hold the stick diagonally into a rock join to slide along its outer face. The room server and local prediction use the same sweeps.
- Corrected the Switch X and Y face buttons for macOS. The controller guide now has a saved **Swap X / Y** setting for browsers that report them in the other order.

## 1.10.1 · 2026-12-26

- Use the D-pad or left stick to move between controls in every menu, room, draft, report and spectator view. The right stick scrolls. The focus ring and localized button guide step aside when you touch the screen or use a mouse.
- Adjust sliders and cycle lists with Left or Right, press A on toggles and text fields, and use B to finish editing or go back. L/R switch tabs and + launches, readies, locks in or queues a rematch.
- During a match, press R3 to open the scoreboard. Move left to inspect skills or open Settings. Closing a panel restores the previous control and waits for held buttons to release before returning to combat. The shop keeps its own shortcuts.
- Tightened the draft and lobby layouts on small phones and fixed swatch sizing in the wardrobe.

## 1.10.0 · 2026-12-26

- Seven World Tour recordings revisit 奶氏家族點名歌. Bhangra uses a D Bhairav drone and slides. Matsuri pairs hirajōshi with a taiko break. Salsa takes a descending minor cadence. Swing adds blues inflections and brass falls. Funk slides between minor and major thirds. The jig passes from fiddle to whistle. Eurobeat moves up a whole tone for its third chorus.
- The 14 song choices and both playlists keep their IDs. All seven new masters target −16 LUFS. The offline install still includes four core songs. Play a new arrangement online once to make it available offline.
- The player requests the current recording on first load and plain HTTP LAN. The offline worker verifies replacement files, reuses unchanged songs and retries once if the network is still waking up when a device reconnects.

## 1.9.1 · 2026-12-26

- Joy-Con pairs now work as one controller whether the browser reports a combined pad or two compatible halves. A single Joy-Con can play sideways. Switch Pro, Xbox and PlayStation have their own button prompts.
- Open the controller badge to see the layout or test both sticks and buttons. The joystick moves with the stick, and aiming shows the correct cancel button.
- Use the controller to select heroes, enter rooms, play, shop and rematch. The shop supports category changes, scrolling, pre-orders, sales and direct swaps. Closing a menu consumes the press so it cannot fire an attack.
- Optional controller rumble follows confirmed ultimates, hero kills, towers and the crystal finale. It respects mute and the vibration setting.

## 1.9.0 · 2026-12-26

- Settings now has Audio, Display and Controls tabs. Touch targets are larger across the hero rail, room, draft and match, with safe-area spacing for installed web apps.
- The shop keeps prices on one line, marks pre-orders on the item art and preserves your place. The minimap, left-side wallet, joystick, attack wheel and two five-tap shortcuts keep their positions.
- The room groups host controls and keeps the team seats and ARAM bench visible. The TV desk lines up both teams and the standings show more than the leader on short screens. Use **Tap for sound** on the desk or live feed to resume a blocked commentary line.
- 奶兔, 奶雞 and 奶皮子 bring 17 new recordings, including the full 6.60-second 奶兔 introduction. Eight heroes now have 48 active clips. The remaining nine retain their sound effects.
- Battle music plays at 82% of lobby gain and dips by 5 dB for dialogue, takedowns and the crystal finale. Overlapping cues share one smooth dip.

## 1.8.0 · 2026-12-26

- On a cold start, lifting your finger can now start music even when the initial touch left audio suspended. A successful resume also restores the mix when the browser omits its state-change event.
- 小奶蛙 has seven new recordings. Each match warms the next ultimate and takedown. The soundtrack holds one decoded song and combat sounds reuse their mixer nodes.
- A TV invitation opens the desk before loading the 3D engine. Commentary can prepare one follow-up while the current sentence finishes.
- Hero shadows and team rings share draw calls. Auto quality steps down resolution before reducing shadows and waits for sustained recovery.
- Room hosts reuse vision checks and compare each unit once per update. The 20 Hz game, visibility rules, replay delay and protocol stay the same.
- Offline upgrades verify and reuse unchanged assets. LAN clients get compressed scripts and styles. Idle release checks use a small version file.

## 1.7.0 · 2026-12-26

- The shop keeps your place while you select, pre-order, buy, swap and sell. Changing category or build preset starts at the top. The category rail, item grid, details, six-slot tray and quick buys retain their positions.
- 西格瑪奶蛙 joins 奶蛙, 奶粉 and 小奶蛙 with seven rotating recordings. 豆奶 keeps three. The other twelve heroes keep their combat effects and skip dialogue entirely.
- Seven new arrangements bring the soundtrack to 14 tracks. Pick a song in Settings to loop across matches or let the lobby and arena rotate their own playlists.
- Offline installation includes four songs and 31 hero recordings. The other ten songs download on first play and survive upgrades while their content matches.

## 1.6.2 · 2026-12-26

- Music now uses the same Web Audio session as combat sounds and hero voices. Returning to a visible game restores the mix and resumes the song at the saved position, even when iOS skips a page-show event. The next tap can recover an interrupted session.
- The game no longer creates a media player for its soundtrack. The square app icon also has explicit dimensions.
- 小奶蛙 has two pick lines, two ultimate calls and three laughs. The offline bank contains 63 clips.

## 1.6.1 · 2026-12-26

- Pinches, double taps and long presses no longer zoom the page or select game labels. Text fields still support editing, selection and paste. The joystick and skill controls keep their independent touch contacts.

## 1.6.0 · 2026-12-26

- All 17 heroes have distinct attack and skill sounds. Listen for the coin purse, 奶狗’s bark and the snip before 奶皮子 disappears. The shop, active equipment, team calls and objective captures share 45 [credited CC0 cues](docs/sound-credits.md).
- Hits follow the camera in stereo. Consecutive hits and multi-kills rise in pitch, heavy strikes add bass, and a crowd limit leaves room for your own actions and alerts. A new ice-staff slow sounds once.
- The offline installation includes the entire effects bank. Seven families of synthesized cues play immediately during loading and remain available if decoding fails.

## 1.5.0 · 2026-12-26

- 奶氏家族點名歌 opens the lobby. Five new instrumental remixes rotate through the lobby and battles alongside Across the Tea Gardens. Open Settings for the song name and Next Track. All seven work offline.
- 奶蛙 and 奶粉 each rotate two picks, two ultimates and three laughs. 豆奶 introduces herself with 「我是豆奶，請問有什麼可以幫您？」 and stays unfailingly polite after a takedown. The offline bank contains 59 recordings.
- Fish Audio now defaults to `s3-pro` in the portable host and authoring tool. The host spaces mixed names and numbers, converts character forms for speech and uses gentler sampling in every mood. Visible text and saved profiles are unchanged.

## 1.4.1 · 2026-12-26

- 奶蛙 and 豆奶 have new Mandarin voices for selection, ultimate and takedown. The scripts and the other 45 recordings are unchanged.
- Phones and TVs on HTTP LAN and HTTPS now detect releases on their own website, including rebuilt copies of the same version. Home, rooms and the spectator desk reload automatically. Active players and spectators get a small notice and finish first.
- A room version error asks the website for an update. A delayed rollout, stale page or blocked session storage leaves a manual reload button. An incomplete offline download keeps the previous worker available and offers a retry.
- Existing profiles and room protocol v6 carry over. Refresh any pre-1.4.1 HTTP tab once to enable automatic updates.

## 1.4.0 · 2026-12-26

- Home and spectator invitations load just the screens they need. An animated, localized status line identifies the next screen. The offline install still includes every mode. Open games can load their remaining screens even after a new worker takes over.
- The garden, bridge and duel arena reuse their floors for rematches. Compact screens use smaller textures. Heroes keep their rigs in fog, minions reuse models, and Auto spends less time drawing shadows. Team vision and the bot simulation do less duplicate work. See [measured results and limits](docs/performance.md).
- The opening gate gives the local hero's first ultimate and kill lines time to decode. The minimap prepares the roster's portraits but still draws only visible heroes.
- Rapid hits and heals take separate paths. A ready skill gets a short ring and a screen reader announcement. Settings now offer an FPS and quality display, plus optional vibration on supported devices. Both start off. Reduced motion skips the ring and mute silences vibrations.
- A colored round-trip timer shares its space with reconnect and recovery notices. Compact layouts keep the objective clock and passive status apart. Existing saves and room protocol v6 carry over.

## 1.3.0 · 2026-12-26

- Each of the 17 heroes has a distinct Mandarin voice. The 51 new selection, ultimate and takedown lines play offline. 奶雞 ends a royal wakeup call with a squeak. 奶屎 gets the last laugh.
- All 68 abilities have new names in 繁中, English and 简中. 小奶蛙 borrows a move with Copy That Homework and 奶蛋 can deny a death request. Combat values, mechanics, icons and identifiers carry over.
- Spectators get 119 additional lines per language for match openings, fights, quieter stretches, the bridge and victories. Pick a Milkmate jokes only feature heroes present in the match. Four quick emotes have new lines and 愛你蛙 has a heart icon.
- Short and narrow displays give long ability names more room in the home dialog, battle panel and death recap.

## 1.2.1 · 2026-12-26

- 小奶蛙 has a cream belly again, including the portrait, animated poses and all five colors.
- Rabbit and Tea keep the original skill cooldown if they die during a recast. Empowered attacks that finish a target no longer waste single-target item charges. Summoner spells no longer trigger ability-only item bonuses.
- Losing a bench swap or receiving a burst of held attacks after a network delay no longer disconnects a player. The host allows extra time for the first frame on a slow device. Rival cooldowns, XP and spendable gold stay private.
- TV Auto-follow can return to an older live room after another game ends. Unlocking sound skips expired commentary. Aces and victory calls can still wait.
- The host repairs permissions on its own restored history folder. The client checks room and snapshot data before rendering. Private reverse proxies can use `MILKY_HOSTS` for additional DNS names.
- Zoom is available in reading panels. Larger HUD controls track the visible screen height. Spent Eggshells no longer create an unwanted duplicate Preserver in a custom build.

## 1.2.0 · 2026-12-26

- Tap **高吸血續航 / High Vamp** in Loadouts or the in-match shop for a fourth build on every hero in all three arenas. Existing custom builds, Arcana and presets carry over.
- The left-side shop opens across most of the safe screen. Larger quick buys, equipped slots, prices and trade buttons leave more room for fingers. In portrait the selected item's details sit below the catalog.
- Seven new items bring the total to 67 finished choices. Basic attacks can build a shield with Bloodsipper, critical hits grant speed with Milk-Fang, and Siphon Axe improves both healing rates below 40% HP.
- Soul Cauldron heals separately for each enemy hero. Nectar Rod builds to 42% spell vamp. Siphon-Steel Plate drains up to three nearby heroes. Wild-Sip Cleaver heals for 14% of maximum HP on kills and assists.
- Bottomless Straw now grants 25% lifesteal and Boba Siphon Manual grants 24% spell vamp. Each rate caps at 85%. Grievous reduces healing by 40% and Phoenix amplifies recovery.
- Update the host, phones and TV together for room protocol v6.

## 1.1.1 · 2026-12-26

- The TV narrator finishes the current sentence before calling the next play. The strongest waiting call gets a short pause before it starts. Routine updates expire after 7.5 seconds, while aces and victories can wait through a long sentence.
- A quick rematch now lets the victory and MVP announcement finish while the next game appears. Mute, exit and delay changes still stop playback immediately.
- Reload the spectator tab to pick up the fix. Room protocol v5 and saved progress are unchanged.

## 1.1.0 · 2026-12-26

- Choose from 60 finished items. The 24 new recipes use the existing 17 parts, with original enamel icons, localized names, effects and flavor.
- Counter healing, reach farther with the bow, reveal brush with the lens, or shield a teammate on a hit. Bots choose equipment for their assigned role and opposing lineup, use the new actives and trade in spent shells.
- Choose one of three builds for each hero in each arena. The left-side shop can change your plan for one match. Existing personal builds, Arcana and progress stay available.
- Tap a full inventory slot for a one-step exchange. The host checks the item you selected, costs, active slot, shop window and remaining revives before applying the transaction.
- From minute eight to minute ten, new ARAM waves pick up speed on both sides so teams can reach the crystal together after a fight.
- Upgrade the LAN host, players and TVs together for room protocol v5.

## 1.0.0 · 2026-12-26

- Play 5v5 單中大亂鬥 on a sunlit garden bridge, offline or with friends. Draw a hero, reroll twice and trade freely with the team bench.
- Fight over four healing shrines. Break two towers and a crystal. Shop before leaving the fountain each life and while dead. Bots group, share heals and push the single lane.
- Follow shrine contests and sieges on TV, export the report and revisit its report on the host's party leaderboard.
- Start TV broadcasts live with voice enabled. Use the desk or HUD to choose a ten-second delay or mute. A blocked browser can play the waiting voice clip after a tap.
- Keep gold awards, scoreboard totals, report exports and saved curves in whole coins.
- Update the LAN host and all connected devices together for room protocol v4.

## 0.9.0 · 2026-12-26

- Keep the last 200 finished room reports on the host, even when no TV was connected. Save each rematch separately and support memory-only parties.
- Rotate MVPs, win rates, single-game damage and kills, multikills and past games between broadcasts. The host starts a fresh party board at 04:00 local time.
- Open a past game from the TV, jump between milestones on the gold chart and export its scoreboard as JSON. Auto-follow returns to the next live game.
- Let a human ultimate cut into ambient commentary while preserving priority for kills and objectives.

## 0.8.0 · 2026-12-26

- Give each of the 17 heroes a Mandarin selection, ultimate and takedown line. Queue a recent takedown after the shout and suppress repeats during cooldowns.
- Add a persisted Hero voices preference. The effect slider, global mute and page visibility also control playback. Short landscape settings use two columns.
- Include 51 original Fish Audio s2-pro clips in a single verified offline download. Decode individual clips on demand. Runtime playback needs no key and makes no TTS calls.
- Add a resumable authoring script, format and duration checks, and offline Web Audio tests.
- Refresh the desk in all three languages with map reads, close escapes and hero rivalries. The kill scores and swords open the scoreboard independently of the match clock.

## 0.7.0 · 2026-12-26

- Replay in the same room and swap sides without another QR scan. Keep delayed viewers on the previous crystal ending while the next round gets ready.
- Let the host choose four AI tiers and a timed 5v5 ban and pick draft. Display the selected bonuses on the home screen and in the lobby. Solo ranked games follow the same home selection.
- Apply Novice and Easy advantages to the original player seats. Hard strengthens bots. Preserve health and mana ratios through level changes and shopping. Disconnected seats keep their original stats.
- Add a live latency badge, green ally ultimate indicators and a toggleable eight-second death recap.
- Upgrade to room protocol v3. Refresh every player and spectator when updating the host.

## 0.6.2 · 2026-12-26

- Give phones a short loading window at the start of play. A glowing ring keeps both teams in their own fountain for three seconds in 5v5 and two in 1v1. The server and client use the same 4.2-unit radius. Walking, Flash, blinks, jumps and forced movement all respect it.
- Buy your first item or hold the joystick during the countdown. AI shops while waiting and starts moving on the launch tick. The first wave leaves one second later.
- The countdown, launch pulse and sound cues leave both thumbs free. Run `npm run test:opening` to check the countdown, text and buying in three languages and viewport sizes.
- Restart the host and refresh every player and spectator so server rules and movement prediction agree. Room protocol v2 remains compatible.

## 0.6.1 · 2026-12-26

- Rotate quiet moments between the heroes in this match, tower counts, river objectives, lane pressure and statistics. The desk switches between ten gold and ten KDA openings in each language.
- Keep exact gold on the ticker. Say rounded amounts after a lead change of at least 250 gold or a 40-second wait. Gold, KDA and wave calls have minimum intervals of 38, 43 and 55 seconds.
- Bring out hero reactions on one in three kills and half of ultimate opportunities. New Fish Audio takes use stronger contrasts, from a quiet approach through brush to a shouted finish. Existing cached takes still play.
- Run `npm run test:commentary` to measure moods, opening sentences and stat frequency in two full classic games and a duel. No voice account is needed.

## 0.6.0 · 2026-12-26

- Tap the speech bubble, drag to a command or press P. Call a rally, retreat, missing opponent, Tyrant or Overlord. Tap the minimap to mark a location. Hold or drag to scout.
- Celebrate with six overhead emotes. Team calls have localized labels, world markers, minimap ripples and distinct sound cues. Nearby AI responds to tactical orders for 13 seconds while guarding the base and avoiding dangerous fights.
- Each seat can burst four calls and recovers one every two seconds. The host verifies preset IDs, filters calls by team and keeps limits on reconnect. Full-view spectators see both sides.
- Portrait gameplay reserves space for the score, tools and larger thumb controls. Small landscape layouts keep the shop offers available while the wheel is open.
- Restart the host and reload all phones and TVs to use signals. Room protocol v2 remains compatible.

## 0.5.6 · 2026-12-26

- 豆奶 carries a full, moving steel pot with both paws. Her new cocoa bob, expressive eyes, smile and seven fitted accessories appear in the portrait, studio and battlefield. Watch for bubbling vials, a foamy skid, herbal mist and the simmering cauldron.
- Spectator text and optional audio now use sanitized human nicknames. Bots keep their catalogue names. All 17 heroes have signature calls in three languages, alongside tactical reads, friendly rivalries, revenge, shutdowns, deathless streaks and late-game tension.
- A private host cache reuses speech across rounds and restarts. It checks audio before replay and evicts the oldest clips at 2,000 files or 128 MiB. Set `TTS_CACHE_DIR=off` to skip disk caching. Online speech providers may receive nicknames, and saved audio can contain spoken names.
- Restart the host and reload each phone and TV. Room protocol v2 stays compatible.

## 0.5.5 · 2026-12-26

- Spectators now hear five delivery styles across Fish Audio, Edge and browser voices. Fish defaults to `s2-pro` and supports a separate co-host for color commentary.
- Match-specific scripts vary the action, openings and punch lines in all three languages. Short written headlines and report links stay intact. The caster recognizes shutdowns, contested camp steals and low-health escapes.
- The host validates the mood and generates all voice directions itself. Simultaneous requests share a take for the same language, voice, mood and text. Previous clients can still send plain commentary.
- Restart the host and reload phones and TVs. Existing model and voice settings are kept.

## 0.5.4 · 2026-12-26

- Enable Fish Audio commentary with an optional host-side key. Choose a shared voice or separate Taiwanese Mandarin, mainland Mandarin and English voices. The spectator control shows **Fish** during Fish playback.
- Fall back to Microsoft Edge voices and then the browser's system voice. No Fish key is required. Text commentary remains available offline.
- Share simultaneous requests across TVs, cache up to 240 clips or 24 MiB in memory, and pause Fish requests after a quota or authentication error. Validate complete MP3 frames before playback and caching.
- Refresh the spectator page after restarting the host. Voice settings stay on the host and are excluded from the LAN kit and Pages build.

## 0.5.3 · 2026-12-26

- **Refresh every phone after updating the host.** This release keeps the 0.5.2 room protocol. A tab left open on the previous build can connect with the old controls.
- Face the target, start the swing or cast, and hear the action on the first render. Preview dashes and Flash immediately. Heal, recall, active items and purchases also respond locally. The host confirms the outcome. Rejected moves settle back and accepted sounds and launch effects play once.
- Follow every stick turn locally. Send starts, stops and sharp turns immediately. Track clock drift in both directions, keep pending facing across older packets and replay only movement after the latest snapshot.
- Let a held attack share a tick with a skill, spell, heal or active item. Shop and target-lock commands leave the cast available. A short stick flick cancels recall even if released within one tick.
- Schedule room updates at their next deadline. Smooth solo camera and unit movement between simulation ticks. Keep teleports, respawns and fog changes immediate.
- Add real-room response and timing probes, two-minute clock-skew and rollback tests, and two-client mobile WebKit coverage.

## 0.5.2 · 2026-12-26

- **Upgrade the host and reload all devices together.** Room protocol v2 delivers 20 updates per second, confirms each player's inputs and replays pending movement. Starts, releases and actions go out immediately. Teammates, enemies, minions and projectiles keep moving through short packet delays.
- Reduce snapshot size with rounded wire values, compact changes and shared visible heroes. Replace per-message compression with uncompressed LAN frames. Keep spectator history at 10 Hz and preserve the ten-second viewing delay.
- Reuse fog buffers for the battlefield and minimap, and avoid repeated HUD layout and targeting work.
- Hear trilingual live commentary on ultimates, skirmishes, equipment spikes, sieges, escapes and the economy. Shorter pauses and one fresh follow-up let the caster fill quiet stretches. Major headlines and victory take priority.
- Follow the camera to the losing crystal. See it crack, explode at 0.45 seconds and scatter bouncing shards with two new sound effects. Both players and viewers get the full 2.4-second sequence before results.
- Add reproducible LAN kit packaging, traffic measurements, Wi-Fi jitter tests and browser captures of both endings.

## 0.5.1 · 2026-12-26

- Let the victory call finish over the report. Preserve the unlocked sound context when switching between live and delayed pictures or following the next round. Never replay queued lines from an earlier match.
- Match commentary identifies both sides when the same hero appears on each team. Repeated Taiwanese callouts use the cached clip immediately while new phrases can retry the preferred voice.
- Fix the Linux user service’s working directory and failed-install recovery. Add checks for ten simultaneous players and a spectator, and for upgrading from a saved room invitation.

## 0.5.0 · 2026-12-26

- Host 1v1 and 5v5 rooms from a MacBook with `npm run lan`. Scan local QR invites, choose a team and lane, carry in saved builds and fill empty seats with AI. The authoritative host handles fog, purchases, movement reconciliation, disconnections and rejoining.
- Connect from Pages over WSS, or run the private Linux service with an independent Tailscale Serve listener.
- Watch live drafts and ten-second-delayed matches with an automatic camera, manual pan and zoom, three vision modes, a live score and economy board and an optional live feed.
- Listen to play-by-play in three languages using neural or system voices. Explore the gold curve, turning points, MVP, SVP and final equipment, then download the report.
- Choose 入門 / Novice for slower and more forgiving bots in both arenas. Keep all 17 heroes and the whole pedestal above the carousel on a portrait iPhone screen, including when launched from the Home Screen.

## 0.4.1 · 2026-12-26

- Keep all 17 portrait buttons, their masks and the gallery control round after rotation and hero changes in WebKit. Use the same explicit sizing for draft and utility controls.
- Keep the quick-buy hit area stationary during its fade-in, including on very short landscape screens.

## 0.4.0 · 2026-12-26

- The shop is back on the left below the minimap. The joystick keeps its existing contact through quick buys and while opening or closing the shop. The minimap adapts to keep the controls apart.
- Use 預購 to prioritize two goals, even with six occupied slots. A gold badge marks components and the finished item. The 推薦 tab numbers all six purchases and marks the next step.
- Edit six items from hero select, 備戰 or the ranked draft. Reorder with the arrows. Set three Arcana slots or choose a preset. Unedited builds follow the arena.
- 排位賽 includes a ban per side, lane calls, a hero and spell selector, cosmetic choices, nine AI players and seven local tiers with star protection.
- Earn wardrobe coins, unlock seven accessories and four dyes, inspect the six-axis report, MVP, SVP and recent games, and back up personal progress to a file or save code.

## 0.3.0 · 2026-12-26

- All 17 family members are playable, each with an animated 3D rig, four ability icons, a passive, three active skills, visual effects and sounds. Filter by position in the new roster picker.
- 奶皮子 is a fragile jungle assassin. Prime her strike from brush, dash through a target, whip an isolated enemy and finish with a vanishing cross-cut. A hero kill with the ultimate refreshes the dash.
- Quick buys, the wallet and target portraits sit above the skill wheel. A second thumb can buy on contact while the first keeps moving. Gold changes preserve both buttons.
- Fractional health, regeneration and shields stay precise. Combat text and scoreboard damage use whole numbers, including on lethal blows.
- Duel recommendations skip economy equipment. Ranged attacks have a short follow-through and the center rune summons a vanguard wave after 6m 30s.

## 0.2.1 · 2026-12-26

- Check a fresh release manifest when returning online. Each release registers its own worker URL to avoid stale intermediary caches.
- [Open the recovery entry point](https://www.stmharry.io/MilkyHonor/play.html) if a 0.1.0 or 0.2.0 install still shows a previous version. Progress is preserved.

## 0.2.0 · 2026-12-26

- 經典峽谷 opens three lanes, nine towers on each side, two jungles, river crossings, grass cover and team-based fog of war. Play any of five positions with AI teammates and opponents.
- Secure red and blue buffs, chase the river sprite, rally around the Tyrant or defeat the Overlord to send vanguards down every lane.
- Follow the early minimap route, inspect lanes on the scoreboard, track buff time and hear kill cues. Shop for 57 components, equipment and special states.
- Added sun shadows, overlapping health-bar adjustments, tighter vision rules and an offline upgrade test that simulates incomplete CDN propagation.

## 0.1.0 · 2026-12-26

- The floating causeway opens for 1v1 AI duels with 奶蛙, 奶鼠, 奶魚, 奶蛋 and 奶貓. The outer tower, crystal, marching minions, fog, brush and center heal rune all run in the shared simulation.
- Drag to aim in a 50° 3D view, cancel casts, lock a portrait and peek via the minimap. Keyboard, mouse and standard gamepad controls are also available.
- Buy components and upgrades anywhere, use six summoner spells, heal or recall. Pick one of three AI difficulties.
- Traditional Chinese, English and Simplified Chinese, an installable offline client, original instrumental tracks and procedural sound effects.
