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
    r.owner=name==='general'?'Shared':(r.owner||'Violina');
    const hash=await crypto.subtle.sign('HMAC',markKey,new TextEncoder().encode((r.owner==='Aakash'?'Aakash|':'')+r.url+'|'+r.title));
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
    $('summary').textContent=['Shared','Aakash','Violina'].map(person=>{
      const rows=data.filter(r=>r.owner===person);
      return (person==='Shared'?'General':person)+' · '+(rows.length?rows.length+' records through '+formatDate(rows.map(r=>r.date).sort().at(-1)):'Awaiting first report');
    }).join('   /   ');
    for(const day of [...new Set(data.map(r=>r.date))].sort().reverse())$('date').add(new Option(formatDate(day),day));
    $('gate').hidden=true;$('key').value='';$('lock').hidden=false;document.querySelector('main').hidden=false;render();
  }catch{$('error').textContent='Could not unlock. Check your passphrase and connection.'}
};
$('lock').onclick=()=>location.reload();
function formatDate(day){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return day;
  return new Date(day+'T00:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
}
function emailLink(address){
  if(!/^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(address))return null;
  const link=el('a',address);
  link.href='mailto:'+address;
  link.className='contact';
  return link;
}
const sources={contactSource:'Contact directory',rulesUrl:'Admission requirements',cycleUrl:'Application dates',projectUrl:'Research projects'};
function latestLabs(rows){
  const labs=new Map();
  for(const r of rows){
    // A publications subpage and the lab home page can describe the same team.
    const key=r.owner+'|'+r.url.replace(/\/(publications\/?)?$/,'');
    const old=labs.get(key);
    if(!old||r.date>old.date||r.date===old.date&&r.contact&&!old.contact)labs.set(key,r);
  }
  return [...labs.values()];
}
function detail(r){
  const d=document.querySelector('dialog'),s=d.querySelector('section');
  s.replaceChildren(el('small',r.owner+' · '+r.agent+' · '+r.date),el('h2',r.title));
  const labels={recruitmentEvidence:'Hiring notice excerpt',project:'Project or research area',kind:'Type',alignment:'Research alignment / 30',deadlineEvidence:'Deadline source',requirements:'Eligibility rules',recruitment:'Recruitment status',a:'Aakash',v:'Violina',fit:'Assessment',benefit:'Benefits',evidence:'Source excerpt',action:'Next step',idea:'Suggested research direction'};
  for(const [k,v] of Object.entries(r)){
    if(Object.hasOwn(sources,k)||['id','date','agent','owner','title','url','apply'].includes(k)||!v||v==='unknown')continue;
    s.append(el('strong',labels[k]||k[0].toUpperCase()+k.slice(1)),k==='contact'&&emailLink(v)||el('p',v));
  }
  const links=new Map([[r.url,'Open source']]);
  if(r.apply&&r.apply!==r.url)links.set(r.apply,'Apply');
  for(const [key,label] of Object.entries(sources))if(!links.has(r[key]))links.set(r[key],label);
  for(const [url,label] of links){
    if(!/^https:\/\//i.test(url))continue;
    const a=el('a',label+' ↗');
    a.href=url;a.target='_blank';a.rel='noopener noreferrer';s.append(a,el('br',''));
  }
  const select=el('select','');
  for(const option of ['','Interested','Applied','Ignored'])select.add(new Option(option||'No status',option));
  select.value=localStorage.getItem(r.id)||'';
  select.onchange=()=>{localStorage.setItem(r.id,select.value);render()};
  const label=el('label','Progress · saved on this browser');label.append(select);s.append(label);
  d.showModal();
}
function render(){
  const val=id=>$(id).value;
  const pool=view==='labs'&&!val('date')?latestLabs(data.filter(r=>r.kind==='Lab or team')):data;
  filtered=pool.filter(r=>{
    const saved=localStorage.getItem(r.id)||'';
    if(['closed','ineligible'].includes(r.status))return false;
    if(/students? only|student[- ]only|must be (currently )?enrolled|current student status required|student travel grant|student research competition|doctoral consortium/i.test([r.title,r.requirements,r.fit].join(' ')))return false;
    if(view==='labs'&&r.kind!=='Lab or team')return false;
    if(view==='calls'&&!/shared task|challenge|competition|workshop|open task|call for (papers|participation)|hackathon/i.test([r.title,r.kind,r.category].join(' ')))return false;
    if(view==='all'&&(!['Shortlist','open'].includes(r.status)||saved==='Ignored'))return false;
    if(view==='review'&&!['Review','uncertain','future'].includes(r.status))return false;
    if(view==='saved'&&!['Interested','Applied'].includes(saved))return false;
    if(val('date')&&r.date!==val('date')||val('agent')&&r.agent!==val('agent')&&r.owner!==val('agent'))return false;
    return Object.values(r).join(' ').toLowerCase().includes(val('q').trim().toLowerCase());
  });
  const priority=r=>r.status==='open'||r.status==='Shortlist'?1:0;
  const hiring=r=>({Recruiting:4,'Hiring notice':3,'Standing invitation':2,'Undated call':2,'Planned hiring':1}[r.recruitment]||0);
  filtered.sort((a,b)=>(view==='labs'?hiring(b)-hiring(a)||Number(b.alignment||0)-Number(a.alignment||0):
    view==='calls'?priority(b)-priority(a):0)||b.date.localeCompare(a.date)||Number(b.score||0)-Number(a.score||0));
  $('count').textContent=filtered.length;
  $('export').disabled=!filtered.length;
  const list=$('list');list.replaceChildren();
  if(!filtered.length){
    list.append(el('p',view==='saved'?'Bookmark an opportunity to see it here.':'No matches. Try another date, agent or search.'));
    return;
  }
  const header=el('div','');header.className='columns';
  for(const title of ['Opportunity',view==='labs'?'Recruitment':'Deadline',view==='labs'?'Fit / 30':'Score',''])header.append(el('span',title));
  list.append(header);
  for(const r of filtered){
    const row=el('article','');row.className='row';
    const body=el('div',''),button=el('button',r.title);button.className='title';button.onclick=()=>detail(r);
    const saved=localStorage.getItem(r.id)||'';
    const needsCheck=[r.a,r.v].some(v=>/check|requires confirmation/i.test(v));
    const meta=el('span',[r.category,r.location&&r.location!=='unknown'?r.location:'',saved].filter(Boolean).join('  ·  '));
    const tag=el('span',r.owner==='Shared'?'General':r.owner);
    tag.className='tag '+r.owner.toLowerCase();
    meta.prepend(tag);
    body.append(button,meta);
    if(view==='labs'){
      const summary=r.project&&r.project!=='unknown'?r.project:r.fit;
      if(summary)body.append(el('p',summary));
      if(r.role&&r.role!=='unknown')meta.append(' · '+r.role);
      const contact=emailLink(r.contact);
      if(contact)body.append(contact);
    }
    const due=el('span',r.agent==='Research'&&r.status==='Review'?'Unverified lead':!r.deadline||/unknown|unconfirmed/i.test(r.deadline)?'Unconfirmed':formatDate(r.deadline));
    due.className='due';
    if(view==='labs'){
      due.textContent=(!r.recruitment||r.recruitment==='unknown')?'No verified opening':r.recruitment;
      due.append(el('small','Checked '+formatDate(r.date)));
    }else if(view==='calls')due.append(el('small',r.status==='open'?'Open':r.status==='future'?'Upcoming':'Check status'));
    else if(needsCheck)due.append(el('small','Check eligibility'));
    const star=el('button','');star.className='save';
    const on=['Interested','Applied'].includes(saved);
    star.setAttribute('aria-pressed',String(on));
    star.title=saved==='Applied'?'Edit progress':on?'Remove bookmark':'Save opportunity';
    star.setAttribute('aria-label',star.title+' · '+r.title);
    star.innerHTML='<svg width="18" height="21" viewBox="0 0 18 21" aria-hidden="true"><path d="M3 2h12v17l-6-4-6 4Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>';
    star.onclick=()=>{
      if(saved==='Applied'){detail(r);return}
      localStorage.setItem(r.id,on?'':'Interested');render();
    };
    const score=el('b',(view==='labs'?r.alignment:r.score)||'—');score.title=view==='labs'?'Research alignment out of 30':'Relevance out of 100';
    row.append(body,due,score,star);list.append(row);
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
