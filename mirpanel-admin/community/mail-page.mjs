// The white letter with the MirPanel logo and one button. Pictures are https PNG/JPG files of the site itself;
// every word stands outside them, so the letter reads in full when pictures are off.
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function mailPage(origin,body,{label,url}={}){
 const logo=new URL('/assets/favicon-96.png',origin).href;
 return `<!doctype html><html lang="az"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
 <body style="margin:0;padding:0;background:#f3f4f6;color:#202124;font-family:Arial,Helvetica,sans-serif">
 <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td align="center" style="padding:20px 8px">
 <table role="presentation" width="560" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:560px;background:#ffffff;border:1px solid #e3e6ea;border-radius:14px;table-layout:fixed">
 <tr><td style="padding:22px 20px;font-size:16px;line-height:1.55;overflow-wrap:anywhere;word-break:break-word">
 <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 20px"><tr>
 <td width="38" style="width:38px"><img src="${esc(logo)}" width="38" height="38" alt="" style="display:block;border:0;border-radius:9px"></td>
 <td style="padding-left:10px;font-size:18px;font-weight:bold;color:#15171a">MirPanel</td></tr></table>
 ${body}
 ${url?`<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td align="center" bgcolor="#f2c230" style="border-radius:9px"><a href="${esc(url)}" style="display:block;padding:14px 10px;border-radius:9px;color:#171300;font-size:16px;font-weight:bold;text-decoration:none">${esc(label)}</a></td></tr></table>`:''}
 <p style="margin:20px 0 0;color:#6b7280;font-size:13px">MirPanel komandası</p>
 </td></tr></table></td></tr></table></body></html>`;
}
