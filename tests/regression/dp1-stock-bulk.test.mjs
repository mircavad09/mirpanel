import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {bulkDeleteReadyAccounts} from '../../mirpanel-admin/community/ready-stock-management.mjs';
test('one changed revision leaves other selected accounts actionable and replay is harmless', async()=>{
 const items=Array.from({length:4},()=>({id:randomUUID(),revision:0}));
 const changed=items[1].id,removed=new Set();
 const remove=async({id})=>{
  if(id===changed)throw Object.assign(Error(),{status:409});
  const replayed=removed.has(id);removed.add(id);return {deleted:true,replayed};
 };
 const first=await bulkDeleteReadyAccounts(items,remove);
 assert.equal(first.deletedCount,3);
 assert.equal(first.changedCount,3);
 assert.deepEqual(first.results.find(v=>!v.ok),{id:changed,ok:false,code:'changed'});
 assert.equal((await bulkDeleteReadyAccounts(items,remove)).changedCount,0);
 await assert.rejects(bulkDeleteReadyAccounts(Array(101).fill(items[0]),remove),{status:400});
 await assert.rejects(bulkDeleteReadyAccounts([items[0],items[0]],remove),{status:400});
});
