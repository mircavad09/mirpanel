// Loaded into the measured server before its own code: how many date formatters were made.
const made={count:0},Real=Intl.DateTimeFormat;
Intl.DateTimeFormat=new Proxy(Real,{construct(t,a,n){made.count++;return Reflect.construct(t,a,n===Intl.DateTimeFormat?t:n);},apply(t,self,a){made.count++;return Reflect.apply(t,self,a);}});
// With options these three make a new formatter at every call as well.
for(const name of ['toLocaleString','toLocaleDateString','toLocaleTimeString']){const own=Date.prototype[name];Date.prototype[name]=function(...a){if(a[1])made.count++;return own.apply(this,a);};}
setInterval(()=>console.info('FORMATTERS '+JSON.stringify(made)),500).unref();
