import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import pg from '../../mirpanel-admin/node_modules/pg/lib/index.js';
import {createTeamChat} from '../../mirpanel-admin/team/team-chat.mjs';
import {createTeamChatProblems} from '../../mirpanel-admin/team/team-chat-problems.mjs';
import {createTeamStore} from '../../mirpanel-admin/team/team-store.mjs';
import {recordTeamActivity,readTeamActivity} from '../../mirpanel-admin/team/team-activity.mjs';

test('team roles, automatic problem cards, draft-only replies and activity on loopback PostgreSQL',async()=>{
 const port=Number(process.env.MIRPANEL_SHOP_TEST_PORT);
 assert(port>1024&&port<65536);
 const config={host:'127.0.0.1',port,user:process.env.MIRPANEL_SHOP_TEST_USER||'shop_test',connectionTimeoutMillis:3000,statement_timeout:5000};
 const database='team_c_'+randomUUID().replaceAll('-','');
 const control=new pg.Client({...config,database:'postgres'});
 await control.connect();await control.query('create database '+database);
 const pool=new pg.Pool({...config,database});
 try{
  await pool.query('create schema mirpanel_community');
  const owner={role:'owner',login:'owner'},store=createTeamStore(async()=>pool);
  const member=async(login,role,products)=>({...await store.create(owner,{login,role,products,password:'Synthetic-Pass-123'}),login,role});
  const [one,two,staff]=await Promise.all([member('seller.one','seller',['alpha']),member('seller.two','seller',['beta']),member('support.one','staff',[])]);
  const chat=createTeamChat(async()=>pool,{translate:async text=>text});
  assert.ok((await store.list()).every(account=>account.createdAt));
  const image='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
  const picture=await chat.send(staff,{room:'dm:'+one.id,image});
  assert.equal((await chat.messages(one,'dm:'+staff.id)).messages.at(-1).hasImage,true);
  assert.equal((await chat.image(one,'dm:'+staff.id,picture.id)).toString('base64'),image);
  await assert.rejects(chat.image(two,'dm:'+one.id,picture.id),{status:403});
  await assert.rejects(chat.send(staff,{image:Buffer.from('not an image').toString('base64')}),{status:415});
  await pool.query(`create table mirpanel_community.team_presence(member_key text primary key,seen_at timestamptz not null);
   insert into mirpanel_community.team_presence values('owner',clock_timestamp());`);
  const general=await chat.messages(one);
  assert.equal(general.peers[0].online,true);assert.equal(general.peers[0].avatar,null);
  assert.deepEqual(general.peers.map(p=>p.role),['owner','staff']);assert.equal(general.lang,'en');
  await assert.rejects(chat.send(one,{room:'dm:'+two.id,text:'private'}),{status:403});
  await assert.rejects(chat.messages(one,'dm:'+two.id),{status:403});
  await chat.send(one,{text:'General fixture'});
  assert.equal((await chat.messages(two)).messages.at(-1).text,'General fixture');
  await chat.send(staff,{room:'dm:'+one.id,text:'Private fixture'});
  assert.equal((await chat.messages(one,'dm:'+staff.id)).messages.at(-1).text,'Private fixture');
  await pool.query(`create table mirpanel_community."user"(id text primary key,name text);
   create table mirpanel_community.support_files(id uuid primary key,thread_id uuid,uploader text,mime text,bytes bytea);
   create table mirpanel_community.support_messages(id uuid primary key,thread_id uuid,problem_payload jsonb);
   create table mirpanel_community.support_problem_reports(message_id uuid primary key,thread_id uuid,order_id uuid,order_code text,product_line_id text,
    delivery_id uuid,created_at timestamptz default clock_timestamp(),resolved_at timestamptz,description text,product text,user_id text,files jsonb)`);
  const id=randomUUID(),thread=randomUUID(),order=randomUUID(),files=[randomUUID(),randomUUID()];
  await pool.query('insert into mirpanel_community.support_messages values($1,$2,$3)',[id,thread,{productId:'alpha',expiresOn:'2027-01-20'}]);
  for(const file of files)await pool.query("insert into mirpanel_community.support_files values($1,$2,'customer','image/png',$3)",[file,thread,Buffer.from(image,'base64')]);
  await pool.query(`insert into mirpanel_community.support_problem_reports(message_id,thread_id,order_id,order_code,product_line_id,description,product,files)
   values($1,$2,$3,'123',$4,'Problem fixture','Alpha',$5)`,[id,thread,order,order+':0:0',JSON.stringify(files)]);
  const staffAuthor={name:'Səmayə',avatar:'/api/team/avatar/'+staff.id+'?v=1'};
  const problems=createTeamChatProblems(async()=>pool,{translate:async(text,lang)=>lang+': '+text,
   author:async(db,key)=>key===staff.id?staffAuthor:null});
  const [automatic]=await problems.list(one,'problems',[]);
  assert.equal(automatic.description,'en: Problem fixture');
  assert.deepEqual([automatic.automatic,automatic.sender,automatic.mentions,automatic.expiresOn,automatic.files],
   [true,null,[one.login],'2027-01-20',files]);
  await problems.share(staff,{id,peer:one.id});
  const [shared]=await problems.list(one,'dm:'+staff.id,[]);
  assert.equal(shared.automatic,false);
  assert.deepEqual(shared.sender,staffAuthor);
  for(const file of files)assert.equal((await problems.file(one,id,'problems',file)).bytes.toString('base64'),image);
  await assert.rejects(problems.file(two,id,'problems',files[0]),{status:403});
  assert.deepEqual(await problems.list(two,'problems',[]),[]);
  await assert.rejects(problems.account(two,id,'problems',true),{status:403});
  await problems.action(one,{id,room:'problems',action:'reply',body:'Please retry.'});
  const [card]=await problems.list(staff,'problems',[]);
  const draftRequest={id,room:'problems',action:'draft',replyId:card.replies[0].id};
  await assert.rejects(problems.action(one,draftRequest),{status:403});
  assert.deepEqual(await problems.action(staff,draftRequest),{threadId:thread,text:'az: Please retry.'});
  assert.equal((await pool.query('select count(*)::int n from mirpanel_community.support_messages')).rows[0].n,1);
  await store.update(owner,one.id,{products:['beta']});
  assert.deepEqual(await problems.list(one,'problems',[]),[]);
  assert.deepEqual((await chat.messages(owner)).peers.find(p=>p.id===one.id).products,['beta']);
  const now=Date.parse('2026-12-20T10:00:00Z');
  await recordTeamActivity(pool,one.id,now,0,'overview');
  await recordTeamActivity(pool,one.id,now+60000,0,'overview');
  assert.equal((await readTeamActivity(pool,now+60000)).members[one.id].activeSeconds,0);
  await recordTeamActivity(pool,one.id,now+120000,60,'paymentOrders');
  const activity=(await readTeamActivity(pool,now+120000)).members[one.id];
  assert.equal(activity.activeSeconds,60);assert.equal(activity.presence,'online');assert.equal(activity.page,'paymentOrders');
 }finally{await pool.end();await control.query('drop database '+database);await control.end();}
});
