import{n as e,t}from"./season-rewards-ZtMFlElz.js";import{T as n,a as r,i,s as a,w as o}from"./fields-DbDuCMbs.js";import{dt as s}from"./units-Cpr_hQk7.js";import{B as c,F as l,I as u,N as d,V as f,i as p,j as m,n as h,r as g,t as _,z as v}from"./looks-Cy_dTnWf.js";import{C as y,D as ee,E as te,F as b,O as ne,S as re,T as ie,b as x,c as ae,d as oe,f as S,h as se,k as ce,m as C,n as w,p as T,r as E,t as D,u as O,v as k,w as le,x as ue,y as A}from"./mastery-UcLqoUrz.js";import{a as j,i as M,o as N,t as P}from"./catalog-ClW9DniC.js";import{a as de,i as et,o as F,s as tt,t as nt}from"./item-details-C2DCneXO.js";import{a as rt,i as it,n as at,o as ot,r as I,t as st}from"./graphics-BYG4JrLs.js";import{t as L}from"./stat-text-C5GCchZm.js";var R=[`damage`,`taken`,`earned`,`healed`,`towers`],z={damage:[`輸出`,`Damage`,`输出`],taken:[`承傷`,`Taken`,`承伤`],earned:[`經濟`,`Gold`,`经济`],healed:[`治療`,`Heals`,`治疗`],towers:[`推塔`,`Towers`,`推塔`]},B=(e,t)=>t>0?Math.min(100,Math.max(0,e*100/t)):0;function V(e,t){let n=[0,0],r=0;for(let i of e){let e=Math.round(i.score[t]);n[i.team]+=e,r=Math.max(r,e)}return{totals:n,max:r}}var H=e=>[n(e,`我方`,`Allies`),n(e,`敵方`,`Enemies`,`敌方`)],U=e=>Math.floor(e/60)+`:`+String(Math.floor(e)%60).padStart(2,`0`),ct=e=>e>0?`+`+e:String(e);function lt(e,t,n){let[r,i]=H(e);return`<section class="compare"><h4><span>${r}</span><span>${i}</span></h4>${R.map(r=>{let{totals:i}=V(t,r),a=i[n],s=i[1-n];return`<div class="compare-row" data-compare="${r}">
      <b>${a}</b><span>${o(e,z[r])}</span><b>${s}</b>
      <i aria-hidden="true" class="split${a+s?``:` empty-total`}" style="--share:${B(a,a+s)}%"></i>
    </div>`}).join(``)}</section>`}function ut(e,t){let n=e.map(e=>t===0?e.blue-e.red:e.red-e.blue),r=1;for(let e of n)r=Math.max(r,Math.abs(e));let i=e[0]?.time??0,a=e.at(-1)?.time??0,o=[],s=[],c=[],l=``,u=0,d=0,f=()=>{l&&(d===u?c.push(l+`h.1`):(o.push(l),s.push(l+`V50H`+u+`Z`)))};for(let t=0;t<e.length;t++){let o=Math.round(1e3*(e[t].time-i)/Math.max(a-i,.01))/2,s=Math.round(500-452*n[t]/r)/10;!t||e[t].time-e[t-1].time>7.5?(f(),l=`M`,u=o):l+=`L`,l+=o+` `+s,d=o}return f(),{start:i,end:a,line:o.join(``),area:s.join(``),isolated:c.join(``),lead:n.at(-1)??0,peak:r}}function dt(e,t,r){if(!t||t.length<2)return``;let{start:i,end:a,line:o,area:s,isolated:c,lead:l}=ut(t,r),u=n(e,`經濟差`,`Gold lead`,`经济差`),[d,f]=H(e);return`<section class="gold-plot">
    <h4>${u}<strong class="${l<0?`loss`:`win`}">${ct(l)}</strong></h4>
    <svg role="img" aria-label="${u} · ${U(i)} – ${U(a)} · ${ct(l)}" viewBox="0 0 500 100" preserveAspectRatio="none">
      <defs><linearGradient id="mh-lead" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="100">
        <stop offset=".5" stop-color="var(--us)"/><stop offset=".5" stop-color="var(--them)"/>
      </linearGradient></defs>
      <path d="M0 22H500 M0 78H500" stroke="currentColor" opacity=".11" vector-effect="non-scaling-stroke"/>
      <path d="M0 50H500" stroke="currentColor" opacity=".5" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/>
      <path class="lead-area" d="${s}" fill="url(#mh-lead)" opacity=".3"/>
      <path class="lead-line" d="${o+c}" fill="none" stroke="url(#mh-lead)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
    </svg>
    <div><time>${U(i)}</time><b>${d}</b><b>${f}</b><time>${U(a)}</time></div>
  </section>`}function en(e,t){if(t.length<2)return``;let r=[...t].reverse(),i=r.filter(e=>e.won).length,a=r.map(e=>(e.kills+e.assists)/Math.max(1,e.deaths)),o=Math.max(...a,1),s=a.map((e,t)=>(2+296*t/(a.length-1)).toFixed(1)+`,`+(35-32*e/o).toFixed(1)),c=n(e,`勝`,`W`,`胜`),l=n(e,`敗`,`L`,`败`),u=r.map(e=>`<i class="${e.won?`won`:`lost`}"></i>`).join(``),d=r.map(e=>e.won?c:l).join(` `);return`<section class="recent-form">
    <div><b>${i}${c} · ${r.length-i}${l}</b>
      <i class="split" style="--share:${B(i,r.length)}%" aria-hidden="true"></i>
      <div role="img" aria-label="${d}" class="form-marks">${u}</div>
    </div>
    <div><b>${n(e,`近期 KDA`,`Recent KDA`,`近期 KDA`)}</b>
      <svg role="img" aria-label="KDA · ${a.map(e=>e.toFixed(1)).join(`, `)}" viewBox="0 0 300 38" preserveAspectRatio="none">
        <path d="M2 38L${s.join(` `)}V38Z" fill="currentColor" opacity=".1"/>
        <polyline points="${s.join(` `)}" stroke="currentColor" stroke-width="2" stroke-linejoin="round" fill="none" vector-effect="non-scaling-stroke"/>
      </svg>
    </div>
  </section>`}function tn(e,t){let{hero:r,before:i,after:a,firstWin:c}=t,{level:l,next:u,fraction:d}=b(a),f=l>b(i).level,p=o(e,s[r].name),m=w(e,l),h=u===null?`${a} · ${n(e,`滿級`,`Max`,`满级`)}`:`${a} / ${u}`,g=c>0?`<span data-first-win>${n(e,`首勝`,`First win`,`首胜`)}
          <b class="coin" role="img" aria-label="+${c} ${n(e,`金幣`,`coins`,`金币`)}">${N(`coin`,16)}+${c}</b></span>`:``;return`<section data-mastery-gain="${r}"${f?` data-mastery-promoted`:``}>
    <span class="gain-crest" aria-hidden="true">${D(e,l)}</span>
    <div class="gain-heading">
      <b>${p}</b>
      <span>${m}</span>
      ${f?`<b class="gain-promotion">${n(e,`升級！`,`Level up!`,`升级！`)}</b>`:``}
      ${g}
    </div>
    <div class="gain-progress">
      <b>+${a-i} XP</b>
      <span class="gain-track" role="progressbar" aria-label="${p} · ${m}"
        aria-valuenow="${Math.round(d*100)}" aria-valuetext="${h}">
        <i style="width:${d*100}%"></i>
      </span>
      <span>${h}</span>
    </div>
  </section>`}var W={rank:[`對戰紀錄`,`Match history`,`对战记录`],prep:[`備戰`,`Loadout`,`备战`],wardrobe:[`造型間`,`Wardrobe`,`造型间`]},G=[`排位練習`,`Ranked practice`,`排位练习`],K=[`保星值`,`Star protection`,`保星值`],nn={all:[`全部裝備`,`All items`,`全部装备`],boots:[`鞋子`,`Boots`,`鞋子`],physical:[`物攻`,`Attack`,`物攻`],magic:[`法術`,`Magic`,`法术`],defense:[`防禦`,`Defense`,`防御`],jungle:[`打野`,`Jungle`,`打野`],support:[`輔助`,`Support`,`辅助`],parts:[`零件`,`Parts`,`零件`]},rn={force:[`物攻 +5`,`AD +5`,`物攻 +5`],magic:[`法強 +8`,`AP +8`,`法强 +8`],health:[`生命 +65`,`HP +65`,`生命 +65`],speed:[`移速 +0.12 米/秒`,`Speed +0.12 m/s`,`移速 +0.12 米/秒`],haste:[`技能急速 +8`,`Skill Haste +8`,`技能急速 +8`],guard:[`物防、魔防 +4`,`Armor & MR +4`,`物防、魔防 +4`]},an={force:`sword`,magic:`crystal`,health:`heart`,speed:`roam`,haste:`clock`,guard:`shield`},on=[[`強攻`,`Striker`,`强攻`],[`法師`,`Caster`,`法师`],[`坦克`,`Tank`,`坦克`],[`遊走`,`Roamer`,`游走`]],q=[[`輸出`,`Damage`,`输出`],[`承傷`,`Taken`,`承伤`],[`參團`,`Teamfight`,`参团`],[`發育`,`Gold`,`发育`],[`推塔`,`Towers`,`推塔`],[`KDA`,`KDA`,`KDA`]],J=e=>e.replaceAll(`&`,`&amp;`).replaceAll(`<`,`&lt;`).replaceAll(`>`,`&gt;`).replaceAll(`"`,`&quot;`),sn=e=>Math.floor(e/60)+`:`+String(e%60).padStart(2,`0`),Y=e=>[e.kills,e.deaths,e.assists].join(` / `),X=(e,t=!1)=>`<b class="coin">${N(`coin`,18)}${t?`+`:``}${e}</b>`,Z=e=>`aria-pressed="${e}"`,Q=()=>E.state.enabled&&!E.state.user,$=`<img src="./google-g.svg" alt="" width="20" height="20">`,cn=class{profile;language;portrait;preview;tab;hero;close;receipt;rematch;arena;seat;stageControls;queued;giftToFriend;root;actions=[];secondary=!1;rankTab;resultTab=`report`;metric=`damage`;slot=0;group=`all`;look={};lookSlot=`skin`;ownedOnly=!1;unlocking=!1;unlockFailed=!1;stopAccount;constructor(e,t,n,r,a,o,s,c,l,u,d=`classic`,f,p,m=!!l?.onlineId,h){this.profile=t,this.language=n,this.portrait=r,this.preview=a,this.tab=o,this.hero=s,this.close=c,this.receipt=l,this.rematch=u,this.arena=d,this.seat=f,this.stageControls=p,this.queued=m,this.giftToFriend=h,this.root=e.ownerDocument.createElement(`dialog`),e.append(this.root),this.root.className=`ui-modal mh-meta mh-`+o,this.root.addEventListener(`cancel`,e=>{e.preventDefault(),this.close()}),this.root.onclick=e=>{let t=e.target.closest(`button[data-act]`);t&&!t.disabled&&this.actions[Number(t.dataset.act)]?.()},o===`wardrobe`&&(this.root.onkeydown=e=>{if(!(e.target instanceof HTMLButtonElement)||!e.target.hasAttribute(`data-look-slot`)||e.key!==`ArrowLeft`&&e.key!==`ArrowRight`)return;e.preventDefault();let t=[...this.root.querySelectorAll(`[data-look-slot]`)],n=e.key===`ArrowRight`?1:-1,r=t[(t.indexOf(e.target)+n+t.length)%t.length];r.focus(),r.click()}),this.root.onchange=e=>{let t=e.target;t instanceof HTMLButtonElement&&t.hasAttribute(`data-look-owned`)&&this.filterOwned(t.getAttribute(`aria-checked`)===`true`),i(t)&&(t.name===`hero`&&this.choose(t.value),t.name===`group`&&(this.group=t.value,this.render(!0)))}}mount(){if(this.choose(this.hero),this.tab!==`prep`){let e=()=>Q()?E.state.phase:void 0,t=()=>this.tab!==`result`&&E.state.user?E.ranked:void 0,n=()=>this.tab!==`result`&&E.state.user?E.online:void 0,r=()=>this.tab===`result`?[this.receipt?.onlineId&&E.lastRanked?.id,this.receipt?.resultKey&&E.lastMastery?.id].join(`/`):this.profile.save,i=e(),a=r(),o=t(),s=n(),c=E.state.user?.id;this.stopAccount=E.subscribe(({user:l})=>{if(l?.id!==c)this.rankTab=void 0,c=l?.id;else if(e()===i&&r()===a&&t()===o&&n()===s)return;i=e(),a=r(),o=t(),s=n(),this.root.open&&!this.unlocking&&this.render()})}this.root.showModal()}dispose(){this.stopAccount?.(),this.root.close(),this.root.remove()}choose(e){this.hero=e,this.slot=0,this.group=`all`,this.tab===`wardrobe`&&(this.unlockFailed=!1,this.look=_(this.profile.loadout(e)),this.preview(e,this.look),this.stageEffect()?.play()),this.render(!0)}w=e=>o(this.language(),e);t=(e,t,r=e)=>n(this.language(),e,t,r);img(e){return`<img class="face" draggable="false" alt="" src="${J(this.portrait(e))}">`}googleSignIn(){return $+(E.state.phase===`signing-in`?this.t(`登入中…`,`Signing in…`,`登录中…`):this.t(`使用 Google 帳戶登入`,`Sign in with Google`,`使用 Google 账号登录`))}button(e,t,n=``,r=``){return`<button type="button" class="${n}" data-act="${this.actions.push(t)-1}" ${r}>${e}</button>`}heroSelect(){return r(this.t(`英雄`,`Hero`),`name="hero"`,m.map(e=>({value:e,label:this.w(s[e].name),mark:this.img(e)})),this.hero)}tabs(e,t){return`<div class="tabs ui-tabs-bar" role="group" aria-label="${this.w(W.prep)}">${[e,t].map((e,t)=>this.button(e,()=>{this.secondary=!!t,this.slot=0,this.render(!0)},``,Z(this.secondary===!!t))).join(``)}</div>`}render(e=!1){let t=this.root.querySelector(`[data-scroll]`)?.scrollTop??0,n=this.root.querySelector(`.catalog`)?.closest(`.surface`)?.scrollTop,r=this.root.querySelector(`:focus`),o=r?.dataset.act?`[data-act="${r.dataset.act}"]`:i(r)?`.game-picker[name="${r.getAttribute(`name`)}"]`:r?.matches(`[data-look-owned]`)?`[data-look-owned]`:``;this.actions=[];let{tab:s,t:c,w:l,receipt:u}=this,d=s===`result`?this.resultTab===`report`?c(`結算`,`Results`,`结算`):this.outcome(u.won):l(W[s]),f={rank:`ranked`,prep:`bag`,wardrobe:`wardrobe`,result:`score`}[s],p=c(`僅看已擁有`,`Owned only`,`仅看已拥有`),m=u?this.resultTabs():s===`prep`?this.heroSelect():s===`wardrobe`?`<label class="owned-filter">${p}${a(p,`data-look-owned`,this.ownedOnly)}</label>`:``,h=this.profile.status===`saved`?``:this.profile.status===`memory`?c(`無法儲存，進度僅暫存於記憶體。`,`Storage unavailable. Progress is temporary.`,`无法保存，进度仅暂存于内存。`):c(`無法讀取存檔，新進度僅暫存於記憶體。`,`Unreadable save. New progress is temporary.`,`无法读取存档，新进度仅暂存于内存。`),g=`<header><h2 class="${u&&!u.won?`loss`:``}">${N(f)}${d}</h2>
      ${m}${!u&&!Q()?X(this.profile.save.coins):``}
      ${u?``:this.button(N(`close`,21),this.close,`close ui-close`,`aria-label="${c(`關閉`,`Close`,`关闭`)}"`)}
    </header>`,_=s===`wardrobe`?this.wardrobeStage():``,v=s===`rank`?this.record():s===`prep`?this.prep():s===`wardrobe`?this.wardrobe():this.result(u);this.root.setAttribute(`aria-label`,d),this.root.lang=this.language()===`en`?`en`:this.language()===`tw`?`zh-Hant`:`zh-Hans`,this.root.innerHTML=`${_}<div class="surface">${g}${h?`<div class="warning" role="status">${h}</div>`:``}${v}</div>`,_&&this.bindStage(),u&&et(this.root,u,this.language());let y=this.root.querySelector(`[data-scroll]`);if(n&&y&&(y.closest(`.surface`).scrollTop=n),y&&!e&&(y.scrollTop=t),o&&this.root.open){let e=this.root.querySelector(o);_&&e?.matches(`:disabled`)?this.root.querySelector(`[data-look-slot][aria-pressed=true]`)?.focus():e?.focus({preventScroll:!0})}}outcome(e){return e?this.t(`勝利`,`Victory`,`胜利`):this.t(`落敗`,`Defeat`,`落败`)}mode(e){return(e.ranked?this.w(G)+` · `:``)+(e.mode===`duel`?`1v1`:e.mode===`aram`?this.t(`大亂鬥`,`ARAM`,`大乱斗`):`5v5`)}change(e){return e.protected?N(`shield`,18)+this.t(`保星`,`Protected`):(e.delta>0?`+`:``)+e.delta+N(`star`,17)}rankSummary(){let{t:e,w:t}=this,{enabled:n,user:r,phase:i}=E.state,a=r?E.ranked:void 0,o=this.rankTab??(a?`online`:`practice`),s=(e,t)=>this.button(t,()=>{this.rankTab=e,this.render()},``,`data-rank-tab="${e}" ${Z(o===e)}`),c=n?`<div class="tabs ui-segmented" role="group" aria-label="${e(`段位`,`Rank`)}">
          ${s(`online`,e(`線上賽季`,`Online season`,`在线赛季`))}
          ${s(`practice`,t(G))}
        </div>`:`<small>${t(G)}</small>`,l=n&&o===`online`,u=l?a:this.profile.save;if(!u){if(r)return c+`<small role="status">${e(`暫無賽季資料`,`Season data unavailable`,`暂无赛季数据`)}</small>`;let t=i===`signing-in`?`disabled`:``;return`${c}<small>${e(`登入參加第 1 賽季`,`Sign in for Season 1`,`登录参加第 1 赛季`)}</small>
        ${this.button(this.googleSignIn(),()=>E.signIn(),`ui-google-btn`,t)}`}let{stars:d,protection:f}=u,p=C(d),m=S(d),h=p===T.length-1,g=l&&a?`S${a.season} · ${a.wins}${e(`勝`,`W`,`胜`)} ${a.losses}${e(`敗`,`L`,`负`)} · ${a.mvps} MVP`:e(`練習勝 +25、敗 +10。集滿 100 抵銷一次掉星。`,`Practice wins add 25, losses add 10. At 100, keep your next lost star.`,`练习胜 +25、败 +10。集满 100 抵消一次掉星。`);return`${c}
        ${rt(p,`record`)}
        <h3>${t(T[p])}</h3>
        <div class="stars" role="img" aria-label="${m} ${e(`星`,`stars`)}">${h?N(`star`)+m:Array.from({length:5},(e,t)=>`<span class="${t<m?``:`dim`}">${N(`star`)}</span>`).join(``)}</div>
        ${h?``:`<small>${e(`再贏`,`Win`,`再赢`)} ${5-m} ${e(`場晉級`,`to reach`,`场晋级`)} ${t(T[p+1])}</small>`}
        <div class="shield">${N(`shield`,20)} ${t(K)} ${f}/100</div>
        <div class="protection" role="meter" aria-label="${t(K)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${f}"><i style="width:${f}%"></i></div>
        <small>${g}</small>`}record(){let{t,w:n}=this,{history:r,owned:i}=this.profile.save,{user:a}=E.state,o=e(this.language(),a?E.ranked:void 0,a?E.online:void 0,i),c=r.length?Math.round(r.filter(e=>e.won).length/r.length*100)+`%`:`—`,l=r.map(e=>{let t=new Date(e.at);return`<div class="match">
        ${this.img(e.hero)}
        <div><strong>${n(s[e.hero].name)}</strong><small>${this.mode(e)}</small></div>
        <div><b class="${e.won?`win`:`loss`}">${this.outcome(e.won)}</b> ${this.crown(e.mode===`duel`?e.won?`winner`:``:e.medal)}
        <small>${Y(e)}</small></div>
        <div><span>${e.ranked?this.change(e):``}</span>${Q()?``:`<small>${X(e.reward,!0)}</small>`}</div>
        <div><span>${sn(e.seconds)}</span><small>${t.getMonth()+1}/${t.getDate()}</small></div>
      </div>`}).join(``);return`<main class="record">
      <section class="ladder">${this.rankSummary()}</section>
      <section class="history">
        <div class="scroll" data-scroll>
          ${o}
          <h4>${N(`clock`,19)} ${t(`近期戰績（全部模式）`,`Recent games (all modes)`,`近期战绩（全部模式）`)} · ${r.length}
          <small>${t(`勝率`,`Win rate`,`胜率`)} ${c}</small></h4>
          ${en(this.language(),r)}${l||`<div class="empty">${N(`classic`,42)}
            ${t(`完成第一場對戰，留下你的紀錄。`,`Finish a match to start your record.`,`完成第一场对战，留下你的记录。`)}</div>`}
        </div>
      </section>
    </main>`}buildPicker(){let{hero:e,profile:t,t:n,w:r}=this,i=t.presetIndex(e),a=(n,r)=>this.button(`<span aria-hidden="true">${r===i?N(`check`,14):``}</span>${n}`,()=>{r!==i&&t.choosePreset(e,r)&&this.render()},``,`data-preset="${r}" ${Z(r===i)}`),o=P(e,this.arena).map(({name:e},t)=>a(r(e),t));return t.hasCustom(e)&&o.push(a(n(`自訂`,`Custom`,`自定义`),-1)),`<div class="build-picker ui-segmented" role="group" aria-label="${n(`出裝方案`,`Item builds`,`出装方案`)}">${o.join(``)}</div>`}prep(){let{w:e,t,hero:n,slot:i}=this,{build:a,runes:o}=this.profile.loadout(n,this.arena,this.seat?.hero===n?this.seat.lane:void 0),s=()=>{this.secondary?this.profile.prepareRunes(n,O(n).runes):this.profile.choosePreset(n,0),this.slot=0,this.group=`all`,this.render(!0)},c=this.arena===`duel`?`1v1`:this.arena===`aram`?t(`大亂鬥`,`ARAM`,`大乱斗`):`5v5`,l=this.secondary?t(`全模式共用`,`All modes`,`全模式共用`):t(`推薦出裝：${c}`,`${c} presets`,`推荐出装：${c}`),d=[];this.secondary||d.push(t(`點選方案立即套用`,`Tap a build to equip`,`点击方案立即应用`)),this.profile.status===`saved`&&d.push(t(`自動儲存`,`Auto-save`,`自动保存`));let f=`<div class="tools prep-tools">${this.img(n)}
      ${this.tabs(N(`bag`,17)+t(`出裝`,`Build`,`出装`),N(`rune`,17)+t(`銘文`,`Arcana`,`铭文`))}
      <small>${l}<span>${d.map(e=>` · `+e).join(``)}</span></small>
      ${this.button(t(`恢復推薦`,`Reset`,`恢复推荐`),s,`ui-btn--ghost`)}
    </div>`,p=e=>()=>{this.slot=e,this.render()},m=t=>N(an[t],22)+`<span>${L(e(rn[t]))}</span>`;if(this.secondary){let r=oe.map((t,r)=>this.button(e(on[r]),()=>{this.profile.prepareRunes(n,t),this.render()},`ui-btn--secondary`,Z(t.every((e,t)=>o[t]===e)))).join(``),a=u.map(e=>this.button(m(e),()=>{o[i]=e,this.profile.prepareRunes(n,o),this.render()},`rune`,Z(e===o[i]))).join(``);return f+`<main class="scroll rune-page">
        <div class="three">${o.map((e,t)=>this.button(`<b>${t+1}</b>${m(e)}`,p(t),`rune`,Z(t===i))).join(``)}</div>
        <div class="tools">${t(`預設`,`Preset`,`预设`)} ${r}</div>
        <small>${t(`選擇欄位後點選銘文，可重複裝備。`,`Choose a slot, then an Arcana bonus. Duplicate bonuses stack.`,`选择栏位后点击铭文，可重复装备。`)}</small>
        <div class="three">${a}</div>
      </main>`}let h=e=>{let r=i+e,s=e>0?t(`延後`,`Move later`,`延后`):t(`提前`,`Move earlier`);return this.button(N(e>0?`right`:`left`,18),()=>{r<0||r>=a.length||([a[i],a[r]]=[a[r],a[i]],this.profile.prepare(n,a,o),this.slot=r,this.render())},`shift ui-btn--secondary`,`data-shift="${e}" title="${s}" aria-label="${s}" ${r<0||r>=a.length?`disabled`:``}`)},g=j[a[i]],_=a.map((t,n)=>this.button(`<b>${n+1}</b>${N(`item-`+t,38)}<span>${e(j[t].name)}</span>`,p(n),`slot`,Z(n===i)+` data-slot-id="`+t+`"`)).join(``),v=Object.entries(nn).map(([t,n])=>({value:t,label:e(n)})),y=M.filter(e=>e.id!==`empty`&&(this.group===`all`||e.group===this.group)).map(r=>{let s=a.slice();s[i]=r.id;let c=se(s);return this.button(`${N(`item-`+r.id,32)}<span>${e(r.name)}<small>${c?X(r.price):N(`lock`,14)+t(`裝備衝突`,`Conflict`,`装备冲突`)}</small></span>`,()=>{r!==g&&this.profile.prepare(n,s,o)&&this.render()},`item`,Z(r===g)+` data-gear="`+r.id+`"`+(c?``:` disabled`))}).join(``),ee=`<div class="detail">
        ${r(t(`分類`,`Category`,`分类`),`name="group"`,v,this.group)}
        ${h(-1)}${h(1)}
        <div class="scroll" tabindex="0" role="region" aria-labelledby="prep-item-name">
          <strong id="prep-item-name">${i+1} · ${e(g.name)}</strong>
          ${nt(g,this.language())}
        </div>
      </div>`;return f+this.buildPicker()+`<div class="six">${_}</div>
      <div class="gear-browser">
        ${ee}
        <small class="build-hint">${t(`選擇欄位，用箭頭排序或點裝備替換。修改會存為所有模式共用的自訂方案。`,`Select a slot, then move it or replace its item. Edits save to Custom for all modes.`,`选择栏位，用箭头排序或点击装备替换。修改会存为所有模式共用的自定义方案。`)}</small>
        <main class="scroll catalog" data-scroll>${y}</main>
      </div>`}filterOwned(e){if(this.unlockFailed=!1,this.ownedOnly=e,e){let e=this.profile.loadout(this.hero);for(let t of d){let n=this.look[t];n&&!this.profile.save.owned.includes(n)&&(this.look=ne(this.look,t,e[t]??(t===`skin`?`classic`:`none`)))}this.preview(this.hero,this.look)}this.render(!0)}stageEffect(){let{t:e,stageControls:t}=this;if(this.lookSlot===`recall`&&t?.previewRecall)return{label:e(`預覽回城`,`Preview Recall`,`预览回城`),attr:`data-preview-recall`,play:()=>t.previewRecall?.()};if(this.lookSlot===`signature`&&this.look.signature&&t?.previewVFX)return{label:e(`預覽特效`,`Preview VFX`,`预览特效`),attr:`data-preview-vfx`,play:()=>t.previewVFX?.()}}wardrobeStage(){let{t:e,stageControls:t}=this,n=this.stageEffect()??{label:e(`擺姿勢`,`Pose`,`摆姿势`),attr:`data-wardrobe-pose`,play:()=>t?.salute()},r=(e,n)=>this.button(N(e<0?`left`:`right`,18),()=>t?.rotate(e*Math.PI/4),`ui-btn--secondary`,`aria-label="${n}"`);return`<div class="fitting">
      ${this.heroSelect()}
      <div data-wardrobe-stage aria-hidden="true" title="${e(`拖曳旋轉 360°`,`Drag to rotate 360°`,`拖动旋转 360°`)}"></div>
      <div class="pose-controls">
        ${r(-1,e(`向左轉`,`Rotate left`,`向左转`))}
        ${this.button(n.label,n.play,`ui-btn--secondary`,n.attr)}
        ${r(1,e(`向右轉`,`Rotate right`,`向右转`))}
      </div>
    </div>`}bindStage(){let e=this.root.querySelector(`[data-wardrobe-stage]`),t=this.stageControls;if(!e||!t)return;let n;e.onpointerdown=t=>{n||t.button!==0||(e.setPointerCapture(t.pointerId),n={id:t.pointerId,x:t.clientX,y:t.clientY,moved:!1})},e.onpointermove=r=>{if(!n||r.pointerId!==n.id)return;let i=r.clientX-n.x;!n.moved&&Math.hypot(i,r.clientY-n.y)<6||(n.moved=!0,n.x=r.clientX,t.rotate(i*2*Math.PI/e.clientWidth))},e.onpointerup=e=>{if(n?.id===e.pointerId){if(!n.moved){let e=this.stageEffect();e?e.play():t.salute()}n=void 0}},e.onlostpointercapture=e=>{n?.id===e.pointerId&&(n=void 0)}}offer(e){let t=h(e).filter(e=>!this.profile.save.owned.includes(e)),n=this.lookSlot===`presets`?void 0:e[this.lookSlot];return{current:n,count:t.length,cost:this.profile.cost(e),reward:n&&A(n)&&t.includes(n)?n:t.find(A),offline:!E.state.enabled&&t.some(k),login:t.length>0&&Q()}}async applyLook(e,t){if(this.unlocking)return;let{cost:n,reward:r,offline:i,login:a}=this.offer(t);if(a)return E.signIn();if(r||i||!Number.isFinite(n))return;if(!n||!E.state.enabled){this.profile.equip(e,t)&&this.render();return}this.unlocking=!0,this.unlockFailed=!1,this.render();let o=!1;try{o=await E.unlock(e,t)}catch{}finally{this.unlocking=!1,this.unlockFailed=!o&&e===this.hero&&g(t,this.look),this.root.open&&this.render()}}wardrobe(){let{t:e,w:n,hero:r,look:i,profile:a,lookSlot:o,ownedOnly:u}=this,{owned:d}=a.save,_=e=>{this.unlockFailed=!1,this.look=e,this.preview(r,e),this.stageEffect()?.play(),this.render()},b=p(r),oe=ue.map(e=>{let t=e===`presets`?N(`star`,18):e===`recall`&&(!i.recall||i.recall===`classic`)?N(`recall`,18):e===`signature`&&!i.signature?N(`rune`,18):st(i[e]??(e===`skin`?`classic`:`none`)),r=n(ce[e]),a=this.language()===`en`&&(e===`skin`||e===`back`||e===`presets`)?{skin:`Color`,back:`Back`,presets:`Sets`}[e]:r;return this.button(`<span class="slot-art">${t}</span>${a===r?r:`<span class="slot-full">${r}</span><span class="slot-short">${a}</span>`}`,()=>{this.lookSlot=e,this.stageEffect()?.play(),this.render(!0)},``,`data-look-slot="${e}" aria-label="${r}" ${Z(o===e)}`)}).join(``),S=t=>t?X(t):`<small class="win">${N(`check`,14)}${e(`已擁有`,`Owned`,`已拥有`)}</small>`,se=()=>re.filter(({look:e})=>!u||y(d,e)).map(({id:e,name:t,look:r})=>{let o=h(r).map(e=>n(x[e])).join(` · `),s=it(r.skin??`classic`)+c.map(e=>at(r[e]??`none`)).join(``);return this.button(`<span class="set-art">${s}</span>${n(t)}${S(a.cost(r))}`,()=>_(r),`outfit`,`data-look-item="${e}" ${Z(g(i,r))} title="${J(o)}"`)}).join(``),C=a=>{let o=i[a]??(a===`skin`||a===`recall`?`classic`:`none`),c=c=>{let l=c===`none`||d.includes(c);if(u&&!l)return``;let f=c===`none`?``:te[c],p=f?`<span class="grade">${n(ee[f])}</span>`:``,m=c!==`none`&&A(c),{user:h}=E.state,g=m?t(c,this.language(),h?E.ranked:void 0,h?E.online:void 0):``,v=l?S(0):m?`<small class="locked">${N(`lock`,14)}${e(`未解鎖`,`Locked`,`未解锁`)}</small>`:S(le[c]),y=a===`recall`&&c===`classic`?N(`recall`):st(c),b=n(x[c]),re=a===`signature`&&c!==`none`?`<small class="signature-owner">${n(s[r].name)}</small><strong>${b}</strong>`:b;return this.button(`<span class="piece-art">${y}</span>
           <span>${re}<span class="piece-info">${p}${v}</span>
           ${g?`<small class="reward-hint">${g}</small>`:``}</span>`,()=>_(ne(i,a,c)),`piece`,`data-look-item="${c}" data-rarity="${f}" ${Z(o===c)}`)};if(a===`skin`)return v.map(c).join(``);if(a===`recall`)return l.map(c).join(``);if(a===`signature`){if(!b){let t=m.filter(p).map(e=>n(s[e].name)).join(` · `);return`<p>${e(`切換英雄，試穿專屬造型`,`Switch heroes to try a Signature`,`切换英雄，试穿专属造型`)}<br>${t}</p>`}let t=c(b);return t?t+c(`none`):`<p>${e(`尚未擁有此英雄的專屬造型`,`No Signature owned for this hero yet`,`尚未拥有此英雄的专属造型`)}</p>`}return[`none`,...f[a]].map(c).join(``)},w=g(a.loadout(r),i),{current:T,cost:D,count:O,reward:k,offline:j,login:M}=this.offer(i),P=a.save.coins>=D,de=M&&E.state.phase===`signing-in`,et=()=>this.unlocking?e(`解鎖中…`,`Unlocking…`,`解锁中…`):M?this.googleSignIn():w?e(`已裝備`,`Equipped`,`已装备`):j?e(`需連線登入`,`Online only`,`需联网登录`):k?e(`未解鎖`,`Locked`,`未解锁`):P?this.unlockFailed&&D?e(`重試解鎖`,`Retry unlock`,`重试解锁`):D?e(`解鎖並裝備`,`Unlock & equip`,`解锁并装备`):e(`裝備`,`Equip`,`装备`):e(`金幣不足`,`Need coins`,`金币不足`),F=k?`<small class="locked">${N(`lock`,16)} ${n(x[k])}</small>`:D?`<small>${e(`共 ${O} 件`,O===1?`1 item`:`${O} items`,`共 ${O} 件`)}</small>${X(D)}`:`<small>${i.signature?n(x[i.signature]):e(`解鎖後全英雄共用`,`Unlocks for all heroes`,`解锁后全英雄共用`)}</small>`,tt=M&&!k?`<small>${e(`跨裝置保存`,`Unlock & sync looks`,`跨设备保存`)}</small>`:``,nt=this.unlocking||de||w||!M&&(j||!!k||!P),rt=`data-look-apply aria-describedby="wardrobe-total"`+(M?` data-look-login`:``)+(nt?` disabled`:``),I=e(`隨機造型`,`Random`,`随机造型`),L=this.button(`<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="currentColor">
      <g transform="rotate(-12 12 12)">
        <rect x="3" y="3" width="18" height="18" rx="4" stroke="currentColor" stroke-width="2" fill="none"/>
        <path stroke="currentColor" stroke-width="3" stroke-linecap="round" d="M8 8h0M16 8h0M12 12h0M8 16h0M16 16h0"/>
      </g></svg><span>${I}</span>`,()=>_(ie(u?d:void 0,r)),`ui-btn--secondary`,`data-look-random aria-label="${I}" title="${I}"`),R=this.button(et(),()=>void this.applyLook(r,i),M?`ui-google-btn`:`primary ui-btn--primary`,rt),z=o===`presets`?se():C(o),B=e(`贈送好友`,`Gift to Friend`,`赠送好友`),V=ae(T)?this.button(`${ot(`gift`)}<span class="gift-full">${B}</span><span class="gift-short">${e(`送禮`,`Gift`,`送礼`)}</span>`,()=>this.giftToFriend?.(T),`ui-btn--secondary`,`data-look-gift="${T}" aria-label="${B}" title="${B}" aria-haspopup="dialog"`):``,H=`<footer>
      ${V?`<div class="ui-footer-aux look-tools">${L}${V}</div>`:L}
      <div class="look-total" id="wardrobe-total" role="status">${F}${tt}</div>
      ${R}
    </footer>`;return`<div class="tabs ui-tabs-bar" role="group" aria-label="${n(W.wardrobe)}">${oe}</div>
      <main class="scroll boutique" data-catalogue="${o}" data-scroll aria-label="${n(ce[o])}">
        ${z||`<p>${e(`尚未擁有完整套裝`,`No complete outfits owned yet`,`尚未拥有完整套装`)}</p>`}
      </main>${H}`}resultTabs(){let{t:e}=this,t={report:e(`戰報`,`Report`,`战报`),charts:e(`圖表`,`Charts`,`图表`),teams:e(`全場`,`Teams`,`全场`)};return`<div class="tabs ui-tabs-bar" role="group" aria-label="${e(`結算`,`Results`,`结算`)}">${[`report`,`charts`,`teams`].map(e=>this.button(t[e],()=>{this.resultTab=e,this.render(!0)},``,`data-result-tab="${e}" ${Z(this.resultTab===e)}`)).join(``)}</div>`}crown(e){return e?tt(this.language(),e):``}playerName(e){return e.bot||!e.name?this.w(s[e.hero].name):J(e.name)}playerChart(e){let{t,w:n,metric:r}=this,{totals:i,max:a}=V(e.players,r),o=R.map(e=>this.button(n(z[e]),()=>{this.metric=e,this.render()},``,`data-metric="${e}" ${Z(r===e)}`)).join(``),s=[e.me.team,1-e.me.team].map((n,o)=>{let s=o?t(`敵方`,`Enemies`,`敌方`):t(`我方`,`Allies`),c=i[n],l=e.players.filter(e=>e.team===n).map(t=>{let n=Math.round(t.score[r]),i=this.playerName(t);return`<div class="player-bar${e.me.id===t.id?` personal`:``}" data-standing="${t.id}">
          ${this.img(t.hero)}
          <div class="bar-id"><bdi title="${i}">${i}</bdi>${this.crown(t.winner?`winner`:t.medal)}</div>
          <div class="bar-gauge" aria-hidden="true"><i style="width:${B(n,a)}%"></i></div>
          <strong>${n}</strong><small>${+B(n,c).toFixed(1)}%</small>
        </div>`}).join(``);return`<section class="${o?`foes`:`allies`}"><h4>${s} <span>${c}</span></h4>${l}</section>`}).join(``);return`<main class="player-charts"><div role="group" aria-label="${n(z[r])}" class="chart-controls ui-segmented">${o}</div>
      <div class="chart-teams scroll" data-scroll>${s}</div></main>`}rewardOffer(e){let{t}=this,n=E.state.phase===`signing-in`,r=n?t(`登入中…`,`Signing in…`,`登录中…`):t(`Google 登入領取`,`Claim with Google`,`Google 登录领取`);return`<aside class="reward-offer">
      <div id="reward-terms">
        <span>${t(`本場可領`,`Reward`,`本场可领`)} ${X(e,!0)}</span>
        <small>${t(`首次登入再送 +300 金幣`,`First sign-in +300`,`首次登录再送 +300 金币`)}</small>
      </div>
      ${this.button($+r,()=>E.claimAndSignIn(),`ui-google-btn`,`data-claim-reward aria-describedby="reward-terms"`+(n?` disabled`:``))}
    </aside>`}rankResult({onlineId:e,match:t}){let{t:n,w:r}=this;if(!e&&!t.ranked)return``;let i=e&&E.lastRanked?.id===e?E.lastRanked:void 0;if(e&&!i)return`<small role="status">${n(`等待排位結算…`,`Rank update pending…`,`等待排位结算…`)}</small>`;let a=e?E.ranked:this.profile.save,o=a?`${r(T[C(a.stars)])} ${S(a.stars)}`:``,s=i?.bonus?`<b class="win">+${i.bonus}</b>`:``,c=i?.afk?`<b class="loss">${n(`掛機`,`AFK`,`挂机`)}</b>`:``;return`<div class="rank-result" role="status">
      <div class="shield">${N(`ranked`,18)} ${o} <span>${this.change(i??t)}</span></div>
      <small>${r(K)} ${a?a.protection+`/100`:``} ${s}${c}</small>
    </div>`}result(e){let{match:t,me:n}=e,{t:r,w:i}=this,a=E.lastMastery,o=e.gain??(a&&a.id===e.resultKey&&a.hero===n.hero?a:void 0),c=`<div class="summary"><b>${e.onlineId?r(`排位賽`,`Ranked`,`排位赛`):this.mode(t)}</b>
      <span class="win">${e.kills[n.team]}</span> / <span class="loss">${e.kills[1-n.team]}</span>
      ${N(`clock`,16)} ${sn(t.seconds)} ${Q()?``:X(t.reward,!0)}
      ${de(this.language())}</div>`,l=this.queued?r(`再次配對`,`Queue again`,`再次匹配`):r(`再來一局`,`Play again`,`再来一局`),u=`
      ${this.button(N(`exit`,18)+r(`回大廳`,`Back to Home`,`回大厅`),this.close,`ui-btn--secondary`,`data-back`)}
      ${this.button(N(`play`,18)+l,this.rematch,`primary ui-btn--primary`,`data-rematch`)}`,d=`<footer>${Q()?this.rewardOffer(t.reward):``}${u}</footer>`;if(this.resultTab===`charts`)return c+this.playerChart(e)+d;if(this.resultTab===`teams`){let t=new Map(R.map(t=>[t,V(e.players,t).max])),a=(e,n)=>{let r=Math.round(e.score[n]);return`<td data-stat="${n}" style="--share:${B(r,t.get(n))}%">${r}</td>`},o=[n.team,1-n.team].map((t,o)=>{let c=e.players.filter(e=>e.team===t),l=o?r(`敵方`,`Enemies`,`敌方`):r(`我方`,`Allies`);return`<tbody class="${o?`foes`:`allies`}">
          <tr class="team-label"><td colspan="9">${l} · ${e.kills[t]}</td></tr>${c.map(e=>`<tr class="${e.id===n.id?`personal`:``}"><td><div>${this.img(e.hero)}
            <span><bdi>${this.playerName(e)}</bdi><small>${e.bot?`AI`:e.name?i(s[e.hero].name):e.id===n.id?r(`你`,`You`):r(`玩家`,`Player`)}</small></span>
            ${F(this.language(),e)}</div></td><td>${Y(e.score)}</td>
            ${a(e,`damage`)}${a(e,`taken`)}<td>${e.values[2]}%</td>
            ${a(e,`earned`)}${a(e,`towers`)}${a(e,`healed`)}<td>${e.score.lastHits}</td></tr>`).join(``)}</tbody>`}).join(``);return c+`<main class="scroll board" data-scroll><table>
        <thead><tr><th>${r(`玩家`,`Player`)}</th><th>K / D / A</th>
        ${q.slice(0,5).map(e=>`<th>${i(e)}</th>`).join(``)}
        <th>${r(`治療`,`Heals`,`治疗`)}</th><th>${r(`尾刀`,`CS`)}</th></tr></thead>
        ${o}</table></main>`+d}return c+`<main class="overview scroll" data-scroll>
      ${o?tn(this.language(),o):``}
      <section class="hero-result">
        <b class="verdict${e.won?``:` loss`}">${this.outcome(e.won)}</b>
        ${this.img(n.hero)}
        <h3>${i(s[n.hero].name)}</h3>
        ${F(this.language(),n,`full`)}
        <strong>${Y(t)}</strong>${this.rankResult(e)}
      </section>
      ${I(q.map(i),n.values,n.axes)}
      <div class="team-summary">
        ${lt(this.language(),e.players,n.team)}
        ${dt(this.language(),e.gold,n.team)}
      </div>
      </main>`+d}};export{cn as Panels};