import {randomUUID} from 'node:crypto';
import {outsideSupportHours} from './support-faq.mjs';
import {supportAwayTitle,supportAwayText} from './public/support-staff-display.js';

export const AFTER_HOURS='support-human-after-hours';
export const SUPPORT_AFTER_HOURS=supportAwayTitle+'\n'+supportAwayText;

export async function publishAfterHoursNotice(c,threadId,{userId=null,guestHash=null},at=new Date()){
 if((!userId&&!guestHash)||!outsideSupportHours({start:'10:00',end:'00:00'},at))return;
 await c.query('savepoint support_after_hours');
 try{
  const identity=userId?'user:'+userId:'guest:'+guestHash;
  await c.query('select pg_advisory_xact_lock(hashtextextended($1,927002))',[identity]);
  const result=await c.query(`insert into mirpanel_community.support_messages
   (id,thread_id,client_id,sender,body,request_hash,created_at)
   select $1,$2,$1,'bot',$3,$4,$5
   where not exists(
    select 1 from mirpanel_community.support_messages m
    join mirpanel_community.support_threads t on t.id=m.thread_id
    where (t.user_id=$6 or ($6 is null and t.user_id is null and t.guest_hash=$7))
      and m.sender='bot' and m.request_hash=$4
      and (m.created_at at time zone 'Asia/Baku')::date=($5::timestamptz at time zone 'Asia/Baku')::date
   )`,[randomUUID(),threadId,SUPPORT_AFTER_HOURS,AFTER_HOURS,at,userId,guestHash]);
  if(result.rowCount)await c.query("select pg_notify('mirpanel_support_live',$1)",[JSON.stringify({thread:threadId})]);
 }catch{
  await c.query('rollback to savepoint support_after_hours');
 }
 await c.query('release savepoint support_after_hours');
}

