// Desktop-only seasonal background. No polling, frame loop or database access.
// Character flight is disabled until real articulated animation is available.
// Translating a static PNG is not a running/waving animation.
if(!window.MirpanelWinter){
 const desktop=matchMedia('(min-width:1000px)');let root,leaving=false;
 const eligible=()=>desktop.matches&&['/','/index.html','/mehsul','/mehsul/'].includes(location.pathname)&&!leaving;
 function sync(){
  if(!eligible()){
   root?.remove();root=null;document.body.classList.remove('mirpanel-winter-active');return;
  }
  if(!root){
   let css=document.querySelector('link[data-winter-style]');
   if(!css){css=document.createElement('link');css.rel='stylesheet';css.href='/winter-decor.css?v=photo-background-20261129';css.dataset.winterStyle='';css.dataset.shellPersistent='';css.addEventListener('load',()=>{css.dataset.winterReady='true';sync();});document.head.append(css);}
   root=document.createElement('div');root.id='mirpanel-winter';root.hidden=true;root.style.cssText='position:fixed;inset:0;pointer-events:none;z-index:-1';root.setAttribute('aria-hidden','true');root.inert=true;root.dataset.shellPersistent='';document.body.prepend(root);document.body.classList.add('mirpanel-winter-active');
  }
  root.hidden=document.querySelector('link[data-winter-style]')?.dataset.winterReady!=='true';
 }
 window.MirpanelWinter={sync,characterAnimationReady:false};
 desktop.addEventListener('change',sync);
 window.addEventListener('pagehide',()=>{leaving=true;sync();});window.addEventListener('pageshow',()=>{leaving=false;sync();});
 window.addEventListener('mirpanel:route-leave',()=>{leaving=true;sync();});
 for(const event of ['mirpanel:route-change','mirpanel:route-ready','popstate'])window.addEventListener(event,()=>{leaving=false;sync();});
 sync();
}
