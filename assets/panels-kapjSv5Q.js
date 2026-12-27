import{K as e,q as t}from"./index-Bpdw156S.js";import{D as n,M as r,N as i,k as a,t as o}from"./heroes-DuDa_3S1.js";import"./items-Bpa2pBTQ.js";import{a as s,i as c,n as l,t as u}from"./catalog-BTr2Yyo-.js";import{a as d,c as f,i as p,l as m,o as h,r as g,s as _,t as v,u as y}from"./profile-Dlfvr6In.js";var b={classic:`#ffe6ab`,mint:`#53efb2`,peach:`#ff8774`,sky:`#66baff`,lilac:`#c29aff`},x=e=>`<i class="dye" style="--paint:${b[e]}"></i>`,S={none:`<circle cx="24" cy="24" r="17"/><path d="M12 36 36 12"/>`,frame:`<path d="M7 6H41V42H7Z" stroke="#ef984c" stroke-width="6"/><path d="M6 5H42V41H6Z"/><path fill="#28d7aa" d="M17 6L24 1 31 6 24 11ZM17 41L24 36 31 41 24 46Z"/>`,exam:`<path fill="#ffefa4" d="M3 36 10 10H37L45 36Z"/><path fill="#fffbee" d="M4 36 11 10H37L31 36Z"/><path stroke="#ec4b4b" d="M11 20L14 17 13 26 M18 30L28 27 M19 17Q23 14 21 24Q16 29 19 17ZM26 17Q30 14 28 24Q23 29 26 17Z"/>`,shades:`<path fill="#152438" d="M2 15H46L43 29Q33 39 27 28L24 20 21 28Q15 39 5 29Z"/><path stroke="#84e2ff" d="M10 24L14 20M31 24L35 20"/>`,boba:`<path stroke="#ff8d86" stroke-width="5" d="M26 21L33 4"/><path fill="#ecac78" d="M10 16H38L33 43H15Z"/><path stroke="#fff5d6" stroke-width="6" d="M9 15H39"/><path stroke="#311e3e" stroke-width="6" d="M20 36h.2M28 36h.2M25 29h.2"/>`,chain:`<path stroke="#ed9a2d" stroke-width="7" d="M4 11Q24 43 44 11"/><path stroke-dasharray="3 4" d="M4 10Q24 42 44 10"/><path fill="#24b797" d="M16 32L24 23 32 32 24 42Z"/>`,sticker:`<circle fill="#ee444c" cx="24" cy="24" r="18"/><path d="M17 31L31 17"/><circle cx="17" cy="18" r="3"/><circle cx="31" cy="30" r="3"/>`,pacifier:`<rect x="3" y="10" width="42" height="19" rx="10" fill="#ff798d"/><circle cx="24" cy="32" r="10" stroke="#54f6d7" stroke-width="5"/><circle cx="24" cy="19" r="9" fill="#10c6ab"/>`},C=e=>`<svg viewBox="0 0 48 48" fill="none" stroke="#ffefa8" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${S[e]}</svg>`;function w(e){let t=[`#ec975d`,`#c9dfff`,`#ffce4e`,`#6feed1`,`#5fbbff`,`#ce91ff`,`#ffe991`][e],n=`<path d="M88 52L4 17 24 51 53 60 21 56 43 77 64 78 46 84 78 99Z" fill="${t}" stroke="#fff2c6" stroke-width="2"/>
    <path d="M87 61L4 17 28 42 57 55 24 51 55 61 22 56 55 72 78 77 46 84 79 88Z" fill="#461c39" opacity=".45"/>`;return`<svg class="crest" viewBox="0 0 220 140" aria-hidden="true">
    <circle cx="110" cy="70" r="66" fill="none" stroke="${t}" stroke-opacity=".5" stroke-dasharray="2 5"/>
    ${n}<g transform="translate(220 0) scale(-1 1)">${n}</g>
    <path fill="#172636" stroke="#ffe79f" stroke-width="3" d="M110 9L160 35 154 91 110 128 66 91 60 35Z"/>
    <path fill="${t}" d="M110 14L155 37 149 89 110 121 71 89 65 37Z"/>
    <path fill="#061d35" opacity=".45" d="M110 121L149 89 155 37 110 101 65 37 71 89Z"/>
    <path fill="#173344" d="M110 25L144 47 138 82 110 107 82 82 76 47Z"/>
    <path fill="${t}" d="M110 33L136 64 110 98 84 64Z"/>
    <path fill="#fff5d6" d="M110 33L104 61 84 64ZM110 43L115 59 131 64 115 69 110 85 105 69 89 64 105 59Z"/>
    <path fill="#1e183e" opacity=".4" d="M136 64L110 98 119 70Z"/>
  </svg>`}function T(e,t,n){let r=(e,t)=>[170+Math.sin(e*Math.PI/3)*t,118-Math.cos(e*Math.PI/3)*t],i=(t,n)=>e.map((e,i)=>r(i,t*(n?.[i]??1)).join(`,`)).join(` `),a=[20,40,60,80].map(e=>`<polygon points="${i(e)}"/>`).join(``),o=e.map((e,t)=>`<path d="M170 118L${r(t,80)}"/>`).join(``),s=e.map((e,n)=>{let[i,a]=r(n,103),o=i+(n===1||n===2?20:n===4||n===5?-20:0),s=n===5?t[n].toFixed(1):t[n]+(n===2?`%`:``);return`<text x="${o}" y="${a-1}">${e}<tspan x="${o}" dy="16" fill="#fff5d6" font-weight="700">${s}</tspan></text>`}).join(``);return`<svg class="radar" viewBox="0 -3 340 247" role="img" aria-label="${e.map((e,n)=>e+` `+(n===5?t[n].toFixed(1):t[n])+(n===2?`%`:``)).join(`, `)}">
    <g fill="none" stroke="#91c6ce" stroke-opacity=".4">${a}${o}</g>
    <polygon points="${i(80,n)}" fill="#36e3c5" fill-opacity=".32" stroke="#36e3c5" stroke-width="2.5"/>
    ${n.map((e,t)=>`<circle cx="${r(t,80*e)[0]}" cy="${r(t,80*e)[1]}" r="3.8" fill="#ffe8ab"/>`).join(``)}
    <g text-anchor="middle" font-size="15" fill="#a8dcd9">${s}</g>
  </svg>`}var E=[`damage`,`taken`,`earned`,`healed`,`towers`],D={damage:[`輸出`,`Damage`,`输出`],taken:[`承傷`,`Taken`,`承伤`],earned:[`經濟`,`Gold`,`经济`],healed:[`治療`,`Heals`,`治疗`],towers:[`推塔`,`Towers`,`推塔`]},O=(e,t)=>t>0?Math.min(100,Math.max(0,e*100/t)):0;function k(e,t){let n=[0,0],r=0;for(let i of e){let e=Math.round(i.score[t]);n[i.team]+=e,r=Math.max(r,e)}return{totals:n,max:r}}var A=e=>[t(e,`我方`,`Allies`),t(e,`敵方`,`Enemies`,`敌方`)],j=e=>Math.floor(e/60)+`:`+String(Math.floor(e)%60).padStart(2,`0`),M=e=>e>0?`+`+e:String(e);function N(t,n,r){let[i,a]=A(t);return`<section class="compare"><h4><span>${i}</span><span>${a}</span></h4>${E.map(i=>{let{totals:a}=k(n,i),o=a[r],s=a[1-r];return`<div class="compare-row" data-compare="${i}">
      <b>${o}</b><span>${e(t,D[i])}</span><b>${s}</b>
      <i aria-hidden="true" class="split${o+s?``:` empty-total`}" style="--share:${O(o,o+s)}%"></i>
    </div>`}).join(``)}</section>`}function P(e,t){let n=e.map(e=>t===0?e.blue-e.red:e.red-e.blue),r=1;for(let e of n)r=Math.max(r,Math.abs(e));let i=e[0]?.time??0,a=e.at(-1)?.time??0,o=[],s=[],c=[],l=``,u=0,d=0,f=()=>{l&&(d===u?c.push(l+`h.1`):(o.push(l),s.push(l+`V50H`+u+`Z`)))};for(let t=0;t<e.length;t++){let o=Math.round(1e3*(e[t].time-i)/Math.max(a-i,.01))/2,s=Math.round(500-452*n[t]/r)/10;!t||e[t].time-e[t-1].time>7.5?(f(),l=`M`,u=o):l+=`L`,l+=o+` `+s,d=o}return f(),{start:i,end:a,line:o.join(``),area:s.join(``),isolated:c.join(``),lead:n.at(-1)??0,peak:r}}function F(e,n,r){if(!n||n.length<2)return``;let{start:i,end:a,line:o,area:s,isolated:c,lead:l}=P(n,r),u=t(e,`經濟差`,`Gold lead`,`经济差`),[d,f]=A(e);return`<section class="gold-plot">
    <h4>${u}<strong class="${l<0?`loss`:`win`}">${M(l)}</strong></h4>
    <svg role="img" aria-label="${u} · ${j(i)} – ${j(a)} · ${M(l)}" viewBox="0 0 500 100" preserveAspectRatio="none">
      <defs><linearGradient id="mh-lead" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="100">
        <stop offset=".5" stop-color="var(--us)"/><stop offset=".5" stop-color="var(--them)"/>
      </linearGradient></defs>
      <path d="M0 22H500 M0 78H500" stroke="currentColor" opacity=".11" vector-effect="non-scaling-stroke"/>
      <path d="M0 50H500" stroke="currentColor" opacity=".5" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/>
      <path class="lead-area" d="${s}" fill="url(#mh-lead)" opacity=".3"/>
      <path class="lead-line" d="${o+c}" fill="none" stroke="url(#mh-lead)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
    </svg>
    <div><time>${j(i)}</time><b>${d}</b><b>${f}</b><time>${j(a)}</time></div>
  </section>`}function I(e,n){if(n.length<2)return``;let r=[...n].reverse(),i=r.filter(e=>e.won).length,a=r.map(e=>(e.kills+e.assists)/Math.max(1,e.deaths)),o=Math.max(...a,1),s=a.map((e,t)=>(2+296*t/(a.length-1)).toFixed(1)+`,`+(35-32*e/o).toFixed(1)),c=t(e,`勝`,`W`,`胜`),l=t(e,`敗`,`L`,`败`),u=r.map(e=>`<i class="${e.won?`won`:`lost`}"></i>`).join(``),d=r.map(e=>e.won?c:l).join(` `);return`<section class="recent-form">
    <div><b>${i}${c} · ${r.length-i}${l}</b>
      <i class="split" style="--share:${O(i,r.length)}%" aria-hidden="true"></i>
      <div role="img" aria-label="${d}" class="form-marks">${u}</div>
    </div>
    <div><b>${t(e,`近期 KDA`,`Recent KDA`,`近期 KDA`)}</b>
      <svg role="img" aria-label="KDA · ${a.map(e=>e.toFixed(1)).join(`, `)}" viewBox="0 0 300 38" preserveAspectRatio="none">
        <path d="M2 38L${s.join(` `)}V38Z" fill="currentColor" opacity=".1"/>
        <polyline points="${s.join(` `)}" stroke="currentColor" stroke-width="2" stroke-linejoin="round" fill="none" vector-effect="non-scaling-stroke"/>
      </svg>
    </div>
  </section>`}var L={rank:[`排位紀錄`,`Ranked record`,`排位记录`],prep:[`備戰`,`Loadouts`,`备战`],wardrobe:[`造型間`,`Wardrobe`,`造型间`],backup:[`本機存檔`,`Local save`,`本机存档`]},R={all:[`全部裝備`,`All items`,`全部装备`],boots:[`鞋子`,`Boots`,`鞋子`],physical:[`物攻`,`Attack`,`物攻`],magic:[`法術`,`Magic`,`法术`],defense:[`防禦`,`Defense`,`防御`],jungle:[`打野`,`Jungle`,`打野`],support:[`輔助`,`Support`,`辅助`],parts:[`零件`,`Parts`,`零件`]},z={force:[`物攻 +5`,`AD +5`,`物攻 +5`],magic:[`法強 +8`,`AP +8`,`法强 +8`],health:[`生命 +65`,`HP +65`,`生命 +65`],speed:[`移速 +0.12 米/秒`,`Speed +0.12 m/s`,`移速 +0.12 米/秒`],haste:[`冷卻縮減 +3%`,`Cooldown −3%`,`冷却缩减 +3%`],guard:[`物防、魔防 +4`,`Armor & MR +4`,`物防、魔防 +4`]},B={force:`sword`,magic:`crystal`,health:`heart`,speed:`roam`,haste:`clock`,guard:`shield`},V=[[`強攻`,`Striker`,`强攻`],[`法師`,`Caster`,`法师`],[`坦克`,`Tank`,`坦克`],[`遊走`,`Roamer`,`游走`]],H={classic:[`原味`,`Original`,`原味`],mint:[`薄荷`,`Mint`,`薄荷`],peach:[`蜜桃`,`Peach`,`蜜桃`],sky:[`晴空`,`Sky`,`晴空`],lilac:[`丁香`,`Lilac`,`丁香`],none:[`不配戴`,`None`,`不佩戴`],frame:[`《蒙娜麗蛙》畫框`,`Mona Froga frame`,`《蒙娜丽蛙》画框`],exam:[`奶蛙學 100 分試卷帽`,`Perfect score hat`,`奶蛙学 100 分试卷帽`],shades:[`全脂黑墨鏡`,`Full-fat shades`,`全脂黑墨镜`],boba:[`頭頂珍奶杯`,`Boba crown`,`头顶珍奶杯`],chain:[`西格瑪大金鍊`,`Sigma gold chain`,`西格玛大金链`],sticker:[`過期折扣貼紙`,`Expired sticker`,`过期折扣贴纸`],pacifier:[`超大奶嘴`,`Giant pacifier`,`超大奶嘴`]},U=[[`輸出`,`Damage`,`输出`],[`承傷`,`Taken`,`承伤`],[`參團`,`Teamfight`,`参团`],[`發育`,`Gold`,`发育`],[`推塔`,`Towers`,`推塔`],[`KDA`,`KDA`,`KDA`]],W=e=>e.replaceAll(`&`,`&amp;`).replaceAll(`<`,`&lt;`).replaceAll(`>`,`&gt;`).replaceAll(`"`,`&quot;`),G=e=>Math.floor(e/60)+`:`+String(e%60).padStart(2,`0`),K=e=>[e.kills,e.deaths,e.assists].join(` / `),q=e=>e?`<b class="medal">${e}</b>`:``,J=(e,t=!1)=>`<b class="coin">${u(`coin`,18)}${t?`+`:``}${e}</b>`,Y=e=>`aria-pressed="${e}"`,X=(e,t,n)=>`<option value="${e}" ${n?`selected`:``}>${t}</option>`,Z=class{profile;language;portrait;preview;tab;hero;close;receipt;rematch;arena;root;actions=[];secondary=!1;resultTab=`report`;metric=`damage`;slot=0;group=`all`;look={};pending=``;message;fileRead=0;constructor(e,t,n,r,i,a,o,s,c,l,u=`classic`){this.profile=t,this.language=n,this.portrait=r,this.preview=i,this.tab=a,this.hero=o,this.close=s,this.receipt=c,this.rematch=l,this.arena=u,this.root=e.ownerDocument.createElement(`dialog`),e.append(this.root),this.root.className=`mh-meta mh-`+a,this.root.addEventListener(`cancel`,e=>{e.preventDefault(),this.close()}),this.root.onclick=e=>{let t=e.target.closest(`button[data-act]`);t&&!t.disabled&&this.actions[Number(t.dataset.act)]?.()},this.root.onchange=e=>{let t=e.target;t instanceof HTMLSelectElement&&(t.name===`hero`&&this.choose(t.value),t.name===`group`&&(this.group=t.value,this.render(!0))),t instanceof HTMLInputElement&&t.files?.length&&this.read(t.files[0])}}mount(){this.choose(this.hero),this.root.showModal()}dispose(){this.fileRead++,this.root.close(),this.root.remove()}choose(e){if(this.hero=e,this.slot=0,this.group=`all`,this.tab===`wardrobe`){let{skin:t,accessory:n}=this.profile.loadout(e);this.look={skin:t,accessory:n},this.preview(e,this.look)}this.render(!0)}w=t=>e(this.language(),t);t=(e,n,r=e)=>t(this.language(),e,n,r);img(e){return`<img class="face" draggable="false" alt="" src="${W(this.portrait(e))}">`}button(e,t,n=``,r=``){return`<button type="button" class="${n}" data-act="${this.actions.push(t)-1}" ${r}>${e}</button>`}heroSelect(){return`<select name="hero" aria-label="${this.t(`英雄`,`Hero`)}">${a.map(e=>X(e,this.w(o[e].name),e===this.hero)).join(``)}</select>`}tabs(e,t){return`<div class="tabs">${[e,t].map((e,t)=>this.button(e,()=>{this.secondary=!!t,this.slot=0,this.render(!0)},``,Y(this.secondary===!!t))).join(``)}</div>`}render(e=!1){let t=this.root.querySelector(`[data-scroll]`)?.scrollTop??0,n=this.root.querySelector(`:focus`),r=n?.dataset.act?`[data-act="${n.dataset.act}"]`:n?.tagName===`SELECT`?`select[name="${n.getAttribute(`name`)}"]`:``;this.actions=[];let{tab:i,t:a,w:o,receipt:s}=this,c=i===`result`?this.resultTab===`report`?a(`結算`,`Results`,`结算`):this.outcome(s.won):o(L[i]),l={rank:`ranked`,prep:`bag`,wardrobe:`wardrobe`,backup:`save`,result:`score`}[i],d=s?this.resultTabs():i===`prep`||i===`wardrobe`?this.heroSelect():``,f=this.profile.status===`saved`?``:this.profile.status===`memory`?a(`無法儲存，離開前請匯出存檔。`,`Storage unavailable. Export before leaving.`,`无法保存，离开前请导出存档。`):a(`存檔損毀，暫存於記憶體。匯入有效備份即可修復。`,`Unreadable save. Import a valid backup to resume saving.`,`存档损坏，暂存于内存。导入有效备份即可修复。`),p=`<header><h2 class="${s&&!s.won?`loss`:``}">${u(l)}${c}</h2>
      ${d}${s?``:J(this.profile.save.coins)}
      ${this.button(u(`close`,21),this.close,`close`,`aria-label="${a(`關閉`,`Close`,`关闭`)}"`)}
    </header>`,m=i===`rank`?this.record():i===`prep`?this.prep():i===`wardrobe`?this.wardrobe():i===`backup`?this.backup():this.result(s);this.root.setAttribute(`aria-label`,c),this.root.lang=this.language()===`en`?`en`:this.language()===`tw`?`zh-Hant`:`zh-Hans`,this.root.innerHTML=`<div class="surface">${p}${f?`<div class="warning" role="status">${f}</div>`:``}${m}</div>`;let h=this.root.querySelector(`[data-scroll]`);h&&!e&&(h.scrollTop=t),r&&this.root.open&&this.root.querySelector(r)?.focus({preventScroll:!0})}outcome(e){return e?this.t(`勝利`,`Victory`,`胜利`):this.t(`落敗`,`Defeat`,`落败`)}mode(e){return(e.ranked?this.t(`排位`,`Ranked`)+` · `:``)+(e.mode===`duel`?`1v1`:e.mode===`aram`?this.t(`大亂鬥`,`ARAM`,`大乱斗`):`5v5`)}change(e){return e.ranked?e.protected?u(`shield`,18)+this.t(`保星`,`Protected`):(e.delta>0?`+`:``)+e.delta+u(`star`,17):``}record(){let{t:e,w:t}=this,{stars:n,history:r,protection:i}=this.profile.save,a=m(n),s=_(n),c=a===f.length-1,l=r.length?Math.round(r.filter(e=>e.won).length/r.length*100)+`%`:`—`,d=r.map(e=>{let n=new Date(e.at);return`<div class="match">
        ${this.img(e.hero)}
        <div><strong>${t(o[e.hero].name)}</strong><small>${this.mode(e)}</small></div>
        <div><b class="${e.won?`win`:`loss`}">${this.outcome(e.won)}</b> ${q(e.medal)}
        <small>${K(e)}</small></div>
        <div><span>${this.change(e)}</span><small>${J(e.reward,!0)}</small></div>
        <div><span>${G(e.seconds)}</span><small>${n.getMonth()+1}/${n.getDate()}</small></div>
      </div>`}).join(``);return`<main class="record">
      <section class="ladder">
        ${w(a)}
        <h3>${t(f[a])}</h3>
        <div class="stars">${c?u(`star`)+s:Array.from({length:5},(e,t)=>`<span class="${t<s?``:`dim`}">${u(`star`)}</span>`).join(``)}</div>
        ${c?``:`<small>${e(`再贏`,`Win`,`再赢`)} ${5-s} ${e(`場晉級`,`to reach`,`场晋级`)} ${t(f[a+1])}</small>`}
        <div class="shield">${u(`shield`,20)} ${e(`保星值`,`Protection`)} ${i}/100</div>
        <div class="protection" role="meter" aria-label="${e(`保星值`,`Protection`)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${i}"><i style="width:${i}%"></i></div>
        <small>${e(`排位勝 +25、敗 +10。集滿 100 抵銷一次掉星。`,`Ranked wins add 25, losses add 10. At 100, keep your next lost star.`,`排位胜 +25、败 +10。集满 100 抵消一次掉星。`)}</small>
      </section>
      <section class="history">
        <h4>${u(`clock`,19)} ${e(`近期戰績`,`Recent games`,`近期战绩`)} · ${r.length}
        <small>${e(`勝率`,`Wins`,`胜率`)} ${l}</small></h4>
        <div class="scroll" data-scroll>${I(this.language(),r)}${d||`<div class="empty">${u(`classic`,42)}
          ${e(`完成第一場對戰，留下你的紀錄。`,`Finish a match to start your record.`,`完成第一场对战，留下你的记录。`)}</div>`}</div>
      </section>
    </main>`}buildPicker(){let{hero:e,profile:t,t:n,w:r}=this,i=t.presetIndex(e),a=(n,r)=>this.button(`<span aria-hidden="true">${r===i?u(`check`,14):``}</span>${n}`,()=>{r!==i&&t.choosePreset(e,r)&&this.render()},``,`data-preset="${r}" ${Y(r===i)}`),o=l(e,this.arena).map(({name:e},t)=>a(r(e),t));return t.hasCustom(e)&&o.push(a(n(`自訂`,`Custom`,`自定义`),-1)),`<div class="build-picker" role="group" aria-label="${n(`出裝方案`,`Item builds`,`出装方案`)}">${o.join(``)}</div>`}prep(){let{w:e,t,hero:n,slot:i}=this,{build:a,runes:o}=this.profile.loadout(n,this.arena),l=()=>{this.secondary?this.profile.prepareRunes(n,p(n).runes):this.profile.choosePreset(n,0),this.slot=0,this.group=`all`,this.render(!0)},f=this.arena===`duel`?`1v1`:this.arena===`aram`?t(`大亂鬥`,`ARAM`,`大乱斗`):`5v5`,m=[];this.secondary||m.push(t(`點選方案立即套用`,`Tap a build to equip`,`点击方案立即应用`)),this.profile.status===`saved`&&m.push(t(`自動儲存`,`Auto-save`,`自动保存`));let h=`<div class="tools prep-tools">${this.img(n)}
      ${this.tabs(u(`bag`,17)+t(`出裝`,`Items`,`出装`),u(`rune`,17)+t(`銘文`,`Arcana`,`铭文`))}
      <small>${f}<span>${m.map(e=>` · `+e).join(``)}</span></small>
      ${this.button(t(`恢復推薦`,`Reset`,`恢复推荐`),l)}
    </div>`,g=e=>()=>{this.slot=e,this.render()},_=t=>u(B[t],22)+e(z[t]);if(this.secondary){let a=d.map((t,r)=>this.button(e(V[r]),()=>{this.profile.prepareRunes(n,t),this.render()},``,Y(t.every((e,t)=>o[t]===e)))).join(``),s=r.map(e=>this.button(_(e),()=>{o[i]=e,this.profile.prepareRunes(n,o),this.render()},`rune`,Y(e===o[i]))).join(``);return h+`<main class="scroll rune-page">
        <div class="three">${o.map((e,t)=>this.button(`<b>${t+1}</b>${_(e)}`,g(t),`rune`,Y(t===i))).join(``)}</div>
        <div class="tools">${t(`預設`,`Preset`,`预设`)} ${a}</div>
        <small>${t(`選擇欄位後點選銘文，可重複裝備。`,`Choose a slot, then an Arcana bonus. Duplicate bonuses stack.`,`选择栏位后点击铭文，可重复装备。`)}</small>
        <div class="three">${s}</div>
      </main>`}let v=e=>{let r=i+e,s=e>0?t(`延後`,`Move later`,`延后`):t(`提前`,`Move earlier`);return this.button(u(e>0?`right`:`left`,18),()=>{r<0||r>=a.length||([a[i],a[r]]=[a[r],a[i]],this.profile.prepare(n,a,o),this.slot=r,this.render())},`shift`,`data-shift="${e}" title="${s}" aria-label="${s}" ${r<0||r>=a.length?`disabled`:``}`)},b=s[a[i]],x=a.map((t,n)=>this.button(`<b>${n+1}</b>${u(`item-`+t,38)}<span>${e(s[t].name)}</span>`,g(n),`slot`,Y(n===i)+` data-slot-id="`+t+`"`)).join(``),S=Object.entries(R).map(([t,n])=>X(t,e(n),t===this.group)).join(``),C=c.filter(e=>e.id!==`empty`&&(this.group===`all`||e.group===this.group)).map(r=>{let s=a.slice();s[i]=r.id;let c=y(s);return this.button(`${u(`item-`+r.id,32)}<span>${e(r.name)}<small>${c?J(r.price):u(`lock`,14)+t(`裝備衝突`,`Conflict`,`装备冲突`)}</small></span>`,()=>{r!==b&&this.profile.prepare(n,s,o)&&this.render()},`item`,Y(r===b)+` data-gear="`+r.id+`"`+(c?``:` disabled`))}).join(``),w=`<div class="detail">
        <select name="group" aria-label="${t(`分類`,`Category`,`分类`)}">${S}</select>
        ${v(-1)}${v(1)}
        <div class="scroll" tabindex="0"><strong>${i+1} · ${e(b.name)}</strong> ${e(b.desc)}</div>
      </div>`;return h+this.buildPicker()+`<div class="six">${x}</div>
      <div class="gear-browser">
        ${w}
        <small class="build-hint">${t(`選擇欄位，用箭頭排序或點裝備替換。修改會存為所有模式共用的自訂方案。`,`Select a slot, then move it or replace its item. Edits save to Custom for all modes.`,`选择栏位，用箭头排序或点击装备替换。修改会存为所有模式共用的自定义方案。`)}</small>
        <main class="scroll catalog" data-scroll>${C}</main>
      </div>`}wardrobe(){let{t:e,w:t,hero:r,look:a,profile:o}=this,s=o.loadout(r),c=s.skin===a.skin&&s.accessory===a.accessory,l=o.cost(a),d=o.save.coins>=l,f=t=>t===`none`||o.save.owned.includes(t)?`<small class="win">${u(`check`,14)}${e(`已擁有`,`Owned`,`已拥有`)}</small>`:J(h[t]),p=e=>{this.look=e,this.preview(r,e),this.render()},m=i.map(e=>this.button(x(e)+t(H[e])+f(e),()=>p({...a,skin:e}),`sample`,Y(a.skin===e))).join(``),g=[`none`,...n].map(e=>this.button(C(e)+t(H[e])+f(e),()=>p({...a,accessory:e===`none`?void 0:e}),`sample`,Y((a.accessory??`none`)===e))).join(``),_=c?e(`已裝備`,`Equipped`,`已装备`):d?l?e(`解鎖並裝備`,`Unlock & equip`,`解锁并装备`):e(`裝備`,`Equip`,`装备`):e(`金幣不足`,`Need coins`,`金币不足`);return`<main class="scroll boutique" data-scroll>
      <h4>${e(`色彩`,`Dyes`)}</h4><div class="dyes">${m}</div>
      <h4>${e(`配件`,`Accessories`)}</h4><div class="pins">${g}</div>
      </main>
      <footer><small>${e(`解鎖後全英雄共用`,`Unlocks for all heroes`,`解锁后全英雄共用`)}</small>
      ${this.button(_+(l?J(l):``),()=>{o.equip(r,a)&&this.render()},`primary`,c||!d?`disabled`:``)}</footer>`}resultTabs(){let{t:e}=this,t={report:e(`戰報`,`Report`,`战报`),charts:e(`圖表`,`Charts`,`图表`),teams:e(`全場`,`Teams`,`全场`)};return`<div class="tabs">${[`report`,`charts`,`teams`].map(e=>this.button(t[e],()=>{this.resultTab=e,this.render(!0)},``,`data-result-tab="${e}" ${Y(this.resultTab===e)}`)).join(``)}</div>`}playerName(e){return e.bot||!e.name?this.w(o[e.hero].name):W(e.name)}playerChart(e){let{t,w:n,metric:r}=this,{totals:i,max:a}=k(e.players,r),o=E.map(e=>this.button(n(D[e]),()=>{this.metric=e,this.render()},``,`data-metric="${e}" ${Y(r===e)}`)).join(``),s=[e.me.team,1-e.me.team].map((n,o)=>{let s=o?t(`敵方`,`Enemies`,`敌方`):t(`我方`,`Allies`),c=i[n],l=e.players.filter(e=>e.team===n).map(t=>{let n=Math.round(t.score[r]),i=this.playerName(t);return`<div class="player-bar${e.me.id===t.id?` personal`:``}" data-standing="${t.id}">
          ${this.img(t.hero)}
          <div class="bar-id"><bdi title="${i}">${i}</bdi>${q(t.medal)}</div>
          <div class="bar-gauge" aria-hidden="true"><i style="width:${O(n,a)}%"></i></div>
          <strong>${n}</strong><small>${+O(n,c).toFixed(1)}%</small>
        </div>`}).join(``);return`<section class="${o?`foes`:`allies`}"><h4>${s} <span>${c}</span></h4>${l}</section>`}).join(``);return`<main class="player-charts"><div role="group" aria-label="${n(D[r])}" class="chart-controls">${o}</div>
      <div class="chart-teams scroll" data-scroll>${s}</div></main>`}result(e){let{match:t,me:n}=e,{t:r,w:i}=this,{stars:a,protection:s}=this.profile.save,c=`<div class="summary"><b>${this.mode(t)}</b>
      <span class="win">${e.kills[n.team]}</span> / <span class="loss">${e.kills[1-n.team]}</span>
      ${u(`clock`,16)} ${G(t.seconds)} ${J(t.reward,!0)}</div>`,l=`<footer>
      ${this.button(u(`exit`,18)+r(`回大廳`,`Lobby`,`回大厅`),this.close)}
      ${this.button(u(`play`,18)+r(`再來一局`,`Play again`,`再来一局`),this.rematch,`primary`,`data-rematch`)}
    </footer>`;if(this.resultTab===`charts`)return c+this.playerChart(e)+l;if(this.resultTab===`teams`){let t=new Map(E.map(t=>[t,k(e.players,t).max])),a=(e,n)=>{let r=Math.round(e.score[n]);return`<td data-stat="${n}" style="--share:${O(r,t.get(n))}%">${r}</td>`},s=[n.team,1-n.team].map((t,s)=>{let c=e.players.filter(e=>e.team===t),l=s?r(`敵方`,`Enemies`,`敌方`):r(`我方`,`Allies`);return`<tbody class="${s?`foes`:`allies`}">
          <tr class="team-label"><td colspan="9">${l} · ${e.kills[t]}</td></tr>${c.map(e=>`<tr class="${e.id===n.id?`personal`:``}"><td><div>${this.img(e.hero)}
            <span><bdi>${this.playerName(e)}</bdi><small>${e.bot?`AI`:e.name?i(o[e.hero].name):e.id===n.id?r(`你`,`You`):r(`玩家`,`Player`)}</small></span>
            ${q(e.medal)}</div></td><td>${K(e.score)}</td>
            ${a(e,`damage`)}${a(e,`taken`)}<td>${e.values[2]}%</td>
            ${a(e,`earned`)}${a(e,`towers`)}${a(e,`healed`)}<td>${e.score.lastHits}</td></tr>`).join(``)}</tbody>`}).join(``);return c+`<main class="scroll board" data-scroll><table>
        <thead><tr><th>${r(`玩家`,`Player`)}</th><th>K / D / A</th>
        ${U.slice(0,5).map(e=>`<th>${i(e)}</th>`).join(``)}
        <th>${r(`治療`,`Heals`,`治疗`)}</th><th>${r(`尾刀`,`CS`)}</th></tr></thead>
        ${s}</table></main>`+l}let d=t.ranked?`<div class="shield">${u(`ranked`,20)} ${i(f[m(a)])} ${_(a)} · ${this.change(t)}</div>
      <small>${r(`保星值`,`Protection`)} ${s}/100</small>`:``;return c+`<main class="overview scroll" data-scroll>
      <section class="hero-result">
        <b class="verdict${e.won?``:` loss`}">${this.outcome(e.won)}</b>
        ${this.img(n.hero)}
        <h3>${i(o[n.hero].name)} ${q(n.medal)}</h3>
        <strong>${K(t)}</strong>${d}
      </section>
      ${T(U.map(i),n.values,n.axes)}
      <div class="team-summary">
        ${N(this.language(),e.players,n.team)}
        ${F(this.language(),e.gold,n.team)}
      </div>
      </main>`+l}async read(e){let t=++this.fileRead,n=``;if(e.size<=65536)try{n=await e.text()}catch{}this.fileRead===t&&this.checkBackup(n)}checkBackup(e){this.fileRead++,this.pending=g(e)?e:``,this.message=this.pending?void 0:[`無效或不支援的存檔，原紀錄未變更。`,`Invalid or unsupported save. Nothing changed.`,`无效或不支持的存档，原记录未更改。`],this.render()}download(){let e=new Blob([this.profile.encode()],{type:`application/json`}),t=document.createElement(`a`);t.href=URL.createObjectURL(e),t.download=`honor-of-milky-`+new Date().toISOString().slice(0,10)+`.json`,this.root.append(t),t.click(),t.remove(),setTimeout(()=>URL.revokeObjectURL(t.href),1e4)}backup(){let{t:e,w:t}=this,n=this.pending&&g(this.pending);if(n)return`<main class="transfer scroll">
        <h3>${e(`取代目前存檔？`,`Replace current save?`,`替换当前存档？`)}</h3>
        <p>${e(`匯入會覆蓋本機進度、造型與備戰設定。`,`Importing overwrites your local progress, wardrobe and loadouts.`,`导入会覆盖本机进度、造型与备战设置。`)}</p>
        <h4>${t(f[m(n.stars)])} · ${_(n.stars)}${u(`star`,18)} ${J(n.coins)}</h4>
        <div class="tools">${this.button(e(`取消`,`Cancel`),()=>{this.pending=``,this.render()})}
        ${this.button(e(`確認取代`,`Replace save`,`确认替换`),()=>{this.profile.restore(this.pending),this.pending=``,this.message=[`已匯入存檔。`,`Save imported.`,`已导入存档。`],this.render()},`primary`)}</div></main>`;let r=()=>this.root.querySelector(`textarea`);return`<main class="transfer scroll" data-scroll>
      <h3>${e(`進度備份`,`Progress backup`,`进度备份`)} · v1</h3>
      <p>${e(`進度只存在這個瀏覽器。轉移裝置或清除資料前，請先匯出。`,`Progress lives in this browser. Export it before clearing data or changing devices.`,`进度只保存在这个浏览器。切换设备或清除数据前，请先导出。`)}</p>
      <div role="status" class="win">${this.message?t(this.message):``}</div>
      <div class="tools">
        ${this.button(u(`save`,19)+e(`匯出檔案`,`Export file`,`导出文件`),()=>this.download(),`primary`)}
        ${this.button(u(`load`,19)+e(`匯入檔案`,`Import file`,`导入文件`),()=>this.root.querySelector(`input`).click())}
        <input hidden type="file" accept=".json,application/json">
      </div>
      <textarea aria-label="JSON" placeholder="${e(`或在這裡貼上存檔代碼`,`Or paste a save code here`,`或在此处粘贴存档代码`)}" spellcheck="false" maxlength="${v}"></textarea>
      <div class="tools">
        ${this.button(e(`顯示代碼`,`Show code`,`显示代码`),()=>{let e=r();e.value=this.profile.encode(),e.select()})}
        ${this.button(e(`檢查代碼`,`Check code`,`检查代码`),()=>this.checkBackup(r().value))}
      </div>
    </main>`}};export{H as n,Z as t};