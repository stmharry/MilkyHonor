import{C as e,S as t,T as n,_ as r,b as i,c as a,d as o,f as s,g as c,h as l,l as u,m as d,p as f,s as p,u as m,v as h,x as g,y as _}from"./catalog-DjRfbQLu.js";import{r as v}from"./mastery-CFp33Br6.js";var y={ok:!1,error:`login`},b=new class{request;owner;currentData;previous;listeners=new Set;read;write;serial=0;constructor(e){this.request=e}get current(){return this.currentData}publish(e){let t=JSON.stringify(e);if(t!==this.previous){this.previous=t,this.currentData=e;for(let t of this.listeners)t(e)}}subscribe(e){return this.listeners.add(e),e(this.current),()=>{this.listeners.delete(e)}}identify({user:e,handle:t,phase:n}){let r=e&&t&&n!==`signing-in`?e.id:void 0;return r!==this.owner&&(this.serial++,this.read=this.write=void 0,this.owner=r,this.publish(),!!r)}unread(e=this.current){if(!e)return 0;let t=0,n=0;for(let r of e.received)r.opened||(r.kind===`coins`?n++:t++);return t+Math.min(n,e.claimsLeft)+e.incoming.length+e.invites.filter(e=>e.expires>Date.now()).length}async send(e,t){try{let n=await this.request(t);return e===this.serial?(n.ok&&this.publish(n.state),n.ok||n.error!==`login`&&n.error!==`handle_required`||this.publish(),n):y}catch(t){let n=t?.status;return e===this.serial?n===401?(this.publish(),y):{ok:!1,error:n===422?`invalid`:`unavailable`}:y}}refresh(){if(!this.owner)return Promise.resolve(y);if(this.write||this.read)return this.write??this.read;let e=++this.serial,t=this.send(e).finally(()=>{this.read===t&&(this.read=void 0)});return this.read=t}act(e){if(!this.owner)return Promise.resolve(y);if(this.write)return Promise.resolve({ok:!1,error:`busy`});this.read=void 0;let t=this.send(++this.serial,e).finally(()=>{this.write===t&&(this.write=void 0)});return this.write=t}}(e=>v.social(e)),x=!1;function S(){if(x)return;x=!0;let e,t=n=>{window.clearTimeout(e),e=void 0,!document.hidden&&v.state.user&&v.state.handle&&(e=window.setTimeout(()=>{if(document.hidden)return;let e=document.body.dataset.page;e!==`battle`&&e!==`broadcast`&&e!==`draft`&&e!==`aram-draft`&&v.canPollRanked&&b.refresh(),t(4e3)},n))};v.subscribe(n=>{(b.identify(n)||!n.user||!n.handle||e===void 0&&!document.hidden)&&t(0)}),document.addEventListener(`visibilitychange`,()=>t(0)),window.addEventListener(`pageshow`,()=>t(0)),window.addEventListener(`online`,()=>t(0))}var C=[s,`#147271`,`#40c6aa`,`#99f3d8`,`#e3fff6`],w=[s,`#ac642b`,`#eab65c`,`#ffdf96`,`#fff7d2`],T=[s,`#608597`,`#adcfd6`,`#e1f5f3`,`#ffffff`];function E(e){return _(`M8 28C5 10 20 5 28 16Q32 15 36 16C44 5 59 10 56 28C69 48 50 54 32 54S-5 48 8 28Z`,e[2],s,5)+_(`M4 37Q13 48 32 48T54 29Q70 51 32 54Q5 54 4 37Z`,e[1])+_(`M9 28Q8 8 24 15Q14 15 9 28ZM38 18Q49 6 54 22Q48 15 38 18Z`,e[4])+_(`M8 39Q32 44 56 39Q51 51 32 51T8 39Z`,e[3])+_(`M11 22H25C25 35 11 35 11 22ZM39 22H53C53 35 39 35 39 22Z`,s)+u(15,25,1.6,e[4])+u(43,25,1.6,e[4])+c(`M18 39Q32 42 46 39`,s,4)}var D=r(C,`M8 32H56V54L51 59H13L8 54Z`,`M8 32H56V54L51 59H13L8 54H49L52 51V38H8Z`,`M10 38H26L10 52Z`,`M10 38H13L10 49Z`)+_(`M26 33H38V59H26Z`,w[3],s,2)+_(`M26 33H38V59H26V55H35V38H26Z`,w[1])+_(`M28 38H33L28 53Z`,w[4])+h(_(`M8 47 20 59H13L8 54Z`,w[3])+_(`M8 54H15L20 59H13Z`,w[1])),O=_(`M32 30Q18 29 17 16Q23 16 27 19Q27 13 32 8Q37 13 37 19Q41 16 47 16Q46 29 32 30Z`,w[4],s,2.5)+_(`M19 18Q29 20 32 29Q35 20 45 18Q42 28 32 29Q22 28 19 18Z`,w[2])+_(`M32 12Q27 19 32 25Q37 19 32 12Z`,C[2]),k=h(_(`M32 21C17 -9 -2 10 14 23Z`,w[3],s,3)+_(`M26 21Q9 5 16 20Z`,w[1])+_(`M12 14Q10 4 22 10Q14 9 12 14Z`,w[4]))+r(C,`M4 23 7 20H57L60 23V33H4Z`,`M4 30H56L60 23V33H4Z`,`M4 23 7 20H57L53 24H4Z`,`M7 20H24L14 22H5Z`)+_(`M24 20H40V33H24Z`,w[3],s,2)+_(`M24 30H40V33H24Z`,w[1])+O,A=i(k,25,26,.76,-15)+_(`M10 38 17 32H47L54 38 47 43H17Z`,s,C[3],2)+i(D,32,37,.9)+_(`M10 38H54L50 41H14Z`,w[3])+e(40,29,11,w[1])+e(40,29,9,w[4])+e(55,17,6,w[3])+e(25,34,4,C[4]),j=r(T,`M4 16 8 12H56L60 16V48L56 52H8L4 48Z`,`M4 48 32 25 60 48 56 52H8Z`,`M7 49 32 30 57 49Z`)+_(`M4 16 8 12H56L60 16 32 38Z`,C[2],s,4)+_(`M7 16 9 13H55L32 20Z`,C[3])+_(`M32 35 32 20 56 16Z`,C[1])+_(`M32 23 43 34 32 45 21 34Z`,w[3],s,3)+_(`M32 26V41L25 34Z`,w[4])+u(32,34,4,w[1]),M=`M4 25 60 5 44 59 30 42 21 51 20 34Z`,N=`M5 44 13 40M12 55 21 49`,P=c(N,s,6)+c(N,w[3],4)+_(M,T[3])+_(`M20 34 60 5 26 38 21 51Z`,C[1])+_(`M26 38 60 5 44 59Z`,C[2])+_(`M26 38 60 5 33 40 44 59Z`,C[3])+_(`M4 25 60 5 15 26 20 34Z`,w[3])+_(`M21 51 26 38 30 42Z`,w[2])+_(M,`none`,s,3),F=_(`M25 16H60V40C60 50 25 50 25 40Z`,w[1],s,3)+_(`M28 19H56V42Q51 45 28 42Z`,w[2])+c(`M34 26Q49 31 59 25M34 36Q49 41 59 35`,s,3)+_(`M25 16C25 5 60 5 60 16S25 27 25 16Z`,w[3],s,3)+_(`M31 16Q42 9 54 16Q42 22 31 16Z`,w[1])+i(p,24,39,.83);function I(e,t,n){return _(`M21 5H43L59 21V43L43 59H21L5 43V21Z`,t,s,4)+_(`M21 7H43L57 21V43L43 57H21L7 43V21Z`,`none`,n,3)+_(`M8 22 22 8H42L49 15 8 37Z`,`#ffffff20`)+c(e,s,13)+c(e,n,9)}var L={friends:i(E(w),43,22,.62)+i(E(C),24,41,.72),gift:D+k,mail:j,invite:P,coins:F,add:I(`M18 32H46M32 18V46`,C[1],C[4]),sent:I(`M17 32 27 42 48 20`,C[1],w[3]),remove:I(`M18 32H46`,`#7e363d`,`#ffb5a1`),open:A};function R(e,t=22){let n=Number.isFinite(t)&&t>0?t:22;return`<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false" viewBox="0 0 64 64" width="${n}" height="${n}">${L[e]}</svg>`}var z=[[`#ffedab`,`#ec8e4a`,`#80372a`],[`#f5ffff`,`#aed7ee`,`#465c98`],[`#fffaca`,`#ffc638`,`#ac571c`],[`#eafff4`,`#6fefc4`,`#08758c`],[`#ebfcff`,`#65ceff`,`#3740b7`],[`#ffe3ff`,`#ce75ff`,`#5c35ad`],[`#fffaba`,`#fb6542`,`#ab1238`]];function B(e,t=`rank`){let[n,r,i]=z[e]??[`#dbe7ee`,`#899eac`,`#394f61`];return`<svg class="rank-crest"${e<0?` data-unranked`:``} viewBox="0 0 200 152" fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="${t}-gold" x2="0" y2="1">
        <stop stop-color="#fffced"/><stop offset=".27" stop-color="#ffda78"/>
        <stop offset=".53" stop-color="#af6528"/><stop offset=".68" stop-color="#ffeb9c"/><stop offset="1" stop-color="#bd742e"/>
      </linearGradient>
      <linearGradient id="${t}-metal" x1=".1" y1="0" x2=".7" y2="1">
        <stop stop-color="#92501e"/><stop offset=".32" stop-color="#ffdc82"/><stop offset=".55" stop-color="#fff9da"/><stop offset=".81" stop-color="#bc7a38"/><stop offset="1" stop-color="#f9d372"/>
      </linearGradient>
      <linearGradient id="${t}-stone" x2=".3" y2="1">
        <stop stop-color="${n}"/><stop offset=".5" stop-color="${r}"/><stop offset="1" stop-color="${i}"/>
      </linearGradient>
      <g id="${t}-wing">
        <path d="M92 123Q58 130 31 101L49 103 26 86 17 69 36 73Q17 64 5 31Q27 47 69 46L87 64Z" fill="#713f25"/>
        <path d="M74 48Q32 47 3 27Q11 55 30 65L16 63Q24 87 50 94L33 95Q52 116 86 114Z" fill="url(#${t}-gold)" stroke="#ffefac"/>
        <path d="M6 31Q27 50 65 54L69 61Q28 54 6 31M23 69Q44 78 64 77L65 84Q41 82 23 69M40 98Q61 104 75 100L76 106Q58 109 40 98" fill="#fff5b5"/>
        <path d="M10 39Q35 64 66 63L71 72 40 64Q20 57 10 39M22 73Q46 87 68 85L74 94Q39 90 22 73M42 100Q62 113 80 106L83 114Q58 115 42 100" fill="#80451f"/>
        <path d="M22 37L41 23 64 36 78 24 99 61 60 49Z" fill="url(#${t}-metal)" stroke="#ffdf8d"/>
        <path d="M33 37L41 29 62 44Z" fill="#3f465e"/>
        <path d="M49 113Q69 120 89 112L98 127Q67 134 49 113" fill="url(#${t}-metal)"/>
      </g>
      <path id="${t}-spark" d="M0-12Q1-1 10 0Q1 1 0 12Q-1 1-10 0Q-1-1 0-12" fill="#fff8cd"/>
    </defs>
    <circle cx="100" cy="76" r="65" stroke="#fff5bf" stroke-opacity=".45" stroke-dasharray="39 5 5 5"/>
    <circle cx="100" cy="76" r="61" stroke="#ffe498" stroke-opacity=".4"/>
    <use href="#${t}-wing"/><use href="#${t}-wing" transform="translate(200) scale(-1 1)"/>
    <path d="M100 4 113 28 142 16 147 57Q148 113 100 146Q52 113 53 57L58 16 87 28Z" fill="url(#${t}-gold)" stroke="#fff2af" stroke-width="1.5"/>
    <path d="M100 22 117 43 136 30 137 67Q138 102 100 134Q62 102 63 67L64 30 83 43Z" fill="#283957" stroke="#82421f" stroke-width="4"/>
    <path d="M68 49 96 60 100 126Q61 86 68 49M132 49 104 60 100 126Q139 86 132 49" fill="url(#${t}-metal)"/>
    <path d="M100 26 139 66 100 122 61 66Z" fill="url(#${t}-gold)" stroke="#fff0b4" stroke-width="2"/>
    <path d="M100 36 129 67 100 110 71 67Z" fill="url(#${t}-stone)" stroke="#834521" stroke-width="3"/>
    <path d="M100 37V99L72 67Z" fill="${n}" fill-opacity=".45"/>
    <path d="M100 108 72 67 91 79 128 67Z" fill="${i}" fill-opacity=".65"/>
    <path d="M100 37 86 61 73 67Z" fill="#fffbed"/>
    <path d="M100 37 128 67 109 59Z" fill="${r}"/>
    <use href="#${t}-spark" transform="translate(100 69) scale(1.25 1.8)"/>
    <use href="#${t}-spark" transform="translate(57 18)"/><use href="#${t}-spark" transform="translate(166 88) scale(.66)"/>
  </svg>`}var V=r(o,`M32 4Q12 24 32 42Q52 24 32 4Z`,`M32 4Q52 24 32 42Z`,`M32 4 26 24 32 34Z`),H=c(`M32 5V19M24 10 32 17 40 10`,l[3],4)+u(32,5,3,n),U=_(`M6 29C4 2 44 -5 51 18Q26 1 6 29Z`,t[2])+_(`M6 29C6 17 20 7 32 9Q14 13 6 29Z`,t[4]),W={pondSovereign:h(_(`M31 48Q7 45 4 16L21 28 17 11Q31 17 31 48Z`,d[2],o[3])+_(`M29 46 7 21 18 42Z`,d[1])+u(6,15,4,o[3]))+r(t,`M32 4Q11 26 32 45Q53 26 32 4Z`,`M32 4Q53 26 32 45Z`,`M32 5 25 25 32 35Z`)+r(o,`M11 41Q32 47 53 41L49 53H15Z`,`M15 49H49V53H15Z`,`M12 41Q32 46 52 41L50 45H14Z`)+m(d,32,46,13)+e(32,43,6),starCourier:h(_(`M27 26 2 9Q4 22 12 25L5 24Q8 34 23 38Z`,l[3],l[0])+_(`M4 12 23 27 9 21Z`,n))+r(l,`M12 25H52V53H12Z`,`M12 53 32 36 52 53Z`,`M12 25 32 42 52 25Z`)+c(`M12 25 32 42 52 25`,o[3],3)+e(32,32,21,o[2])+e(32,32,13)+e(45,10,6),gildedTitan:h(r(o,`M31 17 4 5 9 36 16 43 20 54 32 60Z`,`M6 10 23 33 20 54 12 29Z`,`M4 5 11 28 12 16 29 22Z`)+_(`M12 26 31 32 29 48 18 40Z`,s)+_(`M15 30 28 34 26 39 19 36Z`,d[3]))+r(o,`M32 3 44 20 36 33 32 60 28 33 20 20Z`,`M32 4 44 20 36 33 32 60Z`,`M32 3 20 20 32 17Z`)+m(d,32,20,10)+e(12,11,7),frostByte:[0,60,120,180,240,300].map(e=>i(H,32,32,1,e)).join(``)+_(`M15 23H21V17H43V23H49V41H43V47H21V41H15Z`,l[1],n,3)+_(`M20 25H44V39H20Z`,s)+_(`M24 28H29V36H24ZM35 28H40V36H35Z`,l[3]),moonPhantom:a(o)+r(f,`M22 12 34 21H44L55 11 57 34 39 48 21 34Z`,`M54 15 57 34 39 48 46 31Z`,`M22 12 34 21 29 28Z`)+_(`M24 27 37 31 35 36Q27 36 24 27ZM54 27 41 31 43 36Q51 36 54 27Z`,s)+c(`M29 31 33 33M49 31 45 33`,d[3],3)+e(39,16,9),celestialOracle:u(32,32,24,f[1])+h(c(`M24 11Q7 20 12 41L19 50`,o[3],3)+u(11,39,4,o[4]))+_(`M3 32Q32 5 61 32Q32 59 3 32Z`,f[3],o[3],3)+u(32,32,14,f[0])+e(32,32,13)+m(o,32,9,8)+m(o,32,55,8),starGate:i(g(l),32,40)+_(`M13 46V25Q13 13 32 5Q51 13 51 25V46L43 42V25Q43 17 32 13Q21 17 21 25V42Z`,f[2],l[3],3)+e(32,28,16,o[3])+e(32,28,10)+e(51,16,7),goldenLotus:i(g(d),32,40)+h(i(V,20,34,.95,-53))+V+h(_(`M32 44Q13 48 4 32Q23 32 32 44Z`,o[2],o[3]))+e(32,29,9),neonVortex:U+i(U,32,32,1,180)+i(g(l),32,31,1.1,-28)+m(f,32,30,13)+e(32,28,7),seasonGlory:i(g(o),32,40)+h(r(o,`M27 20 3 9 10 27 17 29 12 31 23 39Z`,`M6 14 24 26 23 39 12 31 17 29Z`,`M3 9 26 20 24 25Z`))+_(`M32 5 48 17 44 36 32 49 20 36 16 17Z`,l[1],o[3],4)+_(`M32 8 44 18 22 33 19 18Z`,l[2])+e(32,25,17,o[2])+e(32,25,10)};function G(e){let t=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><g transform="rotate(135 24 24)">${e}</g></svg>`;return`url('data:image/svg+xml,${encodeURIComponent(t)}')`}function K(e,t){return[e,`radial-gradient(circle at 65% 65%,white 3%,transparent 22%),linear-gradient(315deg,${e} 24%,${t} 88%)`]}var q={classic:[`#ffe6ab`],mint:[`#53efb2`],peach:[`#ff8774`],sky:[`#66baff`],lilac:[`#c29aff`],roast:K(`#c67b42`,`#612c1a`),sesame:K(`#655f71`,`#191724`),matcha:K(`#bada45`,`#39691d`),berry:K(`#ffa9bf`,`#e5235c`),gold:[`#ffc833`,`linear-gradient(280deg,#b55809 5%,#ffc53d 27%,#fffbd2 40%,#ffdb59 47%,#b35d08 59%,#ffcb39 73%,#fff6a2)`],porcelain:[`#effbff`,G(`
    <path fill="none" stroke="#1644a1" stroke-width="4" d="M4 6Q24 14 44 6M-2 33Q24 43 50 33M0 40Q24 49 48 40"/>
    <path fill="none" stroke="#1452bd" stroke-width="4" stroke-linecap="round" d="M0 28C17 37 15 11 28 16S27 37 23 26"/>
    <path fill="#397bdd" d="M17 22Q4 24 6 13Q15 13 17 22M34 30Q37 17 47 19Q46 30 34 30"/>`)],cow:[`#fff9e8`,G(`
    <path fill="#231e2c" d="M-3 1H27C33 13 21 9 19 18S8 29-3 24ZM51 9C33 5 27 20 36 24S38 37 51 36ZM6 45C7 34 18 36 22 29S35 31 32 39L30 52H8Z"/>`)],cyber:[`#10132d`,`linear-gradient(160deg,#dbffff 7%,#0ff 20%,#105087 34%,#0b0c22 43% 58%,#7c187d 71%,#ff39d2 81%,#ffb4f9)`],starlight:[`#43247b`,G(`
    <path fill="#ffe390" d="M17 9L20 19 29 22 20 25 17 35 14 25 5 22 14 19ZM32 5l2 5 5 2-5 2-2 5-2-5-5-2 5-2Z"/>
    <path fill="#bffaff" d="M34 22l2 7 7 2-7 2-2 7-2-7-7-2 7-2Z"/><circle fill="white" cx="21" cy="40" r="2"/>`)+`,linear-gradient(135deg,#100f49 18%,#43247b 56%,#a359ff)`],ink:[`#fff4d7`,G(`
    <circle fill="#da3c23" cx="31" cy="14" r="5"/>
    <path fill="#434751" opacity=".44" d="M-2 13L9 19 16 14 30 32 41 23 49 28V47H-2Z"/>
    <path fill="#1b212a" d="M0 27L5 30 14 22 26 37 36 30 49 39V51H0Z"/>`)+`,linear-gradient(315deg,#fff9e6 35%,#acaca6 62%,#292931)`],firstLight:[`#ffae55`,G(`
    <circle cx="24" cy="26" r="11" fill="#fffaab"/>
    <path stroke="#fff5bd" stroke-width="3" stroke-linecap="round" d="M24 5V10M9 12L13 16M39 12L35 16M3 25H8M40 25H45"/>
    <path fill="#e34a50" d="M0 31L10 27 24 32 38 26 48 29V48H0Z"/>
    <path stroke="#ffe78d" stroke-width="3" d="M13 34H35M19 40H29"/>`)+`,linear-gradient(135deg,#e33975,#ffb347 58%,#ffefb2)`],silverMist:[`#b5d8f3`,G(`
    <path fill="#5c7fa4" d="M0 37L12 20 18 27 27 9 48 39V48H0Z"/>
    <path fill="#f4ffff" d="M18 27L27 9 38 25 29 20 25 25 24 20Z"/>
    <path fill="none" stroke="#eaffff" stroke-width="4" stroke-linecap="round" d="M0 29H24M17 36H48M4 43H32"/>`)+`,linear-gradient(160deg,#437bb6 5%,#ddf6ff 42%,#9eafdc 62%,#455089)`]};function J(e){let[t,n]=q[e];return`<i class="dye" aria-hidden="true" style="--paint:${t}${n?`;background-image:${n}`:``}"></i>`}var Y={none:`<circle cx="24" cy="24" r="17"/><path d="M12 36 36 12"/>`,frame:`<path d="M7 6H41V42H7Z" stroke="#ef984c" stroke-width="6"/><path d="M6 5H42V41H6Z"/><path fill="#28d7aa" d="M17 6L24 1 31 6 24 11ZM17 41L24 36 31 41 24 46Z"/>`,exam:`<path fill="#ffefa4" d="M3 36 10 10H37L45 36Z"/><path fill="#fffbee" d="M4 36 11 10H37L31 36Z"/><path stroke="#ec4b4b" d="M11 20L14 17 13 26 M18 30L28 27 M19 17Q23 14 21 24Q16 29 19 17ZM26 17Q30 14 28 24Q23 29 26 17Z"/>`,shades:`<path fill="#152438" d="M2 15H46L43 29Q33 39 27 28L24 20 21 28Q15 39 5 29Z"/><path stroke="#84e2ff" d="M10 24L14 20M31 24L35 20"/>`,boba:`<path stroke="#ff8d86" stroke-width="5" d="M26 21L33 4"/><path fill="#ecac78" d="M10 16H38L33 43H15Z"/><path stroke="#fff5d6" stroke-width="6" d="M9 15H39"/><path stroke="#311e3e" stroke-width="6" d="M20 36h.2M28 36h.2M25 29h.2"/>`,chain:`<path stroke="#ed9a2d" stroke-width="7" d="M4 11Q24 43 44 11"/><path stroke-dasharray="3 4" d="M4 10Q24 42 44 10"/><path fill="#24b797" d="M16 32L24 23 32 32 24 42Z"/>`,sticker:`<circle fill="#ee444c" cx="24" cy="24" r="18"/><path d="M17 31L31 17"/><circle cx="17" cy="18" r="3"/><circle cx="31" cy="30" r="3"/>`,pacifier:`<rect x="3" y="10" width="42" height="19" rx="10" fill="#ff798d"/><circle cx="24" cy="32" r="10" stroke="#54f6d7" stroke-width="5"/><circle cx="24" cy="19" r="9" fill="#10c6ab"/>`,crown:`
    <path fill="#ffc13e" d="M4 13L15 21 24 6 33 21 44 13 39 39H9Z"/>
    <path fill="#da7020" stroke="none" d="M6 17L15 31 24 16 33 31 42 17 39 37H9Z"/>
    <path fill="#e43856" d="M24 17L30 25 24 33 18 25Z"/>
    <path d="M9 33H16M32 33H39M4 12h.1M24 6h.1M44 12h.1" stroke-width="5"/>`,shower:`
    <path fill="#ffb6d2" stroke="#ffe7ec" d="M7 34Q-1 28 6 20Q4 11 14 11Q19 2 27 8Q35 5 38 15Q47 17 43 27Q48 34 40 37Z"/>
    <path fill="#ee578a" stroke="none" d="M6 26Q32 34 39 16Q49 31 38 36L8 33Z"/>
    <path fill="#ffd849" stroke="#dc6637" stroke-width="2" d="M15 19A6 6 0 1 1 26 19L36 17Q36 29 25 29Q15 29 17 22L11 20Z"/>
    <circle cx="19" cy="16" r="1.5" fill="#201936" stroke="none"/>
    <path fill="#fff9e5" stroke="#ffe7ec" d="M6 34Q24 30 42 34V39Q37 44 33 39Q28 44 24 39Q19 44 15 39Q11 44 6 39Z"/>`,chef:`
    <path fill="#fffdf2" stroke="#d2eeff" d="M11 42L10 27C-2 23 1 8 14 11C18 1 30 1 34 11C47 8 50 23 38 27L37 42Z"/>
    <path fill="#bad6ee" stroke="none" d="M10 24Q36 31 43 14Q47 25 38 27L37 40H32V32L11 33Z"/>
    <path stroke="#83abd3" d="M11 30Q24 28 37 30M16 21L18 28M32 21L30 28"/>
    <path stroke="#f05448" d="M12 37H36"/>`,sprout:`
    <path stroke="#bbeb61" stroke-width="5" d="M22 43Q29 21 15 20"/>
    <path fill="#6fd842" stroke="#d6ff8b" d="M23 29Q5 31 3 11Q23 11 23 29ZM24 23Q23 5 44 5Q45 25 24 23Z"/>
    <path stroke="#21894b" d="M12 20L22 29M25 23L35 14"/>
    <path fill="#ffe7a2" stroke="none" d="M38 28l2 6 6 2-6 2-2 6-2-6-6-2 6-2Z"/>`,pixel:`
    <path fill="#100e20" stroke="#51efff" stroke-linejoin="miter" d="M2 14H46V22H43V30H39V34H30V30H26V22H22V30H18V34H9V30H5V22H2Z"/>
    <path fill="white" stroke="none" d="M8 18H12V22H16V26H12V22H8ZM29 18H33V22H37V26H33V22H29Z"/>
    <path stroke="#ff63cd" stroke-linecap="butt" d="M9 34H18V30H22M30 34H39V30H43"/>`,monocle:`
    <path stroke="#ffba3a" d="M31 30Q44 27 41 42"/>
    <path stroke-dasharray="1 6" stroke-width="5" d="M31 30Q44 27 41 42"/>
    <circle cx="20" cy="21" r="16" fill="#ffb629"/>
    <circle cx="20" cy="21" r="12" stroke="#a15b1e" stroke-width="2" fill="#54b7dd"/>
    <path fill="#c6f4ff" stroke="none" d="M9 23A11 11 0 0 1 26 12L11 28Z"/>
    <path stroke="white" d="M16 26L26 16"/>
    <path fill="#11cfab" stroke-width="2" d="M41 36L45 41 41 46 37 41Z"/>`,bandage:`
    <g transform="rotate(-35 24 24)">
      <rect x="1" y="14" width="46" height="20" rx="10" fill="#ec9a65"/>
      <rect x="15" y="16" width="18" height="16" rx="3" fill="#fff1cc"/>
      <path stroke="#ab513d" d="M8 20h.1M8 28h.1M12 24h.1M40 20h.1M40 28h.1M36 24h.1"/>
      <path stroke="#ed4056" stroke-width="4" stroke-linecap="butt" d="M24 18V30M18 24H30"/>
    </g>`,straw:`
    <g transform="rotate(35 24 24)">
      <path fill="#ff6674" d="M17 5H31V41L17 46Z"/>
      <path stroke="none" fill="#fff9df" d="M17 15L31 9V16L17 22ZM17 30L31 24V31L17 37Z"/>
      <path stroke="#bc295b" opacity=".5" d="M28 8V40"/>
      <ellipse cx="24" cy="5" rx="7" ry="3" fill="#602044"/>
    </g>`,wings:`
    <path fill="#faffff" stroke="#c1eaff" d="M20 39Q12 39 13 33Q5 32 8 25Q1 23 3 9Q27 15 20 39ZM28 39Q36 39 35 33Q43 32 40 25Q47 23 45 9Q21 15 28 39Z"/>
    <path stroke="#7db9e5" d="M7 21L15 26M11 30L17 32M41 21L33 26M37 30L31 32"/>
    <path fill="#46d7f4" stroke="#ffcc51" d="M24 24L30 31 24 39 18 31Z"/>`,bowtie:`
    <path fill="#f2354b" stroke="#ffb49b" d="M24 20Q4 4 4 14Q1 24 4 34Q4 44 24 28Q44 44 44 34Q47 24 44 14Q44 4 24 20Z"/>
    <path fill="#a50d3b" stroke="none" d="M6 20L20 24 8 30 17 29 6 36ZM42 20L28 24 40 30 31 29 42 36Z"/>
    <rect x="18" y="16" width="12" height="16" rx="4" fill="#e91d3e" stroke="#ff9083"/>
    <path fill="#ffeb85" stroke="none" d="M24 20L28 24 24 28 20 24Z"/>`,cape:`
    <path fill="#352069" stroke="#56f0ff" d="M14 7H34Q38 31 45 36L31 38 24 45 17 38 3 36Q10 31 14 7Z"/>
    <path stroke="#ff56d9" d="M34 7Q38 31 45 36L31 38 24 45"/>
    <path stroke="#51faff" stroke-width="4" d="M16 17L24 23M14 25L24 33"/>
    <path stroke="#ff56d9" stroke-width="4" d="M32 17L24 23M34 25L24 33"/>
    <path stroke="#ff7cde" stroke-width="5" d="M14 6Q24 13 34 6"/>`},X=e=>`<svg viewBox="0 0 48 48" fill="none" stroke="#ffefa8" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${Y[e]}</svg>`;function Z(e,t){return Object.hasOwn(e,t)}function Q(e){return Z(q,e)?J(e):Z(Y,e)?X(e):`<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false">${W[e]}</svg>`}function $(e,t,n){let r=(e,t)=>[170+Math.sin(e*Math.PI/3)*t,118-Math.cos(e*Math.PI/3)*t],i=(t,n)=>e.map((e,i)=>r(i,t*(n?.[i]??1)).join(`,`)).join(` `),a=[20,40,60,80].map(e=>`<polygon points="${i(e)}"/>`).join(``),o=e.map((e,t)=>`<path d="M170 118L${r(t,80)}"/>`).join(``),s=e.map((e,n)=>{let[i,a]=r(n,103),o=i+(n===1||n===2?20:n===4||n===5?-20:0),s=n===5?t[n].toFixed(1):t[n]+(n===2?`%`:``);return`<text x="${o}" y="${a-1}">${e}<tspan x="${o}" dy="16" fill="#fff5d6" font-weight="700">${s}</tspan></text>`}).join(``);return`<svg class="radar" viewBox="0 -3 340 247" role="img" aria-label="${e.map((e,n)=>e+` `+(n===5?t[n].toFixed(1):t[n])+(n===2?`%`:``)).join(`, `)}">
    <g fill="none" stroke="#91c6ce" stroke-opacity=".4">${a}${o}</g>
    <polygon points="${i(80,n)}" fill="#36e3c5" fill-opacity=".32" stroke="#36e3c5" stroke-width="2.5"/>
    ${n.map((e,t)=>`<circle cx="${r(t,80*e)[0]}" cy="${r(t,80*e)[1]}" r="3.8" fill="#ffe8ab"/>`).join(``)}
    <g text-anchor="middle" font-size="15" fill="#a8dcd9">${s}</g>
  </svg>`}var ee={not_found:[`找不到這個暱稱或申請`,`Nickname or request not found`,`找不到这个昵称或申请`],self:[`這是你自己的暱稱`,`That’s your nickname`,`这是你自己的昵称`],already_friends:[`你們已是好友`,`You’re already friends`,`你们已是好友`],already_pending:[`已送出申請，等待回覆`,`Request already pending`,`已发送申请，等待回复`],limit_reached:[`已達上限，請先整理名單或禮物盒`,`A friend list or gift box is full`,`已达上限，请先整理列表或礼物盒`],not_friends:[`需先互相加為好友`,`Become friends first`,`需先互相加为好友`],invalid:[`請檢查暱稱或禮物內容`,`Check the nickname or gift details`,`请检查昵称或礼物内容`],owned:[`好友已擁有這件造型`,`Your friend already owns this`,`好友已拥有这件造型`],insufficient:[`金幣不足`,`Not enough coins`,`金币不足`],daily_limit:[`今日次數已用完，世界標準時間午夜重置`,`Daily limit reached. Resets at midnight UTC.`,`今日次数已用完，协调世界时午夜重置`],already_sent:[`已送出，無需重複傳送`,`Already sent`,`已发送，无需重复发送`],offline:[`好友已離線`,`Friend is offline`,`好友已离线`],no_room:[`目前沒有可加入的房間或隊伍`,`No open room or party`,`目前没有可加入的房间或队伍`],expired:[`邀請已失效`,`Invitation expired`,`邀请已失效`],rate_limited:[`操作太頻繁，請稍候再試`,`Too many requests. Try again shortly.`,`操作太频繁，请稍后再试`],unavailable:[`暫時無法連線，請重新整理`,`Connection unavailable. Refresh to retry.`,`暂时无法连接，请刷新重试`],login:[`請先登入帳號`,`Sign in to continue`,`请先登录账号`],handle_required:[`請先設定專屬暱稱`,`Choose a unique nickname first`,`请先设置专属昵称`],busy:[`目前無法加入，請稍後再試`,`Busy. Try again shortly.`,`目前无法加入，请稍后再试`]};export{J as a,b as c,$ as i,S as l,Q as n,B as o,X as r,R as s,ee as t};