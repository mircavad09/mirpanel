const form=document.getElementById('loginForm'),errorBox=document.getElementById('loginError'),button=document.getElementById('loginBtn');
form.addEventListener('submit',async e=>{
 e.preventDefault();if(button.disabled)return;errorBox.textContent='';button.disabled=true;button.textContent='Yoxlanılır...';
 try{
  const r=await fetch('/api/team/login',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({login:document.getElementById('username').value,password:document.getElementById('password').value})});
  const d=await r.json().catch(()=>({}));
  if(!r.ok)throw Error(d.error||'Giriş alınmadı.');
  location.replace('/team');
 }catch(err){errorBox.textContent=err.message||'Giriş alınmadı.';}
 finally{button.disabled=false;button.textContent='Daxil ol';}
});
