import{B as e,L as t,R as n,at as r,it as i}from"./index-DrGEA6Xc.js";import{A as a,F as o,I as s,N as c,P as l,t as u}from"./heroes-Bc7a9iDh.js";import"./items-MncZ2s3u.js";import{n as d,r as f,t as p}from"./looks-BqyeJrEf.js";import{a as m,c as h,i as g,l as _,n as v,o as y,r as b,s as x,t as S,u as C}from"./cosmetics-CSBQUPTf.js";import{a as w,i as T,r as E,t as D}from"./catalog-mLvb53CU.js";import{i as O,n as k,r as A,t as j}from"./graphics-DK3NIV9R.js";import{a as M,c as N,i as P,l as F,o as I,s as L}from"./profile-D0YD0k-x.js";var R=[`damage`,`taken`,`earned`,`healed`,`towers`],z={damage:[`輸出`,`Damage`,`输出`],taken:[`承傷`,`Taken`,`承伤`],earned:[`經濟`,`Gold`,`经济`],healed:[`治療`,`Heals`,`治疗`],towers:[`推塔`,`Towers`,`推塔`]},B=(e,t)=>t>0?Math.min(100,Math.max(0,e*100/t)):0;function V(e,t){let n=[0,0],r=0;for(let i of e){let e=Math.round(i.score[t]);n[i.team]+=e,r=Math.max(r,e)}return{totals:n,max:r}}var H=e=>[r(e,`我方`,`Allies`),r(e,`敵方`,`Enemies`,`敌方`)],U=e=>Math.floor(e/60)+`:`+String(Math.floor(e)%60).padStart(2,`0`),W=e=>e>0?`+`+e:String(e);function G(e,t,n){let[r,a]=H(e);return`<section class="compare"><h4><span>${r}</span><span>${a}</span></h4>${R.map(r=>{let{totals:a}=V(t,r),o=a[n],s=a[1-n];return`<div class="compare-row" data-compare="${r}">
      <b>${o}</b><span>${i(e,z[r])}</span><b>${s}</b>
      <i aria-hidden="true" class="split${o+s?``:` empty-total`}" style="--share:${B(o,o+s)}%"></i>
    </div>`}).join(``)}</section>`}function ee(e,t){let n=e.map(e=>t===0?e.blue-e.red:e.red-e.blue),r=1;for(let e of n)r=Math.max(r,Math.abs(e));let i=e[0]?.time??0,a=e.at(-1)?.time??0,o=[],s=[],c=[],l=``,u=0,d=0,f=()=>{l&&(d===u?c.push(l+`h.1`):(o.push(l),s.push(l+`V50H`+u+`Z`)))};for(let t=0;t<e.length;t++){let o=Math.round(1e3*(e[t].time-i)/Math.max(a-i,.01))/2,s=Math.round(500-452*n[t]/r)/10;!t||e[t].time-e[t-1].time>7.5?(f(),l=`M`,u=o):l+=`L`,l+=o+` `+s,d=o}return f(),{start:i,end:a,line:o.join(``),area:s.join(``),isolated:c.join(``),lead:n.at(-1)??0,peak:r}}function te(e,t,n){if(!t||t.length<2)return``;let{start:i,end:a,line:o,area:s,isolated:c,lead:l}=ee(t,n),u=r(e,`經濟差`,`Gold lead`,`经济差`),[d,f]=H(e);return`<section class="gold-plot">
    <h4>${u}<strong class="${l<0?`loss`:`win`}">${W(l)}</strong></h4>
    <svg role="img" aria-label="${u} · ${U(i)} – ${U(a)} · ${W(l)}" viewBox="0 0 500 100" preserveAspectRatio="none">
      <defs><linearGradient id="mh-lead" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="100">
        <stop offset=".5" stop-color="var(--us)"/><stop offset=".5" stop-color="var(--them)"/>
      </linearGradient></defs>
      <path d="M0 22H500 M0 78H500" stroke="currentColor" opacity=".11" vector-effect="non-scaling-stroke"/>
      <path d="M0 50H500" stroke="currentColor" opacity=".5" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/>
      <path class="lead-area" d="${s}" fill="url(#mh-lead)" opacity=".3"/>
      <path class="lead-line" d="${o+c}" fill="none" stroke="url(#mh-lead)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
    </svg>
    <div><time>${U(i)}</time><b>${d}</b><b>${f}</b><time>${U(a)}</time></div>
  </section>`}function ne(e,t){if(t.length<2)return``;let n=[...t].reverse(),i=n.filter(e=>e.won).length,a=n.map(e=>(e.kills+e.assists)/Math.max(1,e.deaths)),o=Math.max(...a,1),s=a.map((e,t)=>(2+296*t/(a.length-1)).toFixed(1)+`,`+(35-32*e/o).toFixed(1)),c=r(e,`勝`,`W`,`胜`),l=r(e,`敗`,`L`,`败`),u=n.map(e=>`<i class="${e.won?`won`:`lost`}"></i>`).join(``),d=n.map(e=>e.won?c:l).join(` `);return`<section class="recent-form">
    <div><b>${i}${c} · ${n.length-i}${l}</b>
      <i class="split" style="--share:${B(i,n.length)}%" aria-hidden="true"></i>
      <div role="img" aria-label="${d}" class="form-marks">${u}</div>
    </div>
    <div><b>${r(e,`近期 KDA`,`Recent KDA`,`近期 KDA`)}</b>
      <svg role="img" aria-label="KDA · ${a.map(e=>e.toFixed(1)).join(`, `)}" viewBox="0 0 300 38" preserveAspectRatio="none">
        <path d="M2 38L${s.join(` `)}V38Z" fill="currentColor" opacity=".1"/>
        <polyline points="${s.join(` `)}" stroke="currentColor" stroke-width="2" stroke-linejoin="round" fill="none" vector-effect="non-scaling-stroke"/>
      </svg>
    </div>
  </section>`}var K={rank:[`排位紀錄`,`Ranked record`,`排位记录`],prep:[`備戰`,`Loadouts`,`备战`],wardrobe:[`造型間`,`Wardrobe`,`造型间`]},re={all:[`全部裝備`,`All items`,`全部装备`],boots:[`鞋子`,`Boots`,`鞋子`],physical:[`物攻`,`Attack`,`物攻`],magic:[`法術`,`Magic`,`法术`],defense:[`防禦`,`Defense`,`防御`],jungle:[`打野`,`Jungle`,`打野`],support:[`輔助`,`Support`,`辅助`],parts:[`零件`,`Parts`,`零件`]},ie={force:[`物攻 +5`,`AD +5`,`物攻 +5`],magic:[`法強 +8`,`AP +8`,`法强 +8`],health:[`生命 +65`,`HP +65`,`生命 +65`],speed:[`移速 +0.12 米/秒`,`Speed +0.12 m/s`,`移速 +0.12 米/秒`],haste:[`冷卻縮減 +3%`,`Cooldown −3%`,`冷却缩减 +3%`],guard:[`物防、魔防 +4`,`Armor & MR +4`,`物防、魔防 +4`]},ae={force:`sword`,magic:`crystal`,health:`heart`,speed:`roam`,haste:`clock`,guard:`shield`},oe=[[`強攻`,`Striker`,`强攻`],[`法師`,`Caster`,`法师`],[`坦克`,`Tank`,`坦克`],[`遊走`,`Roamer`,`游走`]],q=[[`輸出`,`Damage`,`输出`],[`承傷`,`Taken`,`承伤`],[`參團`,`Teamfight`,`参团`],[`發育`,`Gold`,`发育`],[`推塔`,`Towers`,`推塔`],[`KDA`,`KDA`,`KDA`]],J=e=>e.replaceAll(`&`,`&amp;`).replaceAll(`<`,`&lt;`).replaceAll(`>`,`&gt;`).replaceAll(`"`,`&quot;`),Y=e=>Math.floor(e/60)+`:`+String(e%60).padStart(2,`0`),X=e=>[e.kills,e.deaths,e.assists].join(` / `),Z=e=>e?`<b class="medal">${e}</b>`:``,Q=(e,t=!1)=>`<b class="coin">${w(`coin`,18)}${t?`+`:``}${e}</b>`,$=e=>`aria-pressed="${e}"`,se=class{profile;language;portrait;preview;tab;hero;close;receipt;rematch;arena;seat;stageControls;root;actions=[];secondary=!1;resultTab=`report`;metric=`damage`;slot=0;group=`all`;look={};lookSlot=`skin`;ownedOnly=!1;constructor(e,n,r,i,a,o,s,c,l,u,d=`classic`,f,p){this.profile=n,this.language=r,this.portrait=i,this.preview=a,this.tab=o,this.hero=s,this.close=c,this.receipt=l,this.rematch=u,this.arena=d,this.seat=f,this.stageControls=p,this.root=e.ownerDocument.createElement(`dialog`),e.append(this.root),this.root.className=`mh-meta mh-`+o,this.root.addEventListener(`cancel`,e=>{e.preventDefault(),this.close()}),this.root.onclick=e=>{let t=e.target.closest(`button[data-act]`);t&&!t.disabled&&this.actions[Number(t.dataset.act)]?.()},o===`wardrobe`&&(this.root.onkeydown=e=>{if(!(e.target instanceof HTMLButtonElement)||!e.target.hasAttribute(`data-look-slot`)||e.key!==`ArrowLeft`&&e.key!==`ArrowRight`)return;e.preventDefault();let t=[...this.root.querySelectorAll(`[data-look-slot]`)],n=e.key===`ArrowRight`?1:-1,r=t[(t.indexOf(e.target)+n+t.length)%t.length];r.focus(),r.click()}),this.root.onchange=e=>{let n=e.target;n instanceof HTMLButtonElement&&n.hasAttribute(`data-look-owned`)&&this.filterOwned(n.getAttribute(`aria-checked`)===`true`),t(n)&&(n.name===`hero`&&this.choose(n.value),n.name===`group`&&(this.group=n.value,this.render(!0)))}}mount(){this.choose(this.hero),this.root.showModal()}dispose(){this.root.close(),this.root.remove()}choose(e){this.hero=e,this.slot=0,this.group=`all`,this.tab===`wardrobe`&&(this.look=p(this.profile.loadout(e)),this.preview(e,this.look)),this.render(!0)}w=e=>i(this.language(),e);t=(e,t,n=e)=>r(this.language(),e,t,n);img(e){return`<img class="face" draggable="false" alt="" src="${J(this.portrait(e))}">`}button(e,t,n=``,r=``){return`<button type="button" class="${n}" data-act="${this.actions.push(t)-1}" ${r}>${e}</button>`}heroSelect(){return n(this.t(`英雄`,`Hero`),`name="hero"`,a.map(e=>({value:e,label:this.w(u[e].name),mark:this.img(e)})),this.hero)}tabs(e,t){return`<div class="tabs">${[e,t].map((e,t)=>this.button(e,()=>{this.secondary=!!t,this.slot=0,this.render(!0)},``,$(this.secondary===!!t))).join(``)}</div>`}render(n=!1){let r=this.root.querySelector(`[data-scroll]`)?.scrollTop??0,i=this.root.querySelector(`:focus`),a=i?.dataset.act?`[data-act="${i.dataset.act}"]`:t(i)?`.game-picker[name="${i.getAttribute(`name`)}"]`:i?.matches(`[data-look-owned]`)?`[data-look-owned]`:``;this.actions=[];let{tab:o,t:s,w:c,receipt:l}=this,u=o===`result`?this.resultTab===`report`?s(`結算`,`Results`,`结算`):this.outcome(l.won):c(K[o]),d={rank:`ranked`,prep:`bag`,wardrobe:`wardrobe`,result:`score`}[o],f=s(`僅看已擁有`,`Owned only`,`仅看已拥有`),p=l?this.resultTabs():o===`prep`?this.heroSelect():o===`wardrobe`?`<label class="owned-filter">${f}${e(f,`data-look-owned`,this.ownedOnly)}</label>`:``,m=this.profile.status===`saved`?``:this.profile.status===`memory`?s(`無法儲存，進度僅暫存於記憶體。`,`Storage unavailable. Progress is temporary.`,`无法保存，进度仅暂存于内存。`):s(`無法讀取存檔，新進度僅暫存於記憶體。`,`Unreadable save. New progress is temporary.`,`无法读取存档，新进度仅暂存于内存。`),h=`<header><h2 class="${l&&!l.won?`loss`:``}">${w(d)}${u}</h2>
      ${p}${l?``:Q(this.profile.save.coins)}
      ${this.button(w(`close`,21),this.close,`close`,`aria-label="${s(`關閉`,`Close`,`关闭`)}"`)}
    </header>`,g=o===`wardrobe`?this.wardrobeStage():``,_=o===`rank`?this.record():o===`prep`?this.prep():o===`wardrobe`?this.wardrobe():this.result(l);this.root.setAttribute(`aria-label`,u),this.root.lang=this.language()===`en`?`en`:this.language()===`tw`?`zh-Hant`:`zh-Hans`,this.root.innerHTML=`${g}<div class="surface">${h}${m?`<div class="warning" role="status">${m}</div>`:``}${_}</div>`,g&&this.bindStage();let v=this.root.querySelector(`[data-scroll]`);if(v&&!n&&(v.scrollTop=r),a&&this.root.open){let e=this.root.querySelector(a);g&&e?.matches(`:disabled`)?this.root.querySelector(`[data-look-slot][aria-pressed=true]`)?.focus():e?.focus({preventScroll:!0})}}outcome(e){return e?this.t(`勝利`,`Victory`,`胜利`):this.t(`落敗`,`Defeat`,`落败`)}mode(e){return(e.ranked?this.t(`排位`,`Ranked`)+` · `:``)+(e.mode===`duel`?`1v1`:e.mode===`aram`?this.t(`大亂鬥`,`ARAM`,`大乱斗`):`5v5`)}change(e){return e.ranked?e.protected?w(`shield`,18)+this.t(`保星`,`Protected`):(e.delta>0?`+`:``)+e.delta+w(`star`,17):``}record(){let{t:e,w:t}=this,{stars:n,history:r,protection:i}=this.profile.save,a=N(n),o=I(n),s=a===L.length-1,c=r.length?Math.round(r.filter(e=>e.won).length/r.length*100)+`%`:`—`,l=r.map(e=>{let n=new Date(e.at);return`<div class="match">
        ${this.img(e.hero)}
        <div><strong>${t(u[e.hero].name)}</strong><small>${this.mode(e)}</small></div>
        <div><b class="${e.won?`win`:`loss`}">${this.outcome(e.won)}</b> ${Z(e.medal)}
        <small>${X(e)}</small></div>
        <div><span>${this.change(e)}</span><small>${Q(e.reward,!0)}</small></div>
        <div><span>${Y(e.seconds)}</span><small>${n.getMonth()+1}/${n.getDate()}</small></div>
      </div>`}).join(``);return`<main class="record">
      <section class="ladder">
        ${j(a)}
        <h3>${t(L[a])}</h3>
        <div class="stars">${s?w(`star`)+o:Array.from({length:5},(e,t)=>`<span class="${t<o?``:`dim`}">${w(`star`)}</span>`).join(``)}</div>
        ${s?``:`<small>${e(`再贏`,`Win`,`再赢`)} ${5-o} ${e(`場晉級`,`to reach`,`场晋级`)} ${t(L[a+1])}</small>`}
        <div class="shield">${w(`shield`,20)} ${e(`保星值`,`Protection`)} ${i}/100</div>
        <div class="protection" role="meter" aria-label="${e(`保星值`,`Protection`)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${i}"><i style="width:${i}%"></i></div>
        <small>${e(`排位勝 +25、敗 +10。集滿 100 抵銷一次掉星。`,`Ranked wins add 25, losses add 10. At 100, keep your next lost star.`,`排位胜 +25、败 +10。集满 100 抵消一次掉星。`)}</small>
      </section>
      <section class="history">
        <h4>${w(`clock`,19)} ${e(`近期戰績`,`Recent games`,`近期战绩`)} · ${r.length}
        <small>${e(`勝率`,`Wins`,`胜率`)} ${c}</small></h4>
        <div class="scroll" data-scroll>${ne(this.language(),r)}${l||`<div class="empty">${w(`classic`,42)}
          ${e(`完成第一場對戰，留下你的紀錄。`,`Finish a match to start your record.`,`完成第一场对战，留下你的记录。`)}</div>`}</div>
      </section>
    </main>`}buildPicker(){let{hero:e,profile:t,t:n,w:r}=this,i=t.presetIndex(e),a=(n,r)=>this.button(`<span aria-hidden="true">${r===i?w(`check`,14):``}</span>${n}`,()=>{r!==i&&t.choosePreset(e,r)&&this.render()},``,`data-preset="${r}" ${$(r===i)}`),o=D(e,this.arena).map(({name:e},t)=>a(r(e),t));return t.hasCustom(e)&&o.push(a(n(`自訂`,`Custom`,`自定义`),-1)),`<div class="build-picker" role="group" aria-label="${n(`出裝方案`,`Item builds`,`出装方案`)}">${o.join(``)}</div>`}prep(){let{w:e,t,hero:r,slot:i}=this,{build:a,runes:o}=this.profile.loadout(r,this.arena,this.seat?.hero===r?this.seat.lane:void 0),s=()=>{this.secondary?this.profile.prepareRunes(r,P(r).runes):this.profile.choosePreset(r,0),this.slot=0,this.group=`all`,this.render(!0)},l=this.arena===`duel`?`1v1`:this.arena===`aram`?t(`大亂鬥`,`ARAM`,`大乱斗`):`5v5`,u=[];this.secondary||u.push(t(`點選方案立即套用`,`Tap a build to equip`,`点击方案立即应用`)),this.profile.status===`saved`&&u.push(t(`自動儲存`,`Auto-save`,`自动保存`));let d=`<div class="tools prep-tools">${this.img(r)}
      ${this.tabs(w(`bag`,17)+t(`出裝`,`Items`,`出装`),w(`rune`,17)+t(`銘文`,`Arcana`,`铭文`))}
      <small>${l}<span>${u.map(e=>` · `+e).join(``)}</span></small>
      ${this.button(t(`恢復推薦`,`Reset`,`恢复推荐`),s)}
    </div>`,f=e=>()=>{this.slot=e,this.render()},p=t=>w(ae[t],22)+e(ie[t]);if(this.secondary){let n=M.map((t,n)=>this.button(e(oe[n]),()=>{this.profile.prepareRunes(r,t),this.render()},``,$(t.every((e,t)=>o[t]===e)))).join(``),a=c.map(e=>this.button(p(e),()=>{o[i]=e,this.profile.prepareRunes(r,o),this.render()},`rune`,$(e===o[i]))).join(``);return d+`<main class="scroll rune-page">
        <div class="three">${o.map((e,t)=>this.button(`<b>${t+1}</b>${p(e)}`,f(t),`rune`,$(t===i))).join(``)}</div>
        <div class="tools">${t(`預設`,`Preset`,`预设`)} ${n}</div>
        <small>${t(`選擇欄位後點選銘文，可重複裝備。`,`Choose a slot, then an Arcana bonus. Duplicate bonuses stack.`,`选择栏位后点击铭文，可重复装备。`)}</small>
        <div class="three">${a}</div>
      </main>`}let m=e=>{let n=i+e,s=e>0?t(`延後`,`Move later`,`延后`):t(`提前`,`Move earlier`);return this.button(w(e>0?`right`:`left`,18),()=>{n<0||n>=a.length||([a[i],a[n]]=[a[n],a[i]],this.profile.prepare(r,a,o),this.slot=n,this.render())},`shift`,`data-shift="${e}" title="${s}" aria-label="${s}" ${n<0||n>=a.length?`disabled`:``}`)},h=T[a[i]],g=a.map((t,n)=>this.button(`<b>${n+1}</b>${w(`item-`+t,38)}<span>${e(T[t].name)}</span>`,f(n),`slot`,$(n===i)+` data-slot-id="`+t+`"`)).join(``),_=Object.entries(re).map(([t,n])=>({value:t,label:e(n)})),v=E.filter(e=>e.id!==`empty`&&(this.group===`all`||e.group===this.group)).map(n=>{let s=a.slice();s[i]=n.id;let c=F(s);return this.button(`${w(`item-`+n.id,32)}<span>${e(n.name)}<small>${c?Q(n.price):w(`lock`,14)+t(`裝備衝突`,`Conflict`,`装备冲突`)}</small></span>`,()=>{n!==h&&this.profile.prepare(r,s,o)&&this.render()},`item`,$(n===h)+` data-gear="`+n.id+`"`+(c?``:` disabled`))}).join(``),y=`<div class="detail">
        ${n(t(`分類`,`Category`,`分类`),`name="group"`,_,this.group)}
        ${m(-1)}${m(1)}
        <div class="scroll" tabindex="0"><strong>${i+1} · ${e(h.name)}</strong> ${e(h.desc)}</div>
      </div>`;return d+this.buildPicker()+`<div class="six">${g}</div>
      <div class="gear-browser">
        ${y}
        <small class="build-hint">${t(`選擇欄位，用箭頭排序或點裝備替換。修改會存為所有模式共用的自訂方案。`,`Select a slot, then move it or replace its item. Edits save to Custom for all modes.`,`选择栏位，用箭头排序或点击装备替换。修改会存为所有模式共用的自定义方案。`)}</small>
        <main class="scroll catalog" data-scroll>${v}</main>
      </div>`}filterOwned(e){if(this.ownedOnly=e,e){let e=this.profile.loadout(this.hero);for(let t of[`skin`,...o]){let n=this.look[t];n&&!this.profile.save.owned.includes(n)&&(this.look=_(this.look,t,e[t]??(t===`skin`?`classic`:`none`)))}this.preview(this.hero,this.look)}this.render(!0)}wardrobeStage(){let{t:e,stageControls:t}=this,n=(e,n)=>this.button(w(e<0?`left`:`right`,18),()=>t?.rotate(e*Math.PI/4),``,`aria-label="${n}"`);return`<div class="fitting">
      ${this.heroSelect()}
      <div data-wardrobe-stage aria-hidden="true" title="${e(`拖曳旋轉 360°`,`Drag to rotate 360°`,`拖动旋转 360°`)}"></div>
      <div class="pose-controls">
        ${n(-1,e(`向左轉`,`Rotate left`,`向左转`))}
        ${this.button(e(`擺姿勢`,`Pose`,`摆姿势`),()=>t?.salute(),``,`data-wardrobe-pose`)}
        ${n(1,e(`向右轉`,`Rotate right`,`向右转`))}
      </div>
    </div>`}bindStage(){let e=this.root.querySelector(`[data-wardrobe-stage]`),t=this.stageControls;if(!t)return;let n;e.onpointerdown=t=>{n||t.button!==0||(e.setPointerCapture(t.pointerId),n={id:t.pointerId,x:t.clientX,y:t.clientY,moved:!1})},e.onpointermove=r=>{if(!n||r.pointerId!==n.id)return;let i=r.clientX-n.x;!n.moved&&Math.hypot(i,r.clientY-n.y)<6||(n.moved=!0,n.x=r.clientX,t.rotate(i*2*Math.PI/e.clientWidth))},e.onpointerup=e=>{n?.id===e.pointerId&&(n.moved||t.salute(),n=void 0)},e.onlostpointercapture=e=>{n?.id===e.pointerId&&(n=void 0)}}wardrobe(){let{t:e,w:t,hero:n,look:r,profile:i,lookSlot:a,ownedOnly:c}=this,{owned:u}=i.save,p=e=>{this.look=e,this.preview(n,e),this.render()},T=v.map(e=>{let n=e===`presets`?w(`star`,18):e===`skin`?O(r.skin??`classic`):k(r[e]??`none`);return this.button(`<span class="slot-art">${n}</span>${t(C[e])}`,()=>{this.lookSlot=e,this.render(!0)},``,`data-look-slot="${e}" ${$(a===e)}`)}).join(``),E=t=>t?Q(t):`<small class="win">${w(`check`,14)}${e(`已擁有`,`Owned`,`已拥有`)}</small>`,D=()=>b.filter(({look:e})=>!c||g(u,e)).map(({id:e,name:n,look:a})=>{let s=d(a).map(e=>t(S[e])).join(` · `),c=O(a.skin??`classic`)+o.map(e=>k(a[e]??`none`)).join(``);return this.button(`<span class="set-art">${c}</span>${t(n)}${E(i.cost(a))}`,()=>p(a),`outfit`,`data-look-item="${e}" ${$(f(r,a))} title="${J(s)}"`)}).join(``),A=e=>{let n=r[e]??(e===`skin`?`classic`:`none`),i=(i,a)=>{let o=i===`none`||u.includes(i)?0:m[i];if(c&&o)return``;let s=i===`none`?``:x[i],l=s?`<span class="grade">${t(h[s])}</span>`:``;return this.button(`<span class="piece-art">${a}</span>
           <span>${t(S[i])}<span class="piece-info">${l}${E(o)}</span></span>`,()=>p(_(r,e,i)),`piece`,`data-look-item="${i}" data-rarity="${s}" ${$(n===i)}`)};return e===`skin`?l.map(e=>i(e,O(e))).join(``):[`none`,...s[e]].map(e=>i(e,k(e))).join(``)},j=f(i.loadout(n),r),M=i.cost(r),N=i.save.coins>=M,P=j?e(`已裝備`,`Equipped`,`已装备`):N?M?e(`解鎖並裝備`,`Unlock & equip`,`解锁并装备`):e(`裝備`,`Equip`,`装备`):e(`金幣不足`,`Need coins`,`金币不足`),F=()=>{i.equip(n,r)&&this.render()},I=d(r).filter(e=>!u.includes(e)).length,L=M?`<small>${e(`共 ${I} 件`,I===1?`1 item`:`${I} items`,`共 ${I} 件`)}</small>${Q(M)}`:`<small>${e(`解鎖後全英雄共用`,`Unlocks for all heroes`,`解锁后全英雄共用`)}</small>`,R=`data-look-apply aria-describedby="wardrobe-total"`+(j||!N?` disabled`:``),z=`<footer>
      ${this.button(`<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="currentColor">
      <g transform="rotate(-12 12 12)">
        <rect x="3" y="3" width="18" height="18" rx="4" stroke="currentColor" stroke-width="2" fill="none"/>
        <path stroke="currentColor" stroke-width="3" stroke-linecap="round" d="M8 8h0M16 8h0M12 12h0M8 16h0M16 16h0"/>
      </g></svg>`+e(`隨機穿搭`,`Random`,`随机穿搭`),()=>p(y(c?u:void 0)),``,`data-look-random`)}
      <div class="look-total" id="wardrobe-total" role="status">${L}</div>
      ${this.button(P,F,`primary`,R)}
    </footer>`,B=a===`presets`?D():A(a);return`<div class="tabs" role="group" aria-label="${t(K.wardrobe)}">${T}</div>
      <main class="scroll boutique" data-scroll aria-label="${t(C[a])}">
        ${B||`<p>${e(`尚未擁有完整套裝`,`No complete outfits owned yet`,`尚未拥有完整套装`)}</p>`}
      </main>${z}`}resultTabs(){let{t:e}=this,t={report:e(`戰報`,`Report`,`战报`),charts:e(`圖表`,`Charts`,`图表`),teams:e(`全場`,`Teams`,`全场`)};return`<div class="tabs">${[`report`,`charts`,`teams`].map(e=>this.button(t[e],()=>{this.resultTab=e,this.render(!0)},``,`data-result-tab="${e}" ${$(this.resultTab===e)}`)).join(``)}</div>`}playerName(e){return e.bot||!e.name?this.w(u[e.hero].name):J(e.name)}playerChart(e){let{t,w:n,metric:r}=this,{totals:i,max:a}=V(e.players,r),o=R.map(e=>this.button(n(z[e]),()=>{this.metric=e,this.render()},``,`data-metric="${e}" ${$(r===e)}`)).join(``),s=[e.me.team,1-e.me.team].map((n,o)=>{let s=o?t(`敵方`,`Enemies`,`敌方`):t(`我方`,`Allies`),c=i[n],l=e.players.filter(e=>e.team===n).map(t=>{let n=Math.round(t.score[r]),i=this.playerName(t);return`<div class="player-bar${e.me.id===t.id?` personal`:``}" data-standing="${t.id}">
          ${this.img(t.hero)}
          <div class="bar-id"><bdi title="${i}">${i}</bdi>${Z(t.medal)}</div>
          <div class="bar-gauge" aria-hidden="true"><i style="width:${B(n,a)}%"></i></div>
          <strong>${n}</strong><small>${+B(n,c).toFixed(1)}%</small>
        </div>`}).join(``);return`<section class="${o?`foes`:`allies`}"><h4>${s} <span>${c}</span></h4>${l}</section>`}).join(``);return`<main class="player-charts"><div role="group" aria-label="${n(z[r])}" class="chart-controls">${o}</div>
      <div class="chart-teams scroll" data-scroll>${s}</div></main>`}result(e){let{match:t,me:n}=e,{t:r,w:i}=this,{stars:a,protection:o}=this.profile.save,s=`<div class="summary"><b>${this.mode(t)}</b>
      <span class="win">${e.kills[n.team]}</span> / <span class="loss">${e.kills[1-n.team]}</span>
      ${w(`clock`,16)} ${Y(t.seconds)} ${Q(t.reward,!0)}</div>`,c=`<footer>
      ${this.button(w(`exit`,18)+r(`回大廳`,`Lobby`,`回大厅`),this.close)}
      ${this.button(w(`play`,18)+r(`再來一局`,`Play again`,`再来一局`),this.rematch,`primary`,`data-rematch`)}
    </footer>`;if(this.resultTab===`charts`)return s+this.playerChart(e)+c;if(this.resultTab===`teams`){let t=new Map(R.map(t=>[t,V(e.players,t).max])),a=(e,n)=>{let r=Math.round(e.score[n]);return`<td data-stat="${n}" style="--share:${B(r,t.get(n))}%">${r}</td>`},o=[n.team,1-n.team].map((t,o)=>{let s=e.players.filter(e=>e.team===t),c=o?r(`敵方`,`Enemies`,`敌方`):r(`我方`,`Allies`);return`<tbody class="${o?`foes`:`allies`}">
          <tr class="team-label"><td colspan="9">${c} · ${e.kills[t]}</td></tr>${s.map(e=>`<tr class="${e.id===n.id?`personal`:``}"><td><div>${this.img(e.hero)}
            <span><bdi>${this.playerName(e)}</bdi><small>${e.bot?`AI`:e.name?i(u[e.hero].name):e.id===n.id?r(`你`,`You`):r(`玩家`,`Player`)}</small></span>
            ${Z(e.medal)}</div></td><td>${X(e.score)}</td>
            ${a(e,`damage`)}${a(e,`taken`)}<td>${e.values[2]}%</td>
            ${a(e,`earned`)}${a(e,`towers`)}${a(e,`healed`)}<td>${e.score.lastHits}</td></tr>`).join(``)}</tbody>`}).join(``);return s+`<main class="scroll board" data-scroll><table>
        <thead><tr><th>${r(`玩家`,`Player`)}</th><th>K / D / A</th>
        ${q.slice(0,5).map(e=>`<th>${i(e)}</th>`).join(``)}
        <th>${r(`治療`,`Heals`,`治疗`)}</th><th>${r(`尾刀`,`CS`)}</th></tr></thead>
        ${o}</table></main>`+c}let l=t.ranked?`<div class="shield">${w(`ranked`,20)} ${i(L[N(a)])} ${I(a)} · ${this.change(t)}</div>
      <small>${r(`保星值`,`Protection`)} ${o}/100</small>`:``;return s+`<main class="overview scroll" data-scroll>
      <section class="hero-result">
        <b class="verdict${e.won?``:` loss`}">${this.outcome(e.won)}</b>
        ${this.img(n.hero)}
        <h3>${i(u[n.hero].name)} ${Z(n.medal)}</h3>
        <strong>${X(t)}</strong>${l}
      </section>
      ${A(q.map(i),n.values,n.axes)}
      <div class="team-summary">
        ${G(this.language(),e.players,n.team)}
        ${te(this.language(),e.gold,n.team)}
      </div>
      </main>`+c}};export{se as Panels};