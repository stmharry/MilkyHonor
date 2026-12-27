import{n as e,t}from"./i18n-CLTv4BMQ.js";import{c as n,l as r,n as i,s as a}from"./profile-DwpZu1F5.js";import{$ as o,H as s,I as c,K as l,L as u,Q as d,R as f,U as p,W as m,_ as h,g as ee,h as g,m as te,p as _,v}from"./index-vZFl5ZPN.js";import{F as ne,M as y,j as re,t as b}from"./heroes-CCGtHea4.js";import{B as x,J as S,K as C,T as w,W as T,a as ie,d as ae,l as E,m as D,nt as O,pt as k,q as A,tt as j,z as M}from"./engine-C0sK_8Ay.js";import{a as N,i as P}from"./catalog-cYBzVSS2.js";import{n as F,t as I}from"./solo-ai-HaUUhy92.js";import{n as L}from"./discovery-m6ytzeN3.js";import"./items-C5AnGRFc.js";import{r as R}from"./roster-9XoLxzxG.js";import{i as z,t as B}from"./dialog-Dcqa05qi.js";import{t as V}from"./settings-DUKRDgAF.js";import{a as oe,i as H,n as U,r as W,u as G}from"./surface-DogcCFet.js";var K=class{host;portrait;preview;load;profile=new i;panel;showingResult=!1;language=`tw`;constructor(e,t,n,r){this.host=e,this.portrait=t,this.preview=n,this.load=r}get lang(){return this.language}set lang(e){this.language=e,this.panel?.render()}get coins(){return this.profile.save.coins}get protection(){return this.profile.save.protection}rank(){let{stars:e}=this.profile.save;return t(this.lang,n[r(e)])+` `+a(e)+`★`}loadout(e,t=`classic`,n){return this.profile.loadout(e,t,n)}get owned(){return this.profile.save.owned.slice()}get tier(){return r(this.profile.save.stars)}show(e,t,n,r,i,a=`classic`,o){this.dispose();let s=e=>()=>{this.dispose(),e()};this.showingResult=e===`result`,this.load(c=>{this.panel=new c(this.host,this.profile,()=>this.lang,this.portrait,this.preview,e,t,s(n),r,i&&s(i),a,o?{hero:t,lane:o}:void 0),this.panel.mount()})}open(e,t,n,r=`classic`,i){this.show(e,t,n,void 0,void 0,r,i)}result(e,t,n,r,i,a){if(this.showingResult)return;let o=this.profile.finish(e,t,n);o?this.show(`result`,o.me.hero,r,{...o,gold:a},i):r()}dispose(){this.panel?.dispose(),this.panel=void 0,this.showingResult=!1}},q=[[`#ffedab`,`#ec8e4a`,`#80372a`],[`#f5ffff`,`#aed7ee`,`#465c98`],[`#fffaca`,`#ffc638`,`#ac571c`],[`#eafff4`,`#6fefc4`,`#08758c`],[`#ebfcff`,`#65ceff`,`#3740b7`],[`#ffe3ff`,`#ce75ff`,`#5c35ad`],[`#fffaba`,`#fb6542`,`#ab1238`]],J=(t,n,r=t)=>e(m.lang,t,n,r),Y=`<svg viewBox="0 0 32 32" aria-hidden="true">
  <g transform="rotate(-15 16 16)">
    <rect x="4" y="5" width="24" height="25" rx="5" fill="#bc863e"/>
    <rect x="4" y="3" width="24" height="24" rx="5" fill="currentColor"/>
    <g fill="#19394a">
      <circle cx="10" cy="9" r="2"/><circle cx="22" cy="9" r="2"/>
      <circle cx="16" cy="15" r="2.4"/>
      <circle cx="10" cy="21" r="2"/><circle cx="22" cy="21" r="2"/>
    </g>
  </g></svg>`;function se(e){let t=J(`保星積分`,`Star protection`,`保星积分`)+` `+e.protection+`/100`;return`<section class="playbook" aria-label="${J(`對戰`,`Play`,`对战`)}">
    <button class="entry entry-battle" data-act="battlefields">
      <span class="entry-scene"></span>
      <span class="battle-seal">${N(`duel`,40)}</span>
      <span class="entry-copy">
        <strong>${J(`匹配對戰`,`Battle`,`匹配对战`)}</strong>
        <span>${J(`單人對戰 · 好友開房`,`Solo or host a room`,`单人对战 · 好友开房`)}</span>
      </span>
      <span class="entry-go">${N(`right`)}</span>
    </button>
    <button class="entry entry-rank" data-act="draft" title="${t}" aria-description="${t}">
      ${function(e){let[t,n,r]=q[e];return`<svg class="rank-crest" viewBox="0 0 200 152" fill="none" aria-hidden="true">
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
        <strong>${J(`排位賽`,`Ranked`,`排位赛`)}<small>5v5</small></strong>
        <span class="rank-level">${e.rank()}</span>
        <span class="rank-protection" aria-hidden="true">${N(`shield`,18)}<i><b style="width:${e.protection}%"></b></i></span>
      </span>
    </button>
    <div class="entry entry-party" role="group" aria-label="${J(`多人房間與觀戰`,`Rooms and broadcasts`,`多人房间与观战`)}">
      <button data-act="rooms">${N(`room`,32)}<strong>${J(`加入房間`,`Join room`,`加入房间`)}</strong><b data-room-count hidden></b></button>
      <button data-act="spectate" title="${J(`觀戰導播台`,`Watch a broadcast`,`观战导播台`)}">${N(`eye`,32)}<strong>${J(`觀戰`,`Watch`,`观战`)}</strong></button>
    </div>
  </section>`}function ce(e){let n=e===`classic`?J(`經典峽谷`,`Classic canyon`,`经典峡谷`):t(m.lang,te[e]),r={classic:J(`三路推進，爭奪野區`,`Three lanes and a jungle`,`三路推进，争夺野区`),aram:J(`隨機英雄，一路決勝`,`Random heroes, one lane`,`随机英雄，一路决胜`),duel:J(`單人切磋，練習招式`,`Practise head-to-head`,`单人切磋，练习招式`)};return`<button data-mode="${e}" aria-pressed="${m.mode===e}" class="mode ${e}">
    <span class="vista"><img src="./art/${e}.webp" alt="" draggable="false" decoding="sync"></span>
    <b>${e===`aram`?Y:N(e)}${e===`duel`?`1v1`:`5v5`}</b>
    <span class="field-name"><strong>${n}</strong><span>${r[e]}</span></span>
    <i>${N(`check`,20)}</i>
  </button>`}function X(e){let{lang:n,mode:r,hero:i,spell:a}=m,o=J(`召喚師技能`,`Summoner spell`,`召唤师技能`),s=J(`分路`,`Lane`),c=t(n,b[i].name),l=J(`備戰`,`Loadout`,`备战`),d=r===`aram`?`<div class="hub-roll">${Y}<strong>${J(`隨機擲骰選角`,`Roll a random hero`,`随机掷骰选角`)}</strong></div>`:`<button data-meta="prep" class="hub-hero" aria-label="${c} · ${l}">
          <img src="${g(i)}" alt=""><span><strong>${c}</strong><small>${l}${N(`right`,14)}</small></span>
        </button>`,f=u(o,`name="spell"`,ne.map(e=>({value:e,label:t(n,v[e]),mark:N(e,26),detail:t(n,h[e])})),a),p=r===`classic`?`<label class="hub-setting">
        <span>${s}</span><i>${N(e,28)}</i>
        ${u(s,`name="lane"`,re.map(e=>({value:e,label:t(n,_[e]),mark:N(e,24)})),e)}
      </label>`:``;return`${d}
    <label class="hub-setting">
      <span>${o}</span><i>${N(a,30)}</i>${f}
    </label>
    ${p}
    ${F()}`}function Z(){return m.mode===`aram`?J(`擲骰選角`,`Roll a hero`,`掷骰选角`):J(`開始單人對戰`,`Play solo`,`开始单人对战`)}function le(e){let t=J(`戰場選擇`,`Choose a battlefield`,`战场选择`);return`<section class="battlefields" aria-label="${t}">
    <header class="hub-head">
      <button data-act="home" data-back>${N(`left`,24)}${J(`返回大廳`,`Back`,`返回大厅`)}</button>
      <h1>${t}</h1>
      <div class="hub-utility"></div>
    </header>
    <div class="hub-maps" role="group" aria-label="${t}">${y.map(ce).join(``)}</div>
    <div class="hub-options">${X(e)}</div>
    <footer class="hub-actions">
      <button data-act="rooms">${N(`room`,24)}${J(`輸入房號加入`,`Join by code`,`输入房号加入`)}</button>
      <button data-act="create">${N(`plus`,24)}${J(`建立多人房間`,`Create room`,`建立多人房间`)}</button>
      <button class="launch" data-act="play"><span>${N(`duel`,30)}<b>${Z()}</b></span></button>
    </footer>
  </section>`}var Q=`<svg class="flower" viewBox="-50 -50 100 100" fill="currentColor" aria-hidden="true">
  <path d="M0-49C-2-18-16-3-47 0-16 3-2 17 0 49 2 17 16 3 47 0 16-3 2-18 0-49Z"/>
  <path d="M0-34 34 0 0 34-34 0Z" fill="none" stroke="currentColor" stroke-width="2"/>
  <circle r="5" fill="#fffce0"/></svg>`,ue=class{host;surface;stage;sound;profile;hooks;lane=`clash`;offline=!1;scroll=0;unwatch;roomCount=0;entry;constructor(e,t,n,r,i,a){this.host=e,this.surface=t,this.stage=n,this.sound=r,this.profile=i,this.hooks=a,d.includes(m.hero)||(m.hero=`frog`),this.lane=m.lane??b[m.hero].lanes[0];let o=p(`home`);e.addEventListener(`pointerdown`,t=>{if(!(t.target instanceof Element)||!t.target.closest(`.brand`))return;t.preventDefault();let n=o(t);n!==void 0&&e.querySelector(`.release i`)?.classList.toggle(`is-armed`,n)}),e.addEventListener(`click`,e=>{if(!(e.target instanceof Element))return;let t=e.target.closest(`button`);if(!t||t.disabled)return;let n=t.dataset;if(this.sound.effects.play(`click`),n.pick)this.select(n.pick);else if(n.mode)this.choose(n.mode);else if(n.lang)m.lang=n.lang,this.draw();else if(n.step)this.offset(Number(n.step));else if(n.meta)this.hooks.meta(n.meta);else switch(n.act){case`battlefields`:this.hub();break;case`home`:this.draw(),this.host.querySelector(`[data-act=battlefields]`)?.focus({preventScroll:!0});break;case`create`:this.hooks.rooms({mode:m.mode,lane:this.lane,spell:m.spell,difficulty:m.difficulty},this.entry),this.entry=void 0;break;case`play`:this.hooks.play(this.options());break;case`sound`:this.sound.toggle(),this.draw();break;case`help`:B();break;case`roster`:R((e,t)=>this.select(e,t));break;case`skills`:this.stage.salute(),z(m.hero);break;case`settings`:V(this.surface,this.sound).addEventListener(`close`,()=>{this.host.hidden||this.draw()});break;case`spectate`:this.hooks.spectate();break;case`rooms`:this.hooks.rooms(void 0,this.entry??(this.roomCount?{address:null}:void 0)),this.entry=void 0;break;case`draft`:this.hooks.draft()}l()}),e.addEventListener(`change`,e=>{let t=e.target;if(c(t)){if(t.name===`difficulty`)I(t);else{if(t.name===`lane`){this.lane===`jungle`&&t.value!==`jungle`&&m.spell===`smite`&&(m.spell=`flash`),m.lane=this.lane=t.value,this.lane===`jungle`&&(m.spell=`smite`);let e=this.host.querySelector(`[name=spell]`);f(e,m.spell),this.markField(e)}t.name===`spell`&&(m.spell=t.value),this.markField(t),l()}}}),window.addEventListener(`keydown`,e=>{if(!(e.defaultPrevented||document.querySelector(`dialog[open]`)||this.host.hidden||e.target instanceof HTMLInputElement||e.altKey||e.metaKey||e.ctrlKey)){if(this.inHub&&e.key===`Escape`)e.preventDefault(),this.host.querySelector(`[data-back]`)?.click();else if(!c(e.target)){if(e.key===`ArrowLeft`||e.key===`ArrowRight`){let t=e.key===`ArrowLeft`?-1:1;if(this.inHub){let e=y[(y.indexOf(m.mode)+t+y.length)%y.length];this.choose(e),this.host.querySelector(`[data-mode="${e}"]`)?.focus({preventScroll:!0})}else this.offset(t);e.preventDefault()}e.key===`Enter`&&!(e.target instanceof HTMLButtonElement)&&!e.repeat&&(e.preventDefault(),this.host.querySelector(this.inHub?`[data-act=play]`:`[data-act=battlefields]`)?.click())}}})}get inHub(){return document.body.dataset.page===`battlefields`}hide(){this.unwatch?.(),this.unwatch=void 0,this.roomCount=0,this.host.hidden=!0}roomBadge(t){this.roomCount=t;let n=this.host.querySelector(`[data-room-count]`);n&&(n.hidden=!t,n.textContent=String(t),n.setAttribute(`aria-label`,e(m.lang,`${t} 間可加入`,`${t} open rooms`,`${t} 间可加入`)))}markField(e){let t=e.parentElement?.querySelector(`i`);t&&(t.innerHTML=N(e.value,28))}choose(e){if(m.mode!==e){m.mode=e,l();for(let t of this.host.querySelectorAll(`[data-mode]`))t.setAttribute(`aria-pressed`,String(t.dataset.mode===e));this.host.querySelector(`.hub-options`).innerHTML=X(this.lane),this.host.querySelector(`.launch b`).textContent=Z()}}hub(e){e&&(this.entry=e);let t=this.host.querySelector(`.scrollcast`);t&&(this.scroll=t.scrollLeft),this.hide(),this.stage.hide(),this.profile.lang=m.lang,document.body.dataset.page=`battlefields`;let n=this.host.querySelector(`.battlefields`);n?n.querySelector(`.hub-options`).innerHTML=X(this.lane):this.host.innerHTML=le(this.lane),this.host.hidden=!1,this.host.querySelector(`[data-mode][aria-pressed=true]`).focus({preventScroll:!0})}options(){let e={hero:m.hero,team:0,name:m.name,lane:m.mode===`classic`?this.lane:`mid`,spell:m.spell,...this.profile.loadout(m.hero,m.mode,this.lane)};return{mode:m.mode,players:[e],difficulty:m.difficulty,seed:crypto.getRandomValues(new Uint32Array(1))[0],pool:[...d]}}offset(e){this.select(d[(d.indexOf(m.hero)+d.length+e)%d.length])}select(e,t){if(this.sound.heroes.select(e),m.hero===e&&(!t||t===this.lane)){this.stage.salute();return}m.hero=e;let n=this.lane;m.lane=this.lane=t??b[e].lanes[0],m.mode!==`aram`&&n===`jungle`&&this.lane!==`jungle`&&m.spell===`smite`&&(m.spell=`flash`),m.mode===`classic`&&this.lane===`jungle`&&(m.spell=`smite`),l(),this.draw()}status(){let t=this.host.querySelector(`.release`);if(!t)return;let n=m.lang;t.innerHTML=`<i class="${this.offline?`ready`:``}"></i>${this.offline?e(n,`可離線遊玩`,`Offline ready`,`可离线游玩`)+` · `:``}v${o}`,t.querySelector(`i`)?.classList.toggle(`is-armed`,s())}draw(){this.entry=void 0;let n=m,r=n.lang,i=n.hero,a=b[i],o=(t,n,i=t)=>e(r,t,n,i);this.profile.lang=r;let s=[o(`排位紀錄`,`Record`,`排位记录`),o(`備戰`,`Loadout`,`备战`),o(`造型`,`Looks`),o(`存檔`,`Save`,`存档`)];document.documentElement.lang=r===`tw`?`zh-Hant`:r===`cn`?`zh-Hans`:`en`,document.body.dataset.page=`home`,this.host.hidden=!1;let c=this.host.querySelector(`.scrollcast`);c&&(this.scroll=c.scrollLeft);let l=(e,t,n)=>`<button class="round" data-act="${e}" title="${n}" aria-label="${n}">${N(t)}</button>`,u=d.map(e=>`<button data-pick="${e}" aria-label="${t(r,b[e].name)}" aria-pressed="${i===e}" title="${t(r,b[e].name)}">
      <span style="--team:${b[e].color}"><img draggable="false" src="${g(e)}" alt=""></span></button>`).join(``);this.host.innerHTML=`
      <div class="horizon"></div>
      <div class="home-head">
      <header class="brand" aria-label="奶蛙榮耀 · Honor of Milky">
        <div class="sun">${Q}</div>
        <h1 data-copy="${r===`cn`?`奶蛙荣耀`:`奶蛙榮耀`}">${r===`cn`?`奶蛙荣耀`:`奶蛙榮耀`}</h1>
        <span>Honor of Milky</span>
      </header>
      <nav class="tools">${[`rank`,`prep`,`wardrobe`,`backup`].map((e,t)=>{let n=s[t];return`<button data-meta="${e}" aria-label="${n}" title="${n}" data-short="${e===`rank`?o(`紀錄`,`Rank`,`记录`):e===`prep`?o(`備戰`,`Prep`,`备战`):n}">${N([`ranked`,`bag`,`wardrobe`,`save`][t],23)}<span>${n}</span></button>`}).join(``)}</nav>
      <nav class="utility">
        <button class="funds" data-meta="wardrobe">${N(`coin`,21)} ${this.profile.coins}</button>
        <div class="locales" aria-label="Language">${[`tw`,`en`,`cn`].map((e,t)=>`<button data-lang="${e}" aria-pressed="${r===e}">${[`繁`,`EN`,`简`][t]}</button>`).join(``)}</div>
        ${l(`sound`,n.muted?`mute`:`sound`,o(`音效`,`Sound`))}
        ${l(`help`,`help`,o(`戰場指南`,`Field guide`,`战场指南`))}
        ${l(`settings`,`settings`,o(`設定`,`Settings`,`设置`))}
      </nav>
      </div>
      <section class="hero-copy">
        <div class="epithet">${Q}${t(r,a.title)}</div>
        <h2 class="${i===`sigma`?`wide-name`:``}">${t(r,a.name)}</h2>
        <div class="hero-role">${N(a.lanes[0],18)} ${a.lanes.map(e=>t(r,_[e])).join(` / `)}<i></i>${t(r,ee[a.role])}</div>
        <div class="moves"><button data-act="skills" aria-label="${o(`查看技能`,`View abilities`,`查看技能`)}">${[a.passive,...a.skills].map((e,n)=>`<span class="medallion" title="${t(r,e.name)}">${N(i+`-`+(n?n-1:`p`),50)}</span>`).join(``)}</button></div>
        <button data-meta="prep" class="hero-build" aria-label="${o(`編輯出裝`,`Edit build`,`编辑出装`)}">
          ${this.profile.loadout(i,n.mode,this.lane).build.map(e=>`<span data-plan="${e}" title="${t(r,P[e].name)}">${N(`item-`+e,24)}</span>`).join(``)}${N(`right`,17)}
        </button>
      </section>
      <section class="cast" aria-label="${o(`英雄`,`Heroes`)}">
        <button class="gallery" data-act="roster" title="${o(`全部英雄`,`All heroes`)}" aria-label="${o(`全部英雄`,`All heroes`)}">${N(`gallery`)}</button>
        <button data-step="-1"  aria-label="${o(`上一位`,`Previous`)}">${N(`left`)}</button>
        <div class="scrollcast">${u}</div>
        <button data-step="1" aria-label="${o(`下一位`,`Next`)}">${N(`right`)}</button>
      </section>
      ${se(this.profile)}
      <div class="release"></div>
    `,this.status(),this.roomBadge(this.roomCount),this.unwatch??=L(e=>this.roomBadge(e),this.hooks.checkBuild),this.host.querySelector(`.release`).addEventListener(`touchstart`,e=>{e.preventDefault()},{passive:!1});let f=this.host.querySelector(`.scrollcast`);f.scrollLeft=this.scroll;let p=0;f.addEventListener(`wheel`,e=>{e.ctrlKey||Math.abs(e.deltaX)>Math.abs(e.deltaY)||((p||getComputedStyle(f).scrollSnapType!==`none`)&&(f.style.scrollSnapType=`none`,clearTimeout(p),p=window.setTimeout(()=>{f.style.removeProperty(`scroll-snap-type`),p=0},100)),f.scrollLeft+=e.deltaY*(e.deltaMode===1?25:1),e.preventDefault())},{passive:!1});let h=f.querySelector(`[aria-pressed="true"]`);(h.offsetLeft<f.scrollLeft+2||h.offsetLeft+h.offsetWidth>f.scrollLeft+f.clientWidth-2)&&(f.scrollLeft=h.offsetLeft-(f.clientWidth-h.offsetWidth)/2),this.stage.show(i,this.profile.loadout(i))}},$=Math.PI*2;function de(){let e=document.createElement(`canvas`);e.width=e.height=1024;let t=e.getContext(`2d`);t.translate(512,512);let n=t.createRadialGradient(-150,-240,2,0,0,550);n.addColorStop(0,`#fffcea`),n.addColorStop(1,`#d7d1bd`),t.fillStyle=n,t.fillRect(-512,-512,1024,1024);let r=(e,n,r)=>{t.beginPath(),t.arc(0,0,e,0,$),t.strokeStyle=r,t.lineWidth=n,t.stroke()};r(465,72,`#227b7b`),r(465,60,`#14545c`),r(500,12,`#edb662`),r(423,9,`#c08339`),r(407,4,`#b68a4b`),r(306,5,`#ad935a`),r(294,2,`#bea05a`),r(160,4,`#d0b57d`);for(let e=0;e<24;e++)t.beginPath(),t.moveTo(0,300),t.lineTo(0,405),t.strokeStyle=`#af976b`,t.lineWidth=2,t.stroke(),t.beginPath(),t.moveTo(0,446),t.lineTo(38,467),t.lineTo(0,485),t.lineTo(-38,467),t.closePath(),t.fillStyle=e%3==0?`#fff2ac`:`#cf994d`,t.fill(),t.beginPath(),t.moveTo(0,453),t.lineTo(23,466),t.lineTo(0,479),t.lineTo(-23,466),t.closePath(),t.fillStyle=e%3==0?`#41e4dc`:`#307478`,t.fill(),e%3==0&&(t.beginPath(),t.moveTo(0,70),t.quadraticCurveTo(95,195,0,392),t.quadraticCurveTo(-95,195,0,70),t.fillStyle=`#d2b37759`,t.fill(),t.lineWidth=6,t.strokeStyle=`#c09956`,t.stroke(),t.beginPath(),t.moveTo(0,168),t.lineTo(21,228),t.lineTo(0,317),t.lineTo(-21,228),t.closePath(),t.fillStyle=`#f8efd6`,t.fill()),t.rotate($/24);let i=new E(e);return i.colorSpace=j,i.anisotropy=4,i}function et(){let e=new w,t=de(),n=oe(),r=new T({color:0xf0b954,metalness:.42,roughness:.37}),i=new T({color:0xffefd5,roughness:.76}),a=new T({color:1532784,roughness:.42,metalness:.2});function o(t,n,r,i,a){let o=new M(new D(t,n,r,96,1,!0),a);o.position.y=i-r/2,e.add(o)}o(2.07,2.13,.07,0,r),o(2.13,2.11,.1,-.07,i),o(2.11,2.02,.06,-.17,r),o(2.02,1.95,.23,-.23,a),o(1.95,2.05,.07,-.46,r),o(2.05,1.76,.21,-.53,i),o(1.76,1.53,.18,-.74,r),o(1.53,1.1,.72,-.92,a);let s=new M(new ae(2.074,96),new x({map:t}));s.rotation.x=-Math.PI/2,e.add(s);for(let t=0;t<20;t++){let n=$*t/20,i=new M(new C(.12),r);i.position.set(Math.sin(n)*2,-.348,Math.cos(n)*2),i.scale.set(1.7,1.1,.67),i.rotation.y=n,e.add(i)}let c=new M(new S(2.85,1.41),new x({map:n,transparent:!0,opacity:.67,depthWrite:!1}));return c.position.set(.13,.006,.03),c.rotation.x=-Math.PI/2,e.add(c),{root:e,dispose(){H(e),t.dispose(),n.dispose()}}}var tt=class{surface;scene=new O;camera=new A(-1,1,1,-1,.1,45);dais=et();actor;id=`frog`;stamp=``;yaw=.22;throwSpeed=0;pointer;time=0;strike=-10;dirty=!0;onScreen=!1;anchor;observer;heroGroup=new w;constructor(e,t){this.surface=e,this.anchor=t,W(this.scene,!0),this.scene.add(this.dais.root,this.heroGroup),this.observer=new ResizeObserver(()=>this.reframe()),this.observer.observe(t),t.addEventListener(`pointerdown`,e=>{this.pointer={id:e.pointerId,x:e.clientX,start:e.clientX},this.throwSpeed=0,t.setPointerCapture(e.pointerId)}),t.addEventListener(`pointermove`,e=>{if(e.pointerId!==this.pointer?.id)return;let n=(e.clientX-this.pointer.x)*4/t.clientWidth;this.yaw+=n,this.throwSpeed=n*26,this.pointer.x=e.clientX}),t.addEventListener(`lostpointercapture`,e=>{e.pointerId===this.pointer?.id&&(Math.abs(e.clientX-this.pointer.start)<6&&this.salute(),this.pointer=void 0)})}salute(){this.strike=this.time}show(e,t={}){this.onScreen=!0,this.dirty=!0;let n=[e,t.skin,t.accessory].join(`|`);if(n===this.stamp)return;this.stamp=n,this.actor?.dispose(),this.id=e;let r=this.actor=G(e,t);this.heroGroup.add(r.root),this.yaw=e===`sigma`?-.22:.18,this.throwSpeed=0,this.strike=-10;for(let e=0;e<28;e++)r.animate(1/30,this.pose());r.root.updateMatrixWorld(!0);let i=new ie().setFromObject(r.root,!0).getSize(new k),a=Math.min(2.7/r.height,3.18/Math.max(i.x,i.z*.94));r.root.position.x={fish:-.32,veil:-.24,rooster:-.12,dog:-.12,mouse:.11}[e]??0,r.root.scale.setScalar(a)}hide(){this.onScreen=!1}reframe(){this.dirty=!0}pose(){let e=this.time-this.strike,t=e>.42?0:Math.sin(e/.42*Math.PI),n=this.id;return{stance:t?`walk`:n===`frog`||n===`sigma`?`ponder`:n===`powder`?`proud`:`walk`,halt:n===`sigma`?t:0,punch:n===`sigma`?0:t,swing:t*.5,air:t*.35,look:.09*Math.sin(this.time*.84),mouth:t}}draw(e){if(!this.actor||!this.onScreen)return;let{width:t,height:n}=this.surface;if(this.dirty){let e=this.anchor.getBoundingClientRect();if(!e.width||!e.height)return;let r=n>t&&document.body.dataset.page===`home`,i=r?Math.min(e.height/5.1,e.width/4.4):Math.min(e.height/2.7,e.width/3.2);this.dais.root.scale.setScalar(Number(getComputedStyle(this.anchor).getPropertyValue(`--rim-scale`))||1);let a=(r?e.top+e.height/2+.52*i:e.bottom)-n*.5,o=e.left+e.width*.5-t*.5,s=this.camera;s.left=(-t*.5-o)/i,s.right=(t*.5-o)/i,s.top=(n*.5+a)/i,s.bottom=(-n*.5+a)/i,s.position.set(0,2.83,13),s.lookAt(0,0,0),s.updateProjectionMatrix(),this.dirty=!1}this.time+=e,this.pointer||(this.yaw+=e*this.throwSpeed,this.throwSpeed*=Math.exp(-e*6)),this.heroGroup.rotation.y=this.yaw+.057*Math.sin(this.time*.62);let r=this.pose();this.heroGroup.position.y=(r.air??0)*.33,this.actor.animate(e,r),this.surface.gl.render(this.scene,this.camera)}dispose(){this.observer.disconnect(),this.actor?.dispose(),this.dais.dispose()}};export{ue as Home,K as Meta,tt as Showcase,U as Surface};