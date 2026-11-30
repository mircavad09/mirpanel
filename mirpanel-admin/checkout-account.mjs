// New purchases use current database evidence, never client/session flags.
export const checkoutVerificationMessage='Sifariş vermək üçün e-poçt ünvanınızı təsdiqləyin.';
export async function requireCheckoutAccount(db,user,{lock=false}={}){
 if(!user)throw Object.assign(Error('Sifarişi tamamlamaq üçün hesabınıza daxil olun.'),{status:401,code:'CHECKOUT_LOGIN_REQUIRED'});
 const row=(await db.query('select "emailVerified" from mirpanel_community."user" where id=$1'+(lock?' for share':''),[user])).rows[0];
 if(!row)throw Object.assign(Error('Hesabınıza daxil olun.'),{status:401,code:'CHECKOUT_LOGIN_REQUIRED'});
 if(row.emailVerified!==true)throw Object.assign(Error(checkoutVerificationMessage),{status:403,code:'CHECKOUT_EMAIL_UNVERIFIED'});
 return user;
}
