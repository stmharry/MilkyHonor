export const privacyHTML = `<!doctype html>
<html lang="zh-Hant">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#103d49">
  <title>隱私權政策 · Privacy Policy | 奶蛙榮耀 · Honor of Naiwa</title>
  <link rel="icon" href="/app-192.png">
  <style>
    @font-face {
      font-family: Cloudrise;
      src: url('/fonts/Cloudrise.woff2') format('woff2');
      font-display: swap;
      unicode-range: U+3000-303F, U+3400-9FFF, U+FF00-FFEF;
    }
    :root { color-scheme: dark; background: #061f2a; color: #e1f3f2; font: 100%/1.7 Cloudrise, system-ui, sans-serif }
    body {
      margin: 0;
      background: radial-gradient(ellipse at top, #185a61, transparent 38rem);
      overflow-wrap: anywhere;
    }
    main { max-width: 90rem; margin: auto; padding: clamp(1rem, 4vw, 3rem) }
    header { text-align: center }
    a { display: inline-flex; align-items: center; gap: .75rem; min-height: 44px; color: #fff1cc; text-underline-offset: .25em }
    :focus { outline: none }
    a { -webkit-tap-highlight-color: transparent }
    a:focus-visible { text-decoration: underline; text-decoration-thickness: 2px }
    .brand { font-weight: 700; text-decoration: none }
    .brand:hover { text-decoration: underline }
    img { border-radius: 24%; box-shadow: 0 0 0 1px #ffdc93, 0 4px 14px #00181f99 }
    h1 { margin: .6em 0 .85em; font-size: clamp(1.8rem, 4vw, 2.6rem); line-height: 1.3; color: #ffde98; text-wrap: balance }
    h1 span { display: inline-block }
    nav { display: flex; justify-content: center; flex-wrap: wrap; gap: 0 1.5rem; margin-bottom: 1rem }
    .languages { display: grid; gap: 1.25rem }
    article {
      scroll-margin-top: 1rem;
      padding: clamp(1.1rem, 3vw, 2rem);
      background: linear-gradient(#103d49, #0a2c38);
      border: 1px solid #477076;
      border-top: 2px solid #e5be76;
      border-radius: 1rem;
      box-shadow: 0 1rem 2rem #00151d4d;
    }
    p { margin: 0 }
    p:first-child { font-size: 1.1rem; font-weight: 600; color: #fff5da }
    h2 { margin: 1.2em 0 .3em; padding-top: .8em; border-top: 1px solid #ffffff26; font-size: 1.15rem; color: #ffde98 }
    @media (min-width: 72rem) {
      nav { display: none }
      .languages { grid-template-columns: repeat(3, 1fr) }
    }
  </style>
</head>
<body>
  <main>
    <header>
      <a class="brand" href="/"><img src="/app-192.png" width="52" height="52" alt="">奶蛙榮耀 · Honor of Naiwa</a>
      <h1>隱私權政策 <span lang="en">Privacy Policy</span></h1>
      <nav><a href="#tw">繁體中文</a><a href="#en" lang="en">English</a><a href="#cn" lang="zh-Hans">简体中文</a></nav>
    </header>
    <div class="languages">
      <article id="tw" aria-label="繁體中文">
        <p>你可以用訪客身分遊玩，進度會存在這台裝置上。只有在你同意使用 Google 登入後，遊戲才會啟用雲端同步。</p>
        <h2>帳號與雲端存檔</h2>
        <p>我們在 honor-of-naiwa.stmharry.io 儲存的帳號資料包括遊戲專用的帳號代碼、Google 顯示名稱、頭像網址、遊戲暱稱與遊戲進度。Google 名稱與頭像僅用於辨認帳號和建議暱稱。我們不儲存或公開你的 Google 電子郵件地址，也不出售你的資料。</p>
        <p>伺服器以遊戲帳號代碼記錄好友申請及雙方同意的好友關係。搜尋完整暱稱可送出申請。只有互為好友才能在好友名單查看彼此的上線與對戰狀態、段位及可贈送造型的持有情形，或傳送限時組隊邀請。你可以在「好友」取消申請或移除好友。</p>
        <p>伺服器會保存每日贈送和領取紀錄、未開啟的禮物及近期收送紀錄，包括贈送時的暱稱、品項、時間、領取狀態和選填留言。只有收送雙方可以看到自己的紀錄。移除好友不會收回禮物，也不會清除紀錄。</p>
        <h2>同步與登出</h2>
        <p>登入後，遊戲會合併本機與雲端存檔，並在裝置間同步金幣、段位、造型、備戰配置和近期戰績。遊戲透過 Cookie 或權杖維持登入狀態，最長 30 天。登出後會停止同步，回到訪客模式，並保留本機存檔。</p>
        <h2>其他人能看到什麼？</h2>
        <p>賽季天梯會顯示遊戲暱稱、英雄頭像、星數、勝負與最佳玩家次數。多人戰報與聚會戰績榜會顯示遊戲暱稱與戰績，登入後會附上帳號代碼，讓你在不同裝置上的戰績歸入同一帳號。暱稱由你確認，Google 姓名不會自動公開。你可以在「帳號」更改暱稱，舊戰報也會顯示新暱稱。語音播報可能會將暱稱傳給語音服務。</p>
        <h2>網頁分析</h2>
        <p>我們使用重視隱私的 Cloudflare Web Analytics 衡量網頁效能與可靠性。這項服務不使用 Cookie，也不追蹤個別訪客。</p>
      </article>
      <article id="en" lang="en" aria-label="English">
        <p>You can play as a guest and save progress on this device. Cloud sync starts only when you consent to Google Sign-In.</p>
        <h2>Account and cloud save</h2>
        <p>Your profile on honor-of-naiwa.stmharry.io contains an opaque account ID, your Google display name, your avatar URL, your chosen game nickname and your game progress. Your Google name and avatar help you recognize your account. Your first name may appear as a private suggestion. We never store or share your Google email address. We never sell your data.</p>
        <p>The server stores requests and mutual friendships using game account IDs. Players can send a request using an exact nickname. Only mutual friends can see each other’s live status, rank and ownership of giftable items in Friends or exchange short-lived room and party invitations. You can cancel requests or remove friends in Friends.</p>
        <p>The server keeps daily limits, unopened gifts and recent gift records, including the nickname at the time, item, date, claim status and optional note. Only the sender and recipient can view their respective logs. Removing a friend keeps existing gifts and records intact.</p>
        <h2>Sync and sign-out</h2>
        <p>Signing in merges local and cloud saves and syncs coins, rank, skins, loadouts and recent match history across devices. A session cookie or token keeps you signed in for up to 30 days. Signing out stops sync and returns you to guest mode without deleting local saves.</p>
        <h2>What can others see?</h2>
        <p>The season ladder shows your nickname, hero portrait, stars, wins, losses and MVP count. Multiplayer reports and party standings show nicknames and results. When you sign in, these reports and party standings include your game account ID to link results across devices. You choose your public nickname. Your Google name is never published automatically. Renaming in Account also updates the name shown in past reports. Voice services may receive your nickname for match commentary.</p>
        <h2>Web analytics</h2>
        <p>We use Cloudflare Web Analytics, a privacy-first service that measures page performance and reliability without using cookies or tracking individual visitors.</p>
      </article>
      <article id="cn" lang="zh-Hans" aria-label="简体中文">
        <p>你可以用游客身份游玩，进度会保存在这台设备上。只有在你同意使用 Google 登录后，游戏才会启用云端同步。</p>
        <h2>账号与云端存档</h2>
        <p>我们在 honor-of-naiwa.stmharry.io 保存的账号资料包括游戏专用的账号代码、Google 显示名称、头像网址、游戏昵称与游戏进度。Google 名称与头像仅用于识别账号和建议昵称。我们不保存或公开你的 Google 电子邮箱地址，也不出售你的资料。</p>
        <p>服务器以游戏账号代码记录好友申请及双方同意的好友关系。搜索完整昵称可发送申请。只有互为好友才能在好友列表查看彼此的在线与对战状态、段位及可赠送造型的拥有情况，或发送限时组队邀请。你可以在“好友”取消申请或移除好友。</p>
        <p>服务器会保存每日赠送和领取记录、未开启的礼物及近期收送记录，包括赠送时的昵称、物品、时间、领取状态和选填留言。只有收送双方可以看到自己的记录。移除好友不会收回礼物，也不会清除记录。</p>
        <h2>同步与退出登录</h2>
        <p>登录后，游戏会合并本机与云端存档，并在设备间同步金币、段位、造型、备战配置和近期战绩。游戏通过 Cookie 或令牌维持登录状态，最长 30 天。退出登录后会停止同步，回到游客模式，并保留本机存档。</p>
        <h2>其他人能看到什么？</h2>
        <p>赛季天梯会显示游戏昵称、英雄头像、星数、胜负与最佳玩家次数。多人战报与聚会战绩榜会显示游戏昵称与战绩，登录后会附上账号代码，让你在不同设备上的战绩归入同一账号。昵称由你确认，Google 姓名不会自动公开。你可以在“账号”更改昵称，旧战报也会显示新昵称。语音播报可能会将昵称传给语音服务。</p>
        <h2>网页分析</h2>
        <p>我们使用注重隐私的 Cloudflare Web Analytics 衡量网页性能与可靠性。这项服务不使用 Cookie，也不跟踪单个访客。</p>
      </article>
    </div>
  </main>
</body>
</html>`
