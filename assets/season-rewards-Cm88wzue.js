import{Jn as e,Yn as t}from"./index-BLJMk3Ou.js";import{o as n}from"./catalog-DjRfbQLu.js";import{M as r,_ as i,g as a,x as o}from"./room-auth-Ba3LV2c7.js";import{n as s}from"./messages-Dyj4Cmem.js";function c(n,r,o,s){let c=(e,t)=>`${Math.min(e??0,t)}/${t}`,l=n=>`S1 ${e(r,a[i(n)])} · ${t(r,`最高`,`Peak`)} ${c(o?.peakStars,n)}★`;switch(n){case`firstLight`:return t(r,`線上完賽`,`Finish an online match`,`在线完赛`)+` · `+c(s?.matches,1);case`silverMist`:return l(5);case`seasonGlory`:return l(10);case`pondSovereign`:{let e=c(s?.wins,10);return l(15)+t(r,` 或線上 ${e} 勝`,` or ${e} online wins`,` 或在线 ${e} 胜`)}default:return``}}function l(e,n,r,i){let a=c(e,n,r,i);return a?t(n,`免費解鎖`,`Free unlock`,`免费解锁`)+` · `+a:``}function u(i,a,l,u){let d=t(i,`賽季獎勵`,`Season Rewards`,`赛季奖励`),f=t(i,`已領取`,`Claimed`,`已领取`),p=t(i,`未解鎖`,`Locked`,`未解锁`),m=r.filter(e=>u.includes(e)).length,h=r.map(t=>{let r=u.includes(t);return`<li data-reward="${t}" data-earned="${r}">
      <span class="season-art" aria-hidden="true">${s(t)}</span>
      <strong>${e(i,o[t])}</strong>
      <span class="season-state">${n(r?`check`:`lock`,14)}${r?f:p}</span>
      <span class="season-goal">${c(t,i,a,l)}</span>
    </li>`});return`<section data-season-rewards aria-label="${d}">
    <div class="season-heading"><strong>${d}</strong><span>${f} ${m}/${r.length}</span></div>
    <ul>${h.join(``)}</ul>
  </section>`}export{u as n,l as t};