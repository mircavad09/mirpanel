// Translate interface labels with the same dictionary as the team shell.
(() => {
 if(window.MirpanelTeam)return;
 const i18n=window.MirpanelTeamI18n;
 if(!i18n)return;
 let language;
 try{language=localStorage.getItem('mp_lang');}catch{}
 if(language!=='en')return;
 document.documentElement.lang='en';
 document.title='Admin panel · MirPanel';
 const labels='.navBtn,.crumb,.mobileTitle,button,summary,legend,th,label,.navGroupTitle,[role="tab"],[role="status"],.statusBadge,h1,h2,h3,h4';
 const skip='[data-i18n-skip],[data-team-no-translate],[data-product-name],.brandAvatarWrap,.teamChatText,.teamChatName,.readyStockRecordHeading,[contenteditable]';
 let scheduled=false;
 function translate(){
  scheduled=false;
  for(const label of document.querySelectorAll(labels)){
   if(label.closest(skip))continue;
   const walker=document.createTreeWalker(label,NodeFilter.SHOW_TEXT);
   for(let node;(node=walker.nextNode());){
    if(node.parentElement.closest(skip))continue;
    const next=i18n.phrase(node.nodeValue,'en');
    if(next!==node.nodeValue)node.nodeValue=next;
   }
  }
 }
 new MutationObserver(()=>{
  if(!scheduled){scheduled=true;requestAnimationFrame(translate);}
 }).observe(document.body,{childList:true,subtree:true,characterData:true});
 translate();
})();
