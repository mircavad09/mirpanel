import v8 from 'node:v8';
import {childStats} from './child-queue.mjs';
// One line a minute, numbers only (megabytes and counts), so a slow climb can be read from the log.
let streams=0;
export function countStream(response){streams++;response.once('close',()=>{streams--;});}
export const openStreams=()=>streams;
const mb=bytes=>Math.round(bytes/104857.6)/10;
export function memoryLine(){
 const {rss,heapUsed,heapTotal,external,arrayBuffers}=process.memoryUsage(),{alive,waiting}=childStats();
 return JSON.stringify({rss:mb(rss),heapUsed:mb(heapUsed),heapTotal:mb(heapTotal),external:mb(external),arrayBuffers:mb(arrayBuffers),heapLimit:Math.round(v8.getHeapStatistics().heap_size_limit/1048576),streams,children:alive,childrenWaiting:waiting});
}
