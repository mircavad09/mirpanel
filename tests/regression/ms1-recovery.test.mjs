// MS-1 (extra check): a stylesheet that failed once during a deploy must not break the section for good.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {readFileSync} from 'node:fs';
import {chromium} from 'playwright';
const root=process.env.MS1_ROOT?new URL('file:///'+process.env.MS1_ROOT.replaceAll('\\','/')+'/'):new URL('../../',import.meta.url),read=f=>readFileSync(new URL(f,root),'utf8');

test('a section opens again after its stylesheet recovered from a deploy error',{timeout:60000},async()=>{
 let fails=1,hits=0;
 const page=path=>`<!doctype html><html><head><meta charset="utf-8"><title>Sınaq</title><script src="/request-recovery.js"></script><link rel="stylesheet" href="/section.css?v=1"></head><body><header class="site-header"></header><main class="page">${path}</main><script src="/page-navigation.js"></script></body></html>`;
 const server=http.createServer((req,res)=>{const path=new URL(req.url,'http://x').pathname;
  if(path==='/section.css'){hits++;if(fails-->0){res.writeHead(503);return res.end();}res.writeHead(200,{'Content-Type':'text/css','Cache-Control':'no-store'});return res.end('main{outline:3px solid rgb(1, 2, 3)}');}
  if(path==='/request-recovery.js'||path==='/page-navigation.js'){res.writeHead(200,{'Content-Type':'text/javascript'});return res.end(read(path.slice(1)).replace('[1000,3000,7000]','[300,60,90]').replaceAll('15000','700'));}
  if(path==='/page-navigation.css'){res.writeHead(200,{'Content-Type':'text/css'});return res.end('');}
  if(['/elaqe','/haqqimizda'].includes(path)){res.writeHead(200,{'Content-Type':'text/html'});return res.end(page(path));}
  res.writeHead(404);res.end();});
 await new Promise(done=>server.listen(0,'127.0.0.1',done));
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 try{
  const p=await browser.newPage({viewport:{width:390,height:844}});await p.goto('http://127.0.0.1:'+server.address().port+'/elaqe');
  const styled=()=>p.waitForFunction(()=>document.querySelector('main')&&getComputedStyle(document.querySelector('main')).outlineColor==='rgb(1, 2, 3)',null,{timeout:6000});
  await styled();assert(hits>=2,'the first answer was the deploy error');
  for(const path of ['/haqqimizda','/elaqe']){
   await p.evaluate(to=>window.MirpanelNavigation.go(to),path);
   assert.equal(await p.getByText('Yükləmə alınmadı').count(),0,path+' '+await p.locator('main').textContent());assert.equal(await p.locator('main').textContent(),path);await styled();
  }
  assert.equal(await p.locator('link[href*="section.css"],style:not([data-shell-persistent])').count(),1,'one copy of the stylesheet stays');
  // A strip about a file of the page that was left goes away with that page.
  await p.evaluate(()=>{const link=document.createElement('link');link.rel='stylesheet';link.href='/gone.css';document.head.append(link);});
  await p.getByRole('alert').getByRole('button',{name:'Yenidən cəhd et'}).waitFor();
  await p.evaluate(()=>window.MirpanelNavigation.go('/haqqimizda'));assert.equal(await p.getByRole('alert').count(),0,'the strip of the left page');
 }finally{await browser.close();server.close();}
});

test('a page left open over a deploy takes the new chat on its next move, never while something is unsent',{timeout:60000},async()=>{
 const page=path=>`<!doctype html><html><head><meta charset="utf-8"><title>Sınaq</title></head><body><header class="site-header"></header><main class="page">${path}</main><script src="/request-recovery.js"></script><script src="/page-navigation.js"></script></body></html>`;
 const server=http.createServer((req,res)=>{const path=new URL(req.url,'http://x').pathname;
  if(path==='/request-recovery.js'||path==='/page-navigation.js'){res.writeHead(200,{'Content-Type':'text/javascript'});return res.end(read(path.slice(1)));}
  if(path==='/page-navigation.css'){res.writeHead(200,{'Content-Type':'text/css'});return res.end('');}
  if(['/elaqe','/haqqimizda'].includes(path)){res.writeHead(200,{'Content-Type':'text/html'});return res.end(page(path));}res.writeHead(404);res.end();});
 await new Promise(done=>server.listen(0,'127.0.0.1',done));
 const browser=await chromium.launch(process.platform==='win32'?{channel:'chrome'}:{});
 try{
  const p=await browser.newPage();await p.goto('http://127.0.0.1:'+server.address().port+'/elaqe');
  await p.evaluate(()=>{window.oldPage=true;window.MirpanelChatStale=()=>false;return window.MirpanelNavigation.go('/haqqimizda');});
  assert.equal(await p.evaluate(()=>window.oldPage),true,'an unsent message keeps the page');
  await Promise.all([p.waitForEvent('domcontentloaded'),p.evaluate(()=>{window.MirpanelChatStale=()=>true;void window.MirpanelNavigation.go('/elaqe');})]);
  assert.equal(await p.evaluate(()=>window.oldPage),undefined,'the old chat code is gone');assert.equal(new URL(p.url()).pathname,'/elaqe');
  // The strip decides: hidden, or with a chosen file or unsent message, the page is not stale.
  const chat=read('mirpanel-admin/community/public/private-support-customer.js');assert.match(chat,/MirpanelChatStale=\(\)=>/);
 }finally{await browser.close();server.close();}
});
