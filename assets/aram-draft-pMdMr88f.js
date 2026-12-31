import{n as e,t}from"./solo-ai-DW3QF26K.js";import{En as n,Gn as r,Gt as i,Ht as a,Kn as o,St as s,Ut as c,Vt as l,_n as u,vn as d}from"./index-DmWWFAeO.js";import{P as f,r as p,t as m}from"./mastery-BlnPq_-e.js";import{H as h,M as g,j as _}from"./looks-Cy_dTnWf.js";import{i as v}from"./dialog-DOF6ARYn.js";import{a as y,o as b}from"./catalog-DjRfbQLu.js";/* empty css                      */function x(e){let t=[..._];for(let n=t.length-1;n>0;--n){let r=Math.floor(e()*(n+1));[t[n],t[r]]=[t[r],t[n]]}return{hands:t.splice(0,5),bench:[],dice:g.map(()=>2),reserve:t}}function S(e,t,n,r){if(!(!Number.isInteger(t)||t<0||t>=5||e.hands[t]!==n)){if(r===void 0){if(!e.dice[t]||!e.reserve.length)return;e.dice[t]--,e.bench.push(n),e.hands[t]=e.reserve.pop()}else{let i=e.bench.indexOf(r);if(i<0)return;e.bench[i]=n,e.hands[t]=r}return e.hands[t]}}function C(e,t){let n=t.map(t=>{if(t.hero!==e[t.team].hands[g.indexOf(t.lane)])throw Error(`Stale ARAM hand`);return{...t}});for(let t of[0,1])for(let[r,i]of g.entries()){if(n.some(e=>e.team===t&&e.lane===i))continue;let a=e[t].hands[r],o=s[a];n.push({team:t,lane:i,hero:a,bot:!0,name:o.name[0],spell:o.lanes.includes(`roam`)?`heal`:o.range<4?`execute`:`flash`})}if(n.length!==10)throw Error(`Duplicate ARAM seat`);return n}var w=g.indexOf(`mid`),T=`<svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
  <g transform="rotate(-12 12 12)">
    <rect x="3" y="3" width="18" height="18" rx="4" stroke="currentColor" stroke-width="2" fill="none"/>
    <circle cx="8" cy="8" r="1.6"/><circle cx="16" cy="8" r="1.6"/><circle cx="12" cy="12" r="1.6"/>
    <circle cx="8" cy="16" r="1.6"/><circle cx="16" cy="16" r="1.6"/>
  </g>
</svg>`,E=class{meta;stage;options;actions;el=document.createElement(`section`);seed;decks;spell;level;help;editing=!1;constructor(e,t,r,i,a){this.meta=t,this.stage=r,this.options=i,this.actions=a,this.spell=i.players[0].spell,this.level=i.difficulty??n.difficulty,this.seed=i.seed??crypto.getRandomValues(new Uint32Array(1))[0];let o=this.seed,s=()=>(o=Math.imul(o,1664525)+0x3c6ef35f>>>0)/4294967296;this.decks=[x(s),x(s)];let c=this.decks[0];for(let e of[0,2])S(c,e,c.hands[e]);this.el.className=`aram-draft`,this.el.addEventListener(`click`,this.click),this.el.addEventListener(`change`,this.change),window.addEventListener(`keydown`,this.key),e.append(this.el),this.draw(),a.voice(this.hero)}dispose(){window.removeEventListener(`keydown`,this.key),this.el.removeEventListener(`click`,this.click),this.el.removeEventListener(`change`,this.change),this.help?.close(),this.editing&&this.meta.dispose(),this.el.remove(),this.stage.hide()}get hero(){return this.decks[0].hands[w]}start(){let e={name:this.options.players[0].name,hero:this.hero,lane:`mid`,team:0,bot:!1,spell:this.spell,...this.meta.loadout(this.hero,`aram`)};this.actions.play({mode:`aram`,seed:this.seed,difficulty:this.level,ranked:!1,players:C(this.decks,[e])})}key=e=>{e.key!==`Escape`||e.defaultPrevented||e.repeat||document.querySelector(`dialog[open]`)||(e.preventDefault(),this.actions.exit())};change=e=>{let n=e.target;u(n)&&(n.name===`difficulty`&&(this.level=t(n)),n.name===`spell`&&(this.spell=n.value,this.el.querySelector(`.aram-spell svg`).outerHTML=b(this.spell)))};click=e=>{let t=e.target instanceof Element?e.target.closest(`button`):null;if(!t||t.disabled)return;this.actions.click();let n=t.dataset;if(`aramBack`in n)return this.actions.exit();if(`aramStart`in n)return this.start();if(`aramSkills`in n){this.help=v(this.hero,t,this.decks[0].bench);return}if(`quickOpen`in n)return this.editing=!0,this.meta.quickLook(this.hero,()=>{this.editing=!1,this.stage.show(this.hero,this.meta.loadout(this.hero,`aram`)),t.focus({preventScroll:!0})});if(`aramPrep`in n){this.editing=!0,this.meta.open(`prep`,this.hero,()=>{this.editing=!1,this.draw(),this.el.querySelector(`[data-aram-prep]`)?.focus()},`aram`);return}let r=n.aramBench;if(!r&&!(`aramReroll`in n))return;let i=this.hero,a=S(this.decks[0],w,i,r);if(a&&(this.draw(),this.actions.voice(a),e.detail===0)){let e=!r&&this.decks[0].dice[w]?`[data-aram-reroll]`:`[data-aram-bench="${i}"]`;this.el.querySelector(e)?.focus()}};card(e,t){let i=s[e],o=r(n.lang,i.name),l=o+` · `+r(n.lang,c[i.role]),u=n.lang===`en`?o.replace(/^Milky? /,``).split(` `)[0]:o.slice(0,3),d=t?`button`:`div`;return`<${d} class="aram-card" ${t?`data-aram-bench="${e}" aria-label="${l}"`:`data-aram-ally="${e}"`}
        style="--aura:${i.color}" title="${l}">
      <img src="${a(e)}" alt=""><span><i>${o}</i><i>${u}</i></span>
    </${d}>`}draw(){let t=n.lang,a=(e,n,r=e)=>o(t,e,n,r),{hands:u,bench:g,dice:_}=this.decks[0],v=this.hero,x=s[v],S=f(p.career.mastery[v]??0),C=this.meta.loadout(v,`aram`),E=_[w],D=a(`召喚師技能`,`Summoner spell`,`召唤师技能`),O=a(`備戰`,`Loadout`,`备战`);this.el.innerHTML=`
      <header class="aram-top">
        <button class="ui-btn ui-btn--ghost" data-aram-back aria-label="${a(`返回大廳`,`Back to home`,`返回大厅`)}">${b(`back`)}</button>
        <h1>${r(t,l.aram)}</h1>
        <b>5v5</b>
        ${e(this.level)}
      </header>
      <section class="aram-hand" data-aram-hero="${v}">
        <div class="aram-title">
          <div aria-live="polite">
            <h2>${r(t,x.name)}</h2>
            <span>${r(t,c[x.role])}<span data-draft-mastery="${v}">${m(t,S)}</span></span>
          </div>
        </div>
        <button class="ui-btn ui-btn--secondary" data-aram-reroll ${E?``:`disabled`}>
          ${T}${a(`重抽`,`Reroll`)}<b>${E} / 2</b>
        </button>
      </section>
      <section class="aram-board">
        <h3>${b(`room`)}${a(`電腦隊友`,`AI teammates`,`电脑队友`)}</h3>
        <div class="aram-row">
          ${u.filter((e,t)=>t!==w).map(e=>this.card(e,!1)).join(``)}
        </div>
        <h3>${b(`gallery`)}${a(`共享候補`,`Shared bench`,`共享候补`)}
          <small>${a(`點選即可免費交換`,`Tap to swap for free`,`点选即可免费交换`)}</small>
        </h3>
        <div class="aram-row">
          ${g.map(e=>this.card(e,!0)).join(``)}
          ${`<div class="aram-empty" aria-hidden="true">${T}</div>`.repeat(E)}
        </div>
        <div class="aram-rules">
          <b>${b(`tower`)}${a(`每隊 2 座塔`,`2 towers per team`,`每队 2 座塔`)}
            ${b(`heal`)}${a(`4 座治療祭壇`,`4 healing shrines`,`4 座治疗祭坛`)}</b>
          <p>${a(`無法回城，泉水不提供額外回復。`,`No recall or bonus healing at the fountain.`,`无法回城，泉水不提供额外回复。`)}</p>
          <p>${a(`僅能在離開基地前或陣亡時購買裝備。`,`Buy before leaving base or while dead.`,`仅能在离开基地前或阵亡时购买装备。`)}</p>
        </div>
      </section>
      <footer class="aram-bottom">
        <button class="ui-btn ui-btn--secondary" data-aram-skills aria-haspopup="dialog">${b(`info`)}${a(`技能`,`Skills`)}</button>
        <button class="ui-btn ui-btn--secondary" data-aram-prep>
          ${b(`bag`)}${O}
          <span>${C.build.map(e=>`<i title="${r(t,y[e].name)}">${b(`item-`+e)}</i>`).join(``)}</span>
        </button>
        <button class="ui-btn ui-btn--secondary" data-quick-open aria-haspopup="dialog">${b(`wardrobe`)}${a(`造型`,`Looks`)}</button>
        <label class="aram-spell">${b(this.spell)}
          ${d(D,`name="spell"`,h.map(e=>({value:e,label:r(t,i[e]),mark:b(e,26)})),this.spell)}
        </label>
        <button class="ui-btn ui-btn--hero" data-aram-start>${a(`開始戰鬥`,`Fight`,`开始战斗`)}${b(`right`)}</button>
      </footer>`,this.stage.show(v,C),this.stage.reframe()}};export{E as AramDraft};