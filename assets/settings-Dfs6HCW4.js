import{A as e,B as t,F as n,M as r,N as i,P as a,j as o,z as s}from"./index-V2Rcf5nP.js";import{i as c,n as l}from"./dialog-DoXByHtn.js";import{t as u}from"./catalog-BTr2Yyo-.js";var d=class{seen=0;tick=-1;time=0;lastDraw=0;resuming=!1;update(t,n){if(t.tick<this.tick||t.time<this.time)return;let r=performance.now(),i=n.reconnecting||document.hidden,a=r-this.lastDraw>1e3||t.time-this.time>1,o=this.tick<0||i||a||this.resuming;this.resuming=i||(a||this.resuming)&&t.tick===this.tick,this.tick=t.tick,this.time=t.time,this.lastDraw=r;let s=this.seen,c=!o&&e.haptics&&!e.muted&&t.winner===null;for(let e=t.events.length-1;e>=0;e--){let r=t.events[e];if(r.id<=0)continue;if(r.id<=s)break;if(this.seen=Math.max(this.seen,r.id),!c||r.source!==n.id||r.team!==n.team||r.time>t.time||t.time-r.time>.35||r.type!==`cast`&&r.type!==`kill`)continue;let i=n.me();if(!i.bot&&i.id===n.id&&i.hero){if(r.type===`cast`){if(r.tag&&r.tag!==i.hero||r.slot!==0&&r.slot!==1&&r.slot!==2)continue}else if(!t.roster.some(e=>e.id===r.target&&e.kind===`hero`&&e.team!==n.team))continue;try{navigator.vibrate?.(10)}catch{}return}}}};function f(e){let t=Array.from(e.querySelectorAll(`[data-settings-tab]`)),n=e.querySelectorAll(`[role=tabpanel]`),r=e.querySelector(`[role=tablist]`),i=(e,r=!1)=>{t.forEach((t,r)=>{t.setAttribute(`aria-selected`,String(r===e)),t.tabIndex=r===e?0:-1,n[r].hidden=r!==e}),r&&t[e].focus({preventScroll:!0})};t.forEach((e,n)=>{e.onclick=()=>i(n),e.onkeydown=e=>{let r={ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[e.key];(r||e.key===`Home`||e.key===`End`)&&(e.preventDefault(),e.stopPropagation(),i(e.key===`Home`?0:e.key===`End`?t.length-1:(n+r+t.length)%t.length,!0))}});let a=matchMedia(`(orientation: landscape) and (min-width: 520px)`),o=()=>r.setAttribute(`aria-orientation`,a.matches?`vertical`:`horizontal`);a.addEventListener(`change`,o),e.addEventListener(`close`,()=>a.removeEventListener(`change`,o),{once:!0}),o(),i(0)}function p(d,p,m,h=!1){let g=e.lang,_=(e,n,r=e)=>t(g,e,n,r),v=Object.entries(o),y=function(){try{return typeof navigator.vibrate==`function`}catch{return!1}}(),b=m&&!h?_(`暫停`,`Paused`,`暂停`):_(`設定`,`Settings`,`设置`),x=[[`audio`,`sound`,_(`音訊`,`Audio`,`音频`)],[`display`,`eye`,_(`顯示`,`Display`,`显示`)],[`controls`,`settings`,_(`操作`,`Controls`)]],S=(t,n)=>{let r=Math.round(e[t]*100);return`<label class="pref-volume"><span>${n}</span>
      <input type="range" min="0" max="100" value="${r}" data-level="${t}" aria-label="${n}">
      <output aria-hidden="true">${r}%</output></label>`},C=(e,t)=>`<div id="prefs-${e}" class="pref-pane" role="tabpanel" aria-labelledby="tab-${e}" ${e===`audio`?``:`hidden`}>${t}</div>`,w=c(b,`
    <nav role="tablist" aria-label="${b}">${x.map(([e,t,n])=>`<button type="button" id="tab-${e}" data-settings-tab="${e}" role="tab" aria-controls="prefs-${e}">${u(t,20)}<span>${n}</span></button>`).join(``)}</nav>
    ${C(`audio`,`
      <div class="music-row">
        <div class="music-choice">
          <span class="music-disc" aria-hidden="true"></span>
          <span class="music-title" aria-live="polite" aria-atomic="true"><small></small><strong data-track></strong></span>
          ${u(`right`,15)}
          <select data-track-mode aria-label="${_(`背景音樂`,`Soundtrack`,`背景音乐`)}">
            <option value="auto">${_(`自動輪播（推薦）`,`Auto Rotate (Recommended)`,`自动轮播（推荐）`)}</option>
            ${n.map(e=>`<option value="${e}">${s(g,a[e])}</option>`).join(``)}
          </select>
        </div>
        <button type="button" class="ui-action" data-next-track>${u(`skip`,18)}<span>${_(`下一首`,`Next Track`,`下一首`)}</span></button>
      </div>
      ${S(`music`,_(`音樂`,`Music`,`音乐`))}
      ${S(`effects`,_(`音效`,`Effects`))}
      <div class="pref-switches">
        <label>${_(`靜音`,`Mute`,`静音`)}<input type="checkbox" data-mute ${e.muted?`checked`:``}></label>
        <label>${_(`英雄語音`,`Hero voices`,`英雄语音`)}<input type="checkbox" data-hero-voices ${e.heroVoices?`checked`:``}></label>
      </div>`)}
    ${C(`display`,`
      <label>${_(`畫質`,`Quality`,`画质`)}<select data-quality>${v.map(([t,n])=>`<option value="${t}" ${t===e.quality?`selected`:``}>${s(g,n)}</option>`).join(``)}</select></label>
      <label>${_(`顯示 FPS 與畫質`,`Show FPS & quality`,`显示帧率与画质`)}<input type="checkbox" data-show-fps ${e.showFps?`checked`:``}></label>
      <label><span>${_(`語言`,`Language`,`语言`)}<small>${m?_(`回到大廳後套用`,`Applies on returning home`,`回到大厅后应用`):_(`關閉設定後套用`,`Applies when you close settings`,`关闭设置后应用`)}</small></span>
        <select data-locale aria-label="${_(`語言`,`Language`,`语言`)}">
          <option value="tw" lang="zh-Hant">繁體中文</option><option value="en" lang="en">English</option><option value="cn" lang="zh-Hans">简体中文</option>
        </select>
      </label>
      ${document.fullscreenEnabled?`<button class="ui-action" data-full>${u(`fullscreen`,19)}${_(`全螢幕`,`Fullscreen`,`全屏`)}</button>`:``}
    `)}
    ${C(`controls`,`
      ${m?``:`<label>${_(`暱稱`,`Nickname`,`昵称`)}<input maxlength="14" autocomplete="off" placeholder="${_(`使用英雄名稱`,`Use hero name`,`使用英雄名称`)}"></label>`}
      <label><span>${_(`擊殺與施放技能時震動`,`Vibrate on kills & casts`,`击杀与施放技能时震动`)}
        <small>${y?_(`靜音時停用`,`Off when muted`,`静音时停用`):_(`此裝置不支援`,`Unavailable on this device`,`此设备不支持`)}</small></span>
        <input type="checkbox" data-haptics ${y?e.haptics?`checked`:``:`disabled`}></label>
      <p class="pref-tip">${u(`info`,20)}${_(`拖曳技能瞄準，放手施放。拖至右上角可取消。`,`Drag a skill to aim. Release to cast or drag to the top right to cancel.`,`拖动技能瞄准，松手施放。拖至右上角可取消。`)}</p>
    `)}
    <footer>
      <button class="ui-action" data-guide>${u(`help`,19)}${_(`指南`,`Guide`)}</button>
      ${h?`<small role="status">${_(`連線對戰仍在進行`,`Match in progress`,`连线对战仍在进行`)}</small>`:``}
      ${m?`<button class="ui-action" data-abandon>${_(`離開`,`Leave`,`离开`)}</button>`:``}
      <button class="ui-action bronze" data-dismiss>${m?_(`繼續`,`Resume`,`继续`):_(`完成`,`Done`)}</button>
    </footer>`,`preferences`);f(w);let T=w.querySelector(`[data-locale]`);T.value=g,T.onchange=()=>{e.lang=T.value,r()};let E=w.querySelector(`.music-row`),D=E.querySelector(`[data-track]`),O=E.querySelector(`[data-track-mode]`),k=E.querySelector(`small`),A=p.music.observe(()=>{let{id:e,position:t,count:n,playing:r}=p.music.current;E.classList.toggle(`playing`,r),O.value=p.music.selected;let i=p.music.usingFallback?_(`備用曲目`,`Fallback`,`备用曲目`):O.value===`auto`?_(`自動輪播`,`Auto`,`自动轮播`):_(`單曲循環`,`Repeat`,`单曲循环`),o=r?_(`背景音樂`,`Music`,`背景音乐`):_(`已暫停`,`Paused`,`已暂停`);k.textContent=o+` · `+i+(O.value===`auto`?` · `+t+`/`+n:``),D.dataset.track!==e&&(D.dataset.track=e,D.textContent=s(g,a[e]))});w.addEventListener(`close`,A,{once:!0});let j=()=>{e.musicMode=p.music.selected,r()};O.onchange=()=>{p.music.choose(i(O.value)),j()},E.querySelector(`[data-next-track]`).onclick=()=>{p.music.next(),j()};let M=w.querySelector(`[maxlength]`);M&&(M.value=e.name,M.oninput=()=>{e.name=M.value.trim()});let N=w.querySelector(`[data-quality]`);N.onchange=()=>{e.quality=N.value,d.quality(e.quality)};let P=w.querySelector(`[data-mute]`);P.onchange=()=>{e.muted!==P.checked&&p.toggle()};let F=w.querySelector(`[data-hero-voices]`);F.onchange=()=>{e.heroVoices=F.checked,p.sync(),r()};let I=w.querySelector(`[data-show-fps]`),L=w.querySelector(`[data-haptics]`);I.onchange=()=>{e.showFps=I.checked,r()},L.onchange=()=>{e.haptics=L.checked,r()},w.querySelectorAll(`[data-level]`).forEach(t=>t.oninput=()=>{t.parentElement.querySelector(`output`).textContent=t.value+`%`,e[t.dataset.level]=Number(t.value)/100,e.muted&&(p.toggle(),P.checked=!1),p.sync()}),w.querySelector(`[data-guide]`).onclick=()=>l();let R=w.querySelector(`[data-full]`);return R&&(R.onclick=()=>{(document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()).catch(()=>{})}),m&&(w.querySelector(`[data-abandon]`).onclick=()=>{let e=c(_(`離開戰場？`,`Leave match?`,`离开战场？`),`<p>${h?_(`隊友將由電腦接手。`,`A bot will take your place.`,`队友将由电脑接手。`):_(`本局將結束，沒有結算獎勵。`,`This match will end without rewards.`,`本局将结束，没有结算奖励。`)}</p><footer><button data-dismiss>${_(`取消`,`Cancel`)}</button><button class="bronze" data-leave>${_(`確定離開`,`Leave`,`确定离开`)}</button></footer>`);e.querySelector(`[data-leave]`).onclick=()=>{e.close(),w.close(),m()}}),w.addEventListener(`close`,r),w}export{d as n,p as t};