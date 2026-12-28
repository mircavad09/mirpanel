// HM-1 helpers: the real server, the real panel and one synthetic conversation in a real browser.
import {createServer} from 'node:net';
import {writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {startTeamShell} from '../../scripts/team-shell-harness.mjs';
import {supportCustomer} from '../../mirpanel-admin/community/private-support.mjs';

export const STAFF={username:'qa.staff',password:'Synthetic-staff-1'},SELLER={username:'qa.seller.a',password:'Synthetic-seller-1'};
export async function openPanel(){
 process.env.MIRPANEL_RUNTIME_ROLE='web';
 const probe=createServer();await new Promise((ok,no)=>probe.once('error',no).listen(0,'127.0.0.1',ok));
 const {port}=probe.address();await new Promise(ok=>probe.close(ok));
 const clockFile=join(tmpdir(),'hm1-clock-'+randomUUID());writeFileSync(clockFile,'0');
 let thread;
 const h=await startTeamShell({port,clockFile,prepare:async pool=>{
  thread=(await supportCustomer(pool,{userId:'a'},'start')).thread.id;
  await supportCustomer(pool,{userId:'a'},'send',{threadId:thread,clientId:randomUUID(),body:'Salam, sınaq mesajı'});
 }});
 const {chromium}=await import(process.env.MIRPANEL_PLAYWRIGHT?pathToFileURL(process.env.MIRPANEL_PLAYWRIGHT.replace(/^file:\/\/\//,'')).href:'playwright');
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 const errors=[];
 async function context(options={}){
  const c=await browser.newContext({viewport:{width:1280,height:850},reducedMotion:'reduce',...options});
  await c.route('**/*',route=>new URL(route.request().url()).origin===h.base?route.continue():route.abort());
  // The page's clock follows the server's test clock.
  await c.addInitScript(()=>{const real=Date.now;Date.now=()=>real()+(Number(localStorage.getItem('test.clock'))||0);});
  c.on('page',page=>{page.setDefaultTimeout(12000);page.on('pageerror',e=>errors.push(e.message));});
  return c;
 }
 const panel={h,threadId:thread,browser,errors,context,
  async login(c,who){const r=await c.request.post(h.base+'/api/login',{headers:{origin:h.base},data:who||h.ownerLogin});if(r.status()!==200)throw Error('LOGIN '+r.status());},
  async clock(ms,...pages){writeFileSync(clockFile,String(ms));await new Promise(r=>setTimeout(r,80));for(const page of pages)await page.evaluate(v=>localStorage.setItem('test.clock',v),String(ms));},
  async chat(page,path){
   await page.goto(h.base+path+'#canli-destek',{waitUntil:'domcontentloaded'});await panel.open(page);
  },
  async open(page){
   const row=page.locator('.ps-thread[data-thread-id="'+thread+'"]'),box=page.locator('.ps-detail .ps-compose textarea').first();
   await row.waitFor({state:'attached'});
   if(!await box.isVisible())await row.evaluate(x=>x.click());
   await box.waitFor();return box;
  },
  // The lightning button opens the list; it stays open when the chat redraws itself.
  async list(page){await page.locator('.ps-detail .sc-templates-button').first().click();await page.locator('.sc-template-sheet:not([hidden]) .sc-template-add').waitFor();},
  // "/" does the same. A chat that was just opened may still redraw once, so the key is pressed again then.
  async slash(page){
   const box=page.locator('.ps-detail .ps-compose textarea').first(),add=page.locator('.sc-template-sheet:not([hidden]) .sc-template-add');
   for(let n=0;n<4;n++){await box.fill('');await box.pressSequentially('/');await page.waitForTimeout(700);if(await add.isVisible())return;}
   throw Error('SLASH_LIST_CLOSED');
  },
  row:(page,text)=>page.locator('.sc-template-row',{has:page.locator('.sc-template',{hasText:text})}),
  async rows(key){return (await h.pool.query('select text from mirpanel_community.account_quick_replies where account_key=$1 order by created_at,id',[key])).rows.map(x=>x.text);},
  async id(login){return (await h.pool.query('select id from mirpanel_community.team_accounts where login=$1',[login])).rows[0].id;},
  async close(){await browser.close();await h.close();rmSync(clockFile,{force:true});}
 };
 return panel;
}
