import {safeCalendarDate} from '../payment-order-lifecycle.mjs';

export const roomSheetStyleVersion='4';
export const roomSheetStyleKey='mirpanel.netflix-room-style';
export const roomDateStyleKey='mirpanel.netflix-room-calendar';
export const roomDateLocale='az_AZ';
export const roomDateFormat={type:'DATE',pattern:'d mmmm yyyy'};
export const soldRoomStatus='✓ Satılıb';
export const renewedRoomStatus='✅ Satılıb';
export function normalizeRoomRenewalStatus(status){
 return status.replace(/^(?:[✓✅]\s*)?Yenilənib(?=\r?\n|$)/u,renewedRoomStatus);
}

const epoch=Date.UTC(1899,11,30);
const dayMilliseconds=86400000;

function color(hex){
 const value=parseInt(hex.replace('#',''),16);
 return {red:(value>>16&255)/255,green:(value>>8&255)/255,blue:(value&255)/255};
}

export const roomStatusStyles=[
 {name:'Yoxlama tələb olunur',caption:'⚠ Yoxlama tələb olunur'},
 {name:'Satılmayıb',caption:'✕ Satılmayıb'},
 {name:'Satılıb',caption:soldRoomStatus},
 {name:'Yenilənib',caption:renewedRoomStatus},
 {name:'Yenilənmə gözlənilir',caption:'◷ Yenilənmə gözlənilir'},
 {name:'Ödəniş edib',caption:'✓ Ödəniş edib'},
 {name:'Yenilənməyib',caption:'✕ Yenilənməyib'}
];

export function roomStatusCaption(value){
 const [text,...details]=normalizeRoomRenewalStatus(String(value??'').trim()).split('\n');
 const name=text.replace(/^(?:[✕✓◷✔✗×]\s*)+/u,'');
 return [roomStatusStyles.find(status=>status.name===name)?.caption??text,...details].join('\n');
}

// A calendar serial is independent of its display. Never use a quoted
// month here: replacing a value would leave the old month on screen.
export function roomDateCell(value){
 let serial;
 if(typeof value==='number'&&Number.isInteger(value)&&value>=2&&value<2958466){
  serial=value;
 }else{
  const dotted=typeof value==='string'&&/^(\d{2})\.(\d{2})\.(\d{4})$/.exec(value.trim());
  const iso=safeCalendarDate(dotted?dotted[3]+'-'+dotted[2]+'-'+dotted[1]:value);
  if(!iso)return null;
  serial=(Date.parse(iso+'T00:00:00Z')-epoch)/dayMilliseconds;
 }
 return {userEnteredValue:{numberValue:serial},
  userEnteredFormat:{numberFormat:roomDateFormat}};
}

export function roomCellFormat(index){
 return {
  backgroundColor:color('#FFFFFF'),
  textFormat:{fontFamily:'Arial',fontSize:10,foregroundColor:color('#20262D'),bold:index===0||index===1},
  verticalAlignment:'MIDDLE',
  horizontalAlignment:'LEFT',
  wrapStrategy:'WRAP',
  padding:{top:6,bottom:6,left:10,right:10}
 };
}

export function roomSheetCells(values){
 return values.map((value,index)=>{
  const date=index===4?roomDateCell(value):null;
  if(index===4&&value!==''&&value!=null&&!date)throw Error('ROOM_SHEET_DATE_INVALID');
  return {
   userEnteredValue:date?.userEnteredValue??{stringValue:index===5?roomStatusCaption(value):String(value??'')},
   userEnteredFormat:{...roomCellFormat(index),...date?.userEnteredFormat}
  };
 });
}

export const roomStripeFormula='=ISEVEN(ROW())';

export function roomSheetStyleRequests(sheetId){
 const body={sheetId,startRowIndex:1,endColumnIndex:6};
 const formatFields=['backgroundColor','backgroundColorStyle','textFormat','verticalAlignment','horizontalAlignment','wrapStrategy','padding'];
 const repeat=(range,userEnteredFormat)=>({repeatCell:{range,cell:{userEnteredFormat},
  fields:formatFields.map(field=>'userEnteredFormat.'+field).join(',')}});
 const requests=[
  repeat(body,roomCellFormat(-1)),
  repeat({...body,endColumnIndex:2},roomCellFormat(0)),
  repeat({sheetId,endRowIndex:1,endColumnIndex:6},{
   ...roomCellFormat(0),backgroundColor:color('#EDF0F3')
  }),
  {addConditionalFormatRule:{index:0,rule:{ranges:[body],booleanRule:{
   condition:{type:'CUSTOM_FORMULA',values:[{userEnteredValue:roomStripeFormula}]},
   format:{backgroundColor:color('#F4F6F7')}
  }}}}
 ];
 for(const [index,width] of [[2,330],[3,330]]){
  requests.push({updateDimensionProperties:{range:{sheetId,dimension:'COLUMNS',startIndex:index,endIndex:index+1},
   properties:{pixelSize:width},fields:'pixelSize'}});
 }
 return requests;
}

export function roomCalendarRequests(sheetId,locale){
 return [
  ...(locale?.replace('-','_')===roomDateLocale?[]:[{updateSpreadsheetProperties:{
   properties:{locale:roomDateLocale},fields:'locale'}}]),
  {repeatCell:{range:{sheetId,startRowIndex:1,startColumnIndex:4,endColumnIndex:5},
   cell:{userEnteredFormat:{numberFormat:roomDateFormat}},fields:'userEnteredFormat.numberFormat'}},
  {createDeveloperMetadata:{developerMetadata:{metadataKey:roomDateStyleKey,metadataValue:'1',
   visibility:'DOCUMENT',location:{sheetId}}}}
 ];
}
