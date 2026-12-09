/* Shared server/client shortcut identity. Logos add no information beyond the link text. */
(function(root){'use strict';
 const identities={
  netflix:['Netflix','netflix'],
  spotify:['Spotify','spotify'],
  capcut:['CapCut','capcut'],
  prime:['Prime Video','prime'],
  youtube:['YouTube','youtube'],
  hbomax:['HBO Max']
 };
 function select(active,unwrap=(product)=>product){
  return Object.keys(identities).map(id=>active.find(item=>unwrap(item).id===id)).filter(Boolean);
 }
 function presentation(product){
  const id=String(product.id||'');
  const identity=Object.hasOwn(identities,id)?identities[id]:null;
  const title=identity?.[0]||String(product.title||product.seoH1||'Məhsul').replace(/\s+almaq\s*$/i,'').trim()||'Məhsul';
  const brand=identity?.[1]||'other';
  let logo=brand==='other'?String(product.image||''):'/assets/home-shortcuts/'+brand+'.svg';
  if(logo&&!/^(?:https?:)?\/\//i.test(logo)&&!logo.startsWith('/'))logo='/'+logo;
  return {title,brand,logo};
 }
 if(typeof module==='object'&&module.exports)module.exports={presentation,select};else root.MirpanelHomeShortcuts={presentation,select};
})(globalThis);
