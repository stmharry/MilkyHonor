import{I as e,L as t,W as n,g as r,h as i,m as a,nt as o,tt as s,u as c,v as l}from"./index-DvwhPBRj.js";import{A as u,P as d,k as f,t as p}from"./heroes-DuDa_3S1.js";import"./items-BK7X06jB.js";import{a as m}from"./dialog-3X5cQGxh.js";import{a as h,i as g}from"./catalog-BDpYYAKz.js";function _(e){let t=[...f];for(let n=t.length-1;n>0;--n){let r=Math.floor(e()*(n+1));[t[n],t[r]]=[t[r],t[n]]}return{hands:t.splice(0,5),bench:[],dice:u.map(()=>2),reserve:t}}function v(e,t,n,r){if(!(!Number.isInteger(t)||t<0||t>=5||e.hands[t]!==n)){if(r===void 0){if(!e.dice[t]||!e.reserve.length)return;e.dice[t]--,e.bench.push(n),e.hands[t]=e.reserve.pop()}else{let i=e.bench.indexOf(r);if(i<0)return;e.bench[i]=n,e.hands[t]=r}return e.hands[t]}}function y(e,t){let n=t.map(t=>{if(t.hero!==e[t.team].hands[u.indexOf(t.lane)])throw Error(`Stale ARAM hand`);return{...t}});for(let t of[0,1])for(let[r,i]of u.entries()){if(n.some(e=>e.team===t&&e.lane===i))continue;let a=e[t].hands[r],o=p[a];n.push({team:t,lane:i,hero:a,bot:!0,name:o.name[0],spell:o.lanes.includes(`roam`)?`heal`:o.range<4?`execute`:`flash`})}if(n.length!==10)throw Error(`Duplicate ARAM seat`);return n}var b=u.indexOf(`mid`),x=`<svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
  <g transform="rotate(-12 12 12)">
    <rect x="3" y="3" width="18" height="18" rx="4" stroke="currentColor" stroke-width="2" fill="none"/>
    <circle cx="8" cy="8" r="1.6"/><circle cx="16" cy="8" r="1.6"/><circle cx="12" cy="12" r="1.6"/>
    <circle cx="8" cy="16" r="1.6"/><circle cx="16" cy="16" r="1.6"/>
  </g>
</svg>`,S=class{meta;stage;options;actions;el=document.createElement(`section`);seed;decks;spell;help;editing=!1;constructor(e,t,n,r,i){this.meta=t,this.stage=n,this.options=r,this.actions=i,this.spell=r.players[0].spell,this.seed=r.seed??crypto.getRandomValues(new Uint32Array(1))[0];let a=this.seed,o=()=>(a=Math.imul(a,1664525)+0x3c6ef35f>>>0)/4294967296;this.decks=[_(o),_(o)];let s=this.decks[0];for(let e of[0,2])v(s,e,s.hands[e]);this.el.className=`aram-draft`,this.el.addEventListener(`click`,this.click),this.el.addEventListener(`change`,this.change),window.addEventListener(`keydown`,this.key),e.append(this.el),this.draw(),i.voice(this.hero)}dispose(){window.removeEventListener(`keydown`,this.key),this.el.removeEventListener(`click`,this.click),this.el.removeEventListener(`change`,this.change),this.help?.close(),this.editing&&this.meta.dispose(),this.el.remove(),this.stage.hide()}get hero(){return this.decks[0].hands[b]}get level(){return this.options.difficulty??n.difficulty}start(){let e={name:this.options.players[0].name,hero:this.hero,lane:`mid`,team:0,bot:!1,spell:this.spell,...this.meta.loadout(this.hero,`aram`)};this.actions.play({mode:`aram`,seed:this.seed,difficulty:this.level,ranked:!1,players:y(this.decks,[e])})}key=e=>{e.key!==`Escape`||e.defaultPrevented||e.repeat||document.querySelector(`dialog[open]`)||(e.preventDefault(),this.actions.exit())};change=t=>{let n=t.target;e(n)&&n.name===`spell`&&(this.spell=n.value,this.el.querySelector(`.aram-spell svg`).outerHTML=h(this.spell))};click=e=>{let t=e.target instanceof Element?e.target.closest(`button`):null;if(!t||t.disabled)return;this.actions.click();let n=t.dataset;if(`aramBack`in n)return this.actions.exit();if(`aramStart`in n)return this.start();if(`aramSkills`in n){this.help=m(this.hero);return}if(`aramPrep`in n){this.editing=!0,this.meta.open(`prep`,this.hero,()=>{this.editing=!1,this.draw(),this.el.querySelector(`[data-aram-prep]`)?.focus()},`aram`);return}let r=n.aramBench;if(!r&&!(`aramReroll`in n))return;let i=this.hero,a=v(this.decks[0],b,i,r);if(a&&(this.draw(),this.actions.voice(a),e.detail===0)){let e=!r&&this.decks[0].dice[b]?`[data-aram-reroll]`:`[data-aram-bench="${i}"]`;this.el.querySelector(e)?.focus()}};card(e,t){let a=p[e],o=s(n.lang,a.name),c=o+` · `+s(n.lang,r[a.role]),l=t?`button`:`div`;return`<${l} class="aram-card" ${t?`data-aram-bench="${e}"`:`data-aram-ally="${e}"`}
        style="--aura:${a.color}" title="${c}">
      <img src="${i(e)}" alt=""><span>${o}</span>
    </${l}>`}draw(){let e=n.lang,i=(t,n,r=t)=>o(e,t,n,r),{hands:u,bench:f,dice:m}=this.decks[0],_=this.hero,v=p[_],y=this.meta.loadout(_,`aram`),S=m[b],C=i(`召喚師技能`,`Summoner spell`,`召唤师技能`),w=i(`備戰`,`Loadout`,`备战`);this.el.innerHTML=`
      <header class="aram-top">
        <button data-aram-back aria-label="${i(`返回大廳`,`Back to home`,`返回大厅`)}">${h(`back`)}</button>
        <h1>${s(e,a.aram)}</h1>
        <b>5v5</b>
        <span>AI · ${s(e,c[this.level])}</span>
      </header>
      <section class="aram-hand" data-aram-hero="${_}">
        <div class="aram-title">
          <div aria-live="polite">
            <h2>${s(e,v.name)}</h2>
            <span>${s(e,r[v.role])}</span>
          </div>
          <button data-aram-skills>${h(`info`)}${i(`技能`,`Abilities`)}</button>
        </div>
        <button data-aram-reroll ${S?``:`disabled`}>
          ${x}${i(`重抽`,`Reroll`)}<b>${S} / 2</b>
        </button>
      </section>
      <section class="aram-board">
        <h3>${h(`room`)}${i(`電腦隊友`,`AI teammates`,`电脑队友`)}</h3>
        <div class="aram-row">
          ${u.filter((e,t)=>t!==b).map(e=>this.card(e,!1)).join(``)}
        </div>
        <h3>${h(`gallery`)}${i(`共享候補`,`Shared bench`,`共享候补`)}
          <small>${i(`點選即可免費交換`,`Tap to swap for free`,`点选即可免费交换`)}</small>
        </h3>
        <div class="aram-row">
          ${f.map(e=>this.card(e,!0)).join(``)}
          ${`<div class="aram-empty" aria-hidden="true">${x}</div>`.repeat(S)}
        </div>
        <div class="aram-rules">
          <b>${h(`tower`)}${i(`每隊 2 座塔`,`2 towers per team`,`每队 2 座塔`)}
            ${h(`heal`)}${i(`4 座治療祭壇`,`4 healing shrines`,`4 座治疗祭坛`)}</b>
          <p>${i(`無法回城，泉水不提供額外回復。`,`No recall or bonus healing at the fountain.`,`无法回城，泉水不提供额外回复。`)}</p>
          <p>${i(`僅能在離開基地前或陣亡時購買裝備。`,`Buy before leaving base or while dead.`,`仅能在离开基地前或阵亡时购买装备。`)}</p>
        </div>
      </section>
      <footer class="aram-bottom">
        <button data-aram-prep>
          ${h(`bag`)}${w}
          <span>${y.build.map(t=>`<i title="${s(e,g[t].name)}">${h(`item-`+t)}</i>`).join(``)}</span>
        </button>
        <label class="aram-spell">${h(this.spell)}
          ${t(C,`name="spell"`,d.map(t=>({value:t,label:s(e,l[t]),mark:h(t,26)})),this.spell)}
        </label>
        <button data-aram-start>${i(`開始戰鬥`,`Fight`,`开始战斗`)}${h(`right`)}</button>
      </footer>`,this.stage.show(_,y),this.stage.reframe()}};export{S as AramDraft};