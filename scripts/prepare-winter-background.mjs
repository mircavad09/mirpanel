import fs from 'node:fs';
import sharp from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/sharp/dist/index.mjs';
const source='C:/Users/user/Documents/Codex/2026-10-25/salam-h-r-vaxt-n-xeyirli/outputs/winter-assets-20261129/';
fs.mkdirSync('assets/winter',{recursive:true});
await sharp(source+'mirpanel-winter-background.png').webp({quality:83,effort:6}).toFile('assets/winter/background-20261129.webp');
console.log(JSON.stringify({backgroundBytes:fs.statSync('assets/winter/background-20261129.webp').size,originalsPreserved:true,characterAnimation:'not generated; no static-flight substitute'}));
