import{n as e,t}from"./solo-ai-D1BpNZ1p.js";import{I as n,L as r,W as i,_ as a,g as o,h as s,it as c,rt as l,y as u}from"./index-CFp0bImA.js";import{A as d,L as f,j as p,t as m}from"./heroes-Bc7a9iDh.js";import"./items-MncZ2s3u.js";import{i as h}from"./dialog-CJkpCH0O.js";import{a as g,i as _}from"./catalog-mLvb53CU.js";function v(e){let t=[...d];for(let n=t.length-1;n>0;--n){let r=Math.floor(e()*(n+1));[t[n],t[r]]=[t[r],t[n]]}return{hands:t.splice(0,5),bench:[],dice:p.map(()=>2),reserve:t}}function y(e,t,n,r){if(!(!Number.isInteger(t)||t<0||t>=5||e.hands[t]!==n)){if(r===void 0){if(!e.dice[t]||!e.reserve.length)return;e.dice[t]--,e.bench.push(n),e.hands[t]=e.reserve.pop()}else{let i=e.bench.indexOf(r);if(i<0)return;e.bench[i]=n,e.hands[t]=r}return e.hands[t]}}function b(e,t){let n=t.map(t=>{if(t.hero!==e[t.team].hands[p.indexOf(t.lane)])throw Error(`Stale ARAM hand`);return{...t}});for(let t of[0,1])for(let[r,i]of p.entries()){if(n.some(e=>e.team===t&&e.lane===i))continue;let a=e[t].hands[r],o=m[a];n.push({team:t,lane:i,hero:a,bot:!0,name:o.name[0],spell:o.lanes.includes(`roam`)?`heal`:o.range<4?`execute`:`flash`})}if(n.length!==10)throw Error(`Duplicate ARAM seat`);return n}var x=p.indexOf(`mid`),S=`<svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
  <g transform="rotate(-12 12 12)">
    <rect x="3" y="3" width="18" height="18" rx="4" stroke="currentColor" stroke-width="2" fill="none"/>
    <circle cx="8" cy="8" r="1.6"/><circle cx="16" cy="8" r="1.6"/><circle cx="12" cy="12" r="1.6"/>
    <circle cx="8" cy="16" r="1.6"/><circle cx="16" cy="16" r="1.6"/>
  </g>
</svg>`,C=class{meta;stage;options;actions;el=document.createElement(`section`);seed;decks;spell;level;help;editing=!1;constructor(e,t,n,r,a){this.meta=t,this.stage=n,this.options=r,this.actions=a,this.spell=r.players[0].spell,this.level=r.difficulty??i.difficulty,this.seed=r.seed??crypto.getRandomValues(new Uint32Array(1))[0];let o=this.seed,s=()=>(o=Math.imul(o,1664525)+0x3c6ef35f>>>0)/4294967296;this.decks=[v(s),v(s)];let c=this.decks[0];for(let e of[0,2])y(c,e,c.hands[e]);this.el.className=`aram-draft`,this.el.addEventListener(`click`,this.click),this.el.addEventListener(`change`,this.change),window.addEventListener(`keydown`,this.key),e.append(this.el),this.draw(),a.voice(this.hero)}dispose(){window.removeEventListener(`keydown`,this.key),this.el.removeEventListener(`click`,this.click),this.el.removeEventListener(`change`,this.change),this.help?.close(),this.editing&&this.meta.dispose(),this.el.remove(),this.stage.hide()}get hero(){return this.decks[0].hands[x]}start(){let e={name:this.options.players[0].name,hero:this.hero,lane:`mid`,team:0,bot:!1,spell:this.spell,...this.meta.loadout(this.hero,`aram`)};this.actions.play({mode:`aram`,seed:this.seed,difficulty:this.level,ranked:!1,players:b(this.decks,[e])})}key=e=>{e.key!==`Escape`||e.defaultPrevented||e.repeat||document.querySelector(`dialog[open]`)||(e.preventDefault(),this.actions.exit())};change=e=>{let r=e.target;n(r)&&(r.name===`difficulty`&&(this.level=t(r)),r.name===`spell`&&(this.spell=r.value,this.el.querySelector(`.aram-spell svg`).outerHTML=g(this.spell)))};click=e=>{let t=e.target instanceof Element?e.target.closest(`button`):null;if(!t||t.disabled)return;this.actions.click();let n=t.dataset;if(`aramBack`in n)return this.actions.exit();if(`aramStart`in n)return this.start();if(`aramSkills`in n){this.help=h(this.hero);return}if(`quickOpen`in n)return this.editing=!0,this.meta.quickLook(this.hero,()=>{this.editing=!1,this.stage.show(this.hero,this.meta.loadout(this.hero,`aram`)),t.focus({preventScroll:!0})});if(`aramPrep`in n){this.editing=!0,this.meta.open(`prep`,this.hero,()=>{this.editing=!1,this.draw(),this.el.querySelector(`[data-aram-prep]`)?.focus()},`aram`);return}let r=n.aramBench;if(!r&&!(`aramReroll`in n))return;let i=this.hero,a=y(this.decks[0],x,i,r);if(a&&(this.draw(),this.actions.voice(a),e.detail===0)){let e=!r&&this.decks[0].dice[x]?`[data-aram-reroll]`:`[data-aram-bench="${i}"]`;this.el.querySelector(e)?.focus()}};card(e,t){let n=m[e],r=l(i.lang,n.name),s=r+` · `+l(i.lang,a[n.role]),c=i.lang===`en`?r.replace(/^Milky? /,``).split(` `)[0]:r.slice(0,3),u=t?`button`:`div`;return`<${u} class="aram-card" ${t?`data-aram-bench="${e}" aria-label="${s}"`:`data-aram-ally="${e}"`}
        style="--aura:${n.color}" title="${s}">
      <img src="${o(e)}" alt=""><span><i>${r}</i><i>${c}</i></span>
    </${u}>`}draw(){let t=i.lang,n=(e,n,r=e)=>c(t,e,n,r),{hands:o,bench:d,dice:p}=this.decks[0],h=this.hero,v=m[h],y=this.meta.loadout(h,`aram`),b=p[x],C=n(`召喚師技能`,`Summoner spell`,`召唤师技能`),w=n(`備戰`,`Loadout`,`备战`);this.el.innerHTML=`
      <header class="aram-top">
        <button class="ui-btn ui-btn--ghost" data-aram-back aria-label="${n(`返回大廳`,`Back to home`,`返回大厅`)}">${g(`back`)}</button>
        <h1>${l(t,s.aram)}</h1>
        <b>5v5</b>
        ${e(this.level)}
      </header>
      <section class="aram-hand" data-aram-hero="${h}">
        <div class="aram-title">
          <div aria-live="polite">
            <h2>${l(t,v.name)}</h2>
            <span>${l(t,a[v.role])}</span>
          </div>
        </div>
        <button class="ui-btn ui-btn--secondary" data-aram-reroll ${b?``:`disabled`}>
          ${S}${n(`重抽`,`Reroll`)}<b>${b} / 2</b>
        </button>
      </section>
      <section class="aram-board">
        <h3>${g(`room`)}${n(`電腦隊友`,`AI teammates`,`电脑队友`)}</h3>
        <div class="aram-row">
          ${o.filter((e,t)=>t!==x).map(e=>this.card(e,!1)).join(``)}
        </div>
        <h3>${g(`gallery`)}${n(`共享候補`,`Shared bench`,`共享候补`)}
          <small>${n(`點選即可免費交換`,`Tap to swap for free`,`点选即可免费交换`)}</small>
        </h3>
        <div class="aram-row">
          ${d.map(e=>this.card(e,!0)).join(``)}
          ${`<div class="aram-empty" aria-hidden="true">${S}</div>`.repeat(b)}
        </div>
        <div class="aram-rules">
          <b>${g(`tower`)}${n(`每隊 2 座塔`,`2 towers per team`,`每队 2 座塔`)}
            ${g(`heal`)}${n(`4 座治療祭壇`,`4 healing shrines`,`4 座治疗祭坛`)}</b>
          <p>${n(`無法回城，泉水不提供額外回復。`,`No recall or bonus healing at the fountain.`,`无法回城，泉水不提供额外回复。`)}</p>
          <p>${n(`僅能在離開基地前或陣亡時購買裝備。`,`Buy before leaving base or while dead.`,`仅能在离开基地前或阵亡时购买装备。`)}</p>
        </div>
      </section>
      <footer class="aram-bottom">
        <button class="ui-btn ui-btn--secondary" data-aram-skills aria-haspopup="dialog">${g(`info`)}${n(`技能`,`Skills`)}</button>
        <button class="ui-btn ui-btn--secondary" data-aram-prep>
          ${g(`bag`)}${w}
          <span>${y.build.map(e=>`<i title="${l(t,_[e].name)}">${g(`item-`+e)}</i>`).join(``)}</span>
        </button>
        <button class="ui-btn ui-btn--secondary" data-quick-open aria-haspopup="dialog">${g(`wardrobe`)}${n(`造型`,`Looks`)}</button>
        <label class="aram-spell">${g(this.spell)}
          ${r(C,`name="spell"`,f.map(e=>({value:e,label:l(t,u[e]),mark:g(e,26)})),this.spell)}
        </label>
        <button class="ui-btn ui-btn--hero" data-aram-start>${n(`開始戰鬥`,`Fight`,`开始战斗`)}${g(`right`)}</button>
      </footer>`,this.stage.show(h,y),this.stage.reframe()}};export{C as AramDraft};