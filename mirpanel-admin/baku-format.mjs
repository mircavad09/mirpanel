// One date formatter for each way of writing a date. A new Intl.DateTimeFormat keeps about 50 KB outside the JavaScript
// heap until a full collection, and the engine does not count it: made once per row, one month report held 60-280 MB.
const baku=(locale,options)=>new Intl.DateTimeFormat(locale,{timeZone:'Asia/Baku',...options});
export const isoDay=baku('en-CA',{year:'numeric',month:'2-digit',day:'2-digit'});
export const isoMonth=baku('en-CA',{year:'numeric',month:'2-digit'});
export const clock=baku('en-GB',{hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export const hourOfDay=baku('en-GB',{hour:'2-digit',hourCycle:'h23'});
export const shortStamp=baku('az-AZ',{dateStyle:'short',timeStyle:'short'});
export const mediumStamp=baku('az-AZ',{dateStyle:'medium',timeStyle:'short'});
// The fields toLocaleDateString and toLocaleString write by themselves.
export const dateOnly=baku('az-AZ',{year:'numeric',month:'numeric',day:'numeric'});
export const fullStamp=baku('az-AZ',{year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric',second:'numeric'});
