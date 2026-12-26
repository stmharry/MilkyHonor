import{F as e,H as t,I as n,L as r,N as i,O as a,P as o,R as s,U as c,k as l}from"./index-HP8I4SKX.js";import{i as u,n as d}from"./dialog-CqdbeguE.js";import{t as f}from"./catalog-BTr2Yyo-.js";var p=class{pulse;seen=0;tick=-1;time=0;lastDraw=0;resuming=!1;constructor(e=l){this.pulse=e}update(e,t){if(e.tick<this.tick||e.time<this.time)return;let n=performance.now(),r=t.reconnecting||document.hidden,a=n-this.lastDraw>1e3||e.time-this.time>1,o=this.tick<0||r||a||this.resuming;this.resuming=r||(a||this.resuming)&&e.tick===this.tick,this.tick=e.tick,this.time=e.time,this.lastDraw=n;let s=this.seen,c=!o&&i.haptics&&!i.muted,l=!1,u=0;for(let n=e.events.length-1;n>=0;n--){let r=e.events[n];if(r.id<=0)continue;if(r.id<=s)break;if(this.seen=Math.max(this.seen,r.id),!c||r.time>e.time||e.time-r.time>.35||(r.type===`end`&&e.winner!==null&&(u=.58),e.winner!==null)||(r.type===`tower`&&(u=Math.max(u,.32)),r.source!==t.id||r.team!==t.team)||r.type!==`cast`&&r.type!==`kill`)continue;let i=t.me();if(!i.bot&&i.id===t.id&&i.hero){if(r.type===`cast`){if(r.tag&&r.tag!==i.hero||r.slot!==0&&r.slot!==1&&r.slot!==2)continue}else if(!e.roster.some(e=>e.id===r.target&&e.kind===`hero`&&e.team!==t.team))continue;(r.type===`kill`||r.slot===2)&&(u=Math.max(u,r.type===`kill`?.45:.26)),l=!0}}if(u&&this.pulse(u,u>.5?165:u>.3?95:65),l)try{navigator.vibrate?.(10)}catch{}}};function m(e){let t=Array.from(e.querySelectorAll(`[data-settings-tab]`)),n=e.querySelectorAll(`[role=tabpanel]`),r=e.querySelector(`[role=tablist]`),i=(e,r=!1)=>{t.forEach((t,r)=>{t.setAttribute(`aria-selected`,String(r===e)),t.tabIndex=r===e?0:-1,n[r].hidden=r!==e}),r&&t[e].focus({preventScroll:!0})};t.forEach((e,n)=>{e.onclick=()=>i(n),e.onkeydown=e=>{let r={ArrowRight:1,ArrowDown:1,ArrowLeft:-1,ArrowUp:-1}[e.key];(r||e.key===`Home`||e.key===`End`)&&(e.preventDefault(),e.stopPropagation(),i(e.key===`Home`?0:e.key===`End`?t.length-1:(n+r+t.length)%t.length,!0))}});let a=matchMedia(`(orientation: landscape) and (min-width: 520px)`),o=()=>r.setAttribute(`aria-orientation`,a.matches?`vertical`:`horizontal`);a.addEventListener(`change`,o),e.addEventListener(`close`,()=>a.removeEventListener(`change`,o),{once:!0}),o(),i(0)}function h(l,p,h,g=!1){let _=i.lang,v=(e,t,n=e)=>c(_,e,t,n),y=Object.entries(o),b=function(){try{return a()||typeof navigator.vibrate==`function`}catch{return!1}}(),x=h&&!g?v(`暫停`,`Paused`,`暂停`):v(`設定`,`Settings`,`设置`),S=[[`audio`,`sound`,v(`音訊`,`Audio`,`音频`)],[`display`,`eye`,v(`顯示`,`Display`,`显示`)],[`controls`,`settings`,v(`操作`,`Controls`)]],C=(e,t)=>{let n=Math.round(i[e]*100);return`<label class="pref-volume"><span>${t}</span>
      <input type="range" min="0" max="100" value="${n}" data-level="${e}" aria-label="${t}">
      <output aria-hidden="true">${n}%</output></label>`},w=(e,t)=>`<div id="prefs-${e}" class="pref-pane" role="tabpanel" aria-labelledby="tab-${e}" ${e===`audio`?``:`hidden`}>${t}</div>`,T=u(x,`
    <nav role="tablist" aria-label="${x}">${S.map(([e,t,n])=>`<button type="button" id="tab-${e}" data-settings-tab="${e}" role="tab" aria-controls="prefs-${e}">${f(t,20)}<span>${n}</span></button>`).join(``)}</nav>
    ${w(`audio`,`
      <div class="music-row">
        <div class="music-choice">
          <span class="music-disc" aria-hidden="true"></span>
          <span class="music-title" aria-live="polite" aria-atomic="true"><small></small><strong data-track></strong></span>
          ${f(`right`,15)}
          <select data-track-mode aria-label="${v(`背景音樂`,`Soundtrack`,`背景音乐`)}">
            <option value="auto">${v(`自動輪播（推薦）`,`Auto Rotate (Recommended)`,`自动轮播（推荐）`)}</option>
            ${s.map(e=>`<option value="${e}">${t(_,r[e])}</option>`).join(``)}
          </select>
        </div>
        <button type="button" class="ui-action" data-next-track>${f(`skip`,18)}<span>${v(`下一首`,`Next Track`,`下一首`)}</span></button>
      </div>
      ${C(`music`,v(`音樂`,`Music`,`音乐`))}
      ${C(`effects`,v(`音效`,`Effects`))}
      <div class="pref-switches">
        <label>${v(`靜音`,`Mute`,`静音`)}<input type="checkbox" data-mute ${i.muted?`checked`:``}></label>
        <label>${v(`英雄語音`,`Hero voices`,`英雄语音`)}<input type="checkbox" data-hero-voices ${i.heroVoices?`checked`:``}></label>
      </div>`)}
    ${w(`display`,`
      <label>${v(`畫質`,`Quality`,`画质`)}<select data-quality>${y.map(([e,n])=>`<option value="${e}" ${e===i.quality?`selected`:``}>${t(_,n)}</option>`).join(``)}</select></label>
      <label>${v(`顯示 FPS 與畫質`,`Show FPS & quality`,`显示帧率与画质`)}<input type="checkbox" data-show-fps ${i.showFps?`checked`:``}></label>
      <label><span>${v(`語言`,`Language`,`语言`)}<small>${h?v(`回到大廳後套用`,`Applies on returning home`,`回到大厅后应用`):v(`關閉設定後套用`,`Applies when you close settings`,`关闭设置后应用`)}</small></span>
        <select data-locale aria-label="${v(`語言`,`Language`,`语言`)}">
          <option value="tw" lang="zh-Hant">繁體中文</option><option value="en" lang="en">English</option><option value="cn" lang="zh-Hans">简体中文</option>
        </select>
      </label>
      ${document.fullscreenEnabled?`<button class="ui-action" data-full>${f(`fullscreen`,19)}${v(`全螢幕`,`Fullscreen`,`全屏`)}</button>`:``}
    `)}
    ${w(`controls`,`
      ${h?``:`<label>${v(`暱稱`,`Nickname`,`昵称`)}<input maxlength="14" autocomplete="off" placeholder="${v(`使用英雄名稱`,`Use hero name`,`使用英雄名称`)}"></label>`}
      <label><span>${v(`擊殺與施放技能時震動`,`Vibrate on kills & casts`,`击杀与施放技能时震动`)}
        <small>${b?v(`靜音時停用`,`Off when muted`,`静音时停用`):v(`此裝置不支援`,`Unavailable on this device`,`此设备不支持`)}</small></span>
        <input type="checkbox" data-haptics ${b?i.haptics?`checked`:``:`disabled`}></label>
      <p class="pref-tip">${f(`info`,20)}${v(`拖曳技能瞄準，放手施放。拖至右上角可取消。`,`Drag a skill to aim. Release to cast or drag to the top right to cancel.`,`拖动技能瞄准，松手施放。拖至右上角可取消。`)}</p>
    `)}
    <footer>
      <button class="ui-action" data-guide>${f(`help`,19)}${v(`指南`,`Guide`)}</button>
      ${g?`<small role="status">${v(`連線對戰仍在進行`,`Match in progress`,`连线对战仍在进行`)}</small>`:``}
      ${h?`<button class="ui-action" data-abandon>${v(`離開`,`Leave`,`离开`)}</button>`:``}
      <button class="ui-action bronze" data-dismiss>${h?v(`繼續`,`Resume`,`继续`):v(`完成`,`Done`)}</button>
    </footer>`,`preferences`);m(T);let E=T.querySelector(`[data-locale]`);E.value=_,E.onchange=()=>{i.lang=E.value,e()};let D=T.querySelector(`.music-row`),O=D.querySelector(`[data-track]`),k=D.querySelector(`[data-track-mode]`),A=D.querySelector(`small`),j=p.music.observe(()=>{let{id:e,position:n,count:i,playing:a}=p.music.current;D.classList.toggle(`playing`,a),k.value=p.music.selected;let o=p.music.usingFallback?v(`備用曲目`,`Fallback`,`备用曲目`):k.value===`auto`?v(`自動輪播`,`Auto`,`自动轮播`):v(`單曲循環`,`Repeat`,`单曲循环`),s=a?v(`背景音樂`,`Music`,`背景音乐`):v(`已暫停`,`Paused`,`已暂停`);A.textContent=s+` · `+o+(k.value===`auto`?` · `+n+`/`+i:``),O.dataset.track!==e&&(O.dataset.track=e,O.textContent=t(_,r[e]))});T.addEventListener(`close`,j,{once:!0});let M=()=>{i.musicMode=p.music.selected,e()};k.onchange=()=>{p.music.choose(n(k.value)),M()},D.querySelector(`[data-next-track]`).onclick=()=>{p.music.next(),M()};let N=T.querySelector(`[maxlength]`);N&&(N.value=i.name,N.oninput=()=>{i.name=N.value.trim()});let P=T.querySelector(`[data-quality]`);P.onchange=()=>{i.quality=P.value,l.quality(i.quality)};let F=T.querySelector(`[data-mute]`);F.onchange=()=>{i.muted!==F.checked&&p.toggle()};let I=T.querySelector(`[data-hero-voices]`);I.onchange=()=>{i.heroVoices=I.checked,p.sync(),e()};let L=T.querySelector(`[data-show-fps]`),R=T.querySelector(`[data-haptics]`);L.onchange=()=>{i.showFps=L.checked,e()},R.onchange=()=>{i.haptics=R.checked,e()},T.querySelectorAll(`[data-level]`).forEach(e=>e.oninput=()=>{e.parentElement.querySelector(`output`).textContent=e.value+`%`,i[e.dataset.level]=Number(e.value)/100,i.muted&&(p.toggle(),F.checked=!1),p.sync()}),T.querySelector(`[data-guide]`).onclick=()=>d();let z=T.querySelector(`[data-full]`);return z&&(z.onclick=()=>{(document.fullscreenElement?document.exitFullscreen():document.documentElement.requestFullscreen()).catch(()=>{})}),h&&(T.querySelector(`[data-abandon]`).onclick=()=>{let e=u(v(`離開戰場？`,`Leave match?`,`离开战场？`),`<p>${g?v(`隊友將由電腦接手。`,`A bot will take your place.`,`队友将由电脑接手。`):v(`本局將結束，沒有結算獎勵。`,`This match will end without rewards.`,`本局将结束，没有结算奖励。`)}</p><footer><button data-dismiss>${v(`取消`,`Cancel`)}</button><button class="bronze" data-leave>${v(`確定離開`,`Leave`,`确定离开`)}</button></footer>`);e.querySelector(`[data-leave]`).onclick=()=>{e.close(),T.close(),h()}}),T.addEventListener(`close`,e),T}export{p as n,h as t};