import{T as e,w as t}from"./fields-DKoYWB47.js";import{o as n}from"./catalog-DJ-ufFDN.js";import{l as r,m as i,u as a,w as o}from"./mastery-DOasRG_9.js";import{t as s}from"./graphics-xKaPQTPI.js";function c(n,i,o,s){let c=(e,t)=>`${Math.min(e??0,t)}/${t}`,l=n=>`S1 ${t(i,r[a(n)])} · ${e(i,`最高`,`Peak`)} ${c(o?.peakStars,n)}★`;switch(n){case`firstLight`:return e(i,`線上完賽`,`Finish an online match`,`在线完赛`)+` · `+c(s?.matches,1);case`silverMist`:return l(5);case`seasonGlory`:return l(10);case`pondSovereign`:{let t=c(s?.wins,10);return l(15)+e(i,` 或線上 ${t} 勝`,` or ${t} online wins`,` 或在线 ${t} 胜`)}default:return``}}function l(t,n,r,i){let a=c(t,n,r,i);return a?e(n,`免費解鎖`,`Free unlock`,`免费解锁`)+` · `+a:``}function u(r,a,l,u){let d=e(r,`賽季獎勵`,`Season Rewards`,`赛季奖励`),f=e(r,`已領取`,`Claimed`,`已领取`),p=e(r,`未解鎖`,`Locked`,`未解锁`),m=o.filter(e=>u.includes(e)).length,h=o.map(e=>{let o=u.includes(e);return`<li data-reward="${e}" data-earned="${o}">
      <span class="season-art" aria-hidden="true">${s(e)}</span>
      <strong>${t(r,i[e])}</strong>
      <span class="season-state">${n(o?`check`:`lock`,14)}${o?f:p}</span>
      <span class="season-goal">${c(e,r,a,l)}</span>
    </li>`});return`<section data-season-rewards aria-label="${d}">
    <div class="season-heading"><strong>${d}</strong><span>${f} ${m}/${o.length}</span></div>
    <ul>${h.join(``)}</ul>
  </section>`}export{u as n,l as t};