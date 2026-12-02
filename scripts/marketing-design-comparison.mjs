import fs from 'node:fs';
import {chromium} from 'file:///C:/Users/user/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright/index.mjs';
const source='C:/Users/user/AppData/Local/Temp/codex-clipboard-ee99b71f-a0f1-41ff-adcc-33a1a3658324.png';
const implementation='../../outputs/marketing-consent-20261202/sample-chromium-1440.png';
const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe'});
try{const p=await browser.newPage({viewport:{width:1600,height:750}});await p.setContent(`<html><body style="margin:0;background:#222;color:white;font:16px Arial;display:flex;gap:12px"><section style="width:790px"><p>İstifadəçi nümunəsi</p><img style="width:100%" src="data:image/png;base64,${fs.readFileSync(source).toString('base64')}"></section><section style="width:790px"><p>İşlək komponent — sınaq hesabı</p><img style="width:100%" src="data:image/png;base64,${fs.readFileSync(implementation).toString('base64')}"></section></body></html>`);await p.screenshot({path:'../../outputs/marketing-consent-20261202/design-comparison.png',fullPage:true});}finally{await browser.close();}
