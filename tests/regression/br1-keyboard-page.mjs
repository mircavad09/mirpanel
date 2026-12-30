// BR-1 (B) helpers: a phone whose keyboard covers the page like on an iPhone. Only the visual viewport gets smaller;
// the 34 px at the bottom of the screen stays, as Safari keeps it. Synthetic conversation only.
import {randomUUID} from 'node:crypto';
import {supportCustomer,supportStaff} from '../../mirpanel-admin/community/private-support.mjs';

export const picture='iVBORw0KGgoAAAANSUhEUgAAANwAAACCCAIAAACivDFRAAAB00lEQVR42u3dsQkAIRBFwa3E2HKMrcQiLNrUfBFkGbgChv0vlYs2dvLrayY/Bob7C4dgEKUxGETJIEpjMIiSQZTGYBAlgyiNwSBKYzCIkkGUxmAQJYMojcEgSgZRGoNBlAyidAgGURqDQZQMojQGgygZikXplAy/GUTJIEpjMIiSQZTGYBAlgyiNwSBKBlEag0GUxmAQJYMojcEgSgZRGoNBlAyiNAaDKBlE6RAMojQGgygZRGkMBlEyVIvSKRm8+zYGgygZRGkMBlEyiNIYDKJkEKUxGERpDAZRMojSGAyiZBClMRhEySBKYzCIkkGUDsEgSmMwiJJBlMZgECWDKI3B4N+MDN59G4NBlAwMomQQpTEYRMkgSmMwiJJBlMZgECWDKB2CQZTGYBAlgyiNwSBKBlEag0GUDKI0BoMoGRhEySBKYzCIksG/GZ2SwbtvBlEag0GUDKJ0CAZRGoNBlAyiNAaDKBlEaQwGUTKI0hgMomRgECWDKI3BIEoGURqDQZQMojQGgygZRGkMBlEag8G/GRm8+zYGgygZRGkMBlEyiNIYDKJkYBAlgyiNwSBKBlEag0GUDKI0BoMoGURpDAZRGoNBlAyiNAaDKBlEaQyGJ4YDtHMgFHhDXfkAAAAASUVORK5CYII=';
export async function phoneKeyboard(page){
 await page.addInitScript(()=>{
  const view=new EventTarget();let covered=0;
  Object.defineProperties(view,{height:{get:()=>innerHeight-covered},width:{get:()=>innerWidth},offsetTop:{get:()=>0},offsetLeft:{get:()=>0},pageTop:{get:()=>scrollY},scale:{get:()=>1}});
  Object.defineProperty(window,'visualViewport',{configurable:true,value:view});
  window.keyboard=value=>{covered=value;view.dispatchEvent(new Event('resize'));};
 });
 const cdp=await page.context().newCDPSession(page);
 await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{bottom:34,bottomMax:34}});
 return cdp;
}
export const settle=page=>page.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(ok,60)))));
// A conversation with every kind of message: one word, long, a picture, a picture with words and an answer to a message.
export async function conversation(pool,user,person){
 const staff=body=>supportStaff(pool,'owner','send',{threadId:thread,clientId:randomUUID(),...body}),customer=body=>supportCustomer(pool,{userId:user},'send',{threadId:thread,clientId:randomUUID(),...body});
 const thread=(await supportCustomer(pool,{userId:user},'start')).thread.id;
 await pool.query("update mirpanel_community.support_threads set assigned_to='owner',status='in_progress',mode='agent' where id=$1",[thread]);
 for(let i=1;i<=6;i++){await customer({body:'Köhnə sual '+i});await staff({body:'Köhnə cavab '+i});}
 const file=async()=>(await supportCustomer(pool,{userId:user},'upload',{threadId:thread,clientId:randomUUID(),name:'ekran.png',mime:'image/png',base64:picture})).id;
 await customer({body:'Ok'});await staff({body:'Hə'});
 await customer({body:'Salam, Spotify hesabım açılmır, şifrəni bir neçə dəfə yazdım, yenə eyni xəta çıxır. Zəhmət olmasa baxın.'});
 await customer({body:'',attachmentId:await file()});await customer({body:'Ekran belədir',attachmentId:await file()});
 const last=(await pool.query("select id from mirpanel_community.support_messages where thread_id=$1 and body='Ok'",[thread])).rows[0].id;
 await staff({body:'Salam, indi baxıram',replyTo:last});await customer({body:'Bu gün musiqi lazımdır mənə'});await customer({body:'Kömək edin, zəhmət olmasa'});
 return thread;
}
// Every message whose time is shown: the time stands inside the message, on its own line at the bottom right, over no words.
export const badTimes=(page,rows)=>page.locator(rows).evaluateAll(all=>{
 const bad=[],seen=[];
 for(const row of all){
  const bubble=row.querySelector('.sc-bubble'),time=row.querySelector('.sc-meta');if(!bubble||!time?.getClientRects().length)continue;
  const b=bubble.getBoundingClientRect(),t=time.lastElementChild.getBoundingClientRect(),line=time.getBoundingClientRect(),label=row.innerText.replace(/\s+/g,' ').slice(0,60);seen.push(label);
  const words=document.createRange();let below=b.top;
  for(const node of bubble.querySelectorAll('p,.sc-message-quote')){words.selectNodeContents(node);for(const r of words.getClientRects())below=Math.max(below,r.bottom);}
  const right=Math.max(...[...time.children].map(n=>n.getBoundingClientRect().right));
  if(!bubble.contains(time))bad.push('outside: '+label);
  else if(b.right-right>20||b.right<right||b.bottom-line.bottom>14||b.bottom<line.bottom-.5)bad.push('not at the bottom right: '+label+JSON.stringify([b.right-right,b.bottom-line.bottom]));
  else if(!time.classList.contains('sc-meta-overlay')&&t.top<below-3)bad.push('over the words: '+label+JSON.stringify([t.top,below]));
  if(time.classList.contains('sc-meta-overlay')&&bubble.querySelector('.sc-caption'))bad.push('on the picture, not under its words: '+label);
 }
 return {bad,seen:seen.length};
});
