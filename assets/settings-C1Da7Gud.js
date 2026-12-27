import{A as e,B as t,F as n,H as r,I as i,K as a,L as o,R as s,V as c,j as l,q as u,z as d}from"./index-DorV75uO.js";import{i as f,n as p}from"./dialog-7s8eSqQI.js";import{t as m}from"./catalog-BTr2Yyo-.js";var h=class{pulse;seen=0;tick=-1;time=0;lastDraw=0;resuming=!1;constructor(e=l){this.pulse=e}update(e,t){if(e.tick<this.tick||e.time<this.time)return;let r=performance.now(),i=t.reconnecting||document.hidden,a=r-this.lastDraw>1e3||e.time-this.time>1,o=this.tick<0||i||a||this.resuming;this.resuming=i||(a||this.resuming)&&e.tick===this.tick,this.tick=e.tick,this.time=e.time,this.lastDraw=r;let s=this.seen,c=!o&&n.haptics&&!n.muted,l=!1,u=0;for(let n=e.events.length-1;n>=0;n--){let r=e.events[n];if(r.id<=0)continue;if(r.id<=s)break;if(this.seen=Math.max(this.seen,r.id),!c||r.time>e.time||e.time-r.time>.35||(r.type===`end`&&e.winner!==null&&(u=.58),e.winner!==null)||(r.type===`tower`&&(u=Math.max(u,.32)),r.source!==t.id||r.team!==t.team)||r.type!==`cast`&&r.type!==`kill`)continue;let i=t.me();if(!i.bot&&i.id===t.id&&i.hero){if(r.type===`cast`){if(r.tag&&r.tag!==i.hero||r.slot!==0&&r.slot!==1&&r.slot!==2)continue}else if(!e.roster.some(e=>e.id===r.target&&e.kind===`hero`&&e.team!==t.team))continue;(r.type===`kill`||r.slot===2)&&(u=Math.max(u,r.type===`kill`?.45:.26)),l=!0}}if(u&&this.pulse(u,u>.5?165:u>.3?95:65),l)try{navigator.vibrate?.(10)}catch{}}};function g(e){let t=Array.from(e.querySelectorAll(`[data-settings-tab]`)),n=e.querySelectorAll(`[role=tabpanel]`),r=e.querySelector(`[role=tablist]`),i=(e,r=!1)=>{t.forEach((t,r)=>{t.setAttribute(`aria-selected`,String(r===e)),t.tabIndex=r===e?0:-1,n[r].hidden=r!==e}),r&&t[e].focus({preventScroll:!0})};t.forEach((e,n)=>{e.onclick=()=>i(n),e.onkeydown=e=>{let r={ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[e.key];(r||e.key===`Home`||e.key===`End`)&&(e.preventDefault(),e.stopPropagation(),i(e.key===`Home`?0:e.key===`End`?t.length-1:(n+r+t.length)%t.length,!0))}});let a=matchMedia(`(orientation: landscape) and (min-width: 520px)`),o=()=>r.setAttribute(`aria-orientation`,a.matches?`vertical`:`horizontal`);a.addEventListener(`change`,o),e.addEventListener(`close`,()=>a.removeEventListener(`change`,o),{once:!0}),o(),i(0)}function _(l,h,_,v=!1){let y=n.lang,b=(e,t,n=e)=>u(y,e,t,n),x=Object.entries(i),S=function(){try{return e()||typeof navigator.vibrate==`function`}catch{return!1}}(),C=_&&!v?b(`暫停`,`Paused`,`暂停`):b(`設定`,`Settings`,`设置`),w=[[`audio`,`sound`,b(`音訊`,`Audio`,`音频`)],[`display`,`eye`,b(`顯示`,`Display`,`显示`)],[`controls`,`settings`,b(`操作`,`Controls`)]],T=(e,t)=>{let r=Math.round(n[e]*100);return`<label class="pref-volume"><span>${t}</span>
      <input type="range" min="0" max="100" value="${r}" data-level="${e}" aria-label="${t}">
      <output aria-hidden="true">${r}%</output></label>`},E=(e,t)=>`<div id="prefs-${e}" class="pref-pane" role="tabpanel" aria-labelledby="tab-${e}" ${e===`audio`?``:`hidden`}>${t}</div>`,D=f(C,`
    <nav role="tablist" aria-label="${C}">${w.map(([e,t,n])=>`<button type="button" id="tab-${e}" data-settings-tab="${e}" role="tab" aria-controls="prefs-${e}">${m(t,20)}<span>${n}</span></button>`).join(``)}</nav>
    ${E(`audio`,`
      <div class="music-row">
        <div class="music-choice">
          <span class="music-disc" aria-hidden="true"></span>
          <span class="music-title" aria-live="polite" aria-atomic="true"><small></small><strong data-track></strong></span>
          ${m(`right`,15)}
          <select data-track-mode aria-label="${b(`背景音樂`,`Soundtrack`,`背景音乐`)}">
            <option value="auto">${b(`自動輪播（推薦）`,`Auto Rotate (Recommended)`,`自动轮播（推荐）`)}</option>
            ${r.map(e=>`<option value="${e}">${a(y,c[e])}</option>`).join(``)}
          </select>
        </div>
        <button type="button" class="ui-action" data-next-track>${m(`skip`,18)}<span>${b(`下一首`,`Next Track`,`下一首`)}</span></button>
      </div>
      ${T(`music`,b(`音樂`,`Music`,`音乐`))}
      ${T(`effects`,b(`音效`,`Effects`))}
      <div class="pref-switches">
        <label>${b(`靜音`,`Mute`,`静音`)}<input type="checkbox" data-mute ${n.muted?`checked`:``}></label>
        <label>${b(`英雄語音`,`Hero voices`,`英雄语音`)}<input type="checkbox" data-hero-voices ${n.heroVoices?`checked`:``}></label>
      </div>`)}
    ${E(`display`,`
      <label>${b(`畫質`,`Quality`,`画质`)}<select data-quality>${x.map(([e,t])=>`<option value="${e}" ${e===n.quality?`selected`:``}>${a(y,t)}</option>`).join(``)}</select></label>
      <label>${b(`顯示 FPS 與畫質`,`Show FPS & quality`,`显示帧率与画质`)}<input type="checkbox" data-show-fps ${n.showFps?`checked`:``}></label>
      <label><span>${b(`語言`,`Language`,`语言`)}<small>${_?b(`回到大廳後套用`,`Applies on returning home`,`回到大厅后应用`):b(`關閉設定後套用`,`Applies when you close settings`,`关闭设置后应用`)}</small></span>
        <select data-locale aria-label="${b(`語言`,`Language`,`语言`)}">
          <option value="tw" lang="zh-Hant">繁體中文</option><option value="en" lang="en">English</option><option value="cn" lang="zh-Hans">简体中文</option>
        </select>
      </label>
      ${document.fullscreenEnabled?`<button class="ui-action" data-full>${m(`fullscreen`,19)}${b(`全螢幕`,`Fullscreen`,`全屏`)}</button>`:``}
    `)}
    ${E(`controls`,`
      ${_?``:`<label>${b(`暱稱`,`Nickname`,`昵称`)}<input maxlength="14" autocomplete="off" placeholder="${b(`使用英雄名稱`,`Use hero name`,`使用英雄名称`)}"></label>`}
      <label><span>${b(`擊殺與施放技能時震動`,`Vibrate on kills & casts`,`击杀与施放技能时震动`)}
        <small>${S?b(`靜音時停用`,`Off when muted`,`静音时停用`):b(`此裝置不支援`,`Unavailable on this device`,`此设备不支持`)}</small></span>
        <input type="checkbox" data-haptics ${S?n.haptics?`checked`:``:`disabled`}></label>
      <p class="pref-tip">${m(`info`,20)}${b(`拖曳技能瞄準，放手施放。拖至右上角可取消。`,`Drag a skill to aim. Release to cast or drag to the top right to cancel.`,`拖动技能瞄准，松手施放。拖至右上角可取消。`)}</p>
    `)}
    <footer>
      <button class="ui-action" data-guide>${m(`help`,19)}${b(`指南`,`Guide`)}</button>
      ${v?`<small role="status">${b(`連線對戰仍在進行`,`Match in progress`,`连线对战仍在进行`)}</small>`:``}
      ${_?`<button class="ui-action" data-abandon>${b(`離開`,`Leave`,`离开`)}</button>`:``}
      <button class="ui-action bronze" data-dismiss>${_?b(`繼續`,`Resume`,`继续`):b(`完成`,`Done`)}</button>
    </footer>`,`preferences`);g(D);let O=D.querySelector(`[data-locale]`);O.value=y,O.onchange=()=>{n.lang=O.value,o()};let k=D.querySelector(`.music-row`),A=k.querySelector(`[data-track]`),j=k.querySelector(`[data-track-mode]`),M=k.querySelector(`small`),N=h.music.observe(()=>{let{id:e,position:t,count:n,playing:r}=h.music.current;k.classList.toggle(`playing`,r),j.value=h.music.selected;let i=d(e)?b(`結算`,`Result`,`结算`):h.music.usingFallback?b(`備用曲目`,`Fallback`,`备用曲目`):j.value===`auto`?b(`自動輪播`,`Auto`,`自动轮播`):b(`單曲循環`,`Repeat`,`单曲循环`),o=r?b(`背景音樂`,`Music`,`背景音乐`):b(`已暫停`,`Paused`,`已暂停`);M.textContent=o+` · `+i+(!d(e)&&j.value===`auto`?` · `+t+`/`+n:``),A.dataset.track!==e&&(A.dataset.track=e,A.textContent=a(y,d(e)?s[e]:c[e]))});D.addEventListener(`close`,N,{once:!0});let P=()=>{n.musicMode=h.music.selected,o()};j.onchange=()=>{h.music.choose(t(j.value)),P()},k.querySelector(`[data-next-track]`).onclick=()=>{h.music.next(),P()};let F=D.querySelector(`[maxlength]`);F&&(F.value=n.name,F.oninput=()=>{n.name=F.value.trim()});let I=D.querySelector(`[data-quality]`);I.onchange=()=>{n.quality=I.value,l.quality(n.quality)};let L=D.querySelector(`[data-mute]`);L.onchange=()=>{n.muted!==L.checked&&h.toggle()};let R=D.querySelector(`[data-hero-voices]`);R.onchange=()=>{n.heroVoices=R.checked,h.sync(),o()};let z=D.querySelector(`[data-show-fps]`),B=D.querySelector(`[data-haptics]`);z.onchange=()=>{n.showFps=z.checked,o()},B.onchange=()=>{n.haptics=B.checked,o()},D.querySelectorAll(`[data-level]`).forEach(e=>e.oninput=()=>{e.parentElement.querySelector(`output`).textContent=e.value+`%`,n[e.dataset.level]=Number(e.value)/100,n.muted&&(h.toggle(),L.checked=!1),h.sync()}),D.querySelector(`[data-guide]`).onclick=()=>p();let V=D.querySelector(`[data-full]`);return V&&(V.onclick=()=>{(document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()).catch(()=>{})}),_&&(D.querySelector(`[data-abandon]`).onclick=()=>{let e=f(b(`離開戰場？`,`Leave match?`,`离开战场？`),`<p>${v?b(`隊友將由電腦接手。`,`A bot will take your place.`,`队友将由电脑接手。`):b(`本局將結束，沒有結算獎勵。`,`This match will end without rewards.`,`本局将结束，没有结算奖励。`)}</p><footer><button data-dismiss>${b(`取消`,`Cancel`)}</button><button class="bronze" data-leave>${b(`確定離開`,`Leave`,`确定离开`)}</button></footer>`);e.querySelector(`[data-leave]`).onclick=()=>{e.close(),D.close(),_()}}),D.addEventListener(`close`,o),D}export{h as n,_ as t};