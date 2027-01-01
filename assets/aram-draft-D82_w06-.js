import{n as e,t}from"./solo-ai-CRgbg04W.js";import{Gt as n,Ht as r,Jn as i,St as a,Ut as o,Vt as s,Yn as c,bn as l,kn as u,xn as d}from"./index-BLJMk3Ou.js";import{B as f}from"./room-auth-Ba3LV2c7.js";import{r as p,t as m}from"./mastery-aeKmn1mF.js";import{H as h,M as g,j as _}from"./looks-Cy_dTnWf.js";import{i as v}from"./dialog-DqqoMnIX.js";import{a as y,o as b}from"./catalog-DjRfbQLu.js";/* empty css                      */function x(e){let t=[..._];for(let n=t.length-1;n>0;--n){let r=Math.floor(e()*(n+1));[t[n],t[r]]=[t[r],t[n]]}return{hands:t.splice(0,5),bench:[],dice:g.map(()=>2),reserve:t}}function S(e,t,n,r){if(!(!Number.isInteger(t)||t<0||t>=5||e.hands[t]!==n)){if(r===void 0){if(!e.dice[t]||!e.reserve.length)return;e.dice[t]--,e.bench.push(n),e.hands[t]=e.reserve.pop()}else{let i=e.bench.indexOf(r);if(i<0)return;e.bench[i]=n,e.hands[t]=r}return e.hands[t]}}function C(e,t){let n=t.map(t=>{if(t.hero!==e[t.team].hands[g.indexOf(t.lane)])throw Error(`Stale ARAM hand`);return{...t}});for(let t of[0,1])for(let[r,i]of g.entries()){if(n.some(e=>e.team===t&&e.lane===i))continue;let o=e[t].hands[r],s=a[o];n.push({team:t,lane:i,hero:o,bot:!0,name:s.name[0],spell:s.lanes.includes(`roam`)?`heal`:s.range<4?`execute`:`flash`})}if(n.length!==10)throw Error(`Duplicate ARAM seat`);return n}var w=g.indexOf(`mid`),T=`<svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
  <g transform="rotate(-12 12 12)">
    <rect x="3" y="3" width="18" height="18" rx="4" stroke="currentColor" stroke-width="2" fill="none"/>
    <circle cx="8" cy="8" r="1.6"/><circle cx="16" cy="8" r="1.6"/><circle cx="12" cy="12" r="1.6"/>
    <circle cx="8" cy="16" r="1.6"/><circle cx="16" cy="16" r="1.6"/>
  </g>
</svg>`,E=class{meta;stage;options;actions;el=document.createElement(`section`);seed;decks;spell;level;help;editing=!1;constructor(e,t,n,r,i){this.meta=t,this.stage=n,this.options=r,this.actions=i,this.spell=r.players[0].spell,this.level=r.difficulty??u.difficulty,this.seed=r.seed??crypto.getRandomValues(new Uint32Array(1))[0];let a=this.seed,o=()=>(a=Math.imul(a,1664525)+0x3c6ef35f>>>0)/4294967296;this.decks=[x(o),x(o)];let s=this.decks[0];for(let e of[0,2])S(s,e,s.hands[e]);this.el.className=`aram-draft`,this.el.addEventListener(`click`,this.click),this.el.addEventListener(`change`,this.change),window.addEventListener(`keydown`,this.key),e.append(this.el),this.draw(),i.voice(this.hero)}dispose(){window.removeEventListener(`keydown`,this.key),this.el.removeEventListener(`click`,this.click),this.el.removeEventListener(`change`,this.change),this.help?.close(),this.editing&&this.meta.dispose(),this.el.remove(),this.stage.hide()}get hero(){return this.decks[0].hands[w]}start(){let e={name:this.options.players[0].name,hero:this.hero,lane:`mid`,team:0,bot:!1,spell:this.spell,...this.meta.loadout(this.hero,`aram`)};this.actions.play({mode:`aram`,seed:this.seed,difficulty:this.level,ranked:!1,players:C(this.decks,[e])})}key=e=>{e.key!==`Escape`||e.defaultPrevented||e.repeat||document.querySelector(`dialog[open]`)||(e.preventDefault(),this.actions.exit())};change=e=>{let n=e.target;l(n)&&(n.name===`difficulty`&&(this.level=t(n)),n.name===`spell`&&(this.spell=n.value,this.el.querySelector(`.aram-spell svg`).outerHTML=b(this.spell)))};click=e=>{let t=e.target instanceof Element?e.target.closest(`button`):null;if(!t||t.disabled)return;this.actions.click();let n=t.dataset;if(`aramBack`in n)return this.actions.exit();if(`aramStart`in n)return this.start();if(`aramSkills`in n){this.help=v(this.hero,t,this.decks[0].bench);return}if(`quickOpen`in n)return this.editing=!0,this.meta.quickLook(this.hero,()=>{this.editing=!1,this.stage.show(this.hero,this.meta.loadout(this.hero,`aram`)),t.focus({preventScroll:!0})});if(`aramPrep`in n){this.editing=!0,this.meta.open(`prep`,this.hero,()=>{this.editing=!1,this.draw(),this.el.querySelector(`[data-aram-prep]`)?.focus()},`aram`);return}let r=n.aramBench;if(!r&&!(`aramReroll`in n))return;let i=this.hero,a=S(this.decks[0],w,i,r);if(a&&(this.draw(),this.actions.voice(a),e.detail===0)){let e=!r&&this.decks[0].dice[w]?`[data-aram-reroll]`:`[data-aram-bench="${i}"]`;this.el.querySelector(e)?.focus()}};card(e,t){let n=a[e],s=i(u.lang,n.name),c=s+` · `+i(u.lang,o[n.role]),l=u.lang===`en`?s.replace(/^Milky? /,``).split(` `)[0]:s.slice(0,3),d=t?`button`:`div`;return`<${d} class="aram-card" ${t?`data-aram-bench="${e}" aria-label="${c}"`:`data-aram-ally="${e}"`}
        style="--aura:${n.color}" title="${c}">
      <img src="${r(e)}" alt=""><span><i>${s}</i><i>${l}</i></span>
    </${d}>`}draw(){let t=u.lang,r=(e,n,r=e)=>c(t,e,n,r),{hands:l,bench:g,dice:_}=this.decks[0],v=this.hero,x=a[v],S=f(p.career.mastery[v]??0),C=this.meta.loadout(v,`aram`),E=_[w],D=r(`召喚師技能`,`Summoner spell`,`召唤师技能`),O=r(`備戰`,`Loadout`,`备战`);this.el.innerHTML=`
      <header class="aram-top">
        <button class="ui-btn ui-btn--ghost" data-aram-back aria-label="${r(`返回大廳`,`Back to home`,`返回大厅`)}">${b(`back`)}</button>
        <h1>${i(t,s.aram)}</h1>
        <b>5v5</b>
        ${e(this.level)}
      </header>
      <section class="aram-hand" data-aram-hero="${v}">
        <div class="aram-title">
          <div aria-live="polite">
            <h2>${i(t,x.name)}</h2>
            <span>${i(t,o[x.role])}<span data-draft-mastery="${v}">${m(t,S)}</span></span>
          </div>
        </div>
        <button class="ui-btn ui-btn--secondary" data-aram-reroll ${E?``:`disabled`}>
          ${T}${r(`重抽`,`Reroll`)}<b>${E} / 2</b>
        </button>
      </section>
      <section class="aram-board">
        <h3>${b(`room`)}${r(`電腦隊友`,`AI teammates`,`电脑队友`)}</h3>
        <div class="aram-row">
          ${l.filter((e,t)=>t!==w).map(e=>this.card(e,!1)).join(``)}
        </div>
        <h3>${b(`gallery`)}${r(`共享候補`,`Shared bench`,`共享候补`)}
          <small>${r(`點選即可免費交換`,`Tap to swap for free`,`点选即可免费交换`)}</small>
        </h3>
        <div class="aram-row">
          ${g.map(e=>this.card(e,!0)).join(``)}
          ${`<div class="aram-empty" aria-hidden="true">${T}</div>`.repeat(E)}
        </div>
        <div class="aram-rules">
          <b>${b(`tower`)}${r(`每隊 2 座塔`,`2 towers per team`,`每队 2 座塔`)}
            ${b(`heal`)}${r(`4 座治療祭壇`,`4 healing shrines`,`4 座治疗祭坛`)}</b>
          <p>${r(`無法回城，泉水不提供額外回復。`,`No recall or bonus healing at the fountain.`,`无法回城，泉水不提供额外回复。`)}</p>
          <p>${r(`僅能在離開基地前或陣亡時購買裝備。`,`Buy before leaving base or while dead.`,`仅能在离开基地前或阵亡时购买装备。`)}</p>
        </div>
      </section>
      <footer class="aram-bottom">
        <button class="ui-btn ui-btn--secondary" data-aram-skills aria-haspopup="dialog">${b(`info`)}${r(`技能`,`Skills`)}</button>
        <button class="ui-btn ui-btn--secondary" data-aram-prep>
          ${b(`bag`)}${O}
          <span>${C.build.map(e=>`<i title="${i(t,y[e].name)}">${b(`item-`+e)}</i>`).join(``)}</span>
        </button>
        <button class="ui-btn ui-btn--secondary" data-quick-open aria-haspopup="dialog">${b(`wardrobe`)}${r(`造型`,`Looks`)}</button>
        <label class="aram-spell">${b(this.spell)}
          ${d(D,`name="spell"`,h.map(e=>({value:e,label:i(t,n[e]),mark:b(e,26)})),this.spell)}
        </label>
        <button class="ui-btn ui-btn--hero" data-aram-start>${r(`開始戰鬥`,`Fight`,`开始战斗`)}${b(`right`)}</button>
      </footer>`,this.stage.show(v,C),this.stage.reframe()}};export{E as AramDraft};