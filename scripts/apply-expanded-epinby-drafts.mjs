import fs from 'node:fs';import {expandedDrafts} from './expanded-epinby-drafts.mjs';
const source=fs.readFileSync('app.js','utf8'),match=/const DATA = (\{[\s\S]*?\n\});/.exec(source);if(!match)throw Error('Missing catalogue');
const data=JSON.parse(match[1]),manifest=JSON.parse(fs.readFileSync('catalog/epinby-expanded-20261130.json','utf8')),result=expandedDrafts(data.products,manifest);
if(result.report.some(x=>x.added||x.newProduct)||process.argv.includes('--format')){
 const start=source.indexOf('"products"',match.index),open=source.indexOf('[',start);let depth=0,string=false,escape=false,end=-1;
 for(let i=open;i<source.length;i++){const c=source[i];if(string){if(escape)escape=false;else if(c==='\\')escape=true;else if(c==='"')string=false;}else if(c==='"')string=true;else if(c==='[')depth++;else if(c===']'&&!--depth){end=i;break;}}
 if(end<0)throw Error('Products boundary missing');
 const formatted=JSON.stringify(result.products,null,2).split('\n').map((line,i)=>i?'  '+line:line).join('\n');
 fs.writeFileSync('app.js',source.slice(0,open)+formatted+source.slice(end+1));
}
console.log(JSON.stringify(result.report,null,2));
