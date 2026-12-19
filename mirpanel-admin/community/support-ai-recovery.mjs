export function canRecoverSupportAI({mode,status,activity},requested,now=Date.now()){
 if(status==='closed')return false;
 if(mode==='waiting')return requested;
 return mode==='agent'&&Number.isFinite(Date.parse(activity))&&now-Date.parse(activity)>=30*60000;
}
