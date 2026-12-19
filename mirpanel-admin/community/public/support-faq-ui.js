const guestGreeting='Salam 👋 MirPanel-ə xoş gəlmisiniz. Nə ilə kömək edə bilərəm?';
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
 let categories=[],category,question,view='main',active=false,sent=false,busy=false,greetGuest=false,lastBot,aiEnabled=false;
 function show(next){view=next;draw();area.scrollTop=area.scrollHeight;}
 function send(choice){
  if(sent||busy)return;
  const body=choice?'FAQ-da baxdım: «'+choice.question+'» (kömək etmədi). Operatorla danışmaq istəyirəm.':'Operatorla danışmaq istəyirəm.';
  if(actions.handoff(body,choice?.id??true)){sent=true;show('operator');}
 }
 function openQuestion(q){question=q;show('answer');}
 function draw(){
  menu.replaceChildren();menu.hidden=view==='operator';
  topics.hidden=active||view==='main';
  if(!topics.hidden){
   handoff.textContent='Operatorla danış';handoff.onclick=()=>send();
   handoff.hidden=active;
   const ask=button('AI-dan soruş',()=>{show('operator');actions.askAI?.();});
   ask.hidden=active;
   topics.replaceChildren(...(aiEnabled?[ask]:[]),handoff,...categories.flatMap(c=>c.questions.slice(0,1).map(q=>button(q.question,()=>{category=c;openQuestion(q);}))).slice(0,4));
  }
  if(menu.hidden)return;
  const main=()=>button('← Əsas menyu',()=>show('main'));
  if(view==='main'){
   if(greetGuest)menu.append(node('p',guestGreeting));
   menu.append(...categories.map(c=>button(c.name,()=>{category=c;show('category');})),
    button('Operatorla danış',()=>send(),'support-faq-operator'));
  }else if(view==='category'){
   menu.append(...category.questions.map(q=>button(q.question,()=>openQuestion(q))),main(),
    button('Sualım burada yoxdur, operatora yaz',()=>send(),'support-faq-other'));
  }else{
   menu.append(node('p',question.question,'support-faq-choice'),answerText(question.answer));
   if(view==='yes'){
    menu.append(node('p','Kömək edə bildiyimizə şadıq. Başqa sualınız olsa, menyudan seçə bilərsiniz.'),
     button('Bu bölmədə başqa sual',()=>show('category')),main());
   }else menu.append(node('p','Cavab kömək etdi?'),button('✅ Bəli',()=>show('yes')),button('❌ Xeyr, operatora yaz',()=>send(question)),main());
  }
 }
 return {
  showConversation(){show('operator');},
  async load(){try{categories=((await actions.load()).categories||[]).map(c=>({...c,name:welcomeCategories[/^category-(\d)$/.exec(c.id)?.[1]]||c.name}));}catch{}draw();},
  sync(next,waiting,guest,hasConversation,latestBot,allowAI){
   const changed=aiEnabled!==allowAI;aiEnabled=allowAI;
   if(latestBot!==lastBot){sent=false;lastBot=latestBot;}
   if(!changed&&next===active&&waiting===busy&&guest===greetGuest&&!(hasConversation&&view==='main'))return;
   if((next||hasConversation)&&view==='main')view='operator';
   if(!next&&active)sent=false;
   active=next;busy=waiting;greetGuest=guest;draw();
  },
  reset(){active=false;sent=false;greetGuest=false;show('main');}
 };
}
