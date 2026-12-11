import fs from 'node:fs';
import {ensureSchema} from './schema-setup.mjs';

// Applied automatically at startup through the versioned ensureSchema runner:
// it runs once per SQL version, under its own setup lock (never a payment
// lock), with lock_timeout 1500ms. The file's own 5s lock_timeout is dropped
// so the short limit applies. Readers fall back safely until it succeeds.
export function netflixLegacySql(){
 return fs.readFileSync(new URL('./netflix-room-legacy.sql',import.meta.url),'utf8')
  .replace(/^\s*begin\s*;\s*set local lock_timeout\s*=\s*'[^']*'\s*;/i,'begin;');
}
export function ensureNetflixLegacyOrders(pool){
 return ensureSchema(pool,'netflix-room-legacy-orders',netflixLegacySql(),{cooldownMs:0});
}
// Startup never waits on or fails because of this migration.
export function startNetflixLegacyMigration(pool,{retryMs=60000,attempts=10,log=console}={}){
 let left=attempts,timer=null,stopped=false;
 const run=()=>ensureNetflixLegacyOrders(pool).then(()=>{log.info?.('NETFLIX_LEGACY_MIGRATION','ok');},error=>{
  log.error('NETFLIX_LEGACY_MIGRATION',error?.code||'',error?.message||String(error));
  if(!stopped&&--left>0){timer=setTimeout(run,retryMs);timer.unref?.();}
 });
 const done=run();
 return {done,stop(){stopped=true;clearTimeout(timer);}};
}
