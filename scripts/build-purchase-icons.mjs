// Small delivery-only thumbnails from tracked catalog originals. No network.
import {mkdir,readFile,stat} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {extractAdminState} from '../mirpanel-admin/core.mjs';

const {products}=extractAdminState(await readFile('app.js','utf8'));
const brands=new Set(['netflix-sexsi','netflix-umumi','spotify-premium','capcut-pro','amazon-prime-video','youtube-premium']);
await mkdir('assets/purchase-icons',{recursive:true});
for(const product of products){
 const slug=String(product.seoSlug||product.id).replace(/-almaq$/,'');
 if(product.active===false||product.hidden===true||brands.has(slug)||!/^[a-z0-9_-]+$/.test(slug))continue;
 const url=new URL(product.image||'','https://mirpanel.com');
 if(url.hostname!=='mirpanel.com'||!/^\/(?:uploads|assets)\/[a-z0-9_./-]+\.(?:png|jpe?g|webp)$/i.test(url.pathname))continue;
 const source=url.pathname.slice(1);
 if(!(await stat(source).catch(()=>null))?.isFile())continue;
 const run=spawnSync('ffmpeg',['-v','error','-y','-i',source,'-vf','scale=100:56:force_original_aspect_ratio=decrease','-frames:v','1','-c:v','libwebp','-quality','82','assets/purchase-icons/'+slug+'.webp'],{stdio:'inherit'});
 if(run.status!==0)throw run.error||Error('Thumbnail failed: '+slug);
}
