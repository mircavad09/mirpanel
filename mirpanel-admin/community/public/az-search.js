// One search key for the browser and the server: a query typed without
// Azerbaijani letters still finds the product ("ə/e", "ı/i", "ş/s" …).
const letters={ı:'i',ə:'e',ş:'s',ç:'c',ğ:'g',ö:'o',ü:'u'};
export const searchKey=value=>String(value??'').normalize('NFC').toLocaleLowerCase('az')
 .replace(/[ıəşçğöü]/g,letter=>letters[letter]).replace(/i\u0307/g,'i').replace(/\s+/g,' ').trim();
export const matchesSearch=(query,...values)=>{
 const wanted=searchKey(query).replace(/^(?:№|#)\s*/,'');
 return !wanted||searchKey(values.filter(v=>v!=null).join(' ')).includes(wanted);
};
