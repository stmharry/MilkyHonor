import{G as e,L as t,R as n,U as r,W as i,_ as a,at as o,g as s,h as c,it as l,m as u,nt as d,p as f,q as p,tt as m,v as h,y as g,z as _}from"./index-BiGooAwt.js";import{a as v,i as y,o as b,t as ee}from"./profile-C08LcClI.js";import{i as x,l as S,n as C,r as te,s as w,t as T,u as ne}from"./cosmetics-CSBQUPTf.js";import{B as E,J as re,K as ie,T as D,W as O,a as ae,d as oe,l as se,m as ce,nt as k,pt as A,q as le,tt as ue,z as j}from"./engine-C0sK_8Ay.js";import{i as M,n as N}from"./graphics-DK3NIV9R.js";import{F as de,I as et,L as tt,M as P,P as nt,j as rt,t as F}from"./heroes-Bc7a9iDh.js";import{n as it,r as I,t as L}from"./looks-BqyeJrEf.js";import{i as at,r as R,t as ot}from"./dialog-TubZoFrB.js";import{a as z,i as st}from"./catalog-mLvb53CU.js";import{n as ct,t as lt}from"./solo-ai-DglFzI0G.js";import{n as ut}from"./discovery-DHnXvVCd.js";import"./items-MncZ2s3u.js";import{r as dt}from"./roster-DyrIz-GN.js";import{t as B}from"./settings-CxkFzDWc.js";import{a as en,i as tn,n as nn,r as rn,u as an}from"./surface-vgkNmaov.js";function V(e){return M(e.skin??`classic`)+de.map(t=>N(e[t]??`none`)).join(``)}function on(e,t,n){let r=n.save.owned,i=L(n.loadout(e)),a=l(t,F[e].name)+` · `+o(t,`造型`,`Look`),s=C.map(e=>`<button class="ui-action" data-look-slot="${e}">${l(t,ne[e])}</button>`).join(``),c=R(a,`
    <nav class="tabs">${s}</nav>
    <div class="quick-pieces"></div>
    <footer>
      <div class="quick-current" role="status"></div>
      <button class="bronze" data-look-apply>${o(t,`穿上`,`Equip`)}</button>
    </footer>`,`quick-look`);c.dataset.quickLook=``;let u=c.querySelector(`.quick-pieces`),d=c.querySelector(`.quick-current`),f=c.querySelectorAll(`[data-look-slot]`),p=c.querySelector(`[data-look-apply]`);p.onclick=()=>{c.open&&x(n.save.owned,i)&&(I(i,n.loadout(e))||n.equip(e,i))&&c.close()};function m(e){for(let t of f)t.setAttribute(`aria-pressed`,String(e===t.dataset.lookSlot));u.replaceChildren(),u.scrollTop=0,u.classList.toggle(`quick-sets`,e===`presets`);let n=[];function a(){for(let{button:e,selected:t}of n)e.setAttribute(`aria-pressed`,String(t()));d.innerHTML=V(i),d.title=it(i).map(e=>l(t,T[e])).join(` · `),d.setAttribute(`aria-label`,d.title)}function s(e,t,r,o,s=``){let c=document.createElement(`button`);c.className=`ui-action`,c.dataset.lookItem=e,c.dataset.rarity=s,c.innerHTML=`<span aria-hidden="true">${r}</span><b>${t}</b>`,c.onclick=()=>{i=o(),a()},n.push({button:c,selected:()=>I(o(),i)}),u.append(c)}if(e===`presets`){for(let e of te)x(r,e.look)&&s(e.id,l(t,e.name),V(e.look),()=>L(e.look));if(!n.length){let e=document.createElement(`p`);e.textContent=o(t,`在造型舖集齊一套後，就能在這裡換穿。`,`Unlock a complete set in Looks to equip it here.`,`在造型铺集齐一套后，就能在这里换穿。`),u.append(e)}}else if(e===`skin`)for(let n of nt)r.includes(n)&&s(n,l(t,T[n]),M(n),()=>S(i,e,n),w[n]);else{s(`none`,l(t,T.none),N(`none`),()=>S(i,e,`none`));for(let n of et[e])r.includes(n)&&s(n,l(t,T[n]),N(n),()=>S(i,e,n),w[n])}a();let c=u.querySelector(`[aria-pressed=true]`);c&&c.scrollIntoView({block:`nearest`})}for(let[e,t]of f.entries())t.onclick=()=>m(C[e]),t.onkeydown=t=>{if(t.key!==`ArrowLeft`&&t.key!==`ArrowRight`)return;t.preventDefault();let n=t.key===`ArrowRight`?1:-1,r=f[(e+n+f.length)%f.length];r.focus(),r.click()};return m(`skin`),c}var sn=class{host;portrait;preview;load;stageControls;profile=new ee;panel;drawer;showingResult=!1;language=`tw`;constructor(e,t,n,r,i){this.host=e,this.portrait=t,this.preview=n,this.load=r,this.stageControls=i}get lang(){return this.language}set lang(e){this.language=e,this.panel?.render()}get coins(){return this.profile.save.coins}get protection(){return this.profile.save.protection}rank(){let{stars:e}=this.profile.save;return l(this.lang,v[b(e)])+` `+y(e)+`★`}loadout(e,t=`classic`,n){return this.profile.loadout(e,t,n)}get owned(){return this.profile.save.owned.slice()}get tier(){return b(this.profile.save.stars)}quickLook(e,t){if(this.drawer||this.panel)return;let n=on(e,this.lang,this.profile);this.drawer=n,n.addEventListener(`close`,()=>{this.drawer===n&&(this.drawer=void 0,t())},{once:!0})}closeLook(){this.drawer?.close(),this.drawer=void 0}show(e,t,n,r,i,a=`classic`,o){this.dispose();let s=e=>()=>{this.dispose(),e()};this.showingResult=e===`result`,this.load(c=>{this.panel=new c(this.host,this.profile,()=>this.lang,this.portrait,this.preview,e,t,s(n),r,i&&s(i),a,o?{hero:t,lane:o}:void 0,this.stageControls),this.panel.mount()})}open(e,t,n,r=`classic`,i){this.show(e,t,n,void 0,void 0,r,i)}result(e,t,n,r,i,a){if(this.showingResult)return;let o=this.profile.finish(e,t,n);o?this.show(`result`,o.me.hero,r,{...o,gold:a},i):r()}dispose(){this.closeLook(),this.panel?.dispose(),this.panel=void 0,this.showingResult=!1}},cn=[[`#ffedab`,`#ec8e4a`,`#80372a`],[`#f5ffff`,`#aed7ee`,`#465c98`],[`#fffaca`,`#ffc638`,`#ac571c`],[`#eafff4`,`#6fefc4`,`#08758c`],[`#ebfcff`,`#65ceff`,`#3740b7`],[`#ffe3ff`,`#ce75ff`,`#5c35ad`],[`#fffaba`,`#fb6542`,`#ab1238`]],H=(t,n,r=t)=>o(e.lang,t,n,r),U=`<svg viewBox="0 0 32 32" aria-hidden="true">
  <g transform="rotate(-15 16 16)">
    <rect x="4" y="5" width="24" height="25" rx="5" fill="#bc863e"/>
    <rect x="4" y="3" width="24" height="24" rx="5" fill="currentColor"/>
    <g fill="#19394a">
      <circle cx="10" cy="9" r="2"/><circle cx="22" cy="9" r="2"/>
      <circle cx="16" cy="15" r="2.4"/>
      <circle cx="10" cy="21" r="2"/><circle cx="22" cy="21" r="2"/>
    </g>
  </g></svg>`;function ln(e){let t=H(`保星積分`,`Star protection`,`保星积分`)+` `+e.protection+`/100`;return`<section class="playbook" aria-label="${H(`對戰`,`Play`,`对战`)}">
    <button class="entry entry-battle" data-act="battlefields">
      <span class="entry-scene"></span>
      <span class="battle-seal">${z(`duel`,40)}</span>
      <span class="entry-copy">
        <strong>${H(`匹配對戰`,`Battle`,`匹配对战`)}</strong>
        <span>${H(`單人對戰 · 好友開房`,`Solo or host a room`,`单人对战 · 好友开房`)}</span>
      </span>
      <span class="entry-go">${z(`right`)}</span>
    </button>
    <button class="entry entry-rank" data-act="draft" title="${t}" aria-description="${t}">
      ${function(e){let[t,n,r]=cn[e];return`<svg class="rank-crest" viewBox="0 0 200 152" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="rank-gold" x2="0" y2="1">
        <stop stop-color="#fffced"/><stop offset=".27" stop-color="#ffda78"/>
        <stop offset=".53" stop-color="#af6528"/><stop offset=".68" stop-color="#ffeb9c"/><stop offset="1" stop-color="#bd742e"/>
      </linearGradient>
      <linearGradient id="rank-metal" x1=".1" y1="0" x2=".7" y2="1">
        <stop stop-color="#92501e"/><stop offset=".32" stop-color="#ffdc82"/><stop offset=".55" stop-color="#fff9da"/><stop offset=".81" stop-color="#bc7a38"/><stop offset="1" stop-color="#f9d372"/>
      </linearGradient>
      <linearGradient id="rank-stone" x2=".3" y2="1">
        <stop stop-color="${t}"/><stop offset=".5" stop-color="${n}"/><stop offset="1" stop-color="${r}"/>
      </linearGradient>
      <g id="rank-wing">
        <path d="M92 123Q58 130 31 101L49 103 26 86 17 69 36 73Q17 64 5 31Q27 47 69 46L87 64Z" fill="#713f25"/>
        <path d="M74 48Q32 47 3 27Q11 55 30 65L16 63Q24 87 50 94L33 95Q52 116 86 114Z" fill="url(#rank-gold)" stroke="#ffefac"/>
        <path d="M6 31Q27 50 65 54L69 61Q28 54 6 31M23 69Q44 78 64 77L65 84Q41 82 23 69M40 98Q61 104 75 100L76 106Q58 109 40 98" fill="#fff5b5"/>
        <path d="M10 39Q35 64 66 63L71 72 40 64Q20 57 10 39M22 73Q46 87 68 85L74 94Q39 90 22 73M42 100Q62 113 80 106L83 114Q58 115 42 100" fill="#80451f"/>
        <path d="M22 37L41 23 64 36 78 24 99 61 60 49Z" fill="url(#rank-metal)" stroke="#ffdf8d"/>
        <path d="M33 37L41 29 62 44Z" fill="#3f465e"/>
        <path d="M49 113Q69 120 89 112L98 127Q67 134 49 113" fill="url(#rank-metal)"/>
      </g>
      <path id="rank-spark" d="M0-12Q1-1 10 0Q1 1 0 12Q-1 1-10 0Q-1-1 0-12" fill="#fff8cd"/>
    </defs>
    <circle cx="100" cy="76" r="65" stroke="#fff5bf" stroke-opacity=".45" stroke-dasharray="39 5 5 5"/>
    <circle cx="100" cy="76" r="61" stroke="#ffe498" stroke-opacity=".4"/>
    <use href="#rank-wing"/><use href="#rank-wing" transform="translate(200) scale(-1 1)"/>
    <path d="M100 4 113 28 142 16 147 57Q148 113 100 146Q52 113 53 57L58 16 87 28Z" fill="url(#rank-gold)" stroke="#fff2af" stroke-width="1.5"/>
    <path d="M100 22 117 43 136 30 137 67Q138 102 100 134Q62 102 63 67L64 30 83 43Z" fill="#283957" stroke="#82421f" stroke-width="4"/>
    <path d="M68 49 96 60 100 126Q61 86 68 49M132 49 104 60 100 126Q139 86 132 49" fill="url(#rank-metal)"/>
    <path d="M100 26 139 66 100 122 61 66Z" fill="url(#rank-gold)" stroke="#fff0b4" stroke-width="2"/>
    <path d="M100 36 129 67 100 110 71 67Z" fill="url(#rank-stone)" stroke="#834521" stroke-width="3"/>
    <path d="M100 37V99L72 67Z" fill="${t}" fill-opacity=".45"/>
    <path d="M100 108 72 67 91 79 128 67Z" fill="${r}" fill-opacity=".65"/>
    <path d="M100 37 86 61 73 67Z" fill="#fffbed"/>
    <path d="M100 37 128 67 109 59Z" fill="${n}"/>
    <use href="#rank-spark" transform="translate(100 69) scale(1.25 1.8)"/>
    <use href="#rank-spark" transform="translate(57 18)"/><use href="#rank-spark" transform="translate(166 88) scale(.66)"/>
  </svg>`}(e.tier)}
      <span class="entry-copy">
        <strong>${H(`排位賽`,`Ranked`,`排位赛`)}<small>5v5</small></strong>
        <span class="rank-level">${e.rank()}</span>
        <span class="rank-protection" aria-hidden="true">${z(`shield`,18)}<i><b style="width:${e.protection}%"></b></i></span>
      </span>
    </button>
    <div class="entry entry-party" role="group" aria-label="${H(`多人房間與觀戰`,`Rooms and broadcasts`,`多人房间与观战`)}">
      <button data-act="rooms">${z(`room`,32)}<strong>${H(`加入房間`,`Join room`,`加入房间`)}</strong><b data-room-count hidden></b></button>
      <button data-act="spectate" title="${H(`觀戰導播台`,`Watch a broadcast`,`观战导播台`)}">${z(`eye`,32)}<strong>${H(`觀戰`,`Watch`,`观战`)}</strong></button>
    </div>
  </section>`}function un(t){let n=t===`classic`?H(`經典峽谷`,`Classic canyon`,`经典峡谷`):l(e.lang,c[t]),r={classic:H(`三路推進，爭奪野區`,`Three lanes and a jungle`,`三路推进，争夺野区`),aram:H(`隨機英雄，一路決勝`,`Random heroes, one lane`,`随机英雄，一路决胜`),duel:H(`單人切磋，練習招式`,`Practise head-to-head`,`单人切磋，练习招式`)};return`<button data-mode="${t}" aria-pressed="${e.mode===t}" class="mode ${t}">
    <span class="vista"><img src="./art/${t}.webp" alt="" draggable="false" decoding="sync"></span>
    <b>${t===`aram`?U:z(t)}${t===`duel`?`1v1`:`5v5`}</b>
    <span class="field-name"><strong>${n}</strong><span>${r[t]}</span></span>
    <i>${z(`check`,20)}</i>
  </button>`}var W=e=>e?`<img src="${s(e)}" alt="" draggable="false">`:U;function dn(t){let r=m.map(t=>({value:t,label:l(e.lang,F[t].name),mark:W(t)})),i={value:`random`,label:H(`隨機`,`Random`,`随机`),mark:U},a=(e,t,a)=>`<label class="hub-setting duel-side">
    <span>${e}</span><i>${W(a)}</i>
    ${n(e,`name="${t}" data-hero-grid`,t===`opponent`?[i,...r]:r,a??`random`)}
  </label>`;return`${a(H(`我方英雄`,`Your hero`),`duel-hero`,e.hero)}
    <button data-meta="prep" class="hub-hero duel-prep" aria-label="${t}" title="${t}">
      ${z(`bag`,24)}<small>${t}</small>
    </button>
    ${a(H(`對手英雄`,`Opponent`,`对手英雄`),`opponent`,e.duelOpponent)}`}function G(t){let{lang:r,mode:i,hero:a,spell:o}=e,c=H(`召喚師技能`,`Summoner spell`,`召唤师技能`),d=H(`分路`,`Lane`),f=l(r,F[a].name),p=H(`備戰`,`Loadout`,`备战`),m=i===`duel`?dn(p):i===`aram`?`<div class="hub-roll">${U}<strong>${H(`隨機擲骰選角`,`Roll a random hero`,`随机掷骰选角`)}</strong></div>`:`<button data-meta="prep" class="hub-hero" aria-label="${f} · ${p}">
          <img src="${s(a)}" alt=""><span><strong>${f}</strong><small>${p}${z(`right`,14)}</small></span>
        </button>`,_=n(c,`name="spell"`,tt.map(e=>({value:e,label:l(r,g[e]),mark:z(e,26),detail:l(r,h[e])})),o),v=i===`classic`?`<label class="hub-setting">
        <span>${d}</span><i>${z(t,28)}</i>
        ${n(d,`name="lane"`,rt.map(e=>({value:e,label:l(r,u[e]),mark:z(e,24)})),t)}
      </label>`:``;return`${m}
    <label class="hub-setting">
      <span>${c}</span><i>${z(o,30)}</i>${_}
    </label>
    ${v}
    ${ct()}`}function K(){return e.mode===`aram`?H(`擲骰選角`,`Roll a hero`,`掷骰选角`):H(`開始單人對戰`,`Play solo`,`开始单人对战`)}function er(e){let t=H(`戰場選擇`,`Choose a battlefield`,`战场选择`);return`<section class="battlefields" aria-label="${t}">
    <header class="hub-head">
      <button data-act="home" data-back>${z(`left`,24)}${H(`返回大廳`,`Back`,`返回大厅`)}</button>
      <h1>${t}</h1>
      <div class="hub-utility">
        <button data-quick-open aria-haspopup="dialog">${z(`wardrobe`,24)}${H(`造型`,`Look`)}</button>
      </div>
    </header>
    <div class="hub-maps" role="group" aria-label="${t}">${P.map(un).join(``)}</div>
    <div class="hub-options">${G(e)}</div>
    <footer class="hub-actions">
      <button data-act="rooms">${z(`room`,24)}${H(`輸入房號加入`,`Join by code`,`输入房号加入`)}</button>
      <button data-act="create">${z(`plus`,24)}${H(`建立多人房間`,`Create room`,`建立多人房间`)}</button>
      <button class="launch" data-act="play"><span>${z(`duel`,30)}<b>${K()}</b></span></button>
    </footer>
  </section>`}var q=(t,n,r=t)=>o(e.lang,t,n,r),J=()=>q(`加入主畫面`,`Add to Home Screen`,`添加到主屏幕`),Y=()=>q(`安裝 App`,`Install app`,`安装 App`);function X(e,t){let n=e.querySelector(`.install-space`);if(!n)return;let r=t.kind;if(n.hidden=!r||t.dismissed||document.hidden,n.hidden||n.dataset.kind===r)return;n.dataset.kind=r;let i=r===`ios`,a=i?J():q(`全螢幕遊玩`,`Play in full screen`,`全屏畅玩`),o=i?q(`如何安裝`,`How<span>&nbsp;to install</span>`,`怎么装`):q(`安裝`,`Install`,`安装`);n.innerHTML=`<aside data-install-banner aria-label="${a}">
    <button type="button" data-act="install" data-install-action aria-label="${i?q(`如何加入主畫面`,`How to add to Home Screen`,`怎么添加到主屏幕`):Y()}" ${i?`aria-haspopup="dialog"`:``}>
      <img src="./app-192.png" width="32" height="32" alt="">
      <span class="install-copy">${a}</span><b>${o}</b>
    </button>
    <button type="button" data-act="dismiss-install" data-install-dismiss aria-label="${q(`不再提示安裝`,`Dismiss install reminder`,`不再提示安装`)}">${z(`close`,18)}</button>
  </aside>`}function tr(e,t){let n=document.createElement(`button`);n.className=`ui-action`,n.type=`button`,n.dataset.installSettings=``,n.innerHTML=z(`save`,20)+Y(),n.onclick=()=>Z(t);let r=()=>{n.hidden=!t.kind,t.kind===`ios`?n.setAttribute(`aria-haspopup`,`dialog`):n.removeAttribute(`aria-haspopup`)};e.querySelector(`#prefs-controls .pref-tip`).before(n),t.addEventListener(`change`,r),e.addEventListener(`close`,()=>t.removeEventListener(`change`,r),{once:!0}),r()}function Z(e){if(e.kind===`native`)return void e.prompt();if(e.kind!==`ios`)return;let t=e=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${e}"/></svg>`,n=t(`M8 10H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1V11a1 1 0 0 0-1-1h-3M12 15V2m-5 5 5-5 5 5`),r=t(`M6 3h12a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3Zm6 4v10m-5-5h10`),i=R(J(),`<ol>
      <li>${n}<span>${q(`點一下瀏覽器工具列的「分享」。`,`Tap Share in the browser toolbar.`,`轻点浏览器工具栏的“分享”。`)}</span></li>
      <li>${r}<span>${q(`選擇「加入主畫面」，再點「新增」。`,`Choose Add to Home Screen, then tap Add.`,`选择“添加到主屏幕”，再点“添加”。`)}</span></li>
    </ol>`,`install-guide`);i.dataset.installGuide=``,i.querySelector(`[data-dismiss]`).dataset.installClose=``;let a=()=>{e.kind!==`ios`&&i.close()};e.addEventListener(`change`,a),i.addEventListener(`close`,()=>e.removeEventListener(`change`,a),{once:!0})}var Q=`<svg class="flower" viewBox="-50 -50 100 100" fill="currentColor" aria-hidden="true">
  <path d="M0-49C-2-18-16-3-47 0-16 3-2 17 0 49 2 17 16 3 47 0 16-3 2-18 0-49Z"/>
  <path d="M0-34 34 0 0 34-34 0Z" fill="none" stroke="currentColor" stroke-width="2"/>
  <circle r="5" fill="#fffce0"/></svg>`,nr=class{host;surface;stage;sound;profile;hooks;lane=`clash`;offline=!1;scroll=0;unwatch;roomCount=0;entry;constructor(n,r,a,o,s,c){this.host=n,this.surface=r,this.stage=a,this.sound=o,this.profile=s,this.hooks=c,m.includes(e.hero)||(e.hero=`frog`),this.lane=e.lane??F[e.hero].lanes[0],o.observeActivation(()=>this.speaker());let l=()=>X(n,c.install);c.install.addEventListener(`change`,l),document.addEventListener(`visibilitychange`,l);let u=i(`home`);n.addEventListener(`pointerdown`,e=>{if(!(e.target instanceof Element)||!e.target.closest(`.brand`))return;e.preventDefault();let t=u(e);t!==void 0&&n.querySelector(`.release i`)?.classList.toggle(`is-armed`,t)}),n.addEventListener(`click`,t=>{if(!(t.target instanceof Element))return;let n=t.target.closest(`button`);if(!n||n.disabled)return;let r=n.dataset;if(this.sound.effects.play(`click`),r.pick)this.select(r.pick);else if(r.mode)this.choose(r.mode);else if(r.lang)e.lang=r.lang,this.draw();else if(r.step)this.offset(Number(r.step));else if(`quickOpen`in r)this.profile.quickLook(e.hero,()=>n.focus({preventScroll:!0}));else if(r.meta)this.hooks.meta(r.meta);else switch(r.act){case`battlefields`:this.hub();break;case`home`:this.draw(),this.host.querySelector(`[data-act=battlefields]`)?.focus({preventScroll:!0});break;case`create`:this.hooks.rooms({mode:e.mode,lane:this.lane,spell:e.spell,difficulty:e.difficulty},this.entry),this.entry=void 0;break;case`play`:this.hooks.play(this.options());break;case`sound`:this.sound.toggle(t),this.speaker();break;case`help`:ot();break;case`roster`:dt((e,t)=>this.select(e,t));break;case`skills`:this.stage.salute(),at(e.hero);break;case`install`:Z(this.hooks.install);break;case`dismiss-install`:this.hooks.install.dismiss();break;case`settings`:{let e=B(this.surface,this.sound);tr(e,this.hooks.install),e.addEventListener(`close`,()=>{this.host.hidden||this.draw()});break}case`spectate`:this.hooks.spectate();break;case`rooms`:this.hooks.rooms(void 0,this.entry??(this.roomCount?{address:null}:void 0)),this.entry=void 0;break;case`draft`:this.hooks.draft()}p()}),n.addEventListener(`change`,n=>{let r=n.target;if(t(r)){if(r.name===`home-language`)e.lang=r.value,this.draw(),p();else if(r.name===`duel-hero`||r.name===`opponent`){let t=m.find(e=>e===r.value);if(r.name===`duel-hero`){if(!t)return;this.sound.heroes.select(t),e.hero=t,e.lane=this.lane=F[t].lanes[0]}else e.duelOpponent=t;r.parentElement.querySelector(`i`).innerHTML=W(t),p()}else if(r.name===`difficulty`)lt(r);else{if(r.name===`lane`){this.lane===`jungle`&&r.value!==`jungle`&&e.spell===`smite`&&(e.spell=`flash`),e.lane=this.lane=r.value,this.lane===`jungle`&&(e.spell=`smite`);let t=this.host.querySelector(`[name=spell]`);_(t,e.spell),this.markField(t)}r.name===`spell`&&(e.spell=r.value),this.markField(r),p()}}}),window.addEventListener(`keydown`,n=>{if(!(n.defaultPrevented||document.querySelector(`dialog[open]`)||this.host.hidden||n.target instanceof HTMLInputElement||n.altKey||n.metaKey||n.ctrlKey)){if(this.inHub&&n.key===`Escape`)n.preventDefault(),this.host.querySelector(`[data-back]`)?.click();else if(!t(n.target)){if(n.key===`ArrowLeft`||n.key===`ArrowRight`){let t=n.key===`ArrowLeft`?-1:1;if(this.inHub){let n=P[(P.indexOf(e.mode)+t+P.length)%P.length];this.choose(n),this.host.querySelector(`[data-mode="${n}"]`)?.focus({preventScroll:!0})}else this.offset(t);n.preventDefault()}n.key===`Enter`&&!(n.target instanceof HTMLButtonElement)&&!n.repeat&&(n.preventDefault(),this.host.querySelector(this.inHub?`[data-act=play]`:`[data-act=battlefields]`)?.click())}}})}get inHub(){return document.body.dataset.page===`battlefields`}hide(){this.unwatch?.(),this.unwatch=void 0,this.roomCount=0,this.host.hidden=!0}roomBadge(t){this.roomCount=t;let n=this.host.querySelector(`[data-room-count]`);n&&(n.hidden=!t,n.textContent=String(t),n.setAttribute(`aria-label`,o(e.lang,`${t} 間可加入`,`${t} open rooms`,`${t} 间可加入`)))}markField(e){let t=e.parentElement?.querySelector(`i`);t&&(t.innerHTML=z(e.value,28))}choose(t){if(e.mode!==t){e.mode=t,p();for(let e of this.host.querySelectorAll(`[data-mode]`))e.setAttribute(`aria-pressed`,String(e.dataset.mode===t));this.host.querySelector(`.hub-options`).innerHTML=G(this.lane),this.host.querySelector(`.launch b`).textContent=K()}}hub(t){t&&(this.entry=t);let n=this.host.querySelector(`.scrollcast`);n&&(this.scroll=n.scrollLeft),this.hide(),this.stage.hide(),this.profile.lang=e.lang,document.body.dataset.page=`battlefields`;let r=this.host.querySelector(`.battlefields`);r?r.querySelector(`.hub-options`).innerHTML=G(this.lane):this.host.innerHTML=er(this.lane),this.host.hidden=!1,this.host.querySelector(`[data-mode][aria-pressed=true]`).focus({preventScroll:!0})}options(){let t={hero:e.hero,team:0,name:e.name,lane:e.mode===`classic`?this.lane:`mid`,spell:e.spell,...this.profile.loadout(e.hero,e.mode,this.lane)};return{mode:e.mode,players:[t],...e.mode===`duel`&&e.duelOpponent?{opponent:e.duelOpponent}:{},difficulty:e.difficulty,seed:crypto.getRandomValues(new Uint32Array(1))[0],pool:[...m]}}offset(t){this.select(m[(m.indexOf(e.hero)+m.length+t)%m.length])}select(t,n){if(this.sound.heroes.select(t),e.hero===t&&(!n||n===this.lane)){this.stage.salute();return}e.hero=t;let r=this.lane;e.lane=this.lane=n??F[t].lanes[0],e.mode!==`aram`&&r===`jungle`&&this.lane!==`jungle`&&e.spell===`smite`&&(e.spell=`flash`),e.mode===`classic`&&this.lane===`jungle`&&(e.spell=`smite`),p(),this.draw()}speaker(){let t=this.host.querySelector(`[data-act=sound]`);if(!t)return;let n=this.sound.waitingForGesture,r=n?l(e.lang,f):o(e.lang,`音效`,`Sound`);t.classList.toggle(`audio-waiting`,n),t.title=r,t.setAttribute(`aria-label`,r);let i=e.muted?`mute`:`sound`;t.dataset.glyph!==i&&(t.dataset.glyph=i,t.innerHTML=z(i))}status(){let t=this.host.querySelector(`.release`);if(!t)return;let n=e.lang;t.innerHTML=`<i class="${this.offline?`ready`:``}"></i>${this.offline?o(n,`可離線遊玩`,`Offline ready`,`可离线游玩`)+` · `:``}v${d}`,t.querySelector(`i`)?.classList.toggle(`is-armed`,r())}draw(){this.entry=void 0;let t=e,r=t.lang,i=t.hero,c=F[i],d=(e,t,n=e)=>o(r,e,t,n);this.profile.lang=r;let f=[d(`排位紀錄`,`Record`,`排位记录`),d(`備戰`,`Loadout`,`备战`),d(`造型`,`Looks`)],p=[{value:`tw`,label:`繁`,lang:`zh-Hant`},{value:`en`,label:`EN`,lang:`en`},{value:`cn`,label:`简`,lang:`zh-Hans`}];document.documentElement.lang=r===`tw`?`zh-Hant`:r===`cn`?`zh-Hans`:`en`,document.body.dataset.page=`home`,this.host.hidden=!1;let h=this.host.querySelector(`.scrollcast`);h&&(this.scroll=h.scrollLeft);let g=(e,t,n)=>`<button class="round" data-act="${e}" title="${n}" aria-label="${n}">${z(t)}</button>`,_=m.map(e=>`<button data-pick="${e}" aria-label="${l(r,F[e].name)}" aria-pressed="${i===e}" title="${l(r,F[e].name)}">
      <span style="--team:${F[e].color}"><img draggable="false" src="${s(e)}" alt=""></span></button>`).join(``);this.host.innerHTML=`
      <div class="horizon"></div>
      <div class="home-head">
      <header class="brand" aria-label="奶蛙榮耀 · Honor of Milky">
        <div class="sun">${Q}</div>
        <h1 data-copy="${r===`cn`?`奶蛙荣耀`:`奶蛙榮耀`}">${r===`cn`?`奶蛙荣耀`:`奶蛙榮耀`}</h1>
        <span>Honor of Milky</span>
      </header>
      <nav class="tools">${[`rank`,`prep`,`wardrobe`].map((e,t)=>{let n=f[t];return`<button data-meta="${e}" aria-label="${n}" title="${n}" data-short="${e===`rank`?d(`紀錄`,`Rank`,`记录`):e===`prep`?d(`備戰`,`Prep`,`备战`):n}">${z([`ranked`,`bag`,`wardrobe`][t],23)}<span>${n}</span></button>`}).join(``)}</nav>
      <div class="install-space" hidden></div>
      <nav class="utility">
        <button class="funds${this.profile.coins>=1e4?` wide-funds`:``}" data-meta="wardrobe">${z(`coin`,21)} ${this.profile.coins}</button>
        <div class="locales" aria-label="Language">${p.map(({value:e,label:t})=>`<button data-lang="${e}" aria-pressed="${r===e}">${t}</button>`).join(``)}</div>
        ${n(d(`語言`,`Language`,`语言`),`name="home-language"`,p,r)}
        <button class="round" data-act="sound"></button>
        ${g(`help`,`help`,d(`戰場指南`,`Field guide`,`战场指南`))}
        ${g(`settings`,`settings`,d(`設定`,`Settings`,`设置`))}
      </nav>
      </div>
      <section class="hero-copy">
        <div class="epithet">${Q}${l(r,c.title)}</div>
        <h2 class="${i===`sigma`?`wide-name`:``}">${l(r,c.name)}</h2>
        <div class="hero-role">${z(c.lanes[0],18)} ${c.lanes.map(e=>l(r,u[e])).join(` / `)}<i></i>${l(r,a[c.role])}</div>
        <div class="moves"><button data-act="skills" aria-label="${d(`查看技能`,`View abilities`,`查看技能`)}">${[c.passive,...c.skills].map((e,t)=>`<span class="medallion" title="${l(r,e.name)}">${z(i+`-`+(t?t-1:`p`),50)}</span>`).join(``)}</button></div>
        <button data-meta="prep" class="hero-build" aria-label="${d(`編輯出裝`,`Edit build`,`编辑出装`)}">
          ${this.profile.loadout(i,t.mode,this.lane).build.map(e=>`<span data-plan="${e}" title="${l(r,st[e].name)}">${z(`item-`+e,24)}</span>`).join(``)}${z(`right`,17)}
        </button>
      </section>
      <section class="cast" aria-label="${d(`英雄`,`Heroes`)}">
        <button class="gallery" data-act="roster" title="${d(`全部英雄`,`All heroes`)}" aria-label="${d(`全部英雄`,`All heroes`)}">${z(`gallery`)}</button>
        <button data-step="-1"  aria-label="${d(`上一位`,`Previous`)}">${z(`left`)}</button>
        <div class="scrollcast">${_}</div>
        <button data-step="1" aria-label="${d(`下一位`,`Next`)}">${z(`right`)}</button>
      </section>
      ${ln(this.profile)}
      <div class="release"></div>
    `,X(this.host,this.hooks.install),this.speaker(),this.status(),this.roomBadge(this.roomCount),this.unwatch??=ut(e=>this.roomBadge(e),this.hooks.checkBuild),this.host.querySelector(`.release`).addEventListener(`touchstart`,e=>{e.preventDefault()},{passive:!1});let v=this.host.querySelector(`.scrollcast`);v.scrollLeft=this.scroll;let y=0;v.addEventListener(`wheel`,e=>{e.ctrlKey||Math.abs(e.deltaX)>Math.abs(e.deltaY)||((y||getComputedStyle(v).scrollSnapType!==`none`)&&(v.style.scrollSnapType=`none`,clearTimeout(y),y=window.setTimeout(()=>{v.style.removeProperty(`scroll-snap-type`),y=0},100)),v.scrollLeft+=e.deltaY*(e.deltaMode===1?25:1),e.preventDefault())},{passive:!1});let b=v.querySelector(`[aria-pressed="true"]`);(b.offsetLeft<v.scrollLeft+2||b.offsetLeft+b.offsetWidth>v.scrollLeft+v.clientWidth-2)&&(v.scrollLeft=b.offsetLeft-(v.clientWidth-b.offsetWidth)/2),this.stage.show(i,this.profile.loadout(i))}},$=Math.PI*2;function rr(){let e=document.createElement(`canvas`);e.width=e.height=1024;let t=e.getContext(`2d`);t.translate(512,512);let n=t.createRadialGradient(-150,-240,2,0,0,550);n.addColorStop(0,`#fffcea`),n.addColorStop(1,`#d7d1bd`),t.fillStyle=n,t.fillRect(-512,-512,1024,1024);let r=(e,n,r)=>{t.beginPath(),t.arc(0,0,e,0,$),t.strokeStyle=r,t.lineWidth=n,t.stroke()};r(465,72,`#227b7b`),r(465,60,`#14545c`),r(500,12,`#edb662`),r(423,9,`#c08339`),r(407,4,`#b68a4b`),r(306,5,`#ad935a`),r(294,2,`#bea05a`),r(160,4,`#d0b57d`);for(let e=0;e<24;e++)t.beginPath(),t.moveTo(0,300),t.lineTo(0,405),t.strokeStyle=`#af976b`,t.lineWidth=2,t.stroke(),t.beginPath(),t.moveTo(0,446),t.lineTo(38,467),t.lineTo(0,485),t.lineTo(-38,467),t.closePath(),t.fillStyle=e%3==0?`#fff2ac`:`#cf994d`,t.fill(),t.beginPath(),t.moveTo(0,453),t.lineTo(23,466),t.lineTo(0,479),t.lineTo(-23,466),t.closePath(),t.fillStyle=e%3==0?`#41e4dc`:`#307478`,t.fill(),e%3==0&&(t.beginPath(),t.moveTo(0,70),t.quadraticCurveTo(95,195,0,392),t.quadraticCurveTo(-95,195,0,70),t.fillStyle=`#d2b37759`,t.fill(),t.lineWidth=6,t.strokeStyle=`#c09956`,t.stroke(),t.beginPath(),t.moveTo(0,168),t.lineTo(21,228),t.lineTo(0,317),t.lineTo(-21,228),t.closePath(),t.fillStyle=`#f8efd6`,t.fill()),t.rotate($/24);let i=new se(e);return i.colorSpace=ue,i.anisotropy=4,i}function ir(){let e=new D,t=rr(),n=en(),r=new O({color:0xf0b954,metalness:.42,roughness:.37}),i=new O({color:0xffefd5,roughness:.76}),a=new O({color:1532784,roughness:.42,metalness:.2});function o(t,n,r,i,a){let o=new j(new ce(t,n,r,96,1,!0),a);o.position.y=i-r/2,e.add(o)}o(2.07,2.13,.07,0,r),o(2.13,2.11,.1,-.07,i),o(2.11,2.02,.06,-.17,r),o(2.02,1.95,.23,-.23,a),o(1.95,2.05,.07,-.46,r),o(2.05,1.76,.21,-.53,i),o(1.76,1.53,.18,-.74,r),o(1.53,1.1,.72,-.92,a);let s=new j(new oe(2.074,96),new E({map:t}));s.rotation.x=-Math.PI/2,e.add(s);for(let t=0;t<20;t++){let n=$*t/20,i=new j(new ie(.12),r);i.position.set(Math.sin(n)*2,-.348,Math.cos(n)*2),i.scale.set(1.7,1.1,.67),i.rotation.y=n,e.add(i)}let c=new j(new re(2.85,1.41),new E({map:n,transparent:!0,opacity:.67,depthWrite:!1}));return c.position.set(.13,.006,.03),c.rotation.x=-Math.PI/2,e.add(c),{root:e,dispose(){tn(e),t.dispose(),n.dispose()}}}var ar=class{surface;scene=new k;camera=new le(-1,1,1,-1,.1,45);dais=ir();actor;id=`frog`;stamp=``;yaw=.22;throwSpeed=0;pointer;time=0;strike=-10;dirty=!0;onScreen=!1;anchor;observer;heroGroup=new D;constructor(e,t){this.surface=e,this.anchor=t,rn(this.scene,!0),this.scene.add(this.dais.root,this.heroGroup),this.observer=new ResizeObserver(()=>this.reframe()),this.observer.observe(t),t.addEventListener(`pointerdown`,e=>{this.pointer={id:e.pointerId,x:e.clientX,start:e.clientX},this.throwSpeed=0,t.setPointerCapture(e.pointerId)}),t.addEventListener(`pointermove`,e=>{if(e.pointerId!==this.pointer?.id)return;let n=(e.clientX-this.pointer.x)*4/t.clientWidth;this.yaw+=n,this.throwSpeed=n*26,this.pointer.x=e.clientX}),t.addEventListener(`lostpointercapture`,e=>{e.pointerId===this.pointer?.id&&(Math.abs(e.clientX-this.pointer.start)<6&&this.salute(),this.pointer=void 0)})}salute(){this.strike=this.time}rotate(e){this.throwSpeed=0,this.yaw+=e}show(e,t={}){this.onScreen=!0,this.dirty=!0;let n=[e,t.skin??`classic`,t.head,t.face,t.back].join(`|`);if(n===this.stamp)return;let r=this.id===e&&document.body.dataset.page===`wardrobe`;this.stamp=n,this.actor?.dispose(),this.id=e;let i=this.actor=an(e,t);this.heroGroup.add(i.root),r||(this.yaw=e===`sigma`?-.22:.18),this.throwSpeed=0,this.strike=-10;for(let e=0;e<28;e++)i.animate(1/30,this.pose());i.root.updateMatrixWorld(!0);let a=new ae().setFromObject(i.root,!0).getSize(new A),o=Math.min(2.7/i.height,3.18/Math.max(a.x,a.z*.94));i.root.position.x={fish:-.32,veil:-.24,rooster:-.12,dog:-.12,mouse:.11}[e]??0,i.root.scale.setScalar(o)}hide(){this.onScreen=!1}reframe(){this.dirty=!0}pose(){let e=this.time-this.strike,t=e>.42?0:Math.sin(e/.42*Math.PI),n=this.id;return{stance:t?`walk`:n===`frog`||n===`sigma`?`ponder`:n===`powder`?`proud`:`walk`,halt:n===`sigma`?t:0,punch:n===`sigma`?0:t,swing:t*.5,air:t*.35,look:.09*Math.sin(this.time*.84),mouth:t}}draw(e){if(!this.actor||!this.onScreen)return;let{width:t,height:n}=this.surface;if(this.dirty){let e=this.anchor.getBoundingClientRect();if(!e.width||!e.height)return;let r=n>t&&document.body.dataset.page===`home`,i=r?Math.min(e.height/5.1,e.width/4.4):Math.min(e.height/2.7,e.width/3.2);this.dais.root.scale.setScalar(Number(getComputedStyle(this.anchor).getPropertyValue(`--rim-scale`))||1);let a=(r?e.top+e.height/2+.52*i:e.bottom)-n*.5,o=e.left+e.width*.5-t*.5,s=this.camera;s.left=(-t*.5-o)/i,s.right=(t*.5-o)/i,s.top=(n*.5+a)/i,s.bottom=(-n*.5+a)/i,s.position.set(0,2.83,13),s.lookAt(0,0,0),s.updateProjectionMatrix(),this.dirty=!1}this.time+=e,this.pointer||(this.yaw+=e*this.throwSpeed,this.throwSpeed*=Math.exp(-e*6)),this.heroGroup.rotation.y=this.yaw+.057*Math.sin(this.time*.62);let r=this.pose();this.heroGroup.position.y=(r.air??0)*.33,this.actor.animate(e,r),this.surface.gl.render(this.scene,this.camera)}dispose(){this.observer.disconnect(),this.actor?.dispose(),this.dais.dispose()}};export{nr as Home,sn as Meta,ar as Showcase,nn as Surface};