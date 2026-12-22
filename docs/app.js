{
const $=id=>document.getElementById(id), all=s=>document.querySelectorAll(s);
const FIELDS=['version','daw','system','graphics','audio'];
const T={
 fr:{problem:['Un bug dans Nebula ?','Dis-nous ce qui s\'est passé. Pas de compte à créer, et tu peux écrire en français ou en anglais.','Que s\'est-il passé ?'],
     idea:['Ton avis sur Nebula','Ce qui te plaît, ce qui manque, ce qui n\'est pas clair. Pas de compte à créer, en français ou en anglais.','Ton avis ou ton idée'],
     filled:'Rempli par le plugin. Corrige ou efface ce que tu veux.',empty:'Facultatif, mais ça aide beaucoup.',
     reply:'On te répondra à l\'e-mail que tu as laissé.',none:'On lit tout, même sans pouvoir te répondre.',lost:'Ton message est bien arrivé, mais pas ton e-mail. Si tu veux une réponse, redonne-le dans un nouveau message.',send:'Envoyer',sending:'Envoi…',soon:'Ouvre bientôt',copy:'Copier mon message',copied:'Copié',nocopy:'Copie impossible'},
 en:{problem:['A bug in Nebula?','Tell us what happened. No account needed, and you can write in English or French.','What happened?'],
     idea:['Your thoughts on Nebula','What you like, what is missing, what is unclear. No account needed, in English or French.','Your opinion or your idea'],
     filled:'Filled in by the plugin. Change or clear anything you want.',empty:'Optional, but it helps a lot.',
     reply:'We will answer at the email you left.',none:'We read everything, even when we can\'t answer.',lost:'Your message arrived, but not your email. If you want an answer, leave it again in a new message.',send:'Send',sending:'Sending…',soon:'Opening soon',copy:'Copy my message',copied:'Copied',nocopy:'Could not copy'}};
let lang=(navigator.language||'fr').startsWith('fr')?'fr':'en', tab='problem', filled=false, sending=false, after='none';
for(const e of all('[data-en]')) e.dataset.fr=e.textContent;

function draw(){
  const t=T[lang];
  document.documentElement.lang=lang;
  for(const e of all('[data-en]')) e.textContent=e.dataset[lang];
  $('lang').textContent=lang==='fr'?'English':'Français'; $('lang').lang=lang==='fr'?'en':'fr';
  [$('title').textContent,$('intro').textContent,$('message-label').textContent]=t[tab];
  $('setup-note').textContent=filled?t.filled:t.empty;
  $('done-text').textContent=t[after];
  $('send').textContent=!CONFIG.relay?t.soon:sending?t.sending:t.send; $('send').disabled=sending||!CONFIG.relay;
  $('copy').textContent=t.copy;
  for(const e of all('[data-for]')) e.hidden=e.dataset.for!==tab;
  for(const n of ['problem','idea']){const b=$(n+'-tab');b.setAttribute('aria-selected',n===tab);b.tabIndex=n===tab?0:-1}
  $('panel').setAttribute('aria-labelledby',tab+'-tab');
}
function show(done){$('form').hidden=done;$('done').hidden=!done}
function pick(name){if(sending) return; tab=name;show(false);$('fail').hidden=true;invalid('message',false);draw()}
function invalid(id,bad){$(id).setAttribute('aria-invalid',bad);$(id+'-err').hidden=!bad}
function fill(values){for(const f of FIELDS)$(f).value=values[f]||''}

// The plugin opens #problem or #idea, followed by &version=...&daw=... The part after # never reaches the web server.
function read(){
  let hash=location.hash.slice(1); try{hash=decodeURIComponent(hash)}catch{}
  const at=hash.indexOf('&'), name=at<0?hash:hash.slice(0,at);
  if(name!=='problem'&&name!=='idea') return;
  if(at>=0){fill(Object.fromEntries(new URLSearchParams(hash.slice(at+1))));filled=true}
  pick(name);
}
function text(){
  const often=document.querySelector('[name=often]:checked');
  const lines=[$(tab+'-tab').textContent,'',$('message').value,''];
  if(tab==='problem'&&often) lines.push(often.nextElementSibling.textContent);
  if(tab==='idea'&&$('used').value) lines.push($('used').value);
  for(const f of tab==='problem'?FIELDS:['version']) if($(f).value) lines.push(document.querySelector(`label[for=${f}]`).textContent+': '+$(f).value);
  return lines.join('\n');
}
$('lang').onclick=()=>{lang=lang==='fr'?'en':'fr';draw()};
for(const n of ['problem','idea']){
  $(n+'-tab').onclick=()=>{pick(n);history.replaceState(null,'','#'+n)};
  $(n+'-tab').onkeydown=e=>{if(/^Arrow(Left|Right)$/.test(e.key)){const o=$((n==='idea'?'problem':'idea')+'-tab');o.click();o.focus()}};
}
// Cloudflare's check, loaded only when someone sends. It stays invisible unless it has a doubt.
let library;
function check(){
  library??=new Promise((yes,no)=>{
    const s=document.createElement('script');
    s.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; s.onload=yes;
    s.onerror=()=>{library=undefined;s.remove();no(new Error('check'))};
    document.head.append(s);
  });
  return library.then(()=>new Promise((yes,no)=>{
    const box=document.createElement('div'); $('check').replaceChildren(box);
    const id=turnstile.render(box,{sitekey:CONFIG.siteKey,execution:'execute',appearance:'interaction-only',language:lang,callback:yes,
      'error-callback':code=>{no(new Error('check-'+code));return true},'timeout-callback':()=>no(new Error('check'))});
    turnstile.execute(id);
  })).finally(()=>$('check').replaceChildren());
}
function content(){
  const data={kind:tab,website:$('website').value};
  for(const id of ['message','email',...(tab==='problem'?FIELDS:['version','used'])]) data[id]=$(id).value;
  const often=document.querySelector('[name=often]:checked'); if(tab==='problem'&&often) data.often=often.value;
  return data;
}
$('form').onsubmit=async e=>{
  e.preventDefault();
  if(sending||!CONFIG.relay) return;
  const noText=!$('message').value.trim(), badMail=!$('email').validity.valid;
  invalid('message',noText);invalid('email',badMail);
  if(noText||badMail) return $(noText?'message':'email').focus();
  const data=content();
  sending=true;$('fail').hidden=true;draw();
  try{
    data.token=await check();
    const reply=await fetch(CONFIG.relay,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data),signal:AbortSignal.timeout(20000)});
    if(!reply.ok) throw new Error((await reply.json().catch(()=>({}))).error||'relay-'+reply.status);
    const {email}=await reply.json();
    after=!data.email?'none':email?'reply':'lost';
    for(const id of ['message','used','email']) $(id).value='';
    for(const r of all('[name=often]')) r.checked=false;
    sending=false;draw();show(true);$('done').focus();
  }catch(error){sending=false;draw();$('code').textContent=/^[\w-]{1,30}$/.test(error.message)?'('+error.message+')':'(network)';$('fail').hidden=false}
};
$('copy').onclick=async()=>{const t=T[lang];try{await navigator.clipboard.writeText(text());$('copy').textContent=t.copied}catch{$('copy').textContent=t.nocopy}};
$('again').onclick=()=>{show(false);$('message').focus()};
$('to-data').onclick=e=>{e.preventDefault();$('data').scrollIntoView()};

$('contact').textContent=CONFIG.contact;$('reach').hidden=!CONFIG.contact;draw();read();addEventListener('hashchange',read);
}
