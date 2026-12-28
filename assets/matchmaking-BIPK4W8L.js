import{n as e,t}from"./account-prK2--O6.js";import{Lobby as n,n as r}from"./lobby-BDShVXkD.js";import{L as i,R as a,W as o,g as s,h as c,it as l,m as u,rt as d,z as f}from"./index-7tSlE925.js";import{A as p,j as m,t as h}from"./heroes-Bc7a9iDh.js";import{l as g,s as _}from"./address-BT1g0TQT.js";import{i as v,r as y,t as b}from"./markup-DilL3Sye.js";import{a as x}from"./catalog-mLvb53CU.js";import{c as S,o as C,s as w}from"./profile-W1UaFLff.js";import{t as T}from"./bridge-art-Buit2KpR.js";import{t as E}from"./rank-crest-BULW_jdy.js";function D(e){let t=document.getElementById(`menu`),n=document.getElementById(`panels`),r=new MutationObserver(i);function i(){r.disconnect();let i=n?.querySelector(`dialog.mh-meta[open]`),a=i?.querySelector(`.surface > header`),o=document.body.dataset.page===`home`&&t?.querySelector(`.home-head`),s=document.body.dataset.page===`battlefields`&&t?.querySelector(`.hub-head`);e.parentElement!==(a||o||s||document.body)&&(a?a.querySelector(`h2`).after(e):o?o.querySelector(`.utility`).before(e):s?s.querySelector(`h1`).after(e):document.body.append(e)),r.observe(document.body,{attributes:!0,attributeFilter:[`data-page`]});for(let e of[t,n,i])e&&r.observe(e,{childList:!0})}return i(),()=>{r.disconnect(),e.remove()}}function O(e){let t=(t,n,r=t)=>l(e.lang,t,n,r),n=e=>e===`ranked`?t(`排位`,`Ranked`):t(`大亂鬥`,`ARAM`,`大乱斗`),r=t(`取消配對`,`Cancel matchmaking`,`取消匹配`),i=document.createElement(`div`);i.setAttribute(`data-queue-pill`,``),i.setAttribute(`role`,`group`),i.innerHTML=`<strong></strong><time role="timer"></time>
    <span>${x(`room`,18)}<b></b></span>
    <button type="button" data-queue-cancel title="${r}" aria-label="${r}">${x(`close`,17)}</button>`,i.querySelector(`span`).title=t(`排隊人數`,`Players in queue`,`排队人数`);let a=i.querySelector(`time`),o=i.querySelector(`button`);o.onclick=()=>{o.disabled||s||f||(o.disabled=!0,e.cancel())};let s=!1,c,u=0,d,f;function p(){let e=Math.max(0,performance.now()-u);v(a,b(e/1e3)),d=setTimeout(p,1e3-e%1e3)}return{update(r){if(s)return;if(clearTimeout(d),r.type===`queue:found`){c?.(),c=void 0,f?.id===r.matchId?f.update(r):(f?.dispose(),f=k(e,r,n(r.mode)),e.chime());return}f?.dispose(),f=void 0;let a=r.priority?t(`優先配對`,`Priority queue`,`优先匹配`):t(`配對中`,`Finding match`,`匹配中`);i.title=a,i.setAttribute(`aria-label`,a),i.toggleAttribute(`data-priority`,!!r.priority),v(i.querySelector(`strong`),n(r.mode)),v(i.querySelector(`b`),r.count),u=performance.now()-r.elapsedMs,p(),c??=D(i)},dispose(){s||(s=!0,clearTimeout(d),c?.(),f?.dispose())}}}function k(e,t,n){let r=(t,n,r=t)=>l(e.lang,t,n,r),i=document.createElement(`dialog`);i.className=`queue-ready`,i.setAttribute(`aria-labelledby`,`queue-title`),i.setAttribute(`aria-describedby`,`queue-count`),i.innerHTML=`<div class="queue-check">
    <div class="queue-ring" role="timer">
      <svg viewBox="0 0 120 120" aria-hidden="true" fill="none">
        <circle cx="60" cy="60" r="57" stroke="var(--ui-rim)" stroke-dasharray="1 5" pathLength="360"/>
        <circle cx="60" cy="60" r="49" stroke="#041f2c" stroke-width="8"/>
        <circle class="queue-arc" cx="60" cy="60" r="49" pathLength="12000" stroke-dasharray="12000"
          transform="rotate(-90 60 60)" stroke="currentColor" stroke-linecap="round" stroke-width="5"/>
        <circle cx="60" cy="60" r="41" stroke="var(--ui-rule)"/>
        <path d="M60 0l4 4-4 4-4-4zM60 112l4 4-4 4-4-4z" fill="var(--ui-gold)"/>
      </svg>
      <b></b><small>${r(`秒`,`SEC`)}</small>
    </div>
    <div class="queue-copy">
      <strong>${x(t.mode===`ranked`?`ranked`:`duel`,22)}${n} · 5v5</strong>
      <h2 id="queue-title">${r(`配對成功`,`Match found`,`匹配成功`)}</h2>
      <div class="queue-seats" aria-hidden="true">${`<i></i>`.repeat(t.total)}</div>
      <p id="queue-count" role="status">${r(`已接受`,`Accepted`)} <b></b></p>
    </div>
    <footer>
      <button type="button" class="ui-action" data-queue-decline data-back>${x(`close`,17)}${r(`拒絕`,`Decline`,`拒绝`)}</button>
      <button type="button" class="ui-action" data-queue-accept data-confirm autofocus>${x(`check`,20)}<span>${r(`接受`,`Accept`)}</span></button>
    </footer>
  </div>`;let a=i.querySelector(`[data-queue-accept]`),o=i.querySelector(`[data-queue-decline]`),s=i.querySelector(`.queue-arc`),c=i.querySelector(`.queue-ring b`),u=i.querySelector(`#queue-count b`),d=i.querySelectorAll(`.queue-seats i`),f=1/0,p,m;function h(){let e=Math.max(0,f-performance.now());v(c,Math.ceil(e/1e3)),s.style.strokeDashoffset=String(12e3-e),i.toggleAttribute(`data-urgent`,e<=3e3),e?p=setTimeout(h,Math.min(100,e)):i.setAttribute(`data-locked`,``)}function g(e){m=e,i.setAttribute(`data-locked`,``),e&&v(a.querySelector(`span`),r(`等待隊友`,`Waiting…`,`等待队友`))}function _(n){!i.open||m!==void 0||performance.now()>=f||(g(n),e.ready(t.matchId,n))}a.onclick=()=>_(!0),o.onclick=()=>_(!1),i.oncancel=e=>{e.preventDefault(),_(!1)},i.onkeydown=e=>{e.repeat&&[`Enter`,` `,`Escape`].includes(e.key)&&e.preventDefault()};function y(e){v(u,`${e.accepted} / ${e.total}`),d.forEach((t,n)=>t.toggleAttribute(`data-ready`,n<e.accepted)),e.ready&&g(!0),f=Math.min(f,performance.now()+e.remainingMs),clearTimeout(p),h()}return y(t),document.body.append(i),i.showModal(),{id:t.matchId,update:y,dispose(){clearTimeout(p),i.close(),i.remove()}}}var A=new Intl.NumberFormat(`en-US`,{style:`percent`,maximumFractionDigits:1});function j({season:e,top:t,me:n},{lang:r,portrait:i}){let a=(e,t,n=e)=>l(r,e,t,n),o=a(`第 ${e} 賽季 · 前 50 名`,`Season ${e} · Top 50`,`第 ${e} 赛季 · 前 50 名`),s=n?`#`+n.position:a(`尚未上榜`,`Unranked`),c=`<div class="ladder-summary">
    <strong>${x(`ranked`,20)} ${y(o)}</strong>
    <span>${a(`我的名次`,`Your rank`)} <b>${y(s)}</b></span>
  </div>`;if(!t.length)return c+`<p class="ladder-state" role="status">
    ${a(`本賽季還沒有人上榜`,`No ranked games yet this season`,`本赛季还没有人上榜`)}</p>`;function u({position:e,name:t,avatar:o,stars:s,wins:c,losses:l,mvps:u}){let f=[e,s,c,l,u];if(!p.includes(o)||!f.every(e=>Number.isSafeInteger(e)&&e>=0))throw Error(`Invalid ladder row`);let m=y(d(r,h[o].name)),g=_(t),v=g&&!/[@＠]/u.test(g)?y(g):m,b=e===n?.position,x=c+l?A.format(c/(c+l)):`—`;return`<tr${b?` aria-current="true"`:``}>
      <td><span class="ladder-place" data-place="${e}">${e}</span></td>
      <th scope="row"><div class="ladder-player">
        <img src="${y(i(o))}" alt="${m}" draggable="false">
        <bdi title="${v}">${v}</bdi>${b?`<small>${a(`我`,`You`)}</small>`:``}
      </div></th>
      <td>${d(r,w[S(s)])} <b>${C(s)}★</b></td>
      <td>${x}</td><td>${u}</td>
    </tr>`}let f=t.slice(0,50),m=n&&!f.some(e=>e.position===n.position);return c+`<div class="ladder-scroll" tabindex="0" role="region" aria-label="${y(o)}">
    <table aria-label="${y(o)}">
      <thead><tr>
        <th scope="col">${a(`名次`,`Rank`)}</th><th scope="col">${a(`玩家`,`Player`)}</th>
        <th scope="col">${a(`段位`,`Tier`)}</th><th scope="col">${a(`勝率`,`Win rate`,`胜率`)}</th>
        <th scope="col">MVP</th>
      </tr></thead>
      <tbody>${f.map(u).join(``)}</tbody>
      ${m?`<tfoot>${u(n)}</tfoot>`:``}
    </table>
  </div>`}function M(e,t){let{lang:n}=t,r=e.ownerDocument.createElement(`div`);r.className=`season-ladder`,e.replaceChildren(r);let i=!1;async function a(){r.innerHTML=`<p class="ladder-state" role="status">${l(n,`載入天梯榜中…`,`Loading leaderboard…`,`载入天梯榜中…`)}</p>`;try{let e=await t.load();i||(r.innerHTML=j(e,t))}catch{if(i)return;r.innerHTML=`<div class="ladder-state">
        <p role="alert">${l(n,`無法載入天梯榜`,`Couldn’t load the leaderboard`,`无法载入天梯榜`)}</p>
        <button type="button" class="ui-action">${l(n,`重試`,`Retry`,`重试`)}</button>
      </div>`,r.querySelector(`button`).onclick=a}}return a(),()=>{i=!0,r.remove()}}function N(e,t){if(t&&(!Number.isSafeInteger(t.stars)||t.stars<0||!Number.isInteger(t.protection)||t.protection<0||t.protection>100))throw Error(`Invalid rank`);let n=t?S(t.stars):0,r=E(n).replaceAll(`id="rank-`,`id="rq-`).replaceAll(`#rank-`,`#rq-`);if(!t)return r;let i=C(t.stars),a=l(e,`保星值`,`Protection`,`保星值`),o=n===w.length-1?x(`star`)+` `+i:Array.from({length:5},(e,t)=>`<i class="${t<i?`lit`:``}">${x(`star`)}</i>`).join(``);return`${r}<h2>${d(e,w[n])}</h2>
    <strong class="rq-stars" aria-label="${i} ${l(e,`星`,`stars`)}">${o}</strong>
    <div class="rq-shield">${x(`shield`,17)} ${a} ${t.protection}/100</div>
    <div class="rq-meter" role="meter" aria-label="${a}" aria-valuemin="0" aria-valuemax="100"
      aria-valuenow="${t.protection}"><i style="width:${t.protection}%"></i></div>`}function P(e){return x(e===`fill`?`gallery`:e,22)}function F(e,t){let n=[...m.map(t=>({value:t,label:d(e,u[t]),mark:P(t)})),{value:`fill`,label:l(e,`補位`,`Fill`,`补位`),mark:P(`fill`)}],r=(e,r)=>`<div>
    <small>${r}</small><i>${P(t[e])}</i>
    ${i(r,`name="${e}"`,n,t[e])}</div>`;return`<div class="rq-lanes">
    ${r(`primary`,l(e,`首選分路`,`Primary lane`,`首选分路`))}
    ${r(`secondary`,l(e,`次選分路`,`Secondary lane`,`次选分路`))}
  </div>`}function I(e){let{mode:t,lang:n,signedIn:r,authEnabled:i}=e,o=t===`ranked`,s=o&&!r,u=(e,t,r=e)=>l(n,e,t,r),p=o?u(`線上排位`,`Online Ranked`,`在线排位`):d(n,c.aram),m=u(`賽季天梯榜`,`Leaderboard`,`赛季天梯榜`),h=u(`僅等待真人`,`Humans only`,`仅等待真人`),_=u(`組隊碼`,`Party code`,`组队码`),v=u(`開始配對`,`Find Match`,`开始匹配`),b=u(`複製`,`Copy`,`复制`),S=u(`單機排位練習`,`Solo practice`,`单机排位练习`),C={primary:o?e.lane:`fill`,secondary:`fill`,allowBots:!0},w,E=!1,D=!1,O,k,A=document.createElement(`dialog`);A.className=`rq-hub`,A.setAttribute(`aria-label`,p),A.innerHTML=`<header class="rq-top">
    ${o?`<nav role="tablist" aria-label="${p}">
      <button id="rq-main" role="tab" aria-selected="true" aria-controls="rq-play">${x(`ranked`)}${p}</button>
      <button id="rq-board" role="tab" aria-selected="false" aria-controls="rq-ladder" tabindex="-1" data-queue-leaderboard>${x(`score`)}${m}</button>
    </nav>`:`<h2>${x(`room`)}${p} · ${u(`好友組隊`,`Party`,`好友组队`)}</h2>`}
    <span class="rq-count" role="status">…</span>
    <button class="ui-action" data-queue-retry hidden>${u(`重試`,`Retry`,`重试`)}</button>
    <button class="ui-close" data-dismiss aria-label="${u(`返回`,`Back`)}">${x(`close`,20)}</button>
  </header>
  <div id="rq-play" ${o?`role="tabpanel" aria-labelledby="rq-main"`:``}>
    <aside class="rq-banner">
      <img src="./art/${o?`classic`:`aram`}.webp" alt="">
      <b>${o?u(`第 1 賽季`,`Season 1`,`第 1 赛季`):`5v5`}</b>
      <div class="rq-medal">${o?N(n):T()+`<h2>`+p+`</h2>`}</div>
    </aside>
    <section class="rq-panel scroll">
      <div class="rq-gate" hidden>
        <h2></h2><p></p>
        <button class="ui-action" data-queue-login hidden><img src="./google-g.svg" alt="" width="21" height="21">${u(`使用 Google 帳戶登入`,`Sign in with Google`,`使用 Google 账号登录`)}</button>
      </div>
      <fieldset class="rq-setup">
        ${o?F(n,C):`<h2>${u(`邀請好友`,`Invite friends`,`邀请好友`)}</h2>`}
        <div class="rq-ai"><div><strong>${h}</strong><small></small></div>
          ${f(h,`data-queue-humans`,!1)}
        </div>
        <div class="rq-invite">
          <button class="ui-action" data-queue-create>${x(`room`,22)}${u(`建立隊伍`,`Create party`,`创建队伍`)}</button>
          <input type="text" inputmode="numeric" enterkeyhint="go" maxlength="4" autocomplete="off" data-queue-code aria-label="${_}" placeholder="${_}">
          <button class="ui-action" data-queue-join disabled>${u(`加入`,`Join`)}</button>
        </div>
      </fieldset>
      <div class="rq-party" hidden>
        <div class="rq-share">${_}<strong></strong><button class="ui-action" data-queue-copy>${b}</button></div>
        <div class="rq-roster" aria-live="polite"></div>
      </div>
      <p class="rq-error" role="alert" hidden></p>
      <footer>
        <button class="ui-action" data-queue-practice ${o?``:`hidden`}>${S}</button>
        <button class="ui-action" data-queue-leave hidden>${u(`離開隊伍`,`Leave party`,`离开队伍`)}</button>
        <button class="launch" data-queue-find><span>${v}</span></button>
      </footer>
    </section>
  </div>
  <div id="rq-ladder" ${o?`role="tabpanel" aria-labelledby="rq-board"`:``} hidden></div>`;let j=e=>A.querySelector(e),I=e=>j(`[data-queue-${e}]`),L=j(`.rq-setup`),R=j(`[data-queue-code]`),z=j(`.rq-error`),B=j(`.rq-gate`),V=I(`find`),H=j(`.rq-count`),U=I(`copy`),W=I(`retry`);function G(e){z.textContent=e,z.hidden=!e,e&&!j(`#rq-play`).hidden&&z.scrollIntoView({block:`nearest`})}function K(){let e=E&&!w;L.hidden=s||e||!!w,L.disabled=D||L.hidden,B.hidden=!s&&!e,B.hidden||(j(`.rq-gate h2`).textContent=e?u(`排位賽進行中`,`Match in progress`,`排位赛进行中`):u(`經典峽谷 · 5v5`,`Ranked 5v5`,`经典峡谷 · 5v5`),j(`.rq-gate p`).textContent=e?u(`隊友在等你。`,`Your team is waiting.`,`队友在等你。`):i?u(`登入後即可組隊參戰，累積賽季星數。`,`Sign in to play with friends and earn season stars.`,`登录后即可组队参战，累积赛季星数。`):u(`此伺服器未開放登入，可先單機練習。`,`Sign-in is unavailable on this server. Solo practice is open.`,`此服务器未开放登录，可先单机练习。`)),I(`login`).hidden=!s||!i,I(`practice`).hidden=!o||!!w,I(`practice`).disabled=D,I(`leave`).hidden=!w,I(`leave`).disabled=D,j(`.rq-party`).hidden=!w,V.hidden=s,V.disabled=D||w?.leader===!1,V.toggleAttribute(`data-queue-resume`,e),V.toggleAttribute(`data-queue-start`,!!w?.leader),j(`[data-queue-find] span`).textContent=D?u(`連線中…`,`Connecting…`,`连接中…`):e?u(`重連排位賽`,`Reconnect`,`重连排位赛`):w&&!w.leader?u(`等待隊長`,`Waiting for leader`,`等待队长`):v}function q(){j(`.rq-ai small`).textContent=C.allowBots?u(`單人等候 15 秒後由 AI 補滿。`,`When solo, AI fills open slots after 15s.`,`单人等候 15 秒后由 AI 补满。`):u(`至少兩位真人，其餘由 AI 補滿。`,`Wait for 2+ players. AI fills open slots.`,`至少两位真人，其余由 AI 补满。`)}if(I(`humans`).onchange=()=>{C.allowBots=I(`humans`).getAttribute(`aria-checked`)!==`true`,q()},q(),o){let e=e=>j(`[name="${e}"]`);for(let t of[`primary`,`secondary`])e(t).onchange=()=>{let n=t===`primary`?`secondary`:`primary`,r=e(t).value;r!==`fill`&&r===C[n]&&(C[n]=C[t],a(e(n),C[n])),C[t]=r;for(let r of[t,n])e(r).previousElementSibling.innerHTML=P(C[r])}}async function J(){clearTimeout(k),W.hidden=!0;try{if(document.hidden)return;let i=await e.status();if(!A.open)return;H.textContent=i.queues[t]+u(` 人配對中`,` queued`,` 人匹配中`),o&&r&&(E=!!(i.activeMatchCode||i.ranked?.activeMatchCode),j(`.rq-medal`).innerHTML=N(n,i.ranked),K())}catch{if(!A.open)return;H.textContent=u(`無法更新`,`Unavailable`,`无法更新`),W.hidden=!1}finally{A.open&&(k=setTimeout(J,15e3))}}W.onclick=J;let Y=j(`#rq-play`),X=j(`#rq-ladder`);function Z(t){if(t!==Y.hidden){Y.hidden=t,X.hidden=!t;for(let e of[`rq-main`,`rq-board`]){let n=e===`rq-board`===t,r=j(`#`+e);r.setAttribute(`aria-selected`,String(n)),r.tabIndex=n?0:-1,n&&r.focus()}t?O=M(X,{lang:n,portrait:e.portrait,load:e.leaderboard}):(O?.(),O=void 0,X.replaceChildren())}}o&&(j(`#rq-main`).onclick=()=>Z(!1),I(`leaderboard`).onclick=()=>Z(!0),j(`nav`).onkeydown=e=>{[`ArrowLeft`,`ArrowRight`,`Home`,`End`].includes(e.key)&&(e.preventDefault(),e.stopPropagation(),Z(e.key===`Home`?!1:e.key===`End`||!Y.hidden))}),R.oninput=()=>{I(`join`).disabled=!g(R.value)},R.onkeydown=e=>{e.key!==`Enter`||e.isComposing||(e.preventDefault(),I(`join`).click())};let Q=t=>{L.disabled||(G(``),e.party({...C},t))};return I(`create`).onclick=()=>Q(),I(`join`).onclick=()=>{g(R.value)&&Q(R.value)},U.hidden=!globalThis.navigator?.clipboard?.writeText,U.onclick=async()=>{if(w)try{await navigator.clipboard.writeText(w.code),U.textContent=u(`已複製`,`Copied`,`已复制`)}catch{U.hidden=!0}},I(`leave`).onclick=()=>{w=void 0,G(``),K(),I(`create`).focus(),e.cancel()},I(`practice`).onclick=()=>e.practice(),I(`login`).onclick=()=>e.signIn(),V.onclick=()=>{D||s||w?.leader===!1||(G(``),w?e.start():E?e.resume():e.find({...C}))},j(`[data-dismiss]`).onclick=()=>e.close(),A.oncancel=t=>{t.preventDefault(),e.close()},K(),document.body.append(A),A.showModal(),(s?I(i?`login`:`practice`):o?V:I(`create`)).focus(),J(),{party(e){if(!A.open||s||e.mode!==t)return;let n=w?.code!==e.code;n&&(U.textContent=b),w=e,D=!1,G(``),j(`.rq-share strong`).textContent=e.code,j(`.rq-roster`).innerHTML=Array.from({length:5},(t,n)=>{let r=e.members[n];return r===void 0?`<div class="rq-vacant" aria-hidden="true">+</div>`:`<div>${x(n?`check`:`ranked`,18)}<bdi>${y(r)}</bdi></div>`}).join(``),K(),n&&!Y.hidden&&e.leader&&V.focus({preventScroll:!0})},busy(e){D=e,K()},error(e){D=!1,K(),G(e)},dispose(){clearTimeout(k),O?.(),A.close(),A.remove()}}}var L={login:[`請先登入 Google`,`Sign in with Google first`,`请先登录 Google`],cooldown:[`請稍候再配對`,`Wait before queuing again`,`请稍候再匹配`],active:[`請先重連進行中的排位賽`,`Rejoin your ranked game first`,`请先重连进行中的排位赛`],party:[`找不到這個隊伍，請確認代碼與模式`,`Check the party code and mode`,`找不到这个队伍，请确认代码与模式`],full:[`隊伍已滿`,`Party full`,`队伍已满`],busy:[`你已在配對或房間中`,`Already in a queue or room`,`你已在匹配或房间中`],declined:[`已拒絕這場對戰`,`Match declined`,`已拒绝这场对战`],expired:[`這場對戰已過期`,`Match offer expired`,`这场对战已过期`],offline:[`無法連線配對，請稍後再試`,`Unable to connect. Try again.`,`无法连线匹配，请稍后再试`]};function R(){let e=`honor-of-milky.queue-tab`;try{let t=sessionStorage.getItem(e);if(t&&/^[0-9a-f]{32}$/.test(t))return t}catch{}let t=Array.from(crypto.getRandomValues(new Uint8Array(16)),e=>e.toString(16).padStart(2,`0`)).join(``);try{sessionStorage.setItem(e,t)}catch{}return t}var z=class{hooks;client;hub;pill;unwatch;url;anonymous;constructor(t){this.hooks=t;let n=e(new URL(location.href));this.url=n?n.replace(/^http/,`ws`)+`/ws`:``}open(e,n=!1,r=!1){if(this.client||this.hub)return this.hooks.toast(d(o.lang,L.busy));let{lang:i}=o,a=this.hooks.lane(),c=t=>({...t,mode:e,pick:this.hooks.pick(e,t.primary===`fill`?a:t.primary)});if(r)return this.connect({type:`queue:resume`});e===`aram`&&!n?this.connect({type:`queue:join`,...c({primary:`fill`,secondary:`fill`,allowBots:!0})}):this.hub=I({mode:e,lang:i,lane:a,portrait:s,signedIn:!!t.state.user,authEnabled:t.state.enabled,status:()=>t.rankedStatus(),leaderboard:()=>t.leaderboard(),signIn:()=>{this.stop(),t.signIn()},practice:()=>{this.stop(),this.hooks.practice()},resume:()=>this.connect({type:`queue:resume`}),find:e=>this.connect({type:`queue:join`,...c(e)}),party:(e,t)=>this.connect({type:`queue:party`,code:t,...c(e)}),start:()=>{document.body.toggleAttribute(`data-queuing`,!0),this.hub?.busy(!0),this.client?.queue({type:`queue:start`})},cancel:()=>this.disconnect(),close:()=>this.stop()})}connect(e){if(this.client)return;if(!this.url)return this.problem(`offline`);if(`pick`in e){e.mode===`aram`&&!t.state.user&&(e.guestKey=this.anonymous??=R());let n=e.pick;n.name=_(n.name)||d(o.lang,h[n.hero].name)}e.type!==`queue:party`&&document.body.toggleAttribute(`data-queuing`,!0),this.hub?.busy(!0);let i=t.state.user?.id,a=new r({waitForScene:!0,status:t=>{a===this.client&&(t===`open`?a.queue(e):t===`closed`&&this.problem(`offline`))},error:()=>{a===this.client&&this.problem(`offline`)},queue:e=>{a===this.client&&this.receive(e)},room:(t,r)=>{if(a!==this.client)return;let i=t.members.find(e=>e.key===r),o=e.type===`queue:resume`?`ranked`:e.mode;if(!i||!t.matchId||t.queue!==o)return this.problem(`offline`);this.client=void 0,this.stop(),this.hooks.enter(n,{client:a,url:this.url,name:i.name,mode:t.mode,code:t.code,matched:{room:t,key:r}})},play:()=>this.problem(`offline`)},this.hooks.check);this.client=a,this.unwatch=t.subscribe(e=>{(e.user?.id!==i||e.phase===`signing-in`)&&this.stop()}),a.connect(this.url)}receive(e){switch(e.type){case`queue:party`:this.hub?.party(e);break;case`queue:cancelled`:this.disconnect();break;case`queue:error`:return this.problem(e.reason,e.retryMs);case`queue:found`:case`queue:status`:document.body.toggleAttribute(`data-queuing`,!0),this.hub?.dispose(),this.hub=void 0,this.pill??=O({lang:o.lang,cancel:()=>this.stop(),chime:this.hooks.chime,ready:(e,t)=>this.client?.queue({type:`queue:ready`,matchId:e,accept:t})}),this.pill.update(e)}}problem(e,t){this.disconnect();let n=t?Math.ceil(t/1e3):0,r=d(o.lang,L[e])+(n?` · `+n+l(o.lang,` 秒`,`s`):``);this.hub?this.hub.error(r):this.hooks.toast(r),(e===`active`||e===`expired`)&&this.hooks.refresh()}disconnect(){document.body.removeAttribute(`data-queuing`),this.unwatch?.(),this.unwatch=void 0,this.pill?.dispose(),this.pill=void 0;let e=this.client;this.client=void 0,e?.dispose(),this.hub?.busy(!1)}stop(){this.disconnect(),this.hub?.dispose(),this.hub=void 0}};export{z as Matchmaking};