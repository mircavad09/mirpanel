export const storefrontIcon='/assets/favicon-96.png?v=full-original-20261129';
export const storefrontIcons='<link rel="icon" href="/favicon.ico?v=full-original-20261129" type="image/x-icon" sizes="16x16 32x32 48x48 96x96 192x192"><link rel="icon" href="/assets/favicon-96.png?v=full-original-20261129" type="image/png" sizes="96x96"><link rel="icon" href="/assets/favicon-192.png?v=full-original-20261129" type="image/png" sizes="192x192"><link rel="apple-touch-icon" href="/apple-touch-icon.png?v=full-original-20261129" sizes="180x180">';
const icon=storefrontIcons;
const placeholder='<div class="account-header-controls account-guest-controls" data-account-session-bootstrap><span class="account-session-placeholder" role="status" aria-label="Hesab yoxlanılır"><i></i><i></i></span></div>';

const walletPlaceholder='<a class="account-mobile-balance" href="/balans" aria-label="Balans yoxlanılır" aria-busy="true"><span class="account-icon"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 6h16v14H4z M4 6V3h13 M15 11h5v5h-5z"/></svg></span><span class="account-mobile-balance-copy"><small>Balans</small><strong>—</strong></span></a>';

// The page itself never grows on a phone: not from a tap in a field, a double tap or two fingers.
const steady='<style data-steady-page data-shell-persistent>html,html body{touch-action:pan-x pan-y!important}html{-webkit-text-size-adjust:100%;text-size-adjust:100%}@media(max-width:900px),(pointer:coarse){html body :is(input:not([type=checkbox],[type=radio],[type=range],[type=file]),select,textarea){font-size:16px!important}}</style>';
const viewport='<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover">';
const brandFont='<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cinzel:wght@500;600;700&display=swap" data-shell-persistent>';
export const steadyPage=html=>/data-steady-page/.test(html)?html:/<meta\b[^>]*\bname=["']viewport["'][^>]*>/i.test(html)?html.replace(/<meta\b[^>]*\bname=["']viewport["'][^>]*>/i,viewport+steady):html;

export function withStorefrontHead(html){
 const hasHeader=html.includes('class="site-header-tools"');
 const styles=hasHeader?(html.includes('family=Cinzel')?'':brandFont)+'<link rel="stylesheet" href="/account-header.css?v=mobile-wallet-inline-3" data-shell-persistent>':'';
 const page=steadyPage(html).replace(/(href=["'])\/?catalog-card\.css(?:\?[^"']*)?(["'])/g,'$1/catalog-card.css?v=v3a-efab4782db7cb3fd$2').replace(/<link\b[^>]*\brel=["'](?:icon|shortcut icon|apple-touch-icon)["'][^>]*>/gi,'')
  .replace(/<link\b[^>]*\bhref=["']\/?account-header\.css(?:\?[^"']*)?["'][^>]*>/gi,'')
  .replace(/(<meta charset=["'][^"']+["']\s*\/?>)/i,'$1'+icon+styles);
 return hasHeader?page.replace('<div class="site-header-tools">','<div class="site-header-tools">'+placeholder)
  .replace(/(<a\b[^>]*class="[^"]*site-header-brand[^"]*"[^>]*>[\s\S]*?<\/a>)/,'$1'+walletPlaceholder):page;
}
