// The words of the "we need something from you" card, one place for the server and both chat windows.
// Always Azerbaijani, whatever language the seller's panel uses.
const noAccess='Hesaba giriş yoxdur';
export const orderInfoReason=(reason,note)=>reason==='other'&&String(note||'').trim()===noAccess?'no_access':['password','email','code'].includes(reason)?reason:'other';
const password={name:'password',label:'Yeni şifrə',placeholder:'Yeni şifrənizi yazın',secret:true,autocomplete:'new-password'};
const email={name:'email',label:'Yeni e-poçt',placeholder:'Yeni e-poçtunuzu yazın',type:'email',autocomplete:'email'};
const info={sent:'Məlumat göndərildi',waits:'Müştəridən məlumat gözlənilir',received:'Müştəri məlumat göndərdi',pending:'Məlumat gələnə qədər sifarişiniz gözləyir.'};
export const ORDER_INFO={
 password:{title:'Şifrəniz səhvdir',text:'Göndərdiyiniz şifrə ilə hesaba daxil ola bilmədik. Zəhmət olmasa, şifrənizi sıfırlayın və yenisini bura yazın.',fields:[password],
  sent:'Yeni şifrə göndərildi',waits:'Müştəridən yeni şifrə gözlənilir',received:'Müştəri yeni şifrə göndərdi',pending:'Yeni şifrə gələnə qədər sifarişiniz gözləyir.'},
 email:{title:'E-poçtunuz səhvdir',text:'Göndərdiyiniz e-poçt ilə hesaba daxil ola bilmədik. Zəhmət olmasa, düzgün e-poçtu bura yazın.',fields:[email],...info},
 no_access:{title:'Hesabınıza daxil ola bilmədik',text:'Zəhmət olmasa, hesabınızın e-poçtunu və şifrəsini yoxlayıb bura yazın.',fields:[email,password],...info},
 code:{title:'Təsdiq kodu lazımdır',text:'Hesabınıza giriş üçün təsdiq kodu istəyir. Zəhmət olmasa, sizə gələn kodu bura yazın.',fields:[{name:'code',label:'Kod',placeholder:'Kodu bura yazın',autocomplete:'one-time-code'}],...info},
 other:{title:'Məlumat lazımdır',text:'',fields:[{name:'note',label:'Cavabınız',placeholder:'Cavabınızı yazın'}],...info}
};
export const ORDER_INFO_CHECKING='Yoxlayırıq. Sifarişiniz hazır olanda burada yazacağıq.';
