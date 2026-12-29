import {countStream} from '../memory-stats.mjs';
// One LISTEN connection per runtime, not a database poll per viewer. Payloads
// contain no message text; each normal data request still checks permissions.
// Staff learn which open conversation a change belongs to from a 32-bit mark. The id itself never leaves:
// a stream is shared by operators who may not all see that conversation. A clash only costs one extra read.
// Typing travels in the event itself: the id and how long it lasts, never the text, and only to an operator
// who may open that conversation. It asks nobody to read the list again.
export function threadMark(id){let h=0x811c9dc5;for(const ch of String(id))h=Math.imul(h^ch.charCodeAt(0),0x01000193);return (h>>>0).toString(16).padStart(8,'0');}
export class SupportEvents {
 constructor(pool,{heartbeatMs=30000}={}){this.pool=pool;this.clients=new Set();this.heartbeatMs=heartbeatMs;}
 // Staff streams resolve to null only after the existing operator authorization check.
 get operatorOnline(){return [...this.clients].some(client=>client.ids===null&&!client.res.destroyed&&!client.res.writableEnded);}
 typing({thread,typing:{side,ms,assigned=null,by}}){
  const event='event: typing\ndata: '+JSON.stringify({id:thread,ms:Number(ms)||0,...(side==='staff'?{by}:{})})+'\n\n';
  for(const x of this.clients){
   if(x.ids===null){if(x.viewer&&(x.viewer.owner||!assigned||assigned===x.viewer.actor))x.res.write(event);}
   else if(side==='staff'&&x.ids.has(thread))x.res.write('event: change\ndata: {}\n\n');
  }
 }
 async listen(){
  if(this.releasing)await this.releasing;
  if(this.closed)throw Object.assign(Error('Dəstək axını hazır deyil.'),{status:503});
  if(this.listener)return;if(this.starting)return this.starting;
  this.starting=(async()=>{const c=await this.pool.connect();let listening=false;
   try{
    await c.query('LISTEN mirpanel_support_live');
    const notify=n=>{let d;try{d=JSON.parse(n.payload)}catch{return}if(d.typing)return this.typing(d);const staff='event: change\ndata: '+(d.thread?'{"t":"'+threadMark(d.thread)+'"}':'{}')+'\n\n';for(const x of this.clients){if(x.ids===null)x.res.write(staff);else if(x.ids.has(d.thread))x.res.write('event: change\ndata: {}\n\n');}};
    const lost=()=>{if(this.listener?.c!==c)return;this.listener=null;c.off('notification',notify);c.release(true);for(const x of this.clients)x.res.end();};
    c.on('notification',notify);c.once('error',lost);this.listener={c,notify,lost};listening=true;
   }finally{if(!listening)c.release(true);}
  })().finally(()=>this.starting=null);return this.starting;
 }
 async open(req,res,authorize){
  // A list of ids is a customer; an operator is {owner,actor}.
  const apply=(x,who)=>{x.ids=Array.isArray(who)?new Set(who):null;x.viewer=Array.isArray(who)?null:who;return x;};
  const who=await authorize();if(res.destroyed)return;
  try{
   await this.listen();if(res.destroyed||this.closed)return;
   if(this.clients.size>=250)throw Object.assign(Error('Bir qədər sonra yenidən qoşulun.'),{status:503});
   res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'private,no-cache,no-store','Connection':'keep-alive','X-Accel-Buffering':'no'});
   res.write('retry: 2000\nevent: ready\ndata: {}\n\n');
   const x=apply({res},who);this.clients.add(x);countStream(res);clearTimeout(this.idle);
   let checking=false;
   const timer=setInterval(async()=>{if(checking)return;checking=true;try{apply(x,await authorize());if(res.writableLength>65536)return res.end();res.write(': heartbeat\n\n');}catch{res.end();}finally{checking=false;}},this.heartbeatMs);
   timer.unref?.();res.once('close',()=>{clearInterval(timer);this.clients.delete(x);this.releaseWhenIdle();});
  }finally{this.releaseWhenIdle();}
 }
 releaseWhenIdle(){
  if(this.closed||this.clients.size||!this.listener)return;
  clearTimeout(this.idle);
  this.idle=setTimeout(()=>{if(!this.clients.size)void this.release();},1000);this.idle.unref?.();
 }
 async release(){
  if(this.releasing)return this.releasing;
  const entry=this.listener;if(!entry)return;
  this.listener=null;
  const {c,notify,lost}=entry;c.off('notification',notify);
  this.releasing=(async()=>{
   let error;try{await c.query('UNLISTEN mirpanel_support_live');}catch(e){error=e;}
   finally{c.off('error',lost);c.release(error);}
  })().finally(()=>this.releasing=null);
  return this.releasing;
 }
 async close(){this.closed=true;clearTimeout(this.idle);for(const x of this.clients)x.res.end();await this.starting?.catch(()=>{});await this.release();}
}
