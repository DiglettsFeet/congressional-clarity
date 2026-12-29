const $ = id => document.getElementById(id);
const states=Object.keys(statePaths);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => '&#'+c.charCodeAt(0)+';');
const options = states.map(s=>'<option>'+s+'</option>').join('');
$('state').innerHTML = options;
$('state').value = 'GA';

const stateLabel=code=>statePaths[code].split('-').map(word=>word==='of'?word:word==='us'?'U.S.':word[0].toUpperCase()+word.slice(1)).join(' ');
$('stateLinks').innerHTML=states.map(code=>`<a href="${statePath(code)}">${stateLabel(code)}</a>`).join('');
const initialData=$('preloaded')?JSON.parse($('preloaded').textContent):null;
$('preloaded')?.remove();
const knownMembers=new Map();
if(initialData?.data?.id)knownMembers.set(initialData.path.slice(9),initialData.data.id);
let firstView=true;
function updateMetadata(path,description){
  const canonical=document.querySelector('link[rel="canonical"]');
  const schema=document.querySelector('script[type="application/ld+json"]');
  canonical.href='https://congressionalclarity.org'+path;
  document.querySelector('meta[name="description"]').content=description.slice(0,168);
  schema.textContent=JSON.stringify({'@context':'https://schema.org','@type':path==='/'?'WebSite':'WebPage',
    name:path==='/'?'Congressional Clarity':document.title,url:canonical.href,description:description.slice(0,168)});
}
function navigate(path){
  if(location.pathname!==path)history.pushState(null,'',path);
  page();
}
function page(){
  const old=legacyPath(location.hash);
  const path=old||(location.pathname==='/transparency'?'/legislation':location.pathname.replace(/\/$/,'')||'/');
  if(old||path!==location.pathname)history.replaceState(null,'',path+location.search);
  const {section:current,state,member,bill:billRoute,topic}=route(path);
  const tab=current==='profile'?'members':current;
  const keepHead=firstView&&new URL(document.querySelector('link[rel="canonical"]').href).pathname===path;
  firstView=false;
  const title={bills:'Floor votes',members:'Members',profile:'Member profile',learn:'Learn',about:'About',legislation:'Legislation'};
  if(!keepHead){
    document.title=(state?stateLabel(state)+' delegation':topic||title[current])+' · Congressional Clarity';
    updateMetadata(path,state?'View the '+stateLabel(state)+' congressional delegation and voting records.':
      topic?'Learn about '+topic+' in Congress.':{
        bills:'Read bills and see how members of Congress voted.',members:'Find your current senators and representatives.',
        learn:'Explore the legislative process, government and voting rules.',about:'Explore congressional sources and coverage.',
        legislation:'Find bill summaries, compare legislation and read recorded votes.',profile:'Read congressional service and voting history.'
      }[current]);
  }
  document.querySelectorAll('section').forEach(s=>s.hidden=s.id!==current);
  document.querySelectorAll('nav a').forEach(a=>a.toggleAttribute('aria-current',a.pathname===(tab==='bills'?'/':'/'+tab)));
  if(current==='learn') learnPage(topic);
  const returning=current==='legislation'&&!billRoute&&!$('billPage').hidden&&$('finder').hasResults;
  $('finder').hidden=current!=='legislation'||!!billRoute;
  $('billPage').hidden=!billRoute;
  if(billRoute){
    const [,c,kind,number]=billRoute;
    $('returnSearch').textContent=$('finder').hasResults?'← Back to results':'← Search legislation';
    openBill(c,kind,number);
  }else{
    $('results').token=null;
    $('results').replaceChildren();
    if(current==='legislation') explorer();
  }
  if(current==='bills') recentActions();
  $('bio').token=null;
  if(member){
    $('back').href='/members';
    openMember(member);
  }else if(state){
    $('state').value=state;
    if($('people').dataset.state!==state)delegation(state);
  }
  $('initial')?.remove();
  window.scrollTo(0,returning?$('finder').returnY||0:0);
  if(current==='legislation'&&!billRoute&&$('finder').comparison){
    const {c,kind,number}=$('finder').comparison;
    $('finder').comparison=null;
    prepareComparison(c,kind,number);
  }
}


async function load(target, params, render){
  const token = target.token = Symbol();
  target.textContent='Loading official records…';
  try {
    if(initialData?.path===location.pathname && initialData.data &&
       (target===$('results')||target===$('people')||target===$('bio'))){
      const data=initialData.data;
      initialData.data=null;
      render(data);
      return;
    }
    const response=await fetch('/api/records?'+new URLSearchParams(params));
    const data=await response.json();
    if(!response.ok) throw Error(data.error || 'Failed to load records.');
    if(target.token===token) render(data);
  } catch(error){
    if(target.token===token) target.textContent=error.message;
  }
}

function table(columns, rows){
  return '<table><thead><tr>'+columns.map(c=>'<th>'+c+'</th>').join('')+
    '</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(x=>'<td>'+x+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
}

function meaning(question,chamber){
  const explanation=explainVote(question,chamber);
  if(!explanation)return '';
  return '<span class="meaning">('+esc(explanation)+')</span>';
}

function rollCall(target, data, chamber){
  target.innerHTML=`<h2>${esc(data.question)} · ${esc(data.result)}</h2>${meaning(data.question,chamber)}
    <form><label>Filter by name<input type="search" placeholder="Member name"></label>
    <label>State<select><option value="">All states</option>${options}</select></label></form><div></div>`;
  const form=target.querySelector('form');
  form.onsubmit=e=>e.preventDefault();
  function filter(){
    const [name,state]=form.elements;
    const rows=data.rows.filter(([n,s])=>(!state.value||state.value===s) &&
        n.toLowerCase().includes(name.value.trim().toLowerCase()));
    const counts=new Map();
    for(const row of rows) counts.set(row[3],(counts.get(row[3])||0)+1);
    target.lastElementChild.innerHTML=rows.length ?
      '<p>'+Array.from(counts,([k,v])=>v+' '+esc(k)).join(' · ')+'</p>'+
      table(['Member','State','Party','Vote'], rows.map(([n,s,p,v])=>[esc(n),esc(s),esc(p),
        `<span class="${/^(yea|aye|yes)$/i.test(v)?'yes':/^(nay|no)$/i.test(v)?'no':''}">${esc(v)}</span>`])) :
      '<p>No members match these filters.</p>';
  }
  form.oninput=filter;
  filter();
}

function openBill(c,kind,number){
  const target=$('results');
  const params={c,kind,number};
  load(target,{c,kind,number},data=>{
    if(!document.querySelector('#initial')){
      document.title=prefixes[kind]+" "+number+" · "+data.title+" · Congressional Clarity";
      updateMetadata(location.pathname,prefixes[kind]+' '+number+' · '+data.title+' · '+(data.summary||data.latest?.text||''));
    }
    target.innerHTML=`<small>${ordinal(c)} CONGRESS · ${prefixes[kind]} ${number} · ${esc(data.topic)}</small>
      <h1>${esc(data.title)}</h1><a href="${esc(data.url)}" target="_blank" rel="noopener">View on Congress.gov ↗</a>
      ${data.latest?`<p><b class="latest">Latest action · ${esc(data.latest.actionDate)}</b> ${esc(data.latest.text)}</p>`:''}
      <div id="reader"></div>
      <h2>Recorded votes (${data.votes.length})</h2>
      <p>${data.votes.length?'Read the motion before interpreting a vote. Some votes concern amendments or procedure.':'No recorded floor votes found for this measure.'}</p>`;
    renderReader(params,data);
    for(const v of data.votes){
      const {chamber,session,roll}=v;
      const card=document.createElement('article');
      card.innerHTML=`<small>${esc(chamber)} · ROLL ${esc(roll)} · ${esc(v.date)}</small>
        <p>${esc(v.text)}${meaning(v.text,chamber)}</p><button>Show member votes</button> &nbsp; <a href="${esc(v.url)}">Official XML ↗</a><div hidden></div>`;
      const button=card.querySelector('button'), panel=card.lastElementChild;
      button.onclick=()=>{
        panel.hidden=!panel.hidden;
        button.textContent=panel.hidden?'Show member votes':'Hide member votes';
        if(!panel.hidden && !panel.querySelector('form'))
          load(panel,{c,chamber,session,roll},data=>rollCall(panel,data,chamber));
      };
      target.append(card);
    }
  });
};
function measureId(value){
  return value.toLowerCase().replace(/[.\s]/g,'').match(/^(hr|s|[hs](?:j|con)?res)([1-9]\d{0,4})$/);
}
function submitBill(c,input){
  const found=measureId(input.value);
  input.setCustomValidity(found?'':'Enter a bill type and number, such as H.R. 82.');
  if(!found) return input.reportValidity();
  const [,kind,number]=found;
  navigate('/bill/'+c+'/'+kind+'/'+number);
}
const prefixes={hr:'H.R.',s:'S.',hres:'H.Res.',sres:'S.Res.',hjres:'H.J.Res.',sjres:'S.J.Res.',hconres:'H.Con.Res.',sconres:'S.Con.Res.'};
let feedTime=0, fetching=false;
async function recentActions(){
  if(fetching || Date.now()-feedTime<900000 || $('bills').hidden || document.hidden) return;
  fetching=true;
  feedTime=Date.now();
  const target=$('feed'), filter=$('activity'), more=$('more');
  filter.disabled=true;
  more.hidden=true;
  await load(target,{recent:'current'},records=>{
    if(!records.length) throw Error('No recent actions available.');

    filter.disabled=false;
    if(!records.some(r=>r.stage)) filter.value='all';
    let count=6;
    function draw(){
      const rows=filter.value==='major'?records.filter(r=>r.stage):records;
      target.replaceChildren();
      if(!rows.length) target.textContent='No major actions in this batch. Choose All recent actions to see other updates.';
      for(const r of rows.slice(0,count)){
        const button=document.createElement('a');
        button.href='/bill/'+r.c+'/'+r.kind+'/'+r.number;
        const bill=prefixes[r.kind]+' '+r.number;
        const date=new Date(r.date+'T00:00:00Z').toLocaleDateString('en-US',{year:'numeric',month:'short',day:'numeric',timeZone:'UTC'});
        button.innerHTML=`<small>${esc(date)} · ${esc(r.stage||'Latest action')}</small>
          <strong>${esc(r.title)}</strong><span>${esc(r.text)}</span>
          <span class="openBill">${esc(bill)} · ${ordinal(r.c)} Congress →</span>`;
        target.append(button);
      }
      more.hidden=count>=rows.length;
    }
    filter.onchange=()=>{count=6;draw()};
    more.onclick=()=>{count+=6;draw()};
    draw();
  });
  fetching=false;
  if(filter.disabled){
    more.textContent='Try again';
    more.hidden=false;
    more.onclick=()=>{feedTime=0;more.textContent='Show more actions';recentActions()};
  }
}
document.addEventListener('visibilitychange',recentActions);
setInterval(recentActions,60000);

function seat(state, chamber, district){
  return chamber==='Senate'?'Senate':state+'-'+(Number(district)||'AL');
}
function rememberMember(m){
  const key=memberSlug(m.name)||m.id.toLowerCase();
  if(knownMembers.has(key)&&knownMembers.get(key)!==m.id)knownMembers.set(key,null);
  else knownMembers.set(key,m.id);
  return key;
}
async function openMember(key){
  const target=$('bio');
  let id=/^[a-z]\d{6}$/.test(key)?key.toUpperCase():knownMembers.get(key);
  if(!id){
    const token=target.token=Symbol();
    target.textContent='Finding member…';
    try{
      const directory=await apiData({directory:1});
      if(token!==target.token)return;
      const matches=directory.filter(m=>memberSlug(m.name)===key);
      if(matches.length!==1){
        target.innerHTML=matches.length?'<h1>Choose a member</h1>'+matches.map(m=>
          `<p><a href="/members/${esc(m.id.toLowerCase())}">${esc(m.name)} · ${esc(m.state)} · ${esc(m.id)}</a></p>`).join(''):
          '<p>No current member found at this address. <a href="/members">Browse by state</a></p>';
        return;
      }
      id=matches[0].id;
      knownMembers.set(key,id);
    }catch(e){if(token===target.token)target.textContent=e.message;return}
  }
  load(target,{member:id},m=>{
    $('back').href=statePath(m.state);
    if(!$('initial')){
      document.title=m.name+' · Votes and legislation · Congressional Clarity';
      updateMetadata(location.pathname,'Explore recorded votes by issue and congressional service for '+m.name+' of '+m.state+'.');
    }
    renderProfile(m);
  });
}
function delegation(state){
  const target=$('people');
  delete target.dataset.state;
  load(target,{state},members=>{
    members.sort((a,b)=>Number(b.chamber==='Senate')-Number(a.chamber==='Senate') ||
      Number(a.district||0)-Number(b.district||0) || a.name.localeCompare(b.name));
    members.forEach(rememberMember);
    target.dataset.state=state;
    target.innerHTML=members.length ? table(['Member','Party','Seat'],members.map(m=>[
      `<a href="/members/${knownMembers.get(memberSlug(m.name))?memberSlug(m.name):m.id.toLowerCase()}">${esc(m.name)}</a>`,
      esc(m.party),esc(seat(state,m.chamber,m.district))])) : '<p>No current members returned.</p>';
  });
}
$('directory').onsubmit=e=>{
  e.preventDefault();
  const state=$('state').value;
  if(location.pathname===statePath(state))delegation(state);
  else navigate(statePath(state));
};

const policyLabels={
  'Agriculture and Food':'Agriculture & food',
  'Armed Forces and National Security':'Defense & national security',
  'Economics and Public Finance':'Budget & taxes', Taxation:'Budget & taxes',
  'Labor and Employment':'Education & labor', Education:'Education & labor',
  Energy:'Energy & environment','Environmental Protection':'Energy & environment',
  'Transportation and Public Works':'Transportation & infrastructure',
  Health:'Health care', Immigration:'Immigration & borders',
  'Science, Technology, Communications':'Science & technology'
};
const interests={
  'Veterans’ affairs':/\bveteran|\bVA\b|military famil|PACT Act/i,
  'Immigration & borders':/immigra|border|asylum|alien[s]?\b|deport|laken riley|citizenship/i,
  'Gun policy':/firearm|\bgun[s]?\b|ammunition|concealed carry|assault weapon|safer communities/i,
  'Social Security & retirement':/social security|retirement|\bpension/i,
  'Reproductive rights':/aborti|contracept|reproductive|fertilization|women.s health protection/i,
  'Health care':/health|medicaid|medicare|prescription drug|hospital/i,
  'Technology & privacy':/privacy|artificial intelligence|cyber|digital|internet|broadband|semiconductor|tiktok/i,
  'Transportation & infrastructure':/transportation|aviation|infrastructure|highway|railroad|airport/i,
  'Energy & environment':/energy|oil and gas|climate|environment|emission|clean air|clean water/i,
  'Budget & taxes':/tax|appropriation|budget|spending|debt limit|reconciliation/i,
  'Defense & national security':/defense|military|armed forces|army|navy|air force/i,
  'Agriculture & food':/agricultur|farm|nutrition|food/i,
  'Education & labor':/education|student|school|\blabor|workforce|wage/i,
  'Elections':/election|voting rights|ballot|voter/i
};
function ordinal(c){
  const suffix = c%100>=11 && c%100<=13?'th':({1:'st',2:'nd',3:'rd'}[c%10]||'th');
  return esc(c)+suffix;
}
function renderProfile(m){
  const terms=m.terms.slice().reverse();
  const job=t=>t.chamber==='Senate'?'Senate':'House';
  $('bio').innerHTML=`<div class="identity">
    ${m.image?`<img src="${esc(m.image)}" alt="" referrerpolicy="no-referrer">`:''}
    <div><small>${esc(m.chamber==='Senate'?m.state+' · Senate':seat(m.state,m.chamber,m.district)+' · House')} · ${esc(m.party)}</small>
    <h1>${esc(m.name)}</h1>
    <p>${esc([m.birth?'Born '+m.birth:'','First served in '+m.terms[0].startYear,m.office].filter(Boolean).join(' · '))}</p>
    ${m.website?`<a href="${esc(m.website)}" target="_blank" rel="noopener">Official website ↗</a> &nbsp; `:''}
    <a href="https://bioguide.congress.gov/search/bio/${m.id}" target="_blank" rel="noopener">Full biography ↗</a></div></div>
    <details><summary>Congressional service</summary>${table(['Congress','Years','Seat'],terms.map(t=>[
      ordinal(t.congress),esc(t.startYear)+'–'+esc(t.endYear||'present'),esc(seat(t.stateCode,t.chamber,t.district))]))}</details>
    <h2>Voting record by issue</h2>
    <p>Choose an issue to see matching legislation. Each card highlights a passage vote when available, otherwise the latest motion. Open it for every recorded position.</p>
    <div class="filters"><label>Congress<select id="scope"><option value="">All terms</option>${[...new Set(terms.map(t=>t.congress))].map(c=>`<option value="${esc(c)}">${ordinal(c)}</option>`).join('')}</select></label>
    <label>Search bills and motions<input id="keyword" type="search" placeholder="Bill number or keywords"></label>
    <label>Measures<select id="measures"><option value="">Bills &amp; resolutions</option><option value="bill">Bills only</option><option value="resolution">Resolutions only</option></select></label>
    <label>Vote type<select id="type"><option value="">All recorded motions</option><option value="pass">Passage only</option></select></label></div>
    <div id="progress" role="status"></div><div id="topics"></div>
    <div id="matches"></div>`;
  $('bio').querySelector('img')?.addEventListener('error',e=>e.target.remove());
  const token=$('bio').token;
  const pending=[...new Set(terms.map(t=>t.congress+'-'+job(t)))];
  const total=pending.length, failed=[], collected=[];
  let done=0, selected='', limit=25;
  function draw(){
    const query=$('keyword').value.trim().toLowerCase();
    const filtered=collected.filter(b=>!$('scope').value||b.c===$('scope').value)
      .filter(b=>!$('measures').value || (/^(HR|S)\d/.test(b.number)?'bill':'resolution')===$('measures').value)
      .map(b=>({...b,votes:b.votes.filter(v=>!$('type').value||/on (?:the )?passage|and pass\b|passage of/i.test(v.question))}))
      .filter(b=>b.votes.length && (b.number.toLowerCase().includes(query.replace(/[.\s]/g,'')) ||
        [b.title,...b.votes.flatMap(v=>[v.question,v.text])].join(' ').toLowerCase().includes(query)))
      .sort((a,b)=>String(b.votes[0].date).localeCompare(String(a.votes[0].date)));
    const counts=new Map();
    for(const b of filtered) for(const label of b.labels) counts.set(label,(counts.get(label)||0)+1);
    $('progress').innerHTML=`${done<total?'Loading… ':''}${done-failed.length} of ${total} terms loaded · ${filtered.length} measures · UCLA Voteview${filtered.length?" · Latest match "+esc(filtered[0].votes[0].date):""}`+
      (failed.length?`<p>Partial coverage. ${esc(failed.join(' '))} <button id="retry">Retry</button></p>`:'');
    if($('retry')) $('retry').onclick=()=>load($('bio'),{member:m.id},renderProfile);
    if(selected && selected!=='All measures' && !counts.has(selected)) counts.set(selected,0);
    const categories=[['All measures',filtered.length],...[...counts].sort(([a],[b])=>a.localeCompare(b))];
    $('topics').innerHTML=categories.map(([label,count])=>`<button aria-pressed="${label===selected}">${esc(label)} <span>${count}</span></button>`).join('');
    $('topics').querySelectorAll('button').forEach((button,i)=>button.onclick=()=>{
      selected=categories[i][0];limit=25;draw();$('matches').scrollIntoView({block:'start'});
    });
    const results=selected==='All measures'?filtered:filtered.filter(b=>b.labels.has(selected));
    const matches=$('matches');
    const opened=new Set([...matches.querySelectorAll('details[open]')].map(d=>d.id));
    matches.innerHTML=selected?`<h2>${esc(selected)} (${results.length})</h2>`:'';
    for(const b of results.slice(0,limit)){
      const d=document.createElement('details');
      d.id='vote-'+b.c+b.chamber+b.number;
      d.open=opened.has(d.id);
      const v=b.votes.find(r=>/on (?:the )?passage|and pass\b|passage of/i.test(r.question))||b.votes[0];
      d.innerHTML=`<summary><small>${ordinal(b.c).toUpperCase()} · ${esc(b.chamber)} · ${esc(b.number.replace(/^(HR|S)(?=\d)/,x=>x==='HR'?'H.R. ':'S. '))} · ${esc(v.date)}</small>
        <strong>${esc(b.title||b.number)}</strong>
        <em class="${v.position==='Yea'?'yes':v.position==='Nay'?'no':''}">${esc(v.position)}</em> · ${esc(v.question||'Recorded motion')} ${b.votes.length>1?' · '+b.votes.length+' votes':''}${meaning(v.question,b.chamber)}</summary>
        ${b.votes.map(r=>`<article><b>${esc(r.position)}</b>${esc(r.date)} · ${esc(r.question)}${meaning(r.question,b.chamber)}<p>${esc(r.text)}</p>${r.url?`<a target="_blank" rel="noopener" href="${esc(r.url)}">Official roll call ↗</a>`:''}</article>`).join('')}
        <a class="readerLink" href="/bill/${b.c}/${b.number.replace(/([A-Z]+)([0-9]+)/,(_,k,n)=>k.toLowerCase()+'/'+n)}">Read bill &amp; compare versions →</a> <button>Load bill summary</button> &nbsp; <a href="${esc(b.url)}" target="_blank" rel="noopener">Congress.gov ↗</a><p></p>`;
      d.querySelector('button').onclick=()=>{
        const [,kind,number]=b.number.match(/^([A-Z]+)(\d+)$/);
        load(d.lastElementChild,{c:b.c,kind:kind.toLowerCase(),number},data=>{
          d.lastElementChild.textContent=data.title+' — '+(data.summary||'Summary unavailable.');
        });
      };
      matches.append(d);
    }
    if(results.length>limit){
      const more=document.createElement('button');
      more.textContent='Show 25 more';
      more.onclick=()=>{limit+=25;draw()};
      matches.append(more);
    }
  }
  for(const id of ['scope','keyword','type','measures']) $(id).oninput=()=>{
    if(!selected)selected='All measures';
    limit=25;draw();
  };
  async function worker(){
    while(pending.length && token===$('bio').token && !$('profile').hidden){
      const [history,chamber]=pending.shift().split('-');
      try{
        const response=await fetch('/api/records?'+new URLSearchParams({member:m.id,history,chamber}));
        const data=await response.json();
        if(!response.ok) throw Error(data.error||'No response');
        for(const b of data){
          b.votes.sort((a,b)=>String(b.date).localeCompare(String(a.date)));
          const text=[b.title,...b.votes.map(v=>v.text)].join(' ');
          b.labels=new Set(Object.keys(interests).filter(k=>interests[k].test(text)));
          if(b.topic)b.labels.add(policyLabels[b.topic]||b.topic);
          if(!b.labels.size)b.labels.add('Other / uncategorized');
          collected.push(b);
        }
      }catch(error){failed.push(history+' '+chamber+' · '+error.message)}
      done++;
      if(token===$('bio').token) draw();
    }
  }
  draw();worker();worker();
}
$('number').oninput=()=>$('number').setCustomValidity('');
$('search').onsubmit=e=>{e.preventDefault();submitBill($('term').value,$('number'))};
$('finder').onclick=e=>{
  if(e.target.closest('a[href^="/bill/"]'))$('finder').returnY=window.scrollY;
};
document.addEventListener('click',e=>{
  if(e.defaultPrevented||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;
  const a=e.target.closest('a[href^="/"]');
  if(!a||a.origin!==location.origin||a.target||a.hasAttribute('download'))return;
  e.preventDefault();
  navigate(a.pathname);
});
window.onpopstate=page;
window.onhashchange=()=>{if(legacyPath(location.hash))page()};
page();

