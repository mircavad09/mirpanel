export const supportWelcomeTopics=['Sifarişim haqqında','Məhsul seçmək','Balans və ödəniş'];
const welcomeCategories=['Sifariş və təhvil','Hesab/giriş/kod','Ödəniş və balans','Məhsul və qiymət','Yeniləmə və qaytarma'];
export const supportQuickQuestions=['Sifarişimi harada görərəm?','Hesab məlumatlarım haradadır?','Necə alım?','Nə vaxt hazır olur?','Qiymətlər','Problemim var'];
const node=(tag,text,cls)=>{const n=document.createElement(tag);n.className=cls||'';if(text)n.textContent=text;return n;};
function button(text,run,cls){
 const b=node('button',text,cls);b.type='button';b.onclick=run;return b;
}
function answerText(text){
 const p=node('p',null,'support-faq-answer');
 for(const part of text.split(/(https:\/\/[^\s<>]+)/g)){
  if(!part.startsWith('https://')){p.append(part);continue;}
  const a=node('a',part);a.href=part;a.target='_blank';a.rel='noopener noreferrer';p.append(a);
 }
 return p;
}
export function mountSupportFaq(area,topics,handoff,actions){
 const menu=node('div',null,'support-faq');
 area.append(menu);
 let categories=[],category,question,view='main',talking=false,active=false,sent=false,busy=false,lastBot,aiEnabled=false;
 function show(next){view=next;draw();area.scrollTop=next==='main'?0:area.scrollHeight;}
 function send(choice){
  if(sent||busy)return;
  const body=choice?'FAQ-da baxdım: «'+choice.question+'» (kömək etmədi). Operatorla danışmaq istəyirəm.':'Operatorla danışmaq istəyirəm.';
  if(actions.handoff(body,choice?.id??true)){sent=true;show('operator');}
 }
 function openQuestion(q){question=q;show('answer');}
 function draw(){
  menu.replaceChildren();menu.hidden=view==='operator';
  area.closest('#aiSupportPanel')?.classList.toggle('is-welcome',view==='main');menu.classList.toggle('is-help',view!=='main');
  // Without the assistant every message already reaches an operator, so the strip has nothing to add.
  topics.hidden=!aiEnabled||active||view==='main';
  if(!topics.hidden){
   handoff.textContent='Operatorla danış';handoff.onclick=()=>send();
   handoff.hidden=active;
   topics.replaceChildren(handoff,...categories.flatMap(c=>c.questions.slice(0,1).map(q=>button(q.question,()=>{category=c;openQuestion(q);}))).slice(0,4));
  }
  if(menu.hidden)return;
  const main=()=>button(sent||talking?'← Söhbətə qayıt':'← Geri',()=>show(sent||talking?'operator':'main'));
  if(view==='main'){
   const hero=node('div',null,'support-hero'),photo=node('span',null,'support-hero-logo'),logo=node('img');
   logo.src='/assets/logo.png';logo.alt='';photo.append(logo,node('i'));hero.append(photo,node('strong','MirPanel dəstək'),node('small','Hər gün 10:00–00:00'));
   const chips=node('div',null,'support-chips');chips.append(...supportWelcomeTopics.map(text=>button(text,()=>actions.send(text))));
   const operator=button('Operatorla danışmaq',()=>aiEnabled?send():actions.write(),'support-faq-operator');
   operator.insertAdjacentHTML('afterbegin','<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11.5a8 8 0 0 1-11.6 7.1L4 20l1.4-4.2A8 8 0 1 1 20 11.5Z"/><path d="M8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01"/></svg>');
   menu.append(hero,node('p','Salam! Xoş gəldiniz','support-hello'),node('p','Sizə necə kömək edə bilərik?','support-hello'),chips,operator);
  }else if(view==='help'){
   menu.append(...categories.map(c=>button(c.name,()=>{category=c;show('category');})),main());
  }else if(view==='category'){
   menu.append(...category.questions.map(q=>button(q.question,()=>openQuestion(q))),main(),
    button('Sualım burada yoxdur, operatora yaz',()=>send(),'support-faq-other'));
  }else{
   menu.append(node('p',question.question,'support-faq-choice'),answerText(question.answer));
   if(view==='yes'){
    menu.append(node('p','Kömək edə bildiyimizə şadıq. Başqa sualınız olsa, menyudan seçə bilərsiniz.'),
     button('Bu bölmədə başqa sual',()=>show('category')),main());
   }else menu.append(node('p','Cavab kömək etdi?'),button('Bəli',()=>show('yes')),button('Xeyr, operatora yaz',()=>send(question)),main());
  }
 }
 return {
  showConversation(){show('operator');},
  // All questions and answers, opened from the ⋯ menu.
  openHelp(){show('help');area.scrollTop=area.scrollHeight;},
  async load(){try{categories=((await actions.load()).categories||[]).map(c=>({...c,name:welcomeCategories[/^category-(\d)$/.exec(c.id)?.[1]]||c.name}));}catch{}draw();},
  sync(next,waiting,hasConversation,latestBot,allowAI){
   talking=hasConversation;
   const changed=aiEnabled!==allowAI;aiEnabled=allowAI;
   if(latestBot!==lastBot){sent=false;lastBot=latestBot;}
   if(!changed&&next===active&&waiting===busy&&!(hasConversation&&view==='main'))return;
   if(hasConversation&&view==='main')view='operator';
   if(!next&&active)sent=false;
   active=next;busy=waiting;draw();
  },
  reset(){active=false;sent=false;talking=false;show('main');}
 };
}
