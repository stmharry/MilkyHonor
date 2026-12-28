import{I as e,L as t,it as n,rt as r,z as i}from"./index-7tSlE925.js";import{A as a,F as o,I as s,N as c,P as l,t as u}from"./heroes-Bc7a9iDh.js";import"./items-MncZ2s3u.js";import{n as d,r as f,t as p}from"./looks-BqyeJrEf.js";import{a as m,c as h,i as g,l as _,n as v,o as y,r as ee,s as te,t as b,u as x}from"./cosmetics-CSBQUPTf.js";import{a as S,i as C,r as w,t as T}from"./catalog-mLvb53CU.js";import{i as E,n as D,r as O,t as k}from"./graphics-DK3NIV9R.js";import{a as A,c as j,i as M,l as N,o as P,s as F}from"./profile-W1UaFLff.js";import{t as I}from"./account-prK2--O6.js";var L=[`damage`,`taken`,`earned`,`healed`,`towers`],R={damage:[`輸出`,`Damage`,`输出`],taken:[`承傷`,`Taken`,`承伤`],earned:[`經濟`,`Gold`,`经济`],healed:[`治療`,`Heals`,`治疗`],towers:[`推塔`,`Towers`,`推塔`]},z=(e,t)=>t>0?Math.min(100,Math.max(0,e*100/t)):0;function B(e,t){let n=[0,0],r=0;for(let i of e){let e=Math.round(i.score[t]);n[i.team]+=e,r=Math.max(r,e)}return{totals:n,max:r}}var V=e=>[n(e,`我方`,`Allies`),n(e,`敵方`,`Enemies`,`敌方`)],H=e=>Math.floor(e/60)+`:`+String(Math.floor(e)%60).padStart(2,`0`),U=e=>e>0?`+`+e:String(e);function W(e,t,n){let[i,a]=V(e);return`<section class="compare"><h4><span>${i}</span><span>${a}</span></h4>${L.map(i=>{let{totals:a}=B(t,i),o=a[n],s=a[1-n];return`<div class="compare-row" data-compare="${i}">
      <b>${o}</b><span>${r(e,R[i])}</span><b>${s}</b>
      <i aria-hidden="true" class="split${o+s?``:` empty-total`}" style="--share:${z(o,o+s)}%"></i>
    </div>`}).join(``)}</section>`}function ne(e,t){let n=e.map(e=>t===0?e.blue-e.red:e.red-e.blue),r=1;for(let e of n)r=Math.max(r,Math.abs(e));let i=e[0]?.time??0,a=e.at(-1)?.time??0,o=[],s=[],c=[],l=``,u=0,d=0,f=()=>{l&&(d===u?c.push(l+`h.1`):(o.push(l),s.push(l+`V50H`+u+`Z`)))};for(let t=0;t<e.length;t++){let o=Math.round(1e3*(e[t].time-i)/Math.max(a-i,.01))/2,s=Math.round(500-452*n[t]/r)/10;!t||e[t].time-e[t-1].time>7.5?(f(),l=`M`,u=o):l+=`L`,l+=o+` `+s,d=o}return f(),{start:i,end:a,line:o.join(``),area:s.join(``),isolated:c.join(``),lead:n.at(-1)??0,peak:r}}function re(e,t,r){if(!t||t.length<2)return``;let{start:i,end:a,line:o,area:s,isolated:c,lead:l}=ne(t,r),u=n(e,`經濟差`,`Gold lead`,`经济差`),[d,f]=V(e);return`<section class="gold-plot">
    <h4>${u}<strong class="${l<0?`loss`:`win`}">${U(l)}</strong></h4>
    <svg role="img" aria-label="${u} · ${H(i)} – ${H(a)} · ${U(l)}" viewBox="0 0 500 100" preserveAspectRatio="none">
      <defs><linearGradient id="mh-lead" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="100">
        <stop offset=".5" stop-color="var(--us)"/><stop offset=".5" stop-color="var(--them)"/>
      </linearGradient></defs>
      <path d="M0 22H500 M0 78H500" stroke="currentColor" opacity=".11" vector-effect="non-scaling-stroke"/>
      <path d="M0 50H500" stroke="currentColor" opacity=".5" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/>
      <path class="lead-area" d="${s}" fill="url(#mh-lead)" opacity=".3"/>
      <path class="lead-line" d="${o+c}" fill="none" stroke="url(#mh-lead)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
    </svg>
    <div><time>${H(i)}</time><b>${d}</b><b>${f}</b><time>${H(a)}</time></div>
  </section>`}function ie(e,t){if(t.length<2)return``;let r=[...t].reverse(),i=r.filter(e=>e.won).length,a=r.map(e=>(e.kills+e.assists)/Math.max(1,e.deaths)),o=Math.max(...a,1),s=a.map((e,t)=>(2+296*t/(a.length-1)).toFixed(1)+`,`+(35-32*e/o).toFixed(1)),c=n(e,`勝`,`W`,`胜`),l=n(e,`敗`,`L`,`败`),u=r.map(e=>`<i class="${e.won?`won`:`lost`}"></i>`).join(``),d=r.map(e=>e.won?c:l).join(` `);return`<section class="recent-form">
    <div><b>${i}${c} · ${r.length-i}${l}</b>
      <i class="split" style="--share:${z(i,r.length)}%" aria-hidden="true"></i>
      <div role="img" aria-label="${d}" class="form-marks">${u}</div>
    </div>
    <div><b>${n(e,`近期 KDA`,`Recent KDA`,`近期 KDA`)}</b>
      <svg role="img" aria-label="KDA · ${a.map(e=>e.toFixed(1)).join(`, `)}" viewBox="0 0 300 38" preserveAspectRatio="none">
        <path d="M2 38L${s.join(` `)}V38Z" fill="currentColor" opacity=".1"/>
        <polyline points="${s.join(` `)}" stroke="currentColor" stroke-width="2" stroke-linejoin="round" fill="none" vector-effect="non-scaling-stroke"/>
      </svg>
    </div>
  </section>`}var G={rank:[`對戰紀錄`,`Match record`,`对战记录`],prep:[`備戰`,`Loadouts`,`备战`],wardrobe:[`造型間`,`Wardrobe`,`造型间`]},ae={all:[`全部裝備`,`All items`,`全部装备`],boots:[`鞋子`,`Boots`,`鞋子`],physical:[`物攻`,`Attack`,`物攻`],magic:[`法術`,`Magic`,`法术`],defense:[`防禦`,`Defense`,`防御`],jungle:[`打野`,`Jungle`,`打野`],support:[`輔助`,`Support`,`辅助`],parts:[`零件`,`Parts`,`零件`]},oe={force:[`物攻 +5`,`AD +5`,`物攻 +5`],magic:[`法強 +8`,`AP +8`,`法强 +8`],health:[`生命 +65`,`HP +65`,`生命 +65`],speed:[`移速 +0.12 米/秒`,`Speed +0.12 m/s`,`移速 +0.12 米/秒`],haste:[`冷卻縮減 +3%`,`Cooldown −3%`,`冷却缩减 +3%`],guard:[`物防、魔防 +4`,`Armor & MR +4`,`物防、魔防 +4`]},se={force:`sword`,magic:`crystal`,health:`heart`,speed:`roam`,haste:`clock`,guard:`shield`},ce=[[`強攻`,`Striker`,`强攻`],[`法師`,`Caster`,`法师`],[`坦克`,`Tank`,`坦克`],[`遊走`,`Roamer`,`游走`]],K=[[`輸出`,`Damage`,`输出`],[`承傷`,`Taken`,`承伤`],[`參團`,`Teamfight`,`参团`],[`發育`,`Gold`,`发育`],[`推塔`,`Towers`,`推塔`],[`KDA`,`KDA`,`KDA`]],q=e=>e.replaceAll(`&`,`&amp;`).replaceAll(`<`,`&lt;`).replaceAll(`>`,`&gt;`).replaceAll(`"`,`&quot;`),J=e=>Math.floor(e/60)+`:`+String(e%60).padStart(2,`0`),Y=e=>[e.kills,e.deaths,e.assists].join(` / `),X=e=>e?`<b class="medal">${e}</b>`:``,Z=(e,t=!1)=>`<b class="coin">${S(`coin`,18)}${t?`+`:``}${e}</b>`,Q=e=>`aria-pressed="${e}"`,$=()=>I.state.enabled&&!I.state.user,le=`<img src="./google-g.svg" alt="" width="18" height="18">`,ue=class{profile;language;portrait;preview;tab;hero;close;receipt;rematch;arena;seat;stageControls;root;actions=[];secondary=!1;resultTab=`report`;metric=`damage`;slot=0;group=`all`;look={};lookSlot=`skin`;ownedOnly=!1;unlocking=!1;unlockFailed=!1;stopAccount;constructor(t,n,r,i,a,o,s,c,l,u,d=`classic`,f,p){this.profile=n,this.language=r,this.portrait=i,this.preview=a,this.tab=o,this.hero=s,this.close=c,this.receipt=l,this.rematch=u,this.arena=d,this.seat=f,this.stageControls=p,this.root=t.ownerDocument.createElement(`dialog`),t.append(this.root),this.root.className=`mh-meta mh-`+o,this.root.addEventListener(`cancel`,e=>{e.preventDefault(),this.close()}),this.root.onclick=e=>{let t=e.target.closest(`button[data-act]`);t&&!t.disabled&&this.actions[Number(t.dataset.act)]?.()},o===`wardrobe`&&(this.root.onkeydown=e=>{if(!(e.target instanceof HTMLButtonElement)||!e.target.hasAttribute(`data-look-slot`)||e.key!==`ArrowLeft`&&e.key!==`ArrowRight`)return;e.preventDefault();let t=[...this.root.querySelectorAll(`[data-look-slot]`)],n=e.key===`ArrowRight`?1:-1,r=t[(t.indexOf(e.target)+n+t.length)%t.length];r.focus(),r.click()}),this.root.onchange=t=>{let n=t.target;n instanceof HTMLButtonElement&&n.hasAttribute(`data-look-owned`)&&this.filterOwned(n.getAttribute(`aria-checked`)===`true`),e(n)&&(n.name===`hero`&&this.choose(n.value),n.name===`group`&&(this.group=n.value,this.render(!0)))}}mount(){if(this.choose(this.hero),this.tab!==`prep`){let e=()=>$()?I.state.phase:void 0,t=()=>this.tab===`result`?this.receipt?.onlineId&&I.lastRanked?.id:this.profile.save,n=e(),r=t();this.stopAccount=I.subscribe(()=>{(e()!==n||t()!==r)&&(n=e(),r=t(),this.root.open&&!this.unlocking&&this.render())})}this.root.showModal()}dispose(){this.stopAccount?.(),this.root.close(),this.root.remove()}choose(e){this.hero=e,this.slot=0,this.group=`all`,this.tab===`wardrobe`&&(this.unlockFailed=!1,this.look=p(this.profile.loadout(e)),this.preview(e,this.look)),this.render(!0)}w=e=>r(this.language(),e);t=(e,t,r=e)=>n(this.language(),e,t,r);img(e){return`<img class="face" draggable="false" alt="" src="${q(this.portrait(e))}">`}button(e,t,n=``,r=``){return`<button type="button" class="${n}" data-act="${this.actions.push(t)-1}" ${r}>${e}</button>`}heroSelect(){return t(this.t(`英雄`,`Hero`),`name="hero"`,a.map(e=>({value:e,label:this.w(u[e].name),mark:this.img(e)})),this.hero)}tabs(e,t){return`<div class="tabs">${[e,t].map((e,t)=>this.button(e,()=>{this.secondary=!!t,this.slot=0,this.render(!0)},``,Q(this.secondary===!!t))).join(``)}</div>`}render(t=!1){let n=this.root.querySelector(`[data-scroll]`)?.scrollTop??0,r=this.root.querySelector(`:focus`),a=r?.dataset.act?`[data-act="${r.dataset.act}"]`:e(r)?`.game-picker[name="${r.getAttribute(`name`)}"]`:r?.matches(`[data-look-owned]`)?`[data-look-owned]`:``;this.actions=[];let{tab:o,t:s,w:c,receipt:l}=this,u=o===`result`?this.resultTab===`report`?s(`結算`,`Results`,`结算`):this.outcome(l.won):c(G[o]),d={rank:`ranked`,prep:`bag`,wardrobe:`wardrobe`,result:`score`}[o],f=s(`僅看已擁有`,`Owned only`,`仅看已拥有`),p=l?this.resultTabs():o===`prep`?this.heroSelect():o===`wardrobe`?`<label class="owned-filter">${f}${i(f,`data-look-owned`,this.ownedOnly)}</label>`:``,m=this.profile.status===`saved`?``:this.profile.status===`memory`?s(`無法儲存，進度僅暫存於記憶體。`,`Storage unavailable. Progress is temporary.`,`无法保存，进度仅暂存于内存。`):s(`無法讀取存檔，新進度僅暫存於記憶體。`,`Unreadable save. New progress is temporary.`,`无法读取存档，新进度仅暂存于内存。`),h=`<header><h2 class="${l&&!l.won?`loss`:``}">${S(d)}${u}</h2>
      ${p}${!l&&!$()?Z(this.profile.save.coins):``}
      ${this.button(S(`close`,21),this.close,`close`,`aria-label="${s(`關閉`,`Close`,`关闭`)}"`)}
    </header>`,g=o===`wardrobe`?this.wardrobeStage():``,_=o===`rank`?this.record():o===`prep`?this.prep():o===`wardrobe`?this.wardrobe():this.result(l);this.root.setAttribute(`aria-label`,u),this.root.lang=this.language()===`en`?`en`:this.language()===`tw`?`zh-Hant`:`zh-Hans`,this.root.innerHTML=`${g}<div class="surface">${h}${m?`<div class="warning" role="status">${m}</div>`:``}${_}</div>`,g&&this.bindStage();let v=this.root.querySelector(`[data-scroll]`);if(v&&!t&&(v.scrollTop=n),a&&this.root.open){let e=this.root.querySelector(a);g&&e?.matches(`:disabled`)?this.root.querySelector(`[data-look-slot][aria-pressed=true]`)?.focus():e?.focus({preventScroll:!0})}}outcome(e){return e?this.t(`勝利`,`Victory`,`胜利`):this.t(`落敗`,`Defeat`,`落败`)}mode(e){return(e.ranked?this.t(`排位練習`,`Practice`,`排位练习`)+` · `:``)+(e.mode===`duel`?`1v1`:e.mode===`aram`?this.t(`大亂鬥`,`ARAM`,`大乱斗`):`5v5`)}change(e){return e.protected?S(`shield`,18)+this.t(`保星`,`Protected`):(e.delta>0?`+`:``)+e.delta+S(`star`,17)}record(){let{t:e,w:t}=this,{stars:n,history:r,protection:i}=this.profile.save,a=j(n),o=P(n),s=a===F.length-1,c=r.length?Math.round(r.filter(e=>e.won).length/r.length*100)+`%`:`—`,l=r.map(e=>{let n=new Date(e.at);return`<div class="match">
        ${this.img(e.hero)}
        <div><strong>${t(u[e.hero].name)}</strong><small>${this.mode(e)}</small></div>
        <div><b class="${e.won?`win`:`loss`}">${this.outcome(e.won)}</b> ${X(e.medal)}
        <small>${Y(e)}</small></div>
        <div><span>${e.ranked?this.change(e):``}</span>${$()?``:`<small>${Z(e.reward,!0)}</small>`}</div>
        <div><span>${J(e.seconds)}</span><small>${n.getMonth()+1}/${n.getDate()}</small></div>
      </div>`}).join(``);return`<main class="record">
      <section class="ladder">
        ${k(a)}
        <h3>${e(`練習`,`Practice`,`练习`)} · ${t(F[a])}</h3>
        <div class="stars">${s?S(`star`)+o:Array.from({length:5},(e,t)=>`<span class="${t<o?``:`dim`}">${S(`star`)}</span>`).join(``)}</div>
        ${s?``:`<small>${e(`再贏`,`Win`,`再赢`)} ${5-o} ${e(`場晉級`,`to reach`,`场晋级`)} ${t(F[a+1])}</small>`}
        <div class="shield">${S(`shield`,20)} ${e(`保星值`,`Protection`)} ${i}/100</div>
        <div class="protection" role="meter" aria-label="${e(`保星值`,`Protection`)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${i}"><i style="width:${i}%"></i></div>
        <small>${e(`練習勝 +25、敗 +10。集滿 100 抵銷一次掉星。`,`Practice wins add 25, losses add 10. At 100, keep your next lost star.`,`练习胜 +25、败 +10。集满 100 抵消一次掉星。`)}</small>
      </section>
      <section class="history">
        <h4>${S(`clock`,19)} ${e(`近期戰績`,`Recent games`,`近期战绩`)} · ${r.length}
        <small>${e(`勝率`,`Wins`,`胜率`)} ${c}</small></h4>
        <div class="scroll" data-scroll>${ie(this.language(),r)}${l||`<div class="empty">${S(`classic`,42)}
          ${e(`完成第一場對戰，留下你的紀錄。`,`Finish a match to start your record.`,`完成第一场对战，留下你的记录。`)}</div>`}</div>
      </section>
    </main>`}buildPicker(){let{hero:e,profile:t,t:n,w:r}=this,i=t.presetIndex(e),a=(n,r)=>this.button(`<span aria-hidden="true">${r===i?S(`check`,14):``}</span>${n}`,()=>{r!==i&&t.choosePreset(e,r)&&this.render()},``,`data-preset="${r}" ${Q(r===i)}`),o=T(e,this.arena).map(({name:e},t)=>a(r(e),t));return t.hasCustom(e)&&o.push(a(n(`自訂`,`Custom`,`自定义`),-1)),`<div class="build-picker" role="group" aria-label="${n(`出裝方案`,`Item builds`,`出装方案`)}">${o.join(``)}</div>`}prep(){let{w:e,t:n,hero:r,slot:i}=this,{build:a,runes:o}=this.profile.loadout(r,this.arena,this.seat?.hero===r?this.seat.lane:void 0),s=()=>{this.secondary?this.profile.prepareRunes(r,M(r).runes):this.profile.choosePreset(r,0),this.slot=0,this.group=`all`,this.render(!0)},l=this.arena===`duel`?`1v1`:this.arena===`aram`?n(`大亂鬥`,`ARAM`,`大乱斗`):`5v5`,u=[];this.secondary||u.push(n(`點選方案立即套用`,`Tap a build to equip`,`点击方案立即应用`)),this.profile.status===`saved`&&u.push(n(`自動儲存`,`Auto-save`,`自动保存`));let d=`<div class="tools prep-tools">${this.img(r)}
      ${this.tabs(S(`bag`,17)+n(`出裝`,`Items`,`出装`),S(`rune`,17)+n(`銘文`,`Arcana`,`铭文`))}
      <small>${l}<span>${u.map(e=>` · `+e).join(``)}</span></small>
      ${this.button(n(`恢復推薦`,`Reset`,`恢复推荐`),s)}
    </div>`,f=e=>()=>{this.slot=e,this.render()},p=t=>S(se[t],22)+e(oe[t]);if(this.secondary){let t=A.map((t,n)=>this.button(e(ce[n]),()=>{this.profile.prepareRunes(r,t),this.render()},``,Q(t.every((e,t)=>o[t]===e)))).join(``),a=c.map(e=>this.button(p(e),()=>{o[i]=e,this.profile.prepareRunes(r,o),this.render()},`rune`,Q(e===o[i]))).join(``);return d+`<main class="scroll rune-page">
        <div class="three">${o.map((e,t)=>this.button(`<b>${t+1}</b>${p(e)}`,f(t),`rune`,Q(t===i))).join(``)}</div>
        <div class="tools">${n(`預設`,`Preset`,`预设`)} ${t}</div>
        <small>${n(`選擇欄位後點選銘文，可重複裝備。`,`Choose a slot, then an Arcana bonus. Duplicate bonuses stack.`,`选择栏位后点击铭文，可重复装备。`)}</small>
        <div class="three">${a}</div>
      </main>`}let m=e=>{let t=i+e,s=e>0?n(`延後`,`Move later`,`延后`):n(`提前`,`Move earlier`);return this.button(S(e>0?`right`:`left`,18),()=>{t<0||t>=a.length||([a[i],a[t]]=[a[t],a[i]],this.profile.prepare(r,a,o),this.slot=t,this.render())},`shift`,`data-shift="${e}" title="${s}" aria-label="${s}" ${t<0||t>=a.length?`disabled`:``}`)},h=C[a[i]],g=a.map((t,n)=>this.button(`<b>${n+1}</b>${S(`item-`+t,38)}<span>${e(C[t].name)}</span>`,f(n),`slot`,Q(n===i)+` data-slot-id="`+t+`"`)).join(``),_=Object.entries(ae).map(([t,n])=>({value:t,label:e(n)})),v=w.filter(e=>e.id!==`empty`&&(this.group===`all`||e.group===this.group)).map(t=>{let s=a.slice();s[i]=t.id;let c=N(s);return this.button(`${S(`item-`+t.id,32)}<span>${e(t.name)}<small>${c?Z(t.price):S(`lock`,14)+n(`裝備衝突`,`Conflict`,`装备冲突`)}</small></span>`,()=>{t!==h&&this.profile.prepare(r,s,o)&&this.render()},`item`,Q(t===h)+` data-gear="`+t.id+`"`+(c?``:` disabled`))}).join(``),y=`<div class="detail">
        ${t(n(`分類`,`Category`,`分类`),`name="group"`,_,this.group)}
        ${m(-1)}${m(1)}
        <div class="scroll" tabindex="0"><strong>${i+1} · ${e(h.name)}</strong> ${e(h.desc)}</div>
      </div>`;return d+this.buildPicker()+`<div class="six">${g}</div>
      <div class="gear-browser">
        ${y}
        <small class="build-hint">${n(`選擇欄位，用箭頭排序或點裝備替換。修改會存為所有模式共用的自訂方案。`,`Select a slot, then move it or replace its item. Edits save to Custom for all modes.`,`选择栏位，用箭头排序或点击装备替换。修改会存为所有模式共用的自定义方案。`)}</small>
        <main class="scroll catalog" data-scroll>${v}</main>
      </div>`}filterOwned(e){if(this.unlockFailed=!1,this.ownedOnly=e,e){let e=this.profile.loadout(this.hero);for(let t of[`skin`,...o]){let n=this.look[t];n&&!this.profile.save.owned.includes(n)&&(this.look=_(this.look,t,e[t]??(t===`skin`?`classic`:`none`)))}this.preview(this.hero,this.look)}this.render(!0)}wardrobeStage(){let{t:e,stageControls:t}=this,n=(e,n)=>this.button(S(e<0?`left`:`right`,18),()=>t?.rotate(e*Math.PI/4),``,`aria-label="${n}"`);return`<div class="fitting">
      ${this.heroSelect()}
      <div data-wardrobe-stage aria-hidden="true" title="${e(`拖曳旋轉 360°`,`Drag to rotate 360°`,`拖动旋转 360°`)}"></div>
      <div class="pose-controls">
        ${n(-1,e(`向左轉`,`Rotate left`,`向左转`))}
        ${this.button(e(`擺姿勢`,`Pose`,`摆姿势`),()=>t?.salute(),``,`data-wardrobe-pose`)}
        ${n(1,e(`向右轉`,`Rotate right`,`向右转`))}
      </div>
    </div>`}bindStage(){let e=this.root.querySelector(`[data-wardrobe-stage]`),t=this.stageControls;if(!t)return;let n;e.onpointerdown=t=>{n||t.button!==0||(e.setPointerCapture(t.pointerId),n={id:t.pointerId,x:t.clientX,y:t.clientY,moved:!1})},e.onpointermove=r=>{if(!n||r.pointerId!==n.id)return;let i=r.clientX-n.x;!n.moved&&Math.hypot(i,r.clientY-n.y)<6||(n.moved=!0,n.x=r.clientX,t.rotate(i*2*Math.PI/e.clientWidth))},e.onpointerup=e=>{n?.id===e.pointerId&&(n.moved||t.salute(),n=void 0)},e.onlostpointercapture=e=>{n?.id===e.pointerId&&(n=void 0)}}async applyLook(e,t){if(this.unlocking)return;if(!this.profile.cost(t)||!I.state.enabled){this.profile.equip(e,t)&&this.render();return}if(!I.state.user)return I.signIn();this.unlocking=!0,this.unlockFailed=!1,this.render();let n=!1;try{n=await I.unlock(e,t)}catch{}finally{this.unlocking=!1,this.unlockFailed=!n&&e===this.hero&&f(t,this.look),this.root.open&&this.render()}}wardrobe(){let{t:e,w:t,hero:n,look:r,profile:i,lookSlot:a,ownedOnly:c}=this,{owned:u}=i.save,p=e=>{this.unlockFailed=!1,this.look=e,this.preview(n,e),this.render()},C=v.map(e=>{let n=e===`presets`?S(`star`,18):e===`skin`?E(r.skin??`classic`):D(r[e]??`none`);return this.button(`<span class="slot-art">${n}</span>${t(x[e])}`,()=>{this.lookSlot=e,this.render(!0)},``,`data-look-slot="${e}" ${Q(a===e)}`)}).join(``),w=t=>t?Z(t):`<small class="win">${S(`check`,14)}${e(`已擁有`,`Owned`,`已拥有`)}</small>`,T=()=>ee.filter(({look:e})=>!c||g(u,e)).map(({id:e,name:n,look:a})=>{let s=d(a).map(e=>t(b[e])).join(` · `),c=E(a.skin??`classic`)+o.map(e=>D(a[e]??`none`)).join(``);return this.button(`<span class="set-art">${c}</span>${t(n)}${w(i.cost(a))}`,()=>p(a),`outfit`,`data-look-item="${e}" ${Q(f(r,a))} title="${q(s)}"`)}).join(``),O=e=>{let n=r[e]??(e===`skin`?`classic`:`none`),i=(i,a)=>{let o=i===`none`||u.includes(i)?0:m[i];if(c&&o)return``;let s=i===`none`?``:te[i],l=s?`<span class="grade">${t(h[s])}</span>`:``;return this.button(`<span class="piece-art">${a}</span>
           <span>${t(b[i])}<span class="piece-info">${l}${w(o)}</span></span>`,()=>p(_(r,e,i)),`piece`,`data-look-item="${i}" data-rarity="${s}" ${Q(n===i)}`)};return e===`skin`?l.map(e=>i(e,E(e))).join(``):[`none`,...s[e]].map(e=>i(e,D(e))).join(``)},k=f(i.loadout(n),r),A=i.cost(r),j=i.save.coins>=A,M=A>0&&$(),N=M&&I.state.phase===`signing-in`,P=()=>this.unlocking?e(`解鎖中…`,`Unlocking…`,`解锁中…`):N?e(`登入中…`,`Signing in…`,`登录中…`):M?`<img src="./google-g.svg" alt="" width="18" height="18"><span>${e(`登入 Google 解鎖造型`,`Sign in with Google`,`登录 Google 解锁造型`)}
        <small>${e(`跨裝置保存`,`Unlock & sync looks`,`跨设备保存`)}</small></span>`:k?e(`已裝備`,`Equipped`,`已装备`):j?this.unlockFailed&&A?e(`重試解鎖`,`Retry unlock`,`重试解锁`):A?e(`解鎖並裝備`,`Unlock & equip`,`解锁并装备`):e(`裝備`,`Equip`,`装备`):e(`金幣不足`,`Need coins`,`金币不足`),F=d(r).filter(e=>!u.includes(e)).length,L=A?`<small>${e(`共 ${F} 件`,F===1?`1 item`:`${F} items`,`共 ${F} 件`)}</small>${Z(A)}`:`<small>${e(`解鎖後全英雄共用`,`Unlocks for all heroes`,`解锁后全英雄共用`)}</small>`,R=this.unlocking||N||k||!M&&!j,z=`data-look-apply aria-describedby="wardrobe-total"`+(M?` data-look-login`:``)+(R?` disabled`:``),B=`<footer>
      ${this.button(`<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="currentColor">
      <g transform="rotate(-12 12 12)">
        <rect x="3" y="3" width="18" height="18" rx="4" stroke="currentColor" stroke-width="2" fill="none"/>
        <path stroke="currentColor" stroke-width="3" stroke-linecap="round" d="M8 8h0M16 8h0M12 12h0M8 16h0M16 16h0"/>
      </g></svg>`+e(`隨機穿搭`,`Random`,`随机穿搭`),()=>p(y(c?u:void 0)),``,`data-look-random`)}
      <div class="look-total" id="wardrobe-total" role="status">${L}</div>
      ${this.button(P(),()=>void this.applyLook(n,r),`primary`,z)}
    </footer>`,V=a===`presets`?T():O(a);return`<div class="tabs" role="group" aria-label="${t(G.wardrobe)}">${C}</div>
      <main class="scroll boutique" data-scroll aria-label="${t(x[a])}">
        ${V||`<p>${e(`尚未擁有完整套裝`,`No complete outfits owned yet`,`尚未拥有完整套装`)}</p>`}
      </main>${B}`}resultTabs(){let{t:e}=this,t={report:e(`戰報`,`Report`,`战报`),charts:e(`圖表`,`Charts`,`图表`),teams:e(`全場`,`Teams`,`全场`)};return`<div class="tabs">${[`report`,`charts`,`teams`].map(e=>this.button(t[e],()=>{this.resultTab=e,this.render(!0)},``,`data-result-tab="${e}" ${Q(this.resultTab===e)}`)).join(``)}</div>`}playerName(e){return e.bot||!e.name?this.w(u[e.hero].name):q(e.name)}playerChart(e){let{t,w:n,metric:r}=this,{totals:i,max:a}=B(e.players,r),o=L.map(e=>this.button(n(R[e]),()=>{this.metric=e,this.render()},``,`data-metric="${e}" ${Q(r===e)}`)).join(``),s=[e.me.team,1-e.me.team].map((n,o)=>{let s=o?t(`敵方`,`Enemies`,`敌方`):t(`我方`,`Allies`),c=i[n],l=e.players.filter(e=>e.team===n).map(t=>{let n=Math.round(t.score[r]),i=this.playerName(t);return`<div class="player-bar${e.me.id===t.id?` personal`:``}" data-standing="${t.id}">
          ${this.img(t.hero)}
          <div class="bar-id"><bdi title="${i}">${i}</bdi>${X(t.medal)}</div>
          <div class="bar-gauge" aria-hidden="true"><i style="width:${z(n,a)}%"></i></div>
          <strong>${n}</strong><small>${+z(n,c).toFixed(1)}%</small>
        </div>`}).join(``);return`<section class="${o?`foes`:`allies`}"><h4>${s} <span>${c}</span></h4>${l}</section>`}).join(``);return`<main class="player-charts"><div role="group" aria-label="${n(R[r])}" class="chart-controls">${o}</div>
      <div class="chart-teams scroll" data-scroll>${s}</div></main>`}rewardOffer(e){let{t}=this,n=I.state.phase===`signing-in`,r=n?t(`登入中…`,`Signing in…`,`登录中…`):t(`Google 登入領取`,`Claim with Google`,`Google 登录领取`);return`<aside class="reward-offer">
      <div id="reward-terms">
        <span>${t(`本場可領`,`Match reward`,`本场可领`)} ${Z(e,!0)}</span>
        <small>${t(`首次登入再送 +300 金幣`,`First sign-in +300 coins`,`首次登录再送 +300 金币`)}</small>
      </div>
      ${this.button(le+r,()=>I.claimAndSignIn(),`primary`,`data-claim-reward aria-describedby="reward-terms"`+(n?` disabled`:``))}
    </aside>`}rankResult({onlineId:e,match:t}){let{t:n,w:r}=this;if(!e&&!t.ranked)return``;let i=e&&I.lastRanked?.id===e?I.lastRanked:void 0;if(e&&!i)return`<small role="status">${n(`等待排位結算…`,`Rank update pending…`,`等待排位结算…`)}</small>`;let a=e?I.ranked:this.profile.save,o=a?`${r(F[j(a.stars)])} ${P(a.stars)}`:``,s=i?.bonus?`<b class="win">+${i.bonus}</b>`:``,c=i?.afk?`<b class="loss">${n(`掛機`,`AFK`,`挂机`)}</b>`:``;return`<div class="rank-result" role="status">
      <div class="shield">${S(`ranked`,18)} ${o} <span>${this.change(i??t)}</span></div>
      <small>${n(`保星值`,`Protection`)} ${a?a.protection+`/100`:``} ${s}${c}</small>
    </div>`}result(e){let{match:t,me:n}=e,{t:r,w:i}=this,a=`<div class="summary"><b>${e.onlineId?r(`線上排位`,`Online Ranked`,`线上排位`):this.mode(t)}</b>
      <span class="win">${e.kills[n.team]}</span> / <span class="loss">${e.kills[1-n.team]}</span>
      ${S(`clock`,16)} ${J(t.seconds)} ${$()?``:Z(t.reward,!0)}</div>`,o=`
      ${this.button(S(`exit`,18)+r(`回大廳`,`Lobby`,`回大厅`),this.close)}
      ${this.button(S(`play`,18)+r(`再來一局`,`Play again`,`再来一局`),this.rematch,`primary`,`data-rematch`)}`,s=`<footer>${$()?this.rewardOffer(t.reward):``}${o}</footer>`;if(this.resultTab===`charts`)return a+this.playerChart(e)+s;if(this.resultTab===`teams`){let t=new Map(L.map(t=>[t,B(e.players,t).max])),o=(e,n)=>{let r=Math.round(e.score[n]);return`<td data-stat="${n}" style="--share:${z(r,t.get(n))}%">${r}</td>`},c=[n.team,1-n.team].map((t,a)=>{let s=e.players.filter(e=>e.team===t),c=a?r(`敵方`,`Enemies`,`敌方`):r(`我方`,`Allies`);return`<tbody class="${a?`foes`:`allies`}">
          <tr class="team-label"><td colspan="9">${c} · ${e.kills[t]}</td></tr>${s.map(e=>`<tr class="${e.id===n.id?`personal`:``}"><td><div>${this.img(e.hero)}
            <span><bdi>${this.playerName(e)}</bdi><small>${e.bot?`AI`:e.name?i(u[e.hero].name):e.id===n.id?r(`你`,`You`):r(`玩家`,`Player`)}</small></span>
            ${X(e.medal)}</div></td><td>${Y(e.score)}</td>
            ${o(e,`damage`)}${o(e,`taken`)}<td>${e.values[2]}%</td>
            ${o(e,`earned`)}${o(e,`towers`)}${o(e,`healed`)}<td>${e.score.lastHits}</td></tr>`).join(``)}</tbody>`}).join(``);return a+`<main class="scroll board" data-scroll><table>
        <thead><tr><th>${r(`玩家`,`Player`)}</th><th>K / D / A</th>
        ${K.slice(0,5).map(e=>`<th>${i(e)}</th>`).join(``)}
        <th>${r(`治療`,`Heals`,`治疗`)}</th><th>${r(`尾刀`,`CS`)}</th></tr></thead>
        ${c}</table></main>`+s}return a+`<main class="overview scroll" data-scroll>
      <section class="hero-result">
        <b class="verdict${e.won?``:` loss`}">${this.outcome(e.won)}</b>
        ${this.img(n.hero)}
        <h3>${i(u[n.hero].name)} ${X(n.medal)}</h3>
        <strong>${Y(t)}</strong>${this.rankResult(e)}
      </section>
      ${O(K.map(i),n.values,n.axes)}
      <div class="team-summary">
        ${W(this.language(),e.players,n.team)}
        ${re(this.language(),e.gold,n.team)}
      </div>
      </main>`+s}};export{ue as Panels};