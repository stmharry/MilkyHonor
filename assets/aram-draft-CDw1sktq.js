import{n as e,t}from"./solo-ai-CpEARU44.js";import{T as n,a as r,d as i,i as a,w as o}from"./fields-DbDuCMbs.js";import{P as s,r as c,t as l}from"./mastery-UcLqoUrz.js";import{dt as u}from"./units-Cpr_hQk7.js";import{H as d,M as f,j as p}from"./looks-Cy_dTnWf.js";import{i as m}from"./dialog-BRot34Xl.js";import{a as h,o as g}from"./catalog-ClW9DniC.js";import{_,g as v,h as y,y as b}from"./index-CtaR6BfW.js";/* empty css                      */function x(e){let t=[...p];for(let n=t.length-1;n>0;--n){let r=Math.floor(e()*(n+1));[t[n],t[r]]=[t[r],t[n]]}return{hands:t.splice(0,5),bench:[],dice:f.map(()=>2),reserve:t}}function S(e,t,n,r){if(!(!Number.isInteger(t)||t<0||t>=5||e.hands[t]!==n)){if(r===void 0){if(!e.dice[t]||!e.reserve.length)return;e.dice[t]--,e.bench.push(n),e.hands[t]=e.reserve.pop()}else{let i=e.bench.indexOf(r);if(i<0)return;e.bench[i]=n,e.hands[t]=r}return e.hands[t]}}function C(e,t){let n=t.map(t=>{if(t.hero!==e[t.team].hands[f.indexOf(t.lane)])throw Error(`Stale ARAM hand`);return{...t}});for(let t of[0,1])for(let[r,i]of f.entries()){if(n.some(e=>e.team===t&&e.lane===i))continue;let a=e[t].hands[r],o=u[a];n.push({team:t,lane:i,hero:a,bot:!0,name:o.name[0],spell:o.lanes.includes(`roam`)?`heal`:o.range<4?`execute`:`flash`})}if(n.length!==10)throw Error(`Duplicate ARAM seat`);return n}var w=f.indexOf(`mid`),T=`<svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
  <g transform="rotate(-12 12 12)">
    <rect x="3" y="3" width="18" height="18" rx="4" stroke="currentColor" stroke-width="2" fill="none"/>
    <circle cx="8" cy="8" r="1.6"/><circle cx="16" cy="8" r="1.6"/><circle cx="12" cy="12" r="1.6"/>
    <circle cx="8" cy="16" r="1.6"/><circle cx="16" cy="16" r="1.6"/>
  </g>
</svg>`,E=class{meta;stage;options;actions;el=document.createElement(`section`);seed;decks;spell;level;help;editing=!1;constructor(e,t,n,r,a){this.meta=t,this.stage=n,this.options=r,this.actions=a,this.spell=r.players[0].spell,this.level=r.difficulty??i.difficulty,this.seed=r.seed??crypto.getRandomValues(new Uint32Array(1))[0];let o=this.seed,s=()=>(o=Math.imul(o,1664525)+0x3c6ef35f>>>0)/4294967296;this.decks=[x(s),x(s)];let c=this.decks[0];for(let e of[0,2])S(c,e,c.hands[e]);this.el.className=`aram-draft`,this.el.addEventListener(`click`,this.click),this.el.addEventListener(`change`,this.change),window.addEventListener(`keydown`,this.key),e.append(this.el),this.draw(),a.voice(this.hero)}dispose(){window.removeEventListener(`keydown`,this.key),this.el.removeEventListener(`click`,this.click),this.el.removeEventListener(`change`,this.change),this.help?.close(),this.editing&&this.meta.dispose(),this.el.remove(),this.stage.hide()}get hero(){return this.decks[0].hands[w]}start(){let e={name:this.options.players[0].name,hero:this.hero,lane:`mid`,team:0,bot:!1,spell:this.spell,...this.meta.loadout(this.hero,`aram`)};this.actions.play({mode:`aram`,seed:this.seed,difficulty:this.level,ranked:!1,players:C(this.decks,[e])})}key=e=>{e.key!==`Escape`||e.defaultPrevented||e.repeat||document.querySelector(`dialog[open]`)||(e.preventDefault(),this.actions.exit())};change=e=>{let n=e.target;a(n)&&(n.name===`difficulty`&&(this.level=t(n)),n.name===`spell`&&(this.spell=n.value,this.el.querySelector(`.aram-spell svg`).outerHTML=g(this.spell)))};click=e=>{let t=e.target instanceof Element?e.target.closest(`button`):null;if(!t||t.disabled)return;this.actions.click();let n=t.dataset;if(`aramBack`in n)return this.actions.exit();if(`aramStart`in n)return this.start();if(`aramSkills`in n){this.help=m(this.hero);return}if(`quickOpen`in n)return this.editing=!0,this.meta.quickLook(this.hero,()=>{this.editing=!1,this.stage.show(this.hero,this.meta.loadout(this.hero,`aram`)),t.focus({preventScroll:!0})});if(`aramPrep`in n){this.editing=!0,this.meta.open(`prep`,this.hero,()=>{this.editing=!1,this.draw(),this.el.querySelector(`[data-aram-prep]`)?.focus()},`aram`);return}let r=n.aramBench;if(!r&&!(`aramReroll`in n))return;let i=this.hero,a=S(this.decks[0],w,i,r);if(a&&(this.draw(),this.actions.voice(a),e.detail===0)){let e=!r&&this.decks[0].dice[w]?`[data-aram-reroll]`:`[data-aram-bench="${i}"]`;this.el.querySelector(e)?.focus()}};card(e,t){let n=u[e],r=o(i.lang,n.name),a=r+` · `+o(i.lang,_[n.role]),s=i.lang===`en`?r.replace(/^Milky? /,``).split(` `)[0]:r.slice(0,3),c=t?`button`:`div`;return`<${c} class="aram-card" ${t?`data-aram-bench="${e}" aria-label="${a}"`:`data-aram-ally="${e}"`}
        style="--aura:${n.color}" title="${a}">
      <img src="${v(e)}" alt=""><span><i>${r}</i><i>${s}</i></span>
    </${c}>`}draw(){let t=i.lang,a=(e,r,i=e)=>n(t,e,r,i),{hands:f,bench:p,dice:m}=this.decks[0],v=this.hero,x=u[v],S=s(c.career.mastery[v]??0),C=this.meta.loadout(v,`aram`),E=m[w],D=a(`召喚師技能`,`Summoner spell`,`召唤师技能`),O=a(`備戰`,`Loadout`,`备战`);this.el.innerHTML=`
      <header class="aram-top">
        <button class="ui-btn ui-btn--ghost" data-aram-back aria-label="${a(`返回大廳`,`Back to home`,`返回大厅`)}">${g(`back`)}</button>
        <h1>${o(t,y.aram)}</h1>
        <b>5v5</b>
        ${e(this.level)}
      </header>
      <section class="aram-hand" data-aram-hero="${v}">
        <div class="aram-title">
          <div aria-live="polite">
            <h2>${o(t,x.name)}</h2>
            <span>${o(t,_[x.role])}<span data-draft-mastery="${v}">${l(t,S)}</span></span>
          </div>
        </div>
        <button class="ui-btn ui-btn--secondary" data-aram-reroll ${E?``:`disabled`}>
          ${T}${a(`重抽`,`Reroll`)}<b>${E} / 2</b>
        </button>
      </section>
      <section class="aram-board">
        <h3>${g(`room`)}${a(`電腦隊友`,`AI teammates`,`电脑队友`)}</h3>
        <div class="aram-row">
          ${f.filter((e,t)=>t!==w).map(e=>this.card(e,!1)).join(``)}
        </div>
        <h3>${g(`gallery`)}${a(`共享候補`,`Shared bench`,`共享候补`)}
          <small>${a(`點選即可免費交換`,`Tap to swap for free`,`点选即可免费交换`)}</small>
        </h3>
        <div class="aram-row">
          ${p.map(e=>this.card(e,!0)).join(``)}
          ${`<div class="aram-empty" aria-hidden="true">${T}</div>`.repeat(E)}
        </div>
        <div class="aram-rules">
          <b>${g(`tower`)}${a(`每隊 2 座塔`,`2 towers per team`,`每队 2 座塔`)}
            ${g(`heal`)}${a(`4 座治療祭壇`,`4 healing shrines`,`4 座治疗祭坛`)}</b>
          <p>${a(`無法回城，泉水不提供額外回復。`,`No recall or bonus healing at the fountain.`,`无法回城，泉水不提供额外回复。`)}</p>
          <p>${a(`僅能在離開基地前或陣亡時購買裝備。`,`Buy before leaving base or while dead.`,`仅能在离开基地前或阵亡时购买装备。`)}</p>
        </div>
      </section>
      <footer class="aram-bottom">
        <button class="ui-btn ui-btn--secondary" data-aram-skills aria-haspopup="dialog">${g(`info`)}${a(`技能`,`Skills`)}</button>
        <button class="ui-btn ui-btn--secondary" data-aram-prep>
          ${g(`bag`)}${O}
          <span>${C.build.map(e=>`<i title="${o(t,h[e].name)}">${g(`item-`+e)}</i>`).join(``)}</span>
        </button>
        <button class="ui-btn ui-btn--secondary" data-quick-open aria-haspopup="dialog">${g(`wardrobe`)}${a(`造型`,`Looks`)}</button>
        <label class="aram-spell">${g(this.spell)}
          ${r(D,`name="spell"`,d.map(e=>({value:e,label:o(t,b[e]),mark:g(e,26)})),this.spell)}
        </label>
        <button class="ui-btn ui-btn--hero" data-aram-start>${a(`開始戰鬥`,`Fight`,`开始战斗`)}${g(`right`)}</button>
      </footer>`,this.stage.show(v,C),this.stage.reframe()}};export{E as AramDraft};