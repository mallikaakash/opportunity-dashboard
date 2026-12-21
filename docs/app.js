'use strict';
const $=id=>document.getElementById(id);
const el=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n};
let data=[],filtered=[],view='all';
async function load(name,key){
  const resp=await fetch(name+'.bin',{cache:'no-store'});
  if(!resp.ok)throw Error('missing');
  const bytes=new Uint8Array(await resp.arrayBuffer());
  const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12),additionalData:new TextEncoder().encode(name)},key,bytes.slice(12));
  const rows=JSON.parse(new TextDecoder().decode(plain));
  return Promise.all(rows.map(async r=>{
    r.agent=name==='general'?'General':'Research';
    const hash=await crypto.subtle.sign('HMAC',markKey,new TextEncoder().encode(r.url+'|'+r.title));
    r.id='fn-'+Array.from(new Uint8Array(hash)).join('-');
    return r;
  }));
}
async function unlock(value){
  const response=await fetch('unlock.bin',{cache:'no-store'});
  if(!response.ok)throw Error('Missing key envelope');
  const box=new Uint8Array(await response.arrayBuffer());
  const password=await crypto.subtle.importKey('raw',new TextEncoder().encode(value),'PBKDF2',false,['deriveKey']);
  const wrappingKey=await crypto.subtle.deriveKey(
    {name:'PBKDF2',salt:box.slice(0,16),iterations:1200000,hash:'SHA-256'},
    password,{name:'AES-GCM',length:256},false,['decrypt']);
  return new Uint8Array(await crypto.subtle.decrypt(
    {name:'AES-GCM',iv:box.slice(16,28)},wrappingKey,box.slice(28)));
}
let markKey;
$('gate').onsubmit=async e=>{
  e.preventDefault();
  const value=$('key').value.trim();
  $('error').textContent='Unlocking…';
  try{
    const bytes=await unlock(value);
    const k=await crypto.subtle.importKey('raw',bytes,'AES-GCM',false,['decrypt']);
    markKey=await crypto.subtle.importKey('raw',bytes,{name:'HMAC',hash:'SHA-256'},false,['sign']);
    const feeds=await Promise.all(['general','research'].map(n=>load(n,k)));
    data=feeds.flat();markKey=null;
    $('summary').textContent=feeds.map((feed,i)=>(i?'Research':'General')+' · '+(feed.length?feed.length+' records through '+feed.map(r=>r.date).sort().at(-1):'Awaiting first report')).join('     /     ');
    for(const c of [...new Set(data.map(r=>r.category))].sort())$('category').add(new Option(c,c));
    $('gate').hidden=true;$('key').value='';$('lock').hidden=false;document.querySelector('main').hidden=false;render();
  }catch{$('error').textContent='Could not unlock. Check your passphrase and connection.'}
};
$('lock').onclick=()=>location.reload();
function detail(r){
  const d=document.querySelector('dialog'),s=d.querySelector('section');
  s.replaceChildren(el('small',r.agent+' · '+r.date),el('h2',r.title));
  const labels={a:'Aakash',v:'Violina',fit:'Assessment',benefit:'Benefits',evidence:'Source excerpt',action:'Next step',idea:'Suggested research direction'};
  for(const [k,v] of Object.entries(r)){
    if(['id','date','agent','title','url','apply'].includes(k)||!v||v==='unknown')continue;
    s.append(el('strong',labels[k]||k[0].toUpperCase()+k.slice(1)),el('p',v));
  }
  for(const url of new Set([r.url,r.apply])){
    if(!/^https:\/\//i.test(url))continue;
    const a=el('a',url===r.url?'Open source ↗':'Apply ↗');
    a.href=url;a.target='_blank';a.rel='noopener noreferrer';s.append(a,el('br',''));
  }
  d.showModal();
}
function render(){
  const val=id=>$(id).value;
  filtered=data.filter(r=>{
    const saved=localStorage.getItem(r.id)||'';
    if(view==='all'&&(!['Shortlist','open'].includes(r.status)||saved==='Ignored'))return false;
    if(view==='review'&&!['Review','uncertain','future'].includes(r.status))return false;
    if(view==='saved'&&!['Interested','Applied'].includes(saved))return false;
    if(val('progress')&&saved!==val('progress'))return false;
    if(val('from')&&r.date<val('from')||val('to')&&r.date>val('to'))return false;
    if(val('agent')&&r.agent!==val('agent')||val('category')&&r.category!==val('category'))return false;
    if(val('score')&&Number(r.score||0)<Number(val('score')))return false;
    const p=val('person');
    if(p==='a'&&r.a!=='yes'||p==='v'&&!['yes','Likely eligible','Confirmed eligible'].includes(r.v))return false;
    if(p==='check'&&![r.a,r.v].some(v=>/check|requires confirmation/i.test(v)))return false;
    return Object.values(r).join(' ').toLowerCase().includes(val('q').trim().toLowerCase());
  });
  filtered.sort((a,b)=>({Oldest:a.date.localeCompare(b.date),Title:a.title.localeCompare(b.title),
    'Highest score':Number(b.score||0)-Number(a.score||0)}[val('sort')]??b.date.localeCompare(a.date)));
  $('count').textContent=filtered.length+' records';$('export').disabled=!filtered.length;
  $('list').replaceChildren();
  if(!filtered.length)$('list').append(el('p','No records in this view. Try All records or reset filters.'));
  for(const r of filtered){
    const row=el('article','');row.className='row';
    const body=el('div',''),button=el('button',r.title);button.className='title';button.onclick=()=>detail(r);
    body.append(button,el('span',[r.agent,r.date,r.category,r.status].join(' · ')));
    const due=el('span',r.deadline||'Deadline unknown');due.className='due';
    const select=el('select','');select.setAttribute('aria-label','Progress for '+r.title);
    for(const s of ['','Interested','Applied','Ignored'])select.add(new Option(s||'Set status',s));
    select.value=localStorage.getItem(r.id)||'';
    select.onchange=()=>{localStorage.setItem(r.id,select.value);render()};
    row.append(el('b',r.score||'—'),body,due,select);$('list').append(row);
  }
}
document.querySelectorAll('nav button').forEach(btn=>btn.onclick=()=>{
  document.querySelector('.selected').classList.remove('selected');btn.classList.add('selected');view=btn.dataset.view;render();
});
$('filters').oninput=render;$('filters').onreset=()=>setTimeout(render,0);$('filters').onsubmit=e=>e.preventDefault();
$('export').onclick=()=>{
  const keys=[...new Set(filtered.flatMap(r=>Object.keys(r)))].filter(k=>k!=='id').concat('progress');
  const quote=x=>'"'+String(x??'').replace(/^\s*[=+@-]/,"'$&").replaceAll('"','""')+'"';
  const lines=[keys,...filtered.map(r=>keys.map(k=>k==='progress'?localStorage.getItem(r.id):r[k]))];
  const a=el('a','');a.href=URL.createObjectURL(new Blob(['\ufeff'+lines.map(r=>r.map(quote).join(',')).join('\r\n')],{type:'text/csv'}));
  a.download='fieldnotes.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
