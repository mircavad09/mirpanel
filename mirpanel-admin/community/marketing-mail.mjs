import crypto from 'node:crypto';
const table='mirpanel_community.verification';
export const promoSubject='MirPanel-də yeni məhsullar var! 🎉';
export const promoBody=`Salam! 👋

MirPanel-də yeni məhsullar və hazır stoklar sizi gözləyir:

🎬 Prime Video, HBO Max, Netflix Şəxsi
💻 Zoom Pro, CapCut Pro, ChatGPT Plus şəxsi hesab, Surfshark VPN, Canva Pro
🎮 PUBG Mobile UC kodu, Free Fire, PlayStation TL kodu, Xbox hədiyyə kodu və GTA 6
⭐ Telegram Premium

Anında təhvil üçün uyğun məhsulları və hazır stokları yoxlayın! Paket, qiymət və təhvil şərtləri məhsul səhifəsində göstərilir.

👉 Məhsullara baxın: https://mirpanel.com

MirPanel komandası 💛`;
export const campaignId='promo-'+crypto.createHash('sha256').update(promoSubject+'\n'+promoBody).digest('hex');
const esc=s=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const mailAddress=s=>typeof s==='string'&&s.length<=254&&/^[^\s<>\r\n@]+@[^\s<>\r\n@]+\.[^\s<>\r\n@]+$/.test(s);
export async function readMarketing(pool,id){return JSON.parse((await pool.query(`select value from ${table} where id=$1`,[id])).rows[0]?.value||'null');}
export async function writeMarketing(pool,id,value){await pool.query(`insert into ${table}(id,identifier,value,"expiresAt") values($1,$2,$3,'9999-12-31') on conflict(id) do update set value=excluded.value,"updatedAt"=now()`,[id,id.split(':')[0],JSON.stringify(value)]);}
export function recipientHash(security,email){return security.hashToken('marketing:'+email.trim().toLowerCase());}
export function promoMessage(url){return {subject:promoSubject,textBody:promoBody+'\n\nMarketinq məktublarından çıx: '+url,htmlBody:`<!doctype html><html lang="az"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="margin:0;background:#f4f4f4;font:16px/1.6 Arial,sans-serif;color:#202020"><div style="max-width:580px;margin:auto;padding:28px 20px;background:#fff"><h1 style="font-size:24px;color:#191919">MirPanel 💛</h1>${promoBody.split('\n\n').map(p=>'<p>'+esc(p).replaceAll('\n','<br>')+'</p>').join('')}<p><a href="https://mirpanel.com" style="display:inline-block;background:#ffdc00;color:#111;padding:13px 22px;border-radius:12px;font-weight:bold;text-decoration:none">Məhsullara baxın</a></p><hr style="border:0;border-top:1px solid #ddd"><a href="${esc(url)}" style="font-size:13px;color:#666">Marketinq məktublarından çıx</a></div></body></html>`};}

export async function marketingNotice(pool,event){
 const rows=(await pool.query(`select id,value from ${table} where identifier='marketing-recipient' and value::jsonb->>'providerId'=$1`,[event.providerId])).rows;
 for(const row of rows){const data=JSON.parse(row.value);data.providerEvent=event.reason;data.providerEventAt=new Date().toISOString();await writeMarketing(pool,row.id,data);
  if(['RESEND_BOUNCED','RESEND_SUPPRESSED','RESEND_FAILED','RESEND_COMPLAINED'].includes(event.reason))await writeMarketing(pool,'marketing-suppression:'+data.recipientHash,{at:data.providerEventAt,reason:event.reason});
 }
 return rows.length>0;
}

// Tokens contain no address; only a high-entropy capability is exposed in the URL.
export async function handleMarketingUnsubscribe(pool,req,res,u){
 const token=u.searchParams.get('t');
 res.setHeader('Cache-Control','private, no-store');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Robots-Tag','noindex, nofollow');
 res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'");
 if(!['GET','POST'].includes(req.method)){res.writeHead(405);res.end();return;}
 const record=/^[A-Za-z0-9_-]{43}$/.test(token||'')?await readMarketing(pool,'marketing-token:'+crypto.createHash('sha256').update(token).digest('hex')):null;
 if(!record?.recipientHash){res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8'});res.end('Keçid etibarlı deyil.');return;}
 if(req.method==='POST'){
  const c=await pool.connect();try{
   await c.query('begin');await c.query('select pg_advisory_xact_lock(hashtext($1))',['marketing:'+record.recipientHash]);
   const at=new Date().toISOString();
   if(!await readMarketing(c,'marketing-suppression:'+record.recipientHash)){
    await writeMarketing(c,'marketing-suppression:'+record.recipientHash,{at,reason:'recipient_unsubscribed'});
    await writeMarketing(c,'marketing-audit:'+crypto.randomUUID(),{recipientHash:record.recipientHash,enabled:false,at,source:'email_unsubscribe'});
   }
   await c.query('commit');
  }catch(e){await c.query('rollback');throw e;}finally{c.release();}
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end('<!doctype html><html lang="az"><meta charset="utf-8"><title>MirPanel</title><p>Marketinq məktublarından çıxmısınız.</p></html>');return;
 }
 res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});
 res.end('<!doctype html><html lang="az"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>MirPanel · Abunəlikdən çıx</title><main style="font:18px/1.6 Arial;max-width:480px;margin:12vh auto;padding:24px"><h1>MirPanel</h1><p>Marketinq məktublarını dayandırmaq istəyirsiniz?</p><form method="post"><button style="padding:14px;background:#ffdc00;border:0;border-radius:12px;font:inherit">Abunəlikdən çıx</button></form><p>Giriş kodları və sifariş bildirişləri bundan təsirlənmir.</p></main></html>');
}
