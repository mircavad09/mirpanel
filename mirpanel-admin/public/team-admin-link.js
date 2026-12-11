// Adds the owner-only "Komanda" link to the existing admin menu (menu is rebuilt by cms-admin.js).
(()=>{if(window.MirpanelTeam)return;const add=()=>{const nav=document.querySelector('.nav');if(!nav||nav.querySelector('[data-team-link]'))return;const a=document.createElement('a');a.className='navBtn';a.href='/admin/komanda';a.dataset.teamLink='';a.textContent='Komanda';(nav.querySelector('.navGroup:last-child')||nav).append(a);};
new MutationObserver(add).observe(document.documentElement,{childList:true,subtree:true});document.addEventListener('DOMContentLoaded',add);})();
