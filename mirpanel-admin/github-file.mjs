import {gitBlob} from './runtime-catalog.mjs';

const invalid=()=>Object.assign(Error('Mənbə faylı tam və düzgün oxunmadı. Qaralamanız qorunur; yenidən cəhd edin.'),{status:502,code:'GITHUB_FILE_INVALID'});
// Contents API omits content above 1 MB. Read the exact immutable blob, not a
// mutable download URL, and verify its bytes before any catalog parsing/writing.
export async function decodeGithubFile(file,{github,repo}={}){
 if(!file||file.type!=='file'||!/^[a-f0-9]{40}$/.test(file.sha)||!Number.isSafeInteger(file.size)||file.size<1||file.size>12_000_000)throw invalid();
 let blob=file;
 if(file.encoding==='none'&&(file.content===''||file.content==null)){
  blob=await github(`/repos/${repo}/git/blobs/${file.sha}`);
 }
 if(!blob||blob.encoding!=='base64'||typeof blob.content!=='string'||blob.sha!==file.sha||blob.size!==file.size)throw invalid();
 const encoded=blob.content.replace(/\s/g,'');
 if(!encoded||!(/^[A-Za-z0-9+/]*={0,2}$/.test(encoded))||encoded.length%4!==0)throw invalid();
 const bytes=Buffer.from(encoded,'base64'),source=bytes.toString('utf8');
 if(bytes.length!==file.size||!bytes.equals(Buffer.from(source,'utf8'))||gitBlob(source)!==file.sha)throw invalid();
 return {sha:file.sha,source};
}
