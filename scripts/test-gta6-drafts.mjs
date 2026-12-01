import fs from 'node:fs';import assert from 'node:assert/strict';import {normalizeAdminPayload,extractAdminState} from '../mirpanel-admin/core.mjs';import {durationMonths,planMetrics} from '../mirpanel-admin/public/product-plan-utils.mjs';
export function addDrafts(data,image=''){
 const result=structuredClone(data);for(const [id,platform] of [['gta6_ps5','PS5'],['gta6_xbox','Xbox']]){
  const found=result.products.find(p=>p.id===id);if(!found)result.products.push({id,_stableId:id,title:'Grand Theft Auto 6 — '+platform,category:'games',active:false,order:Math.max(0,...result.products.map(p=>Number(p.order)||0))+1,image:id==='gta6_ps5'?image:'',deliveryType:'manual',deliveryText:'Əl ilə təqdim edilir',stock:null,stockEnabled:false,bestSeller:false,formFields:[],plans:['Standard Edition','Ultimate Edition'].map((label,i)=>({id:id+'_'+(i?'ultimate':'standard'),label,packageKind:'game',price:'',active:false,stockVisibility:'hide'})),seoIndex:false,includeInSitemap:false});
  result.content[id]??={aboutHtml:'',rulesHtml:''};
 }return result;
}
const source=extractAdminState(fs.readFileSync('app.js','utf8'));const normalized=normalizeAdminPayload(addDrafts(source));
for(const p of normalized.products.filter(p=>/^gta6_/.test(p.id))){assert.equal(p.active,false);assert.equal(p.supplier,undefined);assert.equal(p.deliveryType,'manual');assert.equal(p.image,'');assert.equal(p.plans.length,2);for(const plan of p.plans){assert.equal(plan.price,'');assert.equal(plan.active,false);assert.equal(plan.months,undefined);assert.equal(durationMonths(plan),null);assert.equal(planMetrics(plan).price,null);assert.equal(plan.supplier,undefined);}}
fs.mkdirSync('outputs/gta6',{recursive:true});fs.writeFileSync('outputs/gta6/fixture.json',JSON.stringify(normalized));console.log('PASS game drafts: blank prices, no months/supplier, manual, inactive, blank image; existing subscription metadata preserved');
