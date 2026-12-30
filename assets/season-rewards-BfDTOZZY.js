import{T as e,w as t}from"./fields-DbDuCMbs.js";import{o as n}from"./catalog-ClW9DniC.js";import{A as r,b as i,m as a,p as o}from"./mastery-BsbbJMyo.js";import{t as s}from"./graphics-BYG4JrLs.js";function c(n,r,i,s){let c=(e,t)=>`${Math.min(e??0,t)}/${t}`,l=n=>`S1 ${t(r,o[a(n)])} · ${e(r,`最高`,`Peak`)} ${c(i?.peakStars,n)}★`;switch(n){case`firstLight`:return e(r,`線上完賽`,`Finish an online match`,`在线完赛`)+` · `+c(s?.matches,1);case`silverMist`:return l(5);case`seasonGlory`:return l(10);case`pondSovereign`:{let t=c(s?.wins,10);return l(15)+e(r,` 或線上 ${t} 勝`,` or ${t} online wins`,` 或在线 ${t} 胜`)}default:return``}}function l(t,n,r,i){let a=c(t,n,r,i);return a?e(n,`免費解鎖`,`Free unlock`,`免费解锁`)+` · `+a:``}function u(a,o,l,u){let d=e(a,`賽季獎勵`,`Season Rewards`,`赛季奖励`),f=e(a,`已領取`,`Claimed`,`已领取`),p=e(a,`未解鎖`,`Locked`,`未解锁`),m=r.filter(e=>u.includes(e)).length,h=r.map(e=>{let r=u.includes(e);return`<li data-reward="${e}" data-earned="${r}">
      <span class="season-art" aria-hidden="true">${s(e)}</span>
      <strong>${t(a,i[e])}</strong>
      <span class="season-state">${n(r?`check`:`lock`,14)}${r?f:p}</span>
      <span class="season-goal">${c(e,a,o,l)}</span>
    </li>`});return`<section data-season-rewards aria-label="${d}">
    <div class="season-heading"><strong>${d}</strong><span>${f} ${m}/${r.length}</span></div>
    <ul>${h.join(``)}</ul>
  </section>`}export{u as n,l as t};