import{I as e,L as t}from"./index-vZFl5ZPN.js";import{n,t as r}from"./i18n-CLTv4BMQ.js";import{A as i,N as a,O as o,P as s,t as c}from"./heroes-CCGtHea4.js";import"./items-C5AnGRFc.js";import{a as l,i as u,r as d,t as f}from"./catalog-cYBzVSS2.js";import{a as p,c as m,i as h,l as g,o as _,r as v,s as y,t as b,u as x}from"./profile-DwpZu1F5.js";var S={classic:`#ffe6ab`,mint:`#53efb2`,peach:`#ff8774`,sky:`#66baff`,lilac:`#c29aff`},C=e=>`<i class="dye" style="--paint:${S[e]}"></i>`,w={none:`<circle cx="24" cy="24" r="17"/><path d="M12 36 36 12"/>`,frame:`<path d="M7 6H41V42H7Z" stroke="#ef984c" stroke-width="6"/><path d="M6 5H42V41H6Z"/><path fill="#28d7aa" d="M17 6L24 1 31 6 24 11ZM17 41L24 36 31 41 24 46Z"/>`,exam:`<path fill="#ffefa4" d="M3 36 10 10H37L45 36Z"/><path fill="#fffbee" d="M4 36 11 10H37L31 36Z"/><path stroke="#ec4b4b" d="M11 20L14 17 13 26 M18 30L28 27 M19 17Q23 14 21 24Q16 29 19 17ZM26 17Q30 14 28 24Q23 29 26 17Z"/>`,shades:`<path fill="#152438" d="M2 15H46L43 29Q33 39 27 28L24 20 21 28Q15 39 5 29Z"/><path stroke="#84e2ff" d="M10 24L14 20M31 24L35 20"/>`,boba:`<path stroke="#ff8d86" stroke-width="5" d="M26 21L33 4"/><path fill="#ecac78" d="M10 16H38L33 43H15Z"/><path stroke="#fff5d6" stroke-width="6" d="M9 15H39"/><path stroke="#311e3e" stroke-width="6" d="M20 36h.2M28 36h.2M25 29h.2"/>`,chain:`<path stroke="#ed9a2d" stroke-width="7" d="M4 11Q24 43 44 11"/><path stroke-dasharray="3 4" d="M4 10Q24 42 44 10"/><path fill="#24b797" d="M16 32L24 23 32 32 24 42Z"/>`,sticker:`<circle fill="#ee444c" cx="24" cy="24" r="18"/><path d="M17 31L31 17"/><circle cx="17" cy="18" r="3"/><circle cx="31" cy="30" r="3"/>`,pacifier:`<rect x="3" y="10" width="42" height="19" rx="10" fill="#ff798d"/><circle cx="24" cy="32" r="10" stroke="#54f6d7" stroke-width="5"/><circle cx="24" cy="19" r="9" fill="#10c6ab"/>`},T=e=>`<svg viewBox="0 0 48 48" fill="none" stroke="#ffefa8" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${w[e]}</svg>`;function E(e){let t=[`#ec975d`,`#c9dfff`,`#ffce4e`,`#6feed1`,`#5fbbff`,`#ce91ff`,`#ffe991`][e],n=`<path d="M88 52L4 17 24 51 53 60 21 56 43 77 64 78 46 84 78 99Z" fill="${t}" stroke="#fff2c6" stroke-width="2"/>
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
  </svg>`}function D(e,t,n){let r=(e,t)=>[170+Math.sin(e*Math.PI/3)*t,118-Math.cos(e*Math.PI/3)*t],i=(t,n)=>e.map((e,i)=>r(i,t*(n?.[i]??1)).join(`,`)).join(` `),a=[20,40,60,80].map(e=>`<polygon points="${i(e)}"/>`).join(``),o=e.map((e,t)=>`<path d="M170 118L${r(t,80)}"/>`).join(``),s=e.map((e,n)=>{let[i,a]=r(n,103),o=i+(n===1||n===2?20:n===4||n===5?-20:0),s=n===5?t[n].toFixed(1):t[n]+(n===2?`%`:``);return`<text x="${o}" y="${a-1}">${e}<tspan x="${o}" dy="16" fill="#fff5d6" font-weight="700">${s}</tspan></text>`}).join(``);return`<svg class="radar" viewBox="0 -3 340 247" role="img" aria-label="${e.map((e,n)=>e+` `+(n===5?t[n].toFixed(1):t[n])+(n===2?`%`:``)).join(`, `)}">
    <g fill="none" stroke="#91c6ce" stroke-opacity=".4">${a}${o}</g>
    <polygon points="${i(80,n)}" fill="#36e3c5" fill-opacity=".32" stroke="#36e3c5" stroke-width="2.5"/>
    ${n.map((e,t)=>`<circle cx="${r(t,80*e)[0]}" cy="${r(t,80*e)[1]}" r="3.8" fill="#ffe8ab"/>`).join(``)}
    <g text-anchor="middle" font-size="15" fill="#a8dcd9">${s}</g>
  </svg>`}var O=[`damage`,`taken`,`earned`,`healed`,`towers`],k={damage:[`輸出`,`Damage`,`输出`],taken:[`承傷`,`Taken`,`承伤`],earned:[`經濟`,`Gold`,`经济`],healed:[`治療`,`Heals`,`治疗`],towers:[`推塔`,`Towers`,`推塔`]},A=(e,t)=>t>0?Math.min(100,Math.max(0,e*100/t)):0;function j(e,t){let n=[0,0],r=0;for(let i of e){let e=Math.round(i.score[t]);n[i.team]+=e,r=Math.max(r,e)}return{totals:n,max:r}}var M=e=>[n(e,`我方`,`Allies`),n(e,`敵方`,`Enemies`,`敌方`)],N=e=>Math.floor(e/60)+`:`+String(Math.floor(e)%60).padStart(2,`0`),P=e=>e>0?`+`+e:String(e);function F(e,t,n){let[i,a]=M(e);return`<section class="compare"><h4><span>${i}</span><span>${a}</span></h4>${O.map(i=>{let{totals:a}=j(t,i),o=a[n],s=a[1-n];return`<div class="compare-row" data-compare="${i}">
      <b>${o}</b><span>${r(e,k[i])}</span><b>${s}</b>
      <i aria-hidden="true" class="split${o+s?``:` empty-total`}" style="--share:${A(o,o+s)}%"></i>
    </div>`}).join(``)}</section>`}function I(e,t){let n=e.map(e=>t===0?e.blue-e.red:e.red-e.blue),r=1;for(let e of n)r=Math.max(r,Math.abs(e));let i=e[0]?.time??0,a=e.at(-1)?.time??0,o=[],s=[],c=[],l=``,u=0,d=0,f=()=>{l&&(d===u?c.push(l+`h.1`):(o.push(l),s.push(l+`V50H`+u+`Z`)))};for(let t=0;t<e.length;t++){let o=Math.round(1e3*(e[t].time-i)/Math.max(a-i,.01))/2,s=Math.round(500-452*n[t]/r)/10;!t||e[t].time-e[t-1].time>7.5?(f(),l=`M`,u=o):l+=`L`,l+=o+` `+s,d=o}return f(),{start:i,end:a,line:o.join(``),area:s.join(``),isolated:c.join(``),lead:n.at(-1)??0,peak:r}}function L(e,t,r){if(!t||t.length<2)return``;let{start:i,end:a,line:o,area:s,isolated:c,lead:l}=I(t,r),u=n(e,`經濟差`,`Gold lead`,`经济差`),[d,f]=M(e);return`<section class="gold-plot">
    <h4>${u}<strong class="${l<0?`loss`:`win`}">${P(l)}</strong></h4>
    <svg role="img" aria-label="${u} · ${N(i)} – ${N(a)} · ${P(l)}" viewBox="0 0 500 100" preserveAspectRatio="none">
      <defs><linearGradient id="mh-lead" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="100">
        <stop offset=".5" stop-color="var(--us)"/><stop offset=".5" stop-color="var(--them)"/>
      </linearGradient></defs>
      <path d="M0 22H500 M0 78H500" stroke="currentColor" opacity=".11" vector-effect="non-scaling-stroke"/>
      <path d="M0 50H500" stroke="currentColor" opacity=".5" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/>
      <path class="lead-area" d="${s}" fill="url(#mh-lead)" opacity=".3"/>
      <path class="lead-line" d="${o+c}" fill="none" stroke="url(#mh-lead)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>
    </svg>
    <div><time>${N(i)}</time><b>${d}</b><b>${f}</b><time>${N(a)}</time></div>
  </section>`}function R(e,t){if(t.length<2)return``;let r=[...t].reverse(),i=r.filter(e=>e.won).length,a=r.map(e=>(e.kills+e.assists)/Math.max(1,e.deaths)),o=Math.max(...a,1),s=a.map((e,t)=>(2+296*t/(a.length-1)).toFixed(1)+`,`+(35-32*e/o).toFixed(1)),c=n(e,`勝`,`W`,`胜`),l=n(e,`敗`,`L`,`败`),u=r.map(e=>`<i class="${e.won?`won`:`lost`}"></i>`).join(``),d=r.map(e=>e.won?c:l).join(` `);return`<section class="recent-form">
    <div><b>${i}${c} · ${r.length-i}${l}</b>
      <i class="split" style="--share:${A(i,r.length)}%" aria-hidden="true"></i>
      <div role="img" aria-label="${d}" class="form-marks">${u}</div>
    </div>
    <div><b>${n(e,`近期 KDA`,`Recent KDA`,`近期 KDA`)}</b>
      <svg role="img" aria-label="KDA · ${a.map(e=>e.toFixed(1)).join(`, `)}" viewBox="0 0 300 38" preserveAspectRatio="none">
        <path d="M2 38L${s.join(` `)}V38Z" fill="currentColor" opacity=".1"/>
        <polyline points="${s.join(` `)}" stroke="currentColor" stroke-width="2" stroke-linejoin="round" fill="none" vector-effect="non-scaling-stroke"/>
      </svg>
    </div>
  </section>`}var z={rank:[`排位紀錄`,`Ranked record`,`排位记录`],prep:[`備戰`,`Loadouts`,`备战`],wardrobe:[`造型間`,`Wardrobe`,`造型间`],backup:[`本機存檔`,`Local save`,`本机存档`]},B={all:[`全部裝備`,`All items`,`全部装备`],boots:[`鞋子`,`Boots`,`鞋子`],physical:[`物攻`,`Attack`,`物攻`],magic:[`法術`,`Magic`,`法术`],defense:[`防禦`,`Defense`,`防御`],jungle:[`打野`,`Jungle`,`打野`],support:[`輔助`,`Support`,`辅助`],parts:[`零件`,`Parts`,`零件`]},V={force:[`物攻 +5`,`AD +5`,`物攻 +5`],magic:[`法強 +8`,`AP +8`,`法强 +8`],health:[`生命 +65`,`HP +65`,`生命 +65`],speed:[`移速 +0.12 米/秒`,`Speed +0.12 m/s`,`移速 +0.12 米/秒`],haste:[`冷卻縮減 +3%`,`Cooldown −3%`,`冷却缩减 +3%`],guard:[`物防、魔防 +4`,`Armor & MR +4`,`物防、魔防 +4`]},H={force:`sword`,magic:`crystal`,health:`heart`,speed:`roam`,haste:`clock`,guard:`shield`},U=[[`強攻`,`Striker`,`强攻`],[`法師`,`Caster`,`法师`],[`坦克`,`Tank`,`坦克`],[`遊走`,`Roamer`,`游走`]],W={classic:[`原味`,`Original`,`原味`],mint:[`薄荷`,`Mint`,`薄荷`],peach:[`蜜桃`,`Peach`,`蜜桃`],sky:[`晴空`,`Sky`,`晴空`],lilac:[`丁香`,`Lilac`,`丁香`],none:[`不配戴`,`None`,`不佩戴`],frame:[`《蒙娜麗蛙》畫框`,`Mona Froga frame`,`《蒙娜丽蛙》画框`],exam:[`奶蛙學 100 分試卷帽`,`Perfect score hat`,`奶蛙学 100 分试卷帽`],shades:[`全脂黑墨鏡`,`Full-fat shades`,`全脂黑墨镜`],boba:[`頭頂珍奶杯`,`Boba crown`,`头顶珍奶杯`],chain:[`西格瑪大金鍊`,`Sigma gold chain`,`西格玛大金链`],sticker:[`過期折扣貼紙`,`Expired sticker`,`过期折扣贴纸`],pacifier:[`超大奶嘴`,`Giant pacifier`,`超大奶嘴`]},G=[[`輸出`,`Damage`,`输出`],[`承傷`,`Taken`,`承伤`],[`參團`,`Teamfight`,`参团`],[`發育`,`Gold`,`发育`],[`推塔`,`Towers`,`推塔`],[`KDA`,`KDA`,`KDA`]],K=e=>e.replaceAll(`&`,`&amp;`).replaceAll(`<`,`&lt;`).replaceAll(`>`,`&gt;`).replaceAll(`"`,`&quot;`),q=e=>Math.floor(e/60)+`:`+String(e%60).padStart(2,`0`),J=e=>[e.kills,e.deaths,e.assists].join(` / `),Y=e=>e?`<b class="medal">${e}</b>`:``,X=(e,t=!1)=>`<b class="coin">${l(`coin`,18)}${t?`+`:``}${e}</b>`,Z=e=>`aria-pressed="${e}"`,Q=class{profile;language;portrait;preview;tab;hero;close;receipt;rematch;arena;seat;root;actions=[];secondary=!1;resultTab=`report`;metric=`damage`;slot=0;group=`all`;look={};pending=``;message;fileRead=0;constructor(t,n,r,i,a,o,s,c,l,u,d=`classic`,f){this.profile=n,this.language=r,this.portrait=i,this.preview=a,this.tab=o,this.hero=s,this.close=c,this.receipt=l,this.rematch=u,this.arena=d,this.seat=f,this.root=t.ownerDocument.createElement(`dialog`),t.append(this.root),this.root.className=`mh-meta mh-`+o,this.root.addEventListener(`cancel`,e=>{e.preventDefault(),this.close()}),this.root.onclick=e=>{let t=e.target.closest(`button[data-act]`);t&&!t.disabled&&this.actions[Number(t.dataset.act)]?.()},this.root.onchange=t=>{let n=t.target;e(n)&&(n.name===`hero`&&this.choose(n.value),n.name===`group`&&(this.group=n.value,this.render(!0))),n instanceof HTMLInputElement&&n.files?.length&&this.read(n.files[0])}}mount(){this.choose(this.hero),this.root.showModal()}dispose(){this.fileRead++,this.root.close(),this.root.remove()}choose(e){if(this.hero=e,this.slot=0,this.group=`all`,this.tab===`wardrobe`){let{skin:t,accessory:n}=this.profile.loadout(e);this.look={skin:t,accessory:n},this.preview(e,this.look)}this.render(!0)}w=e=>r(this.language(),e);t=(e,t,r=e)=>n(this.language(),e,t,r);img(e){return`<img class="face" draggable="false" alt="" src="${K(this.portrait(e))}">`}button(e,t,n=``,r=``){return`<button type="button" class="${n}" data-act="${this.actions.push(t)-1}" ${r}>${e}</button>`}heroSelect(){return t(this.t(`英雄`,`Hero`),`name="hero"`,i.map(e=>({value:e,label:this.w(c[e].name),mark:this.img(e)})),this.hero)}tabs(e,t){return`<div class="tabs">${[e,t].map((e,t)=>this.button(e,()=>{this.secondary=!!t,this.slot=0,this.render(!0)},``,Z(this.secondary===!!t))).join(``)}</div>`}render(t=!1){let n=this.root.querySelector(`[data-scroll]`)?.scrollTop??0,r=this.root.querySelector(`:focus`),i=r?.dataset.act?`[data-act="${r.dataset.act}"]`:e(r)?`.game-picker[name="${r.getAttribute(`name`)}"]`:``;this.actions=[];let{tab:a,t:o,w:s,receipt:c}=this,u=a===`result`?this.resultTab===`report`?o(`結算`,`Results`,`结算`):this.outcome(c.won):s(z[a]),d={rank:`ranked`,prep:`bag`,wardrobe:`wardrobe`,backup:`save`,result:`score`}[a],f=c?this.resultTabs():a===`prep`||a===`wardrobe`?this.heroSelect():``,p=this.profile.status===`saved`?``:this.profile.status===`memory`?o(`無法儲存，離開前請匯出存檔。`,`Storage unavailable. Export before leaving.`,`无法保存，离开前请导出存档。`):o(`存檔損毀，暫存於記憶體。匯入有效備份即可修復。`,`Unreadable save. Import a valid backup to resume saving.`,`存档损坏，暂存于内存。导入有效备份即可修复。`),m=`<header><h2 class="${c&&!c.won?`loss`:``}">${l(d)}${u}</h2>
      ${f}${c?``:X(this.profile.save.coins)}
      ${this.button(l(`close`,21),this.close,`close`,`aria-label="${o(`關閉`,`Close`,`关闭`)}"`)}
    </header>`,h=a===`rank`?this.record():a===`prep`?this.prep():a===`wardrobe`?this.wardrobe():a===`backup`?this.backup():this.result(c);this.root.setAttribute(`aria-label`,u),this.root.lang=this.language()===`en`?`en`:this.language()===`tw`?`zh-Hant`:`zh-Hans`,this.root.innerHTML=`<div class="surface">${m}${p?`<div class="warning" role="status">${p}</div>`:``}${h}</div>`;let g=this.root.querySelector(`[data-scroll]`);g&&!t&&(g.scrollTop=n),i&&this.root.open&&this.root.querySelector(i)?.focus({preventScroll:!0})}outcome(e){return e?this.t(`勝利`,`Victory`,`胜利`):this.t(`落敗`,`Defeat`,`落败`)}mode(e){return(e.ranked?this.t(`排位`,`Ranked`)+` · `:``)+(e.mode===`duel`?`1v1`:e.mode===`aram`?this.t(`大亂鬥`,`ARAM`,`大乱斗`):`5v5`)}change(e){return e.ranked?e.protected?l(`shield`,18)+this.t(`保星`,`Protected`):(e.delta>0?`+`:``)+e.delta+l(`star`,17):``}record(){let{t:e,w:t}=this,{stars:n,history:r,protection:i}=this.profile.save,a=g(n),o=y(n),s=a===m.length-1,u=r.length?Math.round(r.filter(e=>e.won).length/r.length*100)+`%`:`—`,d=r.map(e=>{let n=new Date(e.at);return`<div class="match">
        ${this.img(e.hero)}
        <div><strong>${t(c[e.hero].name)}</strong><small>${this.mode(e)}</small></div>
        <div><b class="${e.won?`win`:`loss`}">${this.outcome(e.won)}</b> ${Y(e.medal)}
        <small>${J(e)}</small></div>
        <div><span>${this.change(e)}</span><small>${X(e.reward,!0)}</small></div>
        <div><span>${q(e.seconds)}</span><small>${n.getMonth()+1}/${n.getDate()}</small></div>
      </div>`}).join(``);return`<main class="record">
      <section class="ladder">
        ${E(a)}
        <h3>${t(m[a])}</h3>
        <div class="stars">${s?l(`star`)+o:Array.from({length:5},(e,t)=>`<span class="${t<o?``:`dim`}">${l(`star`)}</span>`).join(``)}</div>
        ${s?``:`<small>${e(`再贏`,`Win`,`再赢`)} ${5-o} ${e(`場晉級`,`to reach`,`场晋级`)} ${t(m[a+1])}</small>`}
        <div class="shield">${l(`shield`,20)} ${e(`保星值`,`Protection`)} ${i}/100</div>
        <div class="protection" role="meter" aria-label="${e(`保星值`,`Protection`)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${i}"><i style="width:${i}%"></i></div>
        <small>${e(`排位勝 +25、敗 +10。集滿 100 抵銷一次掉星。`,`Ranked wins add 25, losses add 10. At 100, keep your next lost star.`,`排位胜 +25、败 +10。集满 100 抵消一次掉星。`)}</small>
      </section>
      <section class="history">
        <h4>${l(`clock`,19)} ${e(`近期戰績`,`Recent games`,`近期战绩`)} · ${r.length}
        <small>${e(`勝率`,`Wins`,`胜率`)} ${u}</small></h4>
        <div class="scroll" data-scroll>${R(this.language(),r)}${d||`<div class="empty">${l(`classic`,42)}
          ${e(`完成第一場對戰，留下你的紀錄。`,`Finish a match to start your record.`,`完成第一场对战，留下你的记录。`)}</div>`}</div>
      </section>
    </main>`}buildPicker(){let{hero:e,profile:t,t:n,w:r}=this,i=t.presetIndex(e),a=(n,r)=>this.button(`<span aria-hidden="true">${r===i?l(`check`,14):``}</span>${n}`,()=>{r!==i&&t.choosePreset(e,r)&&this.render()},``,`data-preset="${r}" ${Z(r===i)}`),o=f(e,this.arena).map(({name:e},t)=>a(r(e),t));return t.hasCustom(e)&&o.push(a(n(`自訂`,`Custom`,`自定义`),-1)),`<div class="build-picker" role="group" aria-label="${n(`出裝方案`,`Item builds`,`出装方案`)}">${o.join(``)}</div>`}prep(){let{w:e,t:n,hero:r,slot:i}=this,{build:o,runes:s}=this.profile.loadout(r,this.arena,this.seat?.hero===r?this.seat.lane:void 0),c=()=>{this.secondary?this.profile.prepareRunes(r,h(r).runes):this.profile.choosePreset(r,0),this.slot=0,this.group=`all`,this.render(!0)},f=this.arena===`duel`?`1v1`:this.arena===`aram`?n(`大亂鬥`,`ARAM`,`大乱斗`):`5v5`,m=[];this.secondary||m.push(n(`點選方案立即套用`,`Tap a build to equip`,`点击方案立即应用`)),this.profile.status===`saved`&&m.push(n(`自動儲存`,`Auto-save`,`自动保存`));let g=`<div class="tools prep-tools">${this.img(r)}
      ${this.tabs(l(`bag`,17)+n(`出裝`,`Items`,`出装`),l(`rune`,17)+n(`銘文`,`Arcana`,`铭文`))}
      <small>${f}<span>${m.map(e=>` · `+e).join(``)}</span></small>
      ${this.button(n(`恢復推薦`,`Reset`,`恢复推荐`),c)}
    </div>`,_=e=>()=>{this.slot=e,this.render()},v=t=>l(H[t],22)+e(V[t]);if(this.secondary){let t=p.map((t,n)=>this.button(e(U[n]),()=>{this.profile.prepareRunes(r,t),this.render()},``,Z(t.every((e,t)=>s[t]===e)))).join(``),o=a.map(e=>this.button(v(e),()=>{s[i]=e,this.profile.prepareRunes(r,s),this.render()},`rune`,Z(e===s[i]))).join(``);return g+`<main class="scroll rune-page">
        <div class="three">${s.map((e,t)=>this.button(`<b>${t+1}</b>${v(e)}`,_(t),`rune`,Z(t===i))).join(``)}</div>
        <div class="tools">${n(`預設`,`Preset`,`预设`)} ${t}</div>
        <small>${n(`選擇欄位後點選銘文，可重複裝備。`,`Choose a slot, then an Arcana bonus. Duplicate bonuses stack.`,`选择栏位后点击铭文，可重复装备。`)}</small>
        <div class="three">${o}</div>
      </main>`}let y=e=>{let t=i+e,a=e>0?n(`延後`,`Move later`,`延后`):n(`提前`,`Move earlier`);return this.button(l(e>0?`right`:`left`,18),()=>{t<0||t>=o.length||([o[i],o[t]]=[o[t],o[i]],this.profile.prepare(r,o,s),this.slot=t,this.render())},`shift`,`data-shift="${e}" title="${a}" aria-label="${a}" ${t<0||t>=o.length?`disabled`:``}`)},b=u[o[i]],S=o.map((t,n)=>this.button(`<b>${n+1}</b>${l(`item-`+t,38)}<span>${e(u[t].name)}</span>`,_(n),`slot`,Z(n===i)+` data-slot-id="`+t+`"`)).join(``),C=Object.entries(B).map(([t,n])=>({value:t,label:e(n)})),w=d.filter(e=>e.id!==`empty`&&(this.group===`all`||e.group===this.group)).map(t=>{let a=o.slice();a[i]=t.id;let c=x(a);return this.button(`${l(`item-`+t.id,32)}<span>${e(t.name)}<small>${c?X(t.price):l(`lock`,14)+n(`裝備衝突`,`Conflict`,`装备冲突`)}</small></span>`,()=>{t!==b&&this.profile.prepare(r,a,s)&&this.render()},`item`,Z(t===b)+` data-gear="`+t.id+`"`+(c?``:` disabled`))}).join(``),T=`<div class="detail">
        ${t(n(`分類`,`Category`,`分类`),`name="group"`,C,this.group)}
        ${y(-1)}${y(1)}
        <div class="scroll" tabindex="0"><strong>${i+1} · ${e(b.name)}</strong> ${e(b.desc)}</div>
      </div>`;return g+this.buildPicker()+`<div class="six">${S}</div>
      <div class="gear-browser">
        ${T}
        <small class="build-hint">${n(`選擇欄位，用箭頭排序或點裝備替換。修改會存為所有模式共用的自訂方案。`,`Select a slot, then move it or replace its item. Edits save to Custom for all modes.`,`选择栏位，用箭头排序或点击装备替换。修改会存为所有模式共用的自定义方案。`)}</small>
        <main class="scroll catalog" data-scroll>${w}</main>
      </div>`}wardrobe(){let{t:e,w:t,hero:n,look:r,profile:i}=this,a=i.loadout(n),c=a.skin===r.skin&&a.accessory===r.accessory,u=i.cost(r),d=i.save.coins>=u,f=t=>t===`none`||i.save.owned.includes(t)?`<small class="win">${l(`check`,14)}${e(`已擁有`,`Owned`,`已拥有`)}</small>`:X(_[t]),p=e=>{this.look=e,this.preview(n,e),this.render()},m=s.map(e=>this.button(C(e)+t(W[e])+f(e),()=>p({...r,skin:e}),`sample`,Z(r.skin===e))).join(``),h=[`none`,...o].map(e=>this.button(T(e)+t(W[e])+f(e),()=>p({...r,accessory:e===`none`?void 0:e}),`sample`,Z((r.accessory??`none`)===e))).join(``),g=c?e(`已裝備`,`Equipped`,`已装备`):d?u?e(`解鎖並裝備`,`Unlock & equip`,`解锁并装备`):e(`裝備`,`Equip`,`装备`):e(`金幣不足`,`Need coins`,`金币不足`);return`<main class="scroll boutique" data-scroll>
      <h4>${e(`色彩`,`Dyes`)}</h4><div class="dyes">${m}</div>
      <h4>${e(`配件`,`Accessories`)}</h4><div class="pins">${h}</div>
      </main>
      <footer><small>${e(`解鎖後全英雄共用`,`Unlocks for all heroes`,`解锁后全英雄共用`)}</small>
      ${this.button(g+(u?X(u):``),()=>{i.equip(n,r)&&this.render()},`primary`,c||!d?`disabled`:``)}</footer>`}resultTabs(){let{t:e}=this,t={report:e(`戰報`,`Report`,`战报`),charts:e(`圖表`,`Charts`,`图表`),teams:e(`全場`,`Teams`,`全场`)};return`<div class="tabs">${[`report`,`charts`,`teams`].map(e=>this.button(t[e],()=>{this.resultTab=e,this.render(!0)},``,`data-result-tab="${e}" ${Z(this.resultTab===e)}`)).join(``)}</div>`}playerName(e){return e.bot||!e.name?this.w(c[e.hero].name):K(e.name)}playerChart(e){let{t,w:n,metric:r}=this,{totals:i,max:a}=j(e.players,r),o=O.map(e=>this.button(n(k[e]),()=>{this.metric=e,this.render()},``,`data-metric="${e}" ${Z(r===e)}`)).join(``),s=[e.me.team,1-e.me.team].map((n,o)=>{let s=o?t(`敵方`,`Enemies`,`敌方`):t(`我方`,`Allies`),c=i[n],l=e.players.filter(e=>e.team===n).map(t=>{let n=Math.round(t.score[r]),i=this.playerName(t);return`<div class="player-bar${e.me.id===t.id?` personal`:``}" data-standing="${t.id}">
          ${this.img(t.hero)}
          <div class="bar-id"><bdi title="${i}">${i}</bdi>${Y(t.medal)}</div>
          <div class="bar-gauge" aria-hidden="true"><i style="width:${A(n,a)}%"></i></div>
          <strong>${n}</strong><small>${+A(n,c).toFixed(1)}%</small>
        </div>`}).join(``);return`<section class="${o?`foes`:`allies`}"><h4>${s} <span>${c}</span></h4>${l}</section>`}).join(``);return`<main class="player-charts"><div role="group" aria-label="${n(k[r])}" class="chart-controls">${o}</div>
      <div class="chart-teams scroll" data-scroll>${s}</div></main>`}result(e){let{match:t,me:n}=e,{t:r,w:i}=this,{stars:a,protection:o}=this.profile.save,s=`<div class="summary"><b>${this.mode(t)}</b>
      <span class="win">${e.kills[n.team]}</span> / <span class="loss">${e.kills[1-n.team]}</span>
      ${l(`clock`,16)} ${q(t.seconds)} ${X(t.reward,!0)}</div>`,u=`<footer>
      ${this.button(l(`exit`,18)+r(`回大廳`,`Lobby`,`回大厅`),this.close)}
      ${this.button(l(`play`,18)+r(`再來一局`,`Play again`,`再来一局`),this.rematch,`primary`,`data-rematch`)}
    </footer>`;if(this.resultTab===`charts`)return s+this.playerChart(e)+u;if(this.resultTab===`teams`){let t=new Map(O.map(t=>[t,j(e.players,t).max])),a=(e,n)=>{let r=Math.round(e.score[n]);return`<td data-stat="${n}" style="--share:${A(r,t.get(n))}%">${r}</td>`},o=[n.team,1-n.team].map((t,o)=>{let s=e.players.filter(e=>e.team===t),l=o?r(`敵方`,`Enemies`,`敌方`):r(`我方`,`Allies`);return`<tbody class="${o?`foes`:`allies`}">
          <tr class="team-label"><td colspan="9">${l} · ${e.kills[t]}</td></tr>${s.map(e=>`<tr class="${e.id===n.id?`personal`:``}"><td><div>${this.img(e.hero)}
            <span><bdi>${this.playerName(e)}</bdi><small>${e.bot?`AI`:e.name?i(c[e.hero].name):e.id===n.id?r(`你`,`You`):r(`玩家`,`Player`)}</small></span>
            ${Y(e.medal)}</div></td><td>${J(e.score)}</td>
            ${a(e,`damage`)}${a(e,`taken`)}<td>${e.values[2]}%</td>
            ${a(e,`earned`)}${a(e,`towers`)}${a(e,`healed`)}<td>${e.score.lastHits}</td></tr>`).join(``)}</tbody>`}).join(``);return s+`<main class="scroll board" data-scroll><table>
        <thead><tr><th>${r(`玩家`,`Player`)}</th><th>K / D / A</th>
        ${G.slice(0,5).map(e=>`<th>${i(e)}</th>`).join(``)}
        <th>${r(`治療`,`Heals`,`治疗`)}</th><th>${r(`尾刀`,`CS`)}</th></tr></thead>
        ${o}</table></main>`+u}let d=t.ranked?`<div class="shield">${l(`ranked`,20)} ${i(m[g(a)])} ${y(a)} · ${this.change(t)}</div>
      <small>${r(`保星值`,`Protection`)} ${o}/100</small>`:``;return s+`<main class="overview scroll" data-scroll>
      <section class="hero-result">
        <b class="verdict${e.won?``:` loss`}">${this.outcome(e.won)}</b>
        ${this.img(n.hero)}
        <h3>${i(c[n.hero].name)} ${Y(n.medal)}</h3>
        <strong>${J(t)}</strong>${d}
      </section>
      ${D(G.map(i),n.values,n.axes)}
      <div class="team-summary">
        ${F(this.language(),e.players,n.team)}
        ${L(this.language(),e.gold,n.team)}
      </div>
      </main>`+u}async read(e){let t=++this.fileRead,n=``;if(e.size<=65536)try{n=await e.text()}catch{}this.fileRead===t&&this.checkBackup(n)}checkBackup(e){this.fileRead++,this.pending=v(e)?e:``,this.message=this.pending?void 0:[`無效或不支援的存檔，原紀錄未變更。`,`Invalid or unsupported save. Nothing changed.`,`无效或不支持的存档，原记录未更改。`],this.render()}download(){let e=new Blob([this.profile.encode()],{type:`application/json`}),t=document.createElement(`a`);t.href=URL.createObjectURL(e),t.download=`honor-of-milky-`+new Date().toISOString().slice(0,10)+`.json`,this.root.append(t),t.click(),t.remove(),setTimeout(()=>URL.revokeObjectURL(t.href),1e4)}backup(){let{t:e,w:t}=this,n=this.pending&&v(this.pending);if(n)return`<main class="transfer scroll">
        <h3>${e(`取代目前存檔？`,`Replace current save?`,`替换当前存档？`)}</h3>
        <p>${e(`匯入會覆蓋本機進度、造型與備戰設定。`,`Importing overwrites your local progress, wardrobe and loadouts.`,`导入会覆盖本机进度、造型与备战设置。`)}</p>
        <h4>${t(m[g(n.stars)])} · ${y(n.stars)}${l(`star`,18)} ${X(n.coins)}</h4>
        <div class="tools">${this.button(e(`取消`,`Cancel`),()=>{this.pending=``,this.render()})}
        ${this.button(e(`確認取代`,`Replace save`,`确认替换`),()=>{this.profile.restore(this.pending),this.pending=``,this.message=[`已匯入存檔。`,`Save imported.`,`已导入存档。`],this.render()},`primary`)}</div></main>`;let r=()=>this.root.querySelector(`textarea`);return`<main class="transfer scroll" data-scroll>
      <h3>${e(`進度備份`,`Progress backup`,`进度备份`)} · v1</h3>
      <p>${e(`進度只存在這個瀏覽器。轉移裝置或清除資料前，請先匯出。`,`Progress lives in this browser. Export it before clearing data or changing devices.`,`进度只保存在这个浏览器。切换设备或清除数据前，请先导出。`)}</p>
      <div role="status" class="win">${this.message?t(this.message):``}</div>
      <div class="tools">
        ${this.button(l(`save`,19)+e(`匯出檔案`,`Export file`,`导出文件`),()=>this.download(),`primary`)}
        ${this.button(l(`load`,19)+e(`匯入檔案`,`Import file`,`导入文件`),()=>this.root.querySelector(`input`).click())}
        <input hidden type="file" accept=".json,application/json">
      </div>
      <textarea aria-label="JSON" placeholder="${e(`或在這裡貼上存檔代碼`,`Or paste a save code here`,`或在此处粘贴存档代码`)}" spellcheck="false" maxlength="${b}"></textarea>
      <div class="tools">
        ${this.button(e(`顯示代碼`,`Show code`,`显示代码`),()=>{let e=r();e.value=this.profile.encode(),e.select()})}
        ${this.button(e(`檢查代碼`,`Check code`,`检查代码`),()=>this.checkBackup(r().value))}
      </div>
    </main>`}};export{W as n,Q as t};