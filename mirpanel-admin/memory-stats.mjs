import v8 from 'node:v8';
import {childStats} from './child-queue.mjs';
import {passwordChecks} from './password-work.mjs';
// One line a minute, numbers only (megabytes and counts), so a slow climb can be read from the log.
let streams=0;
export function countStream(response){streams++;response.once('close',()=>{streams--;});}
export const openStreams=()=>streams;
// Given in the start command (package.json): without it Linux keeps every thread's freed memory. 0 = not given.
const arenaLimit=Number(process.env.MALLOC_ARENA_MAX)||0;
const mb=bytes=>Math.round(bytes/104857.6)/10;
export function memoryLine(){
 const {rss,heapUsed,heapTotal,external,arrayBuffers}=process.memoryUsage(),{alive,waiting}=childStats();
 return JSON.stringify({rss:mb(rss),heapUsed:mb(heapUsed),heapTotal:mb(heapTotal),external:mb(external),arrayBuffers:mb(arrayBuffers),heapLimit:Math.round(v8.getHeapStatistics().heap_size_limit/1048576),streams,children:alive,childrenWaiting:waiting,passwordChecks:passwordChecks(),arenaLimit});
}
// Render stops the server at 512 MB. Close to that the log says so, at most once an hour.
const HIGH_MB=430,HOUR=3600000;
let warned=-Infinity;
export function memoryHighLine(rss=process.memoryUsage().rss,at=Date.now()){
 if(mb(rss)<=HIGH_MB||at-warned<HOUR)return null;
 warned=at;return JSON.stringify({rss:mb(rss),high:HIGH_MB,limit:512});
}
