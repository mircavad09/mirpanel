import {createSign} from 'node:crypto';
import {normalizeRoomRenewalStatus,renewedRoomStatus,soldRoomStatus,roomDateCell,roomSheetCells,roomSheetStyleKey,roomSheetStyleVersion,roomSheetStyleRequests,roomDateStyleKey,roomDateLocale,roomCalendarRequests,roomStatusStyles,roomStripeFormula} from './netflix-room-sheet-style.mjs';

export const sheetTitle='Netflix Şəxsi — Otaq stoku';
export const sheetHeaders=['Müştəri ID-si','Otaq adı və PIN','Gmail','Şifrə','Bitmə tarixi','Status'];
export const customerNameHeader='Müştəri adı';
export const examplesTitle='SINAQ — nümunələr';
export const paidStatus='✓ Ödəniş edib';
const b64=value=>Buffer.from(JSON.stringify(value)).toString('base64url');
const tokenURL='https://oauth2.googleapis.com/token';
let lastRoomSheetRequest=0;

export function roomSheetClient(id,account,ownerEmail,http=fetch,{staffEmail}={}){
 const normalizedEmail=value=>typeof value==='string'?value.trim().toLowerCase():'';
 const staff=normalizedEmail(staffEmail);
 if(!/^[\w-]{20,}$/.test(id)||!account.client_email?.endsWith('.gserviceaccount.com')||!account.private_key||
    !ownerEmail||ownerEmail.toLowerCase()===account.client_email.toLowerCase()||
    staff&&(!/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(staff)||[normalizedEmail(ownerEmail),normalizedEmail(account.client_email)].includes(staff)))
  throw Error('ROOM_SHEET_CONFIG');
 const endpoint='https://sheets.googleapis.com/v4/spreadsheets/'+id;
 let token,validUntil=0;
 const deadline=signal=>signal?AbortSignal.any([signal,AbortSignal.timeout(10000)]):AbortSignal.timeout(10000);
 async function access(signal){
  const now=Math.floor(Date.now()/1000);
  if(token&&now<validUntil)return token;
  const claims=b64({alg:'RS256',typ:'JWT'})+'.'+b64({iss:account.client_email,aud:tokenURL,iat:now,exp:now+300,
   scope:'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/drive.metadata.readonly'});
  const signature=createSign('RSA-SHA256').update(claims).sign(account.private_key,'base64url');
  const response=await http(tokenURL,{method:'POST',redirect:'error',signal:deadline(signal),
   body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:claims+'.'+signature})});
  if(!response.ok){token=null;validUntil=0;throw Object.assign(Error('ROOM_SHEET_AUTH'),{sheetReason:response.status===429?'quota':response.status>=500?'connection':'auth'});}
  const data=await response.json();
  token=data.access_token;validUntil=now+Number(data.expires_in)-60;
  if(!token)throw Error('ROOM_SHEET_AUTH');
  return token;
 }
 async function request(url,body,signal){
  const authorization='Bearer '+await access(signal);
  // Keep automatic recovery below Google's per-user request quota. The DB
  // advisory lock serializes workers; test transports remain instantaneous.
  if(http===fetch){const wait=Math.max(0,lastRoomSheetRequest+1150-Date.now());if(wait)await new Promise(r=>setTimeout(r,wait));lastRoomSheetRequest=Date.now();}
  signal?.throwIfAborted();
  const response=await http(url,{method:body?'POST':'GET',redirect:'error',signal:deadline(signal),
   headers:{Authorization:authorization,...(body?{'Content-Type':'application/json'}:{})},
   ...(body?{body:JSON.stringify(body)}:{})});
  if(!response.ok){
   if(response.status===401){token=null;validUntil=0;}
   let data;try{data=await response.json();}catch{}
   const limited=response.status===429||data?.error?.errors?.some(e=>['rateLimitExceeded','userRateLimitExceeded','quotaExceeded'].includes(e.reason));
   throw Object.assign(Error('ROOM_SHEET_REQUEST'),{sheetReason:limited?'quota':response.status===401?'auth':response.status===403?'permission':response.status===404?'destination':'connection'});
  }
  return response.json();
 }
 async function stockDestination(signal){
  // Verify the destination before sending any account data. Only the single
  // configured staff account may be added as a direct reader or writer.
  const drive='https://www.googleapis.com/drive/v3/files/'+id;
  const permissions=await request(drive+'/permissions?fields=nextPageToken,permissions(type,role,emailAddress,deleted)&pageSize=100',undefined,signal);
  const entries=permissions.permissions||[];
  const owner=entries.find(p=>p.type==='user'&&p.role==='owner'&&!p.deleted&&p.emailAddress?.toLowerCase()===ownerEmail.toLowerCase());
  const writer=entries.find(p=>p.type==='user'&&p.role==='writer'&&!p.deleted&&p.emailAddress===account.client_email);
  const employee=staff&&entries.find(p=>p.type==='user'&&['reader','writer'].includes(p.role)&&
   !p.deleted&&normalizedEmail(p.emailAddress)===staff);
  if(permissions.nextPageToken||entries.length>(employee?3:2))
   throw Object.assign(Error('ROOM_SHEET_ACCESS'),{sheetReason:'extraAccess'});
  if(!owner)throw Object.assign(Error('ROOM_SHEET_ACCESS'),{sheetReason:'ownerAccess'});
  if(!writer)throw Object.assign(Error('ROOM_SHEET_ACCESS'),{sheetReason:'writerAccess'});
  if(entries.some(p=>p!==owner&&p!==writer&&p!==employee))
   throw Object.assign(Error('ROOM_SHEET_ACCESS'),{sheetReason:'extraAccess'});
  const metadata=await request(endpoint+'?fields=properties(title,locale),sheets(properties(sheetId,title,gridProperties(columnCount,rowCount)),developerMetadata,conditionalFormats,basicFilter,filterViews,bandedRanges)',undefined,signal);
  const stockSheets=metadata.sheets?.filter(sheet=>sheet.properties.title!==examplesTitle)??[];
  if(stockSheets.length!==1||metadata.sheets.length>2)throw Error('ROOM_SHEET_DESTINATION');
  const stockSheet=stockSheets[0];
  const {sheetId,title}=stockSheet.properties;
  const range=name=>endpoint+'/values/'+encodeURIComponent("'"+title.replaceAll("'","''")+"'!"+name);
  return {metadata,stockSheet,sheetId,range};
 }
 async function applyStyle(stockSheet,sheetId){
  if(stockSheet.developerMetadata?.some(item=>
   item.metadataKey===roomSheetStyleKey&&item.metadataValue===roomSheetStyleVersion))return;
  const captions=new Set(roomStatusStyles.map(status=>status.caption));
  const rules=stockSheet.conditionalFormats||[];
  const cleanup=rules.flatMap((rule,index)=>{
   const owned=rule.ranges?.length===1&&rule.ranges[0].startColumnIndex===5&&rule.ranges[0].endColumnIndex===6&&
    (['TEXT_EQ','TEXT_STARTS_WITH'].includes(rule.booleanRule?.condition?.type)&&captions.has(rule.booleanRule.condition.values?.[0]?.userEnteredValue)||
     rule.booleanRule?.condition?.type==='CUSTOM_FORMULA'&&[...captions].some(caption=>
      rule.booleanRule.condition.values?.[0]?.userEnteredValue==='=LEFT($F2,FIND(CHAR(10),$F2&CHAR(10))-1)="'+caption+'"'));
   const stripe=rule.ranges?.length===1&&rule.ranges[0].startRowIndex===1&&
    !rule.ranges[0].startColumnIndex&&rule.ranges[0].endColumnIndex===6&&
    rule.booleanRule?.condition?.type==='CUSTOM_FORMULA'&&
    rule.booleanRule.condition.values?.[0]?.userEnteredValue===roomStripeFormula;
   return (owned||stripe)?[{deleteConditionalFormatRule:{sheetId,index}}]:[];
  }).reverse();
  await request(endpoint+':batchUpdate',{requests:[...cleanup,...roomSheetStyleRequests(sheetId)]});
  await request(endpoint+':batchUpdate',{requests:[{createDeveloperMetadata:{developerMetadata:{
   metadataKey:roomSheetStyleKey,metadataValue:roomSheetStyleVersion,visibility:'DOCUMENT',location:{sheetId}
  }}}]});
 }
 async function applyCalendar(metadata,stockSheet,sheetId){
  const locale=metadata.properties?.locale;
  if(locale?.replace('-','_')===roomDateLocale&&stockSheet.developerMetadata?.some(item=>item.metadataKey===roomDateStyleKey))return;
  await request(endpoint+':batchUpdate',{requests:roomCalendarRequests(sheetId,locale)});
 }
 function cellWrite(sheetId,rowIndex,columnIndex,stringValue){
  return {updateCells:{start:{sheetId,rowIndex,columnIndex},
   rows:[{values:[{userEnteredValue:{stringValue}}]}],fields:'userEnteredValue'}};
 }
 async function readStockRows(sheetId,stockSheet,lastColumn,signal){
  const range="'"+stockSheet.properties.title.replaceAll("'","''")+"'!A1:"+lastColumn;
  const query=new URLSearchParams({ranges:range,fields:'sheets(properties(sheetId),data(startRow,startColumn,rowData(values(userEnteredValue,effectiveValue,formattedValue))))'});
  const {sheets}=await request(endpoint+'?'+query,undefined,signal);
  const grid=sheets?.find(sheet=>sheet.properties.sheetId===sheetId)?.data?.[0];
  if(!grid||grid.startRow||grid.startColumn)throw Error('ROOM_SHEET_DESTINATION');
  return (grid.rowData||[]).map(({values=[]})=>Array.from({length:lastColumn.charCodeAt(0)-64},(_,i)=>
   i===1&&values[i]?.userEnteredValue?.numberValue!==undefined?values[i].formattedValue:
   i===4&&values[i]?.effectiveValue?.numberValue!==undefined?values[i].effectiveValue.numberValue:
   enteredCell(values[i],i!==1&&i!==2)));
 }
 async function roomGrid(stockSheet,sheetId,lastColumn){
  const q=new URLSearchParams({ranges:"'"+stockSheet.properties.title.replaceAll("'","''")+"'!A1:"+lastColumn,fields:'sheets(properties(sheetId),data(startRow,startColumn,rowData(values(userEnteredValue,effectiveValue,formattedValue))))'});
  const response=await request(endpoint+'?'+q),grid=response.sheets?.find(s=>s.properties.sheetId===sheetId)?.data?.[0];
  if(!grid||grid.startRow||grid.startColumn)throw Error('ROOM_SHEET_DESTINATION');
  return grid;
 }
 return {
 async previewCustomerId(){
  const {sheetId,stockSheet}=await stockDestination();
  return {sheetId,stockSheet,rows:await readStockRows(sheetId,stockSheet,'I')};
 },
 async previewRooms(){
  const destination=await stockDestination();
  const {stockSheet,sheetId,range}=destination;
  const columns=stockSheet.properties.gridProperties?.columnCount??26;
  const last=String.fromCharCode(64+Math.min(columns,8));
  const existing=(await request(range('A1:'+last+'1'))).values?.[0]||[];
  // A header migration or layout write always starts from fresh locked metadata.
  if(JSON.stringify(existing)!==JSON.stringify([...sheetHeaders,'Stok otağının ID-si','Netflix hesabının ID-si']))return null;
  return {destination,existing,grid:await roomGrid(stockSheet,sheetId,columns>=9?'I':'H'),hasNames:columns>=9};
 },
 async restockRows(){
  const signal=AbortSignal.timeout(15000);
  const {metadata,sheetId,stockSheet}=await stockDestination(signal);
  const rows=await readStockRows(sheetId,stockSheet,'H',signal);
  if(metadata.properties?.title!==sheetTitle||JSON.stringify(rows[0]?.slice(0,6))!==JSON.stringify(sheetHeaders))
   throw Error('ROOM_SHEET_HEADERS');
  return rows.slice(1);
 },
 async prepareCustomerNameColumn(){
  const {metadata,stockSheet,sheetId,range}=await stockDestination();
  const headers=(await request(range('A1:I1'))).values?.[0]||[];
  if(metadata.properties?.title!==sheetTitle||JSON.stringify(headers.slice(0,8))!==JSON.stringify([...sheetHeaders,'Stok otağının ID-si','Netflix hesabının ID-si']))
   throw Error('ROOM_SHEET_HEADERS');
  if(headers[8]===customerNameHeader)return false;
  if(headers[8])throw Error('ROOM_SHEET_HEADERS');
  const column={sheetId,dimension:'COLUMNS',startIndex:8,endIndex:9};
  const requests=[
   {insertDimension:{range:column,inheritFromBefore:false}},
   cellWrite(sheetId,0,8,customerNameHeader),
   {updateDimensionProperties:{range:column,properties:{hiddenByUser:false,pixelSize:220},fields:'hiddenByUser,pixelSize'}}
  ];
  for(const [kind,filter] of [['basic',stockSheet.basicFilter],...(stockSheet.filterViews||[]).map(view=>['view',view])]){
   if(filter?.range?.startColumnIndex!==0||filter.range.endColumnIndex!==8)continue;
   const expanded={...filter,range:{...filter.range,sheetId,endColumnIndex:9}};
   requests.push(kind==='basic'?{setBasicFilter:{filter:expanded}}:{updateFilterView:{filter:expanded,fields:'range'}});
  }
  await request(endpoint+':batchUpdate',{requests});
  if((await request(range('I1'))).values?.[0]?.[0]!==customerNameHeader)throw Error('ROOM_SHEET_WRITE_NOT_CONFIRMED');
  return true;
 },
 async writeCustomerNames(entries){
  if(!entries.length)return {written:0,already:0,skipped:[]};
  const {metadata,sheetId,stockSheet}=await stockDestination();
  if(metadata.properties?.title!==sheetTitle)throw Error('ROOM_SHEET_HEADERS');
  const rows=await readStockRows(sheetId,stockSheet,'I');
  if(rows[0]?.[8]!==customerNameHeader)throw Error('ROOM_SHEET_HEADERS');
  const operations=[],pending=[],skipped=[],seen=new Set();let already=0;
  for(const entry of entries){
   const verdict=locateCustomerNameCell(rows,entry,entry.memberNumber,entry.name);
   if(verdict.reason){skipped.push({order:entry.orderCode,reason:verdict.reason});continue;}
   if(seen.has(verdict.rowIndex))throw Error('ROOM_SHEET_DUPLICATE');
   seen.add(verdict.rowIndex);
   if(verdict.done){already++;continue;}
   operations.push(cellWrite(sheetId,verdict.rowIndex,8,verdict.name));pending.push(entry);
  }
  if(operations.length){
   await request(endpoint+':batchUpdate',{requests:operations});
   const saved=await readStockRows(sheetId,stockSheet,'I');
   if(pending.some(entry=>!locateCustomerNameCell(saved,entry,entry.memberNumber,entry.name).done))
    throw Error('ROOM_SHEET_WRITE_NOT_CONFIRMED');
  }
  return {written:operations.length,already,skipped};
 },
 async applyLightStyle(){
  const {metadata,stockSheet,sheetId,range}=await stockDestination();
  const headers=(await request(range('A1:F1'))).values?.[0];
  if(metadata.properties?.title!==sheetTitle||JSON.stringify(headers)!==JSON.stringify(sheetHeaders))
   throw Error('ROOM_SHEET_HEADERS');
  await applyStyle(stockSheet,sheetId);
  await applyCalendar(metadata,stockSheet,sheetId);
 },
 async writeRenewalRoom(identity, changes){
  const {metadata,sheetId,stockSheet}=await stockDestination();
  if(metadata.properties?.title!==sheetTitle)throw Error('ROOM_SHEET_DESTINATION');
  const read=async()=>locateRenewalRoom(await readStockRows(sheetId,stockSheet,'I'),identity,changes);
  const first=await read();
  if(first.done)return {changed:false};
  const current=await read();
  if(current.done)return {changed:false};
  const requests=[];
  if(current.room!==current.desired)requests.push(cellWrite(sheetId,current.rowIndex,1,current.desired));
  if(current.status!==current.sold)requests.push(cellWrite(sheetId,current.rowIndex,5,current.sold));
  await request(endpoint+':batchUpdate',{requests});
  if(!(await read()).done)throw Error('ROOM_SHEET_WRITE_NOT_CONFIRMED');
  return {changed:true};
 },
 async writeCustomerId(delivery,memberNumber,{status=soldRoomStatus,customerName,preview}={}){
  const {sheetId,stockSheet}=preview??await stockDestination();
  const read=async snapshot=>{
   const rows=snapshot??await readStockRows(sheetId,stockSheet,customerName?'I':'F');
   if(customerName&&rows[0]?.[8]!==customerNameHeader)throw Error('ROOM_SHEET_HEADERS');
   const result=locateCustomerIdCell(rows,delivery,memberNumber);
   if(result.reason)return result;
   const rowIndex=result.rowIndex??rows.findIndex((row,i)=>i>0&&roomIdentityMatches(row,delivery));
   const safeStatus=mergeRoomStatus(rows[rowIndex]?.[5],status);
   const name=customerName?locateCustomerNameCell(rows,delivery,memberNumber,customerName):null;
   const pendingName=name&&!name.reason&&!name.done?name.name:null;
   return {rowIndex,status:safeStatus,name:pendingName,
    done:result.done&&rows[rowIndex]?.[5]===safeStatus&&!pendingName};
  };
  // Resolve again immediately before writing to catch a sort, edit or conflict
  // that happened during the first read.
  if(preview){
   const check=await read(preview.rows);
   if(check.done)return check;
   if((await stockDestination()).sheetId!==sheetId)throw Error('ROOM_SHEET_DESTINATION');
  }
  const first=await read();
  if(first.reason||first.done)return first;
  const current=await read();
  if(current.reason||current.done)return current;
  const requests=[cellWrite(sheetId,current.rowIndex,0,memberNumber),cellWrite(sheetId,current.rowIndex,5,current.status)];
  if(current.name)requests.push(cellWrite(sheetId,current.rowIndex,8,current.name));
  await request(endpoint+':batchUpdate',{requests});
  const saved=await read();
  if(!saved.done)throw Error('ROOM_SHEET_WRITE_NOT_CONFIRMED');
  return saved;
 },
 async open(preview){
  const {metadata,stockSheet,sheetId,range}=preview?.destination??await stockDestination();
  const legacyHeader=[...sheetHeaders,'Stok otağının ID-si'];
  const header=[...legacyHeader,'Netflix hesabının ID-si'];
  const columns=stockSheet.properties.gridProperties?.columnCount??26;
  const lastColumn=String.fromCharCode(64+Math.min(columns,8));
  const existing=preview?.existing??(await request(range('A1:'+lastColumn+'1'))).values?.[0]??[];
  if(!existing.length){
   if((await request(range('A2:'+lastColumn))).values?.length)throw Error('ROOM_SHEET_HEADERS');
   const requests=[
    {updateSpreadsheetProperties:{properties:{title:sheetTitle},fields:'title'}},
    {updateCells:{start:{sheetId,rowIndex:0,columnIndex:0},rows:[{values:header.map(stringValue=>({userEnteredValue:{stringValue}}))}],fields:'userEnteredValue'}},
    {updateDimensionProperties:{range:{sheetId,dimension:'COLUMNS',startIndex:6,endIndex:8},properties:{hiddenByUser:true},fields:'hiddenByUser'}}
   ];
   if(columns<8)requests.unshift({appendDimension:{sheetId,dimension:'COLUMNS',length:8-columns}});
   await request(endpoint+':batchUpdate',{requests});
  }else if(metadata.properties?.title!==sheetTitle)throw Error('ROOM_SHEET_HEADERS');
  else if(JSON.stringify(existing)===JSON.stringify(legacyHeader)){
   const requests=[{updateCells:{start:{sheetId,rowIndex:0,columnIndex:7},rows:[{values:[{userEnteredValue:{stringValue:header[7]}}]}],fields:'userEnteredValue'}}];
   if(columns<8)requests.unshift({appendDimension:{sheetId,dimension:'COLUMNS',length:8-columns}});
   await request(endpoint+':batchUpdate',{requests});
  }else if(JSON.stringify(existing)!==JSON.stringify(header))throw Error('ROOM_SHEET_HEADERS');
  await applyStyle(stockSheet,sheetId);
  await applyCalendar(metadata,stockSheet,sheetId);
  return {async group(){return {skipped:true,reason:'manual_sort_only'};},async upsert(values,{release=null,preserveRenewal=false,previousIdentity=null,preservePassword=false}={}){
   const read=async(snapshot)=>{
    const grid=snapshot??await roomGrid(stockSheet,sheetId,release?'I':'H');
    const rows=(grid.rowData||[]).map(({values=[]})=>Array.from({length:release?9:8},(_,i)=>i===1&&values[i]?.userEnteredValue?.numberValue!==undefined?values[i].formattedValue:enteredCell(values[i])));
    const resolved=protectedRoomUpsert(rows,values,{release,preserveRenewal,previousIdentity});
    const date=resolved.rowIndex===null?null:grid.rowData[resolved.rowIndex]?.values?.[4];
    const actual=resolved.rowIndex===null?null:rows[resolved.rowIndex];
    // Sheet input/formulas own populated E cells. A background write for
    // password, renewal, or status must not restore yesterday's database date.
    const keepDate=actual?.[4]!=null&&actual[4]!=='';
    const input=date?.userEnteredValue?.stringValue;
    const normalizeDate=typeof input==='string'&&/^\d{2}\.\d{2}\.\d{4}$/.test(input.trim())?roomDateCell(input):null;
    return {...resolved,actual,keepDate,normalizeDate,dateKnown:!!roomDateCell(date?.effectiveValue?.numberValue??actual?.[4]),hasNameColumn:rows[0]?.[8]===customerNameHeader};
   };
   const needsNameClear=current=>current.released&&current.hasNameColumn&&current.actual?.[8]&&String(current.actual[0]??'')!==String(current.values[0]??'');
   const equal=current=>current.actual&&!needsNameClear(current)&&current.values.every((value,i)=>{
    if(release?.expiryCleanup&&![0,5].includes(i))return true;
    if(preserveRenewal&&i===1)return true;
    if(i===3&&preservePassword&&current.actual?.[3])return true;
    if(i===4)return !current.normalizeDate&&(current.keepDate||!roomDateCell(values[4]));
    const desired=i===5?roomSheetCells(current.values)[i].userEnteredValue.stringValue:String(value??'');
    return String(current.actual[i]??'')===desired;
   });
   // A preview can only avoid a no-op. Never take a row number or write
   // decision from it. A difference must still pass both fresh reads.
   if(preview&&(!release||preview.hasNames)){
    const candidate=await read(preview.grid);
    if(equal(candidate))return {changed:false,dateKnown:candidate.dateKnown};
    preview=null;
    if((await stockDestination()).sheetId!==sheetId)throw Error('ROOM_SHEET_DESTINATION');
   }
   const first=await read();if(equal(first))return {changed:false,dateKnown:first.dateKnown};
   const current=await read();if(equal(current))return {changed:false,dateKnown:current.dateKnown};
   const {rowIndex,values:safeValues}=current;
   const row={values:roomSheetCells(safeValues)},ops=[];
   if(current.normalizeDate)row.values[4]=current.normalizeDate;
   if(rowIndex===null)ops.push({appendCells:{sheetId,rows:[row],fields:'userEnteredValue,userEnteredFormat'}});
   else for(let columnIndex=0;columnIndex<safeValues.length;columnIndex++){
    if(release?.expiryCleanup&&![0,5].includes(columnIndex))continue;
    if(preserveRenewal&&(columnIndex===1||columnIndex===5&&String(current.actual?.[5]??'')===row.values[5].userEnteredValue.stringValue))continue;
    if(columnIndex===3&&preservePassword&&current.actual?.[3])continue;
    // Unknown ownership and date are never sent as clearing writes.
    if(columnIndex===0&&!String(values[0]??'').trim()&&!release||columnIndex===4&&!current.normalizeDate&&(current.keepDate||!roomDateCell(values[4])))continue;
    ops.push({updateCells:{start:{sheetId,rowIndex,columnIndex},rows:[{values:[row.values[columnIndex]]}],fields:'userEnteredValue,userEnteredFormat.numberFormat,userEnteredFormat.textFormat.fontSize'}});
   }
   if(needsNameClear(current))ops.push(cellWrite(sheetId,rowIndex,8,''));
   if(ops.length)await request(endpoint+':batchUpdate',{requests:ops});
   let updatedIndex=rowIndex;
   if(updatedIndex===null){
    const savedIds=(await request(range('G2:G'))).values||[];
    updatedIndex=locateRoomRow(savedIds,values[6]);
   }
   if(!release?.expiryCleanup&&Number.isInteger(updatedIndex)&&updatedIndex>=1){
    await request(endpoint+':batchUpdate',{requests:[{
     autoResizeDimensions:{dimensions:{sheetId,dimension:'ROWS',startIndex:updatedIndex,endIndex:updatedIndex+1}}
    }]});
   }
   const saved=await read(),actual=saved.actual;
   if(release?.expiryCleanup){
    if(!actual||String(actual[0]??'')!==''||String(actual[5]??'')!==''||needsNameClear(current)&&String(actual[8]??'')!=='')
     throw Error('ROOM_SHEET_WRITE_NOT_CONFIRMED');
    return {changed:true,dateKnown:saved.dateKnown};
   }
   if(!actual||String(actual[0]??'')!==String(safeValues[0])||!(preservePassword&&current.actual?.[3])&&actual[3]!==safeValues[3]||
    actual[5]!==row.values[5].userEnteredValue.stringValue||needsNameClear(current)&&String(actual[8]??'')!==''||actual[6]!==safeValues[6]||
    current.normalizeDate&&Number(actual[4])!==current.normalizeDate.userEnteredValue.numberValue||
    !current.keepDate&&roomDateCell(values[4])&&Number(actual[4])!==roomDateCell(values[4]).userEnteredValue.numberValue)throw Error('ROOM_SHEET_WRITE_NOT_CONFIRMED');
   return {changed:true,dateKnown:saved.dateKnown};
  }};
 }};
}

export function locateRoomRow(ids,id){
 let row=null;
 for(const [index,cell] of ids.entries()){
  if(cell[0]!==id)continue;
  if(row!==null)throw Error('ROOM_SHEET_DUPLICATE_ID');
  row=index+1;
 }
 return row;
}

// Group solely by the hidden account ID. Empty separators never have a room ID.
export function groupRoomRows(rows){
 const uuid=x=>typeof x==='string'&&/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(x);
 const records=rows.filter(row=>{
  if(!row.some(v=>v!==''&&v!=null))return false;
  return !(row.slice(0,7).every(v=>v===''||v==null)&&String(row[7]).startsWith('separator:')&&uuid(row[7].slice(10)));
 });
 if(records.some(row=>!uuid(row[6])||!uuid(row[7])))return null;
 const ids=new Set();for(const row of records){if(ids.has(row[6]))throw Error('ROOM_SHEET_DUPLICATE_ID');ids.add(row[6]);}
 records.sort((a,b)=>a[7].localeCompare(b[7])||a[1].localeCompare(b[1],undefined,{numeric:true})||a[6].localeCompare(b[6]));
 const result=[],ends=[];
 for(const [n,row]of records.entries()){
  result.push(Array.from({length:8},(_,i)=>row[i]??''));
  if(records[n+1]?.[7]!==row[7]){ends.push(result.length-1);result.push([...Array(7).fill(''),'separator:'+row[7]]);}
 }
 return {rows:result,ends};
}


function matchText(value){return String(value??'').normalize('NFC').trim().toLowerCase();}
const roomCellPattern=/^(.+?)\s*(?:[·•|:–—-]|\s+)\s*(\d(?:[\s-]*\d){0,3})\s*$/u;
export function roomIdentityMatches(row,delivery){
 if(matchText(row[2])!==matchText(delivery.email)||!matchText(delivery.email)||!/^\d{4}$/.test(delivery.roomCode??''))return false;
 const raw=row[1];if(raw==null||String(raw).startsWith('='))return false;
 if(/^\d+$/.test(String(raw))&&/^\d+$/.test(delivery.roomName??'')&&String(raw)===delivery.roomName+delivery.roomCode)return true;
 const parts=String(raw).trim().match(roomCellPattern);
 return !!parts&&matchText(parts[1])===matchText(delivery.roomName)&&parts[2].replace(/[\s-]/g,'').padStart(4,'0')===delivery.roomCode;
}

function renewalOwnerRows(rows, identity){
 return rows.flatMap((row,i)=>i>0&&String(row[0]??'').trim()===identity.memberNumber&&
  matchText(row[2])===matchText(identity.email)&&(!row[6]||row[6]===identity.roomId)&&
  (!row[7]||row[7]===identity.groupId)?[i]:[]);
}

export function locateRenewalRoom(rows, identity, changes){
 if(JSON.stringify(rows[0]?.slice(0,6))!==JSON.stringify(sheetHeaders))throw Error('ROOM_SHEET_HEADERS');
 const {memberNumber,roomId,groupId,customerName}=identity;
 const {roomName,roomCode}=changes;
 if(!/^\d+$/.test(memberNumber??'')||!matchText(identity.email)||typeof roomName!=='string'||
    !roomName.trim()||roomName.length>400||/[\x00-\x1f\x7f]/.test(roomName)||!/^\d{4}$/.test(roomCode??''))
  throw Error('ROOM_SHEET_DATA');
 const desired=roomName+' · '+roomCode;
 const keyed=roomId?locateRoomRow(rows.slice(1).map(row=>[row[6]]),roomId):null;
 const replacement={...identity,roomName,roomCode};
 const candidates=renewalOwnerRows(rows,identity);
 if(keyed===null&&candidates.length>1)throw Error('ROOM_SHEET_DUPLICATE');
 const matches=candidates.filter(i=>roomIdentityMatches(rows[i],identity)||
  (identity.previous&&roomIdentityMatches(rows[i],{...identity,...identity.previous}))||
  roomIdentityMatches(rows[i],replacement));
 const rowIndex=keyed??matches[0];
 if(rowIndex==null)throw Error('ROOM_SHEET_MISSING');
 const row=rows[rowIndex];
 if(String(row[0]??'').trim()!==memberNumber)throw Error('ROOM_SHEET_OWNER_CONFLICT');
 if(matchText(row[2])!==matchText(identity.email)||(row[7]&&row[7]!==groupId))throw Error('ROOM_SHEET_IDENTITY_CONFLICT');
 if(rows[0]?.[8]===customerNameHeader&&row[8]&&customerName&&matchText(row[8])!==matchText(customerName))
  throw Error('ROOM_SHEET_CUSTOMER_NAME_CONFLICT');
 const status=String(row[5]??'');
 if(!/^(?:(?:✅|✓|✔️?)\s*)?(?:Satılıb|Yenilənib)(?=\r?\n|$)/u.test(status))
  throw Error('ROOM_SHEET_IDENTITY_CONFLICT');
 const sold=status.replace(/^[^\r\n]*/u,renewedRoomStatus);
 const room=row[1];
 const sameName=String(room??'').normalize('NFC').trim().match(roomCellPattern)?.[1]?.trim()===roomName.normalize('NFC');
 const sameRoom=roomIdentityMatches(row,replacement)&&(sameName||roomName===identity.roomName&&roomCode===identity.roomCode);
 return {rowIndex,room,desired:sameRoom?room:desired,status,sold,done:sameRoom&&status===sold};
}

// All whole-row writers share this ownership guard. Unknown ownership must
// never erase the proven owner written by a delivery job.
export function protectedRoomUpsert(rows,incoming,{release=null,preserveRenewal=false,previousIdentity=null}={}){
 if(JSON.stringify(rows[0]?.slice(0,6))!==JSON.stringify(sheetHeaders))throw Error('ROOM_SHEET_HEADERS');
 const value=[...incoming],parsed=String(value[1]).match(/^(.+) · (\d{4})$/u);
 if(!parsed)throw Error('ROOM_SHEET_DATA');
 const identity={email:value[2],roomName:parsed[1],roomCode:parsed[2]};
 const mayRelease=old=>old&&release?.roomId===value[6]&&/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(release.eventId??'')&&
  String(release.previousMember)===String(old[0])&&matchText(old[2])===matchText(value[2])&&(!old[7]||old[7]===value[7]);
 const previousMatches=row=>mayRelease(row)&&release.previousRoom&&roomIdentityMatches(row,release.previousRoom);
 const ownerKey=v=>String(v??'')==='0'?'':String(v??'');
 const matchesPrior=row=>previousIdentity&&ownerKey(row[0])===ownerKey(previousIdentity.memberNumber)&&
  roomIdentityMatches(row,{...identity,...previousIdentity,email:value[2]});
 const matches=preserveRenewal?renewalOwnerRows(rows,{...identity,roomId:value[6],groupId:value[7],memberNumber:value[0]}):
  rows.flatMap((row,i)=>i>0&&(roomIdentityMatches(row,identity)||previousMatches(row)||matchesPrior(row))?[i]:[]);
 const keyed=locateRoomRow(rows.slice(1).map(row=>[row[6]]),value[6]);
 if(matches.length>1&&(!preserveRenewal||keyed===null))throw Error('ROOM_SHEET_DUPLICATE');
 if(keyed!==null&&!(preserveRenewal?matches.includes(keyed):roomIdentityMatches(rows[keyed],identity)||mayRelease(rows[keyed])||matchesPrior(rows[keyed])))throw Error('ROOM_SHEET_IDENTITY_CONFLICT');
 const rowIndex=keyed??matches[0]??null;
 if(release?.expiryCleanup){
  if(rowIndex===null)throw Error('ROOM_SHEET_MISSING');
  const old=rows[rowIndex];
  if(old[6]&&old[6]!==value[6]||old[7]&&old[7]!==value[7]||
   !roomIdentityMatches(old,identity)&&!previousMatches(old))throw Error('ROOM_SHEET_IDENTITY_CONFLICT');
  if(!ownerKey(old[0])&&!String(old[5]??'').trim())return {rowIndex,values:['',...old.slice(1,5),'']};
  if(!mayRelease(old))throw Error('ROOM_SHEET_OWNER_CONFLICT');
  // Leave the room, PIN, credentials, dates and hidden identifiers intact.
  return {rowIndex,values:['',...old.slice(1,5),''],released:true};
 }
 if(rowIndex===null&&(value[0]!==''||preserveRenewal))throw Error('ROOM_SHEET_MISSING');
 let released=false;
 if(rowIndex!==null){
  const old=rows[rowIndex];
  const paidEndLine=String(value[5]??'').split('\n').find(line=>line.startsWith('Ödənilmiş müddətin sonu: '));
  if(!roomDateCell(value[4]))value[4]=roomDateCell(old[4])?old[4]:null;
  released=!!mayRelease(old);
  if(preserveRenewal&&old[5])value[5]=normalizeRoomRenewalStatus(String(old[5]));
  else if(!released)value[5]=mergeRoomStatus(old[5],value[5]);
  if(old[6]&&old[6]!==value[6])throw Error('ROOM_SHEET_IDENTITY_CONFLICT');
  if(old[7]&&old[7]!==value[7])throw Error('ROOM_SHEET_IDENTITY_CONFLICT');
  if(ownerKey(old[0])!==''){
   if(!/^\d+$/.test(String(old[0])))throw Error('ROOM_SHEET_OWNER_CONFLICT');
   if(!released&&value[0]!==''&&String(value[0])!==String(old[0]))throw Error('ROOM_SHEET_OWNER_CONFLICT');
   if(!released&&value[0]===''){value[0]=old[0];value[5]=normalizeRoomRenewalStatus(String(old[5]??''));}
  }
  if(!released&&incoming[0]&&String(incoming[0])===String(old[0])&&paidEndLine){
   const lines=String(value[5]??'').split('\n');
   const index=lines.findIndex(line=>line.startsWith('Ödənilmiş müddətin sonu: '));
   if(index<0)lines.push(paidEndLine);else lines[index]=paidEndLine;
   value[5]=lines.join('\n');
  }
 }
 if(!roomDateCell(value[4]))value[4]=null;
 else value[5]=String(value[5]??'').split('\n').filter(line=>line!=='Hesabın bitmə tarixi yoxlanılır').join('\n');
 return {rowIndex,values:value,...(released?{released:true}:{})};
}
function enteredCell(cell,includeEffective=true){
 const value=cell?.userEnteredValue??(includeEffective?cell?.effectiveValue:undefined);
 if(!value)return undefined;
 return value.formulaValue??value.stringValue??value.numberValue??value.boolValue??'#CELL_ERROR';
}
export function locateCustomerIdCell(rows,delivery,memberNumber){
 if(JSON.stringify(rows[0]?.slice(0,3))!==JSON.stringify(sheetHeaders.slice(0,3)))return {reason:'headers'};
 const email=matchText(delivery.email),name=matchText(delivery.roomName);
 if(!email||!name||!/^\d{4}$/.test(delivery.roomCode??'')||!/^\d+$/.test(memberNumber))return {reason:'delivery'};
 const matches=[];
 for(let i=1;i<rows.length;i++){
  const [id,room,gmail]=rows[i];
  if(roomIdentityMatches([id,room,gmail],delivery))matches.push({id,rowIndex:i});
 }
 if(!matches.length)return {reason:'missing'};
 if(matches.length!==1)return {reason:'duplicate'};
 const {id,rowIndex}=matches[0];
 if(String(id??'')===memberNumber)return {done:true};
 if(String(id??'').trim())return {reason:'conflict'};
 return {rowIndex};
}

export function locateCustomerNameCell(rows,delivery,memberNumber,name){
 const safeName=typeof name==='string'?name.trim():'';
 if(!safeName||safeName.length>250||/[\x00-\x1f\x7f]/.test(safeName))return {reason:'delivery'};
 if(rows[0]?.[8]!==customerNameHeader)return {reason:'headers'};
 const matches=rows.flatMap((row,index)=>index&&roomIdentityMatches(row,delivery)?[index]:[]);
 if(matches.length!==1)return {reason:matches.length?'duplicate':'missing'};
 const rowIndex=matches[0],row=rows[rowIndex],existingMember=String(row[0]??'').trim();
 if(existingMember&&existingMember!==String(memberNumber??''))return {reason:'conflict'};
 const existingName=String(row[8]??'').trim();
 if(existingName&&existingName!==safeName)return {reason:'conflict'};
 return {rowIndex,name:safeName,done:existingName===safeName};
}

// A delayed sold-only writer cannot downgrade a confirmed renewal or erase detail.
export function mergeRoomStatus(previous,incoming){
 const original=String(previous??'');
 const old=normalizeRoomRenewalStatus(original),next=normalizeRoomRenewalStatus(String(incoming??''));
 const oldLabel=old.split(/\r?\n/u,1)[0],nextLabel=next.split(/\r?\n/u,1)[0];
 if(oldLabel===renewedRoomStatus&&(nextLabel===soldRoomStatus||old!==original&&nextLabel===renewedRoomStatus))return old;
 if(!next.includes('\n')&&old.includes('\n')){
  if(oldLabel===nextLabel)return old;
  if(oldLabel===soldRoomStatus&&nextLabel===renewedRoomStatus)return old.replace(/^[^\r\n]*/u,renewedRoomStatus);
 }
 return next;
}
