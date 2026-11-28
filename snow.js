// Desktop seasonal system replaces the unused full-screen snow canvas.
// Original SVG art; no frame loop, network polling, sound or database access.
if(!window.MirpanelWinter){
 const desktop=matchMedia('(min-width:1000px)'),reduced=matchMedia('(prefers-reduced-motion: reduce)');
 let root,flight,timer,animation,observer,turn=0,leaving=false;
 const eligible=()=>desktop.matches&&['/','/index.html','/mehsul','/mehsul/'].includes(location.pathname)&&!leaving;
 const visible=n=>{if(n.closest('[hidden],[inert],[aria-hidden="true"]'))return false;const s=getComputedStyle(n),r=n.getBoundingClientRect();return s.display!=='none'&&s.visibility!=='hidden'&&s.opacity!=='0'&&r.width>0&&r.height>0&&r.right>0&&r.bottom>0&&r.left<innerWidth&&r.top<innerHeight;};
 function blocked(){return [...document.querySelectorAll('dialog[open],[aria-modal="true"],.mir-cart-modal-layer,#aiSupportPanel,.site-header-drawer.is-open,.modal.show')].some(visible)||document.body.classList.contains('modalOpen')||document.body.classList.contains('orderConfirmationActive')||document.body.style.overflow==='hidden';}
 function stop(){clearTimeout(timer);timer=null;animation?.cancel();animation=null;if(flight)flight.hidden=true;}
 function schedule(delay=10000){if(timer||animation||!root||root.hidden||document.hidden||reduced.matches||blocked())return;timer=setTimeout(fly,delay);}
 function fly(){
  timer=null;if(!eligible()||document.hidden||reduced.matches||blocked())return;
  const reverse=turn%2===1,diagonal=turn%3!==0,path=turn++%4;
  const start=reverse?innerWidth+30:-300,end=reverse?-300:innerWidth+30,y=path%2?60:0,dy=diagonal?(path<2?50:-40):0;
  flight.style.setProperty('--winter-facing',reverse?-1:1);flight.dataset.direction=reverse?'left':'right';flight.dataset.path=diagonal?'diagonal':'horizontal';flight.hidden=false;
  animation=flight.animate([{transform:`translate3d(${start}px,${y}px,0)`,opacity:0},{offset:.08,opacity:.9},{offset:.92,opacity:.9},{transform:`translate3d(${end}px,${y+dy}px,0)`,opacity:0}],{duration:4000,easing:'linear'});
  animation.onfinish=()=>{animation=null;flight.hidden=true;schedule(6000);};
 }
 function sync(){
  if(!eligible()){
   stop();observer?.disconnect();observer=null;root?.remove();flight?.remove();root=flight=null;document.body.classList.remove('mirpanel-winter-active');return;
  }
  if(!root){
   if(!document.querySelector('link[data-winter-style]')){const css=document.createElement('link');css.rel='stylesheet';css.href='/winter-decor.css?v=desktop-winter-1';css.dataset.winterStyle='';css.dataset.shellPersistent='';css.addEventListener('load',()=>{css.dataset.winterReady='true';sync();});document.head.append(css);}
   root=document.createElement('div');root.id='mirpanel-winter';root.hidden=true;root.style.cssText='position:fixed;inset:0;pointer-events:none;z-index:-1';root.setAttribute('aria-hidden','true');root.inert=true;
   root.innerHTML='<div class="winter-side winter-left"></div><div class="winter-side winter-right"></div><img class="winter-sign" src="/assets/winter/sign.svg" alt="" width="220" height="230">';
   flight=document.createElement('div');flight.id='mirpanel-winter-flight';flight.hidden=true;flight.inert=true;flight.setAttribute('aria-hidden','true');flight.innerHTML='<img src="/assets/winter/sleigh.svg" alt="" width="400" height="145">';
   root.dataset.shellPersistent=flight.dataset.shellPersistent='';document.body.prepend(root);document.body.append(flight);document.body.classList.add('mirpanel-winter-active');
   observer=new MutationObserver(records=>{if(records.some(r=>r.target!==root&&r.target!==flight&&!root.contains(r.target)&&!flight.contains(r.target)))sync();});
   observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['class','hidden','open','aria-expanded','style']});
   schedule(1800);
  }
  root.hidden=document.querySelector('link[data-winter-style]')?.dataset.winterReady!=='true';
  root.querySelector('.winter-sign').hidden=innerWidth<1760;
  if(root.hidden||document.hidden||reduced.matches||blocked())stop();else schedule();
 }
 window.MirpanelWinter={sync};
 for(const media of [desktop,reduced])media.addEventListener('change',sync);
 window.addEventListener('resize',()=>{stop();sync();});
 document.addEventListener('visibilitychange',sync);
 window.addEventListener('pagehide',()=>{leaving=true;sync();});window.addEventListener('pageshow',()=>{leaving=false;sync();});
 window.addEventListener('mirpanel:route-leave',()=>{leaving=true;sync();});
 for(const event of ['mirpanel:route-change','mirpanel:route-ready','popstate'])window.addEventListener(event,()=>{leaving=false;sync();});
 sync();
}
