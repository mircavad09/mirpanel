// DS-1 (7.2): every module the desk and the staff page import is really served; one missing file stops the whole page.
import assert from 'node:assert/strict';
import test from 'node:test';
import {openPanel} from './hm1-panel.mjs';

test('the staff page and the desk: every imported file answers 200',{timeout:110000},async()=>{
 const p=await openPanel();
 try{
  const seen=new Set(),walk=async path=>{
   if(seen.has(path))return;seen.add(path);
   const r=await fetch(p.h.base+path);assert.equal(r.status,200,path);
   for(const [,x] of (await r.text()).matchAll(/(?:^|[;\s])import(?:[\s{][^'"();]*from)?\s*\(?['"]([^'"]+\.js[^'"]*)['"]/gm))await walk(new URL(x,p.h.base+path).pathname);
  };
  await walk('/community-assets/support-workspace.js');
  for(const name of ['team-i18n','private-support-staff','support-profile-panel','support-assigned-problem','order-notice-title'])assert.ok(seen.has('/community-assets/'+name+'.js'),name+' is checked');
 }finally{await p.close();}
});
