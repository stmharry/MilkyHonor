import{N as e,R as t,S as n,b as r,m as i,v as a,y as o,z as s}from"./index-BaWr4muq.js";import{T as c}from"./items-IqrDsHLE.js";import{C as l,O as u,w as d}from"./maps-BaYHjzfd.js";import{o as f}from"./dialog-BZXJ-k-L.js";import{a as p,i as m}from"./catalog-BdyAykkj.js";function h(e){let t=[...l];for(let n=t.length-1;n>0;--n){let r=Math.floor(e()*(n+1));[t[n],t[r]]=[t[r],t[n]]}return{hands:t.splice(0,5),bench:[],dice:d.map(()=>2),reserve:t}}function g(e,t,n,r){if(!(!Number.isInteger(t)||t<0||t>=5||e.hands[t]!==n)){if(r===void 0){if(!e.dice[t]||!e.reserve.length)return;e.dice[t]--,e.bench.push(n),e.hands[t]=e.reserve.pop()}else{let i=e.bench.indexOf(r);if(i<0)return;e.bench[i]=n,e.hands[t]=r}return e.hands[t]}}function _(e,t){let n=t.map(t=>{if(t.hero!==e[t.team].hands[d.indexOf(t.lane)])throw Error(`Stale ARAM hand`);return{...t}});for(let t of[0,1])for(let[r,i]of d.entries()){if(n.some(e=>e.team===t&&e.lane===i))continue;let a=e[t].hands[r],o=c[a];n.push({team:t,lane:i,hero:a,bot:!0,name:o.name[0],spell:o.lanes.includes(`roam`)?`heal`:o.range<4?`execute`:`flash`})}if(n.length!==10)throw Error(`Duplicate ARAM seat`);return n}var v=d.indexOf(`mid`),y=`<svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
  <g transform="rotate(-12 12 12)">
    <rect x="3" y="3" width="18" height="18" rx="4" stroke="currentColor" stroke-width="2" fill="none"/>
    <circle cx="8" cy="8" r="1.6"/><circle cx="16" cy="8" r="1.6"/><circle cx="12" cy="12" r="1.6"/>
    <circle cx="8" cy="16" r="1.6"/><circle cx="16" cy="16" r="1.6"/>
  </g>
</svg>`,b=class{meta;stage;options;actions;el=document.createElement(`section`);seed;decks;spell;help;editing=!1;constructor(e,t,n,r,i){this.meta=t,this.stage=n,this.options=r,this.actions=i,this.spell=r.players[0].spell,this.seed=r.seed??crypto.getRandomValues(new Uint32Array(1))[0];let a=this.seed,o=()=>(a=Math.imul(a,1664525)+0x3c6ef35f>>>0)/4294967296;this.decks=[h(o),h(o)];let s=this.decks[0];for(let e of[0,2])g(s,e,s.hands[e]);this.el.className=`aram-draft`,this.el.addEventListener(`click`,this.click),this.el.addEventListener(`change`,this.change),window.addEventListener(`keydown`,this.key),e.append(this.el),this.draw(),i.voice(this.hero)}dispose(){window.removeEventListener(`keydown`,this.key),this.el.removeEventListener(`click`,this.click),this.el.removeEventListener(`change`,this.change),this.help?.close(),this.editing&&this.meta.dispose(),this.el.remove(),this.stage.hide()}get hero(){return this.decks[0].hands[v]}get level(){return this.options.difficulty??e.difficulty}start(){let e={name:this.options.players[0].name,hero:this.hero,lane:`mid`,team:0,bot:!1,spell:this.spell,...this.meta.loadout(this.hero,`aram`)};this.actions.play({mode:`aram`,seed:this.seed,difficulty:this.level,ranked:!1,players:_(this.decks,[e])})}key=e=>{e.key!==`Escape`||e.defaultPrevented||e.repeat||document.querySelector(`dialog[open]`)||(e.preventDefault(),this.actions.exit())};change=e=>{let t=e.target;t instanceof HTMLSelectElement&&t.name===`spell`&&(this.spell=t.value,this.el.querySelector(`.aram-spell svg`).outerHTML=p(this.spell))};click=e=>{let t=e.target instanceof Element?e.target.closest(`button`):null;if(!t||t.disabled)return;this.actions.click();let n=t.dataset;if(`aramBack`in n)return this.actions.exit();if(`aramStart`in n)return this.start();if(`aramSkills`in n){this.help=f(this.hero);return}if(`aramPrep`in n){this.editing=!0,this.meta.open(`prep`,this.hero,()=>{this.editing=!1,this.draw(),this.el.querySelector(`[data-aram-prep]`)?.focus()},`aram`);return}let r=n.aramBench;if(!r&&!(`aramReroll`in n))return;let i=this.hero,a=g(this.decks[0],v,i,r);if(a&&(this.draw(),this.actions.voice(a),e.detail===0)){let e=!r&&this.decks[0].dice[v]?`[data-aram-reroll]`:`[data-aram-bench="${i}"]`;this.el.querySelector(e)?.focus()}};card(n,i){let a=c[n],s=t(e.lang,a.name),l=s+` · `+t(e.lang,r[a.role]),u=i?`button`:`div`;return`<${u} class="aram-card" ${i?`data-aram-bench="${n}"`:`data-aram-ally="${n}"`}
        style="--aura:${a.color}" title="${l}">
      <img src="${o(n)}" alt=""><span>${s}</span>
    </${u}>`}draw(){let o=e.lang,l=(e,t,n=e)=>s(o,e,t,n),{hands:d,bench:f,dice:h}=this.decks[0],g=this.hero,_=c[g],b=this.meta.loadout(g,`aram`),x=h[v],S=l(`召喚師技能`,`Summoner spell`,`召唤师技能`),C=l(`備戰`,`Loadout`,`备战`);this.el.innerHTML=`
      <header class="aram-top">
        <button data-aram-back aria-label="${l(`返回大廳`,`Back to home`,`返回大厅`)}">${p(`back`)}</button>
        <h1>${t(o,a.aram)}</h1>
        <b>5v5</b>
        <span>AI · ${t(o,i[this.level])}</span>
      </header>
      <section class="aram-hand" data-aram-hero="${g}">
        <div class="aram-title">
          <div aria-live="polite">
            <h2>${t(o,_.name)}</h2>
            <span>${t(o,r[_.role])}</span>
          </div>
          <button data-aram-skills>${p(`info`)}${l(`技能`,`Abilities`)}</button>
        </div>
        <button data-aram-reroll ${x?``:`disabled`}>
          ${y}${l(`重抽`,`Reroll`)}<b>${x} / 2</b>
        </button>
      </section>
      <section class="aram-board">
        <h3>${p(`room`)}${l(`電腦隊友`,`AI teammates`,`电脑队友`)}</h3>
        <div class="aram-row">
          ${d.filter((e,t)=>t!==v).map(e=>this.card(e,!1)).join(``)}
        </div>
        <h3>${p(`gallery`)}${l(`共享候補`,`Shared bench`,`共享候补`)}
          <small>${l(`點選即可免費交換`,`Tap to swap for free`,`点选即可免费交换`)}</small>
        </h3>
        <div class="aram-row">
          ${f.map(e=>this.card(e,!0)).join(``)}
          ${`<div class="aram-empty" aria-hidden="true">${y}</div>`.repeat(x)}
        </div>
        <div class="aram-rules">
          <b>${p(`tower`)}${l(`每隊 2 座塔`,`2 towers per team`,`每队 2 座塔`)}
            ${p(`heal`)}${l(`4 座治療祭壇`,`4 healing shrines`,`4 座治疗祭坛`)}</b>
          <p>${l(`無法回城，泉水不提供額外回復。`,`No recall or bonus healing at the fountain.`,`无法回城，泉水不提供额外回复。`)}</p>
          <p>${l(`僅能在離開基地前或陣亡時購買裝備。`,`Buy before leaving base or while dead.`,`仅能在离开基地前或阵亡时购买装备。`)}</p>
        </div>
      </section>
      <footer class="aram-bottom">
        <button data-aram-prep>
          ${p(`bag`)}${C}
          <span>${b.build.map(e=>`<i title="${t(o,m[e].name)}">${p(`item-`+e)}</i>`).join(``)}</span>
        </button>
        <label class="aram-spell">${p(this.spell)}
          <select name="spell" aria-label="${S}">
            ${u.map(e=>`<option value="${e}" ${e===this.spell?`selected`:``}>${t(o,n[e])}</option>`).join(``)}
          </select>
        </label>
        <button data-aram-start>${l(`開始戰鬥`,`Fight`,`开始战斗`)}${p(`right`)}</button>
      </footer>`,this.stage.show(g,b),this.stage.reframe()}};export{b as AramDraft};