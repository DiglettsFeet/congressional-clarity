function quickRead(p,text){
  if(p.c==118 && p.kind==='hr' && p.number==82){
    return `<h3>In plain English</h3><p>Two rules used to reduce Social Security payments for some people who earned pensions from jobs outside Social Security. This law removed both rules. One affected benefits based on a worker’s own earnings. The other affected benefits as a spouse or surviving spouse. The change applies to benefits for January 2024 and later.</p>
      ${linkOut('https://www.govinfo.gov/content/pkg/BILLS-118hr82enr/html/BILLS-118hr82enr.htm','Enrolled text, sections 2–4')}`;
  }
  const simpler=text.replace(/\bprior to\b/gi,'before').replace(/\bsubsequent to\b/gi,'after')
    .replace(/\bpursuant to\b/gi,'under').replace(/\bnot later than\b/gi,'by')
    .replace(/\bin the event that\b/gi,'if').replace(/\bfor the purpose of\b/gi,'for')
    .replace(/\bshall\b/g,'must').replace(/\butilize\b/g,'use')
    .replace(/\bcommence\b/g,'begin').replace(/\bprohibits\b/g,'bans');
  return `<h3>Quick read</h3><p>${esc(simpler)}</p><small>${simpler===text?'CRS summary excerpt':'CRS excerpt with simpler wording'}</small>`;
}
function statusNote(d){
  const x=d.latest?.text||'';
  if(/referred to|read twice and referred/i.test(x))return 'A committee received the proposal for review. That step alone does not approve it.';
  if(/ordered to be reported/i.test(x))return 'A committee agreed to send the measure forward for consideration by the chamber.';
  if(/presented to president/i.test(x))return 'Both chambers agreed on a text and sent it to the president.';
  if(/held at the desk|received in (the )?(house|senate)/i.test(x))return 'The other chamber received the proposal. This step alone does not pass it.';
  if(/passed (the )?(house|senate)/i.test(x))return 'One chamber approved this version. Both must agree on identical language before it can go to the president.';
  return '';
}

const linkOut=(url,label)=>/^https:\/\//i.test(url||'')?`<a target="_blank" rel="noopener" href="${esc(url)}">${esc(label)} ↗</a>`:esc(label);
const billLink=(p,label)=>`<a href="#bill/${Number(p.c)}/${esc(p.kind)}/${Number(p.number)}">${esc(label||prefixes[p.kind]+' '+p.number)}</a>`;
const days=(a,b)=>Math.round((Date.parse(a)-Date.parse(b))/86400000);
function lazy(id,p,view,render){
  const box=$(id), target=box.lastElementChild;
  box.ontoggle=()=>{
    if(!box.open||target.dataset.ready)return;
    load(target,{...p,view},result=>{render(target,result);target.dataset.ready='yes'});
  };
}
function outcome(p,data){
  if(data.laws.length || /became (public|private) law|signed by (the )?president/i.test(data.latest?.text||'')) return 'Became law';
  if(/^(hr|s)$/.test(p.kind)&&p.c<data.current) return 'Congress ended without enactment of this bill';
  return data.latest?.text||'No status available';
}
function relatedTerms(text){
  const words=['cloture','filibuster','recommit','unanimous consent','voice vote','previous question','conference','amendment','reconciliation','veto','appropriation','discharge petition'];
  return words.filter(k=>text.toLowerCase().includes(k)).map(k=>`<a href="#learn/${encodeURIComponent(k)}">${k}</a>`).join(' · ');
}
function renderReader(p,d){
  const t=$('reader'), summary=d.summary.replace(/\s+/g,' ').trim();
  const lines=summary.split(/(?<=[.!?])\s+(?=[A-Z])/);
  const first=lines.findIndex(l=>/\b(this (bill|resolution|act)|would |requires |directs |establishes |eliminates )/i.test(l));
  const short=lines.slice(Math.max(first,0),Math.max(first,0)+2).join(' ');
  const cut=short.length>650?short.slice(0,650).replace(/\s+\S*$/,'')+'…':short;
  const direct=summary&&summary!=='Summary temporarily unavailable.';
  const status=outcome(p,d);
  const actions=d.timeline;
  const other=actions.filter(a=>/voice vote|without objection|unanimous consent|without a recorded vote/i.test(a.text)&&!a.recorded);
  const group=actions.filter(a=>/^(?:passed (?:the )?(?:house|senate)|passed\/agreed|referred to|ordered to be reported|presented to president|became (?:public|private) law|vetoed|on passage |signed by|agreed to in (house|senate)|on motion to suspend the rules and pass|(?:house|senate) (?:concurred|agreed)|received in (?:house|senate))/i.test(a.text));
  const unique=[...new Map(group.map(a=>[a.date+a.text.slice(0,35),a])).values()].reverse();
  const milestones=unique.length>6?[...unique.slice(0,2),...unique.slice(-4)]:unique;
  const terms=relatedTerms(actions.map(a=>a.text).join(' '));
  const event=a=>`<li><time>${esc(a.date)}</time> ${esc(a.text)}${meaning(a.text)}</li>`;
  const people=lines.filter(l=>/people|individual|famil|worker|beneficiar|employee|recipient|veteran|student|eligible|resident|employer|retire|taxpayer|business|agency|tribe|state[s]? (?:that|may|must)/i.test(l));
  const cash=lines.filter(l=>/\$[\d]|appropriat|spending|funding|budget|million|billion|revenue/i.test(l));
  const timing=lines.filter(l=>/effective|takes? effect|appl(?:y|ies) (?:to|after|beginning)|expire|sunset|terminat|beginning (?:on|after)|no later than/i.test(l));
  const changes=lines.filter(l=>/current law|under existing|replac|repeal|eliminat|instead of|previously|increases? |decreases? |extends? |removes? /i.test(l));
  const extracts=(name,items)=>`<h3>${name}</h3>${items.length?items.slice(0,4).map(l=>`<p>${esc(l)}</p>`).join(''):'<p>N/A. Check the text.</p>'}`;
  t.innerHTML=`<div class="brief"><small>AT A GLANCE</small>
    <h3>${esc(status===d.latest?.text?(statusNote(d)||'Read the proposal'):status)}</h3>
    ${direct?quickRead(p,cut)+'<div>Summary version · '+esc(d.summaryDate)+' · '+linkOut(d.url+'/all-info','Source')+'</div>':'<p>No usable CRS summary is available. Check the original text below.</p>'}
    <div class="facts"><div>Introduced<span>${esc(d.introduced||'Unknown')}</span></div><div>Sponsor<span>${esc(d.sponsor||'Unavailable')}</span></div><div>Cosponsors<span>${esc(d.cosponsors??'Unavailable')}</span></div></div></div>
    <p class="links"><a href="#learn">Voting glossary</a> ${terms}</p>
    <details><summary>What changes, who is affected and when?</summary>
    <p>These are selected sentences from the official summary. They may refer to an earlier version. Check the full text for exceptions.</p>
    ${extracts('Changes to look for',changes)}${extracts('People and organizations mentioned',people)}
    ${extracts('Dates and deadlines',timing)}${extracts('Money and funding',cash)}
    <h3>Congressional Budget Office</h3>${d.estimates.map(e=>`<p>${linkOut(e.url,e.title)} · ${esc(e.date)}</p>`).join('')||'<p>No estimate linked in this record. The cost is unknown.</p>'}
    <a href="#learn/appropriation">How authorized amounts differ from actual funding →</a></details>
    <details><summary>Full official summary ${esc(d.summaryDate)}</summary><p>${esc(summary||'No published summary found.')}</p></details>
    <details id="versions"><summary>Read the text, explore provisions &amp; compare versions</summary><div></div></details>
    <details id="refs"><summary>Committees, amendments &amp; related bills</summary><div></div></details>
    ${['hr','s'].includes(p.kind)&&p.c>=117?'<details id="relatives"></details>':''}
    <details id="support"><summary>Cosponsors by party</summary><div></div></details>
    <h2>Legislative progress</h2>
    <ol class="steps"><li><time>${esc(d.introduced||'Date unknown')}</time> Introduced</li>
    ${milestones.map(event).join('')}${d.latest&&!milestones.some(a=>a.text===d.latest.text)?event({date:d.latest.actionDate,text:d.latest.text}):''}</ol>
    <details><summary>Full action history (${actions.length})</summary><ol class="steps">${actions.map(event).join('')}</ol></details>
    <details><summary>Voice votes and consent actions (${other.length})</summary>
    <p>These entries mention consent or a vote without individual names. They may concern procedure. We can’t infer how each member voted.</p><ol class="steps">${other.map(event).join('')}</ol></details>
    <p class="links">${linkOut(d.url+'/all-actions','All actions')} ${linkOut(d.url+'/text','Official text')} <a id="compareCurrent" href="#legislation">Compare with another bill →</a></p>`;
  $('compareCurrent').onclick=()=>{$('finder').comparison=p};
  findRelatives(p,d);
  lazy('support',p,'support',(box,counts)=>{
    box.innerHTML=Object.keys(counts).length?table(['Party','Active cosponsors'],Object.entries(counts).map(([k,n])=>[esc(({R:'Republican',D:'Democratic',I:'Independent'})[k]||k),n])):'No cosponsors listed.';
    box.innerHTML+='<p>A cosponsor can still vote against a later version.</p>';
  });
  lazy('refs',p,'references',(box,res)=>{
    const list=(rows,fn)=>rows===null?'Unavailable from this source.':rows.map(fn).join('')||'None listed.';
    box.innerHTML=`<h3>Committees</h3>${list(res.committees,s=>`<p>${esc(s)}</p>`)}
      <h3>Related measures</h3>${list(res.related,b=>`<p>${billLink(b)} · ${esc(b.title)} <br>${esc(b.links.join(', '))}</p>`)}
      <h3>Amendments</h3>${list(res.amendments,a=>`<article>${linkOut('https://www.congress.gov/amendment/'+ordinal(p.c)+'-congress/'+(a.kind.toLowerCase().startsWith('h')?'house':'senate')+'-amendment/'+a.number,a.kind+' '+a.number)}<p>${esc(a.note)}</p>${esc(a.action)}</article>`)}
      <p>${linkOut(d.url+'/amendments','Amendment records')} · ${linkOut(d.url+'/related-bills','Related bills')}</p>`;
  });
  lazy('versions',p,'versions',(box,rows)=>versionPanel(box,p,d,rows));
}

function versionPanel(box,p,d,rows){
  const versions=rows.filter(v=>v.code).sort(versionOrder);
  const label=v=>[v.date,v.label].filter(Boolean).join(' · ');
  const choices=versions.map((v,i)=>`<option value="${i}">${esc(label(v))}</option>`).join('');
  box.innerHTML=`<h3>Official versions</h3>${rows.map(v=>`<p>${linkOut(v.url,label(v))}</p>`).join('')||'No versions returned.'}`;
  if(!versions.length)return;
  const windows=versions.filter(v=>v.date&&v.code!=='enr').map(v=>{
    const next=d.votes.filter(r=>r.date>=v.date).at(-1);
    if(!next)return null;
    const gap=days(next.date,v.date);
    return [esc(label(v)),esc(next.date)+' · '+esc(next.chamber)+' '+next.roll,gap===0?'Same day':gap+' day'+(gap===1?'':'s')];
  }).filter(Boolean);
  if(windows.length){
    box.innerHTML+=`<details><summary>How close were text dates to recorded votes?</summary>
      <p>Each row uses the next recorded vote on or after the listed date, including procedural votes. A short gap is a reason to compare the text. It does not prove when the version was released, which version members voted on or how long they had to read it.</p>
      <div class="scroll">${table(['Version date','Next vote','Gap'],windows)}</div></details>`;
  }


  box.innerHTML+=`<div class="filters"><label>Read version<select>${choices}</select></label><label>Compare against<select><option value="">No comparison</option>${choices}</select></label><button>Read selected text</button></div><div aria-live="polite"></div>`;
  const [end,start]=box.querySelectorAll('select');
  end.value=versions.length-1;
  const target=box.lastElementChild;
  box.querySelector('button').onclick=async()=>{
    const v=versions[end.value], u=versions[start.value];
    if(v===u){target.textContent='Select two different versions to compare.';return}
    const token=target.token=Symbol();
    target.textContent='Reading GovInfo text…';
    try{
      const [after,before]=await Promise.all([v,u].map(item=>item&&apiData({...p,view:'text',code:item.code})));
      if(target.token!==token)return;
      const vote=d.votes.filter(r=>v.date&&r.date>=v.date).at(-1);
      target.innerHTML=`<p>${linkOut(after.url,label(v))}${before?' compared with '+linkOut(before.url,label(u)):''}</p>`;
      if(vote)target.innerHTML+=`<p>${days(vote.date,v.date)} calendar days from this version’s listed date to the next recorded vote on this measure (${esc(vote.date)}). The vote may concern another version. This interval does not establish review time.</p>`;
      if(before)renderDiff(target,before.body,after.body);
      inspectText(target,after.body);
    }catch(error){target.textContent=error.message}
  };
}

async function apiData(params){
  const response=await fetch('/api/records?'+new URLSearchParams(params));
  const data=await response.json();
  if(!response.ok)throw Error(data.error||'Data unavailable.');
  return data;
}


function paragraphs(body){
  return body.split(/\n\s*\n|\n(?= {0,12}(?:SEC\.|SECTION |TITLE |DIVISION |\([a-z0-9]+\) ))/i)
    .map(s=>s.replace(/\s+/g,' ').trim()).filter(Boolean);
}
function diffGroups(before,after){
  const a=paragraphs(before),b=paragraphs(after),indices=new Map(),groups=[];
  b.forEach((s,i)=>{if(!indices.has(s))indices.set(s,[]);indices.get(s).push(i)});
  let x=0,y=0;
  function gap(i,j){
    if(x!==i||y!==j)groups.push({kind:x===i?'Added':y===j?'Removed':'Changed',old:a.slice(x,i),next:b.slice(y,j)});
  }
  for(let i=0;i<a.length;i++){
    const options=indices.get(a[i]);
    if(!options)continue;
    const j=options.find(v=>v>=y);
    if(j===undefined || (options.length>1 && j!==y))continue;
    gap(i,j);
    const start=i;
    while(i+1<a.length && j+i-start+1<b.length && a[i+1]===b[j+i-start+1])i++;
    x=i+1;y=j+x-start;
    groups.push({kind:'Unchanged',old:[],next:a.slice(start,x)});
  }
  gap(a.length,b.length);
  return groups;
}
function renderDiff(box,oldText,newText){
  const parts=diffGroups(oldText,newText);
  const panel=document.createElement('div');
  panel.innerHTML=`<h3>Changes from comparison text to selected text</h3><p>Matching paragraphs anchor this comparison. Spacing is ignored. Moved text and formatting can appear as changes. Check both originals before relying on a difference.</p>
  <label>Show passages<select>${['Changes','Added','Removed','Changed','Unchanged'].map(s=>'<option>'+s+'</option>').join('')}</select></label><div class="scroll"></div><button>Show more passages</button>`;
  const filter=panel.querySelector('select'),more=panel.querySelector('button'),out=panel.querySelector('div');
  let page;
  function draw(){
    const selected=parts.filter(g=>filter.value==='Changes'?g.kind!=='Unchanged':g.kind===filter.value);
    out.innerHTML=selected.slice(0,50*page).map(g=>`<div class="diff ${g.kind}"><small>${g.kind}</small>
      ${g.old.length?'<del>'+esc(g.old.join('\n'))+'</del>':''}${g.kind==='Unchanged'?esc(g.next.join('\n')):g.next.length?'<ins>'+esc(g.next.join('\n'))+'</ins>':''}</div>`).join('')||'No matching passages.';
    more.hidden=selected.length<=page*50;
  }
  more.onclick=()=>{page++;draw()};
  filter.onchange=()=>{page=1;draw()};filter.onchange();box.append(panel);
}
function inspectText(box,text){
  const chunks=text.split(/(?=^(?:\s{0,8})(?:SEC\. \d|SECTION \d|DIVISION [A-Z]\b|TITLE [IVX]+\b))/m).filter(s=>s.trim());
  const panel=document.createElement('div');
  const categories={
    'All provisions':null,
    'Effective dates and deadlines':/effective date|shall take effect|no later than|after the date|beginning on/i,
    'Expiration and extensions':/expires?|sunset|shall cease|termination date|shall terminate|extended through/i,
    'Authorization of funding':/authoriz.{0,50}appropriat/i,
    'Appropriations':/hereby appropriated|there (?:is|are) appropriated|appropriations? for/i,
    'Changes to existing law':/is amended|is repealed|by striking|by inserting|redesignating/i,
    ...interests
  };
  panel.innerHTML=`<h3>Explore provisions</h3><p>Search within this version. Topics flag matching language, including possible deadlines, funding and sections on other subjects. A match alone cannot establish a legal effect or identify a rider.</p>
  <div class="filters"><label>Topic<select>${Object.keys(categories).map(k=>`<option>${esc(k)}</option>`).join('')}</select></label><label>Find words<input type="search" placeholder="e.g. pension"></label></div><p></p><div class="scroll"></div><button>Show more sections</button>
  <details><summary>Read full version</summary><pre></pre></details>`;
  const [info,list]=[panel.querySelectorAll('p')[1],panel.querySelector('.scroll')];
  const filter=panel.querySelector('select'),input=panel.querySelector('input'),more=panel.querySelector('button');
  panel.insertAdjacentHTML('beforeend',fundingPanel(text));
  const pieces=chunks.map((s,i)=>({s,i,plain:s.replace(/\s+/g,' ').trim()}));
  let page=1;
  function show(){
    const q=input.value.toLowerCase().trim(),re=categories[filter.value];
    const found=pieces.filter(({plain})=>(!q||plain.toLowerCase().includes(q))&&(!re||re.test(plain)));
    info.textContent=found.length+' of '+pieces.length+' text blocks match.';
    list.innerHTML=found.slice(0,page*35).map(({s,plain,i})=>{
      const at=q?plain.toLowerCase().indexOf(q):re?plain.search(re):0;
      return `<details><summary>${esc(plain.slice(0,125))}${plain.length>125?'…':''}</summary>
      ${at>100?'<p>…'+esc(plain.slice(at-65,at+165))+'…</p>':''}<pre>${esc(s)}</pre></details>`;
    }).join('');
    more.hidden=found.length<=page*35;
  }
  filter.onchange=input.oninput=()=>{page=1;show()};more.onclick=()=>{page++;show()};
  panel.querySelector('pre').textContent=text;show();box.append(panel);
}


function versionOrder(a,b){
  // Congress.gov frequently omits the date of the enrolled version.
  return Number(a.code==='enr')-Number(b.code==='enr') || a.date.localeCompare(b.date);
}

function normalizedTitle(title){
  return title.toLowerCase().replace(/\b(of |for )?20\d\d\b/g,'').replace(/[^a-z0-9]+/g,' ').trim();
}
function findRelatives(p,d){
  const node=$('relatives');
  if(!node)return;
  const normalized=normalizedTitle(d.title);
  const chamber=p.kind==='hr'?'s':'hr';
  const targets=[{c:+p.c,kind:chamber},...[+p.c-1,+p.c+1].filter(c=>c>=117&&c<=d.current).map(c=>({c,kind:p.kind}))];
  let page=0, found=0, checked=0;
  const seen=new Set();
  node.innerHTML=`<summary>Find possible companions and reintroductions</summary>
    <p>Compare titles with the other chamber in this Congress and the same chamber in adjacent Congresses since the 117th. A title match is a lead. Check both texts before concluding that a bill returned.</p>
    <button>Check titles</button><p role="status"></p><div></div>`;
  const button=node.querySelector('button'),summary=node.querySelector('[role=status]');
  button.onclick=async()=>{
    button.disabled=true;summary.textContent='Checking titles…';
    const results=await Promise.allSettled(targets.map(t=>apiData({...t,browse:page})));
    const failed=results.some(r=>r.status!=='fulfilled');
    for(const [i,r] of results.entries()){
      if(r.status!=='fulfilled')continue;
      for(const row of r.value.items){
        const t=targets[i],id=[t.c,t.kind,row.number].join('/');
        if(seen.has(id))continue;
        seen.add(id);checked++;
        if(normalized && normalizedTitle(row.title)===normalized){
          found++;
          node.lastElementChild.insertAdjacentHTML('beforeend',`<p>${ordinal(t.c)} · ${billLink({...t,number:row.number})} · ${esc(row.title)}</p>`);
        }
      }
    }
    summary.textContent=`${found} matching titles in ${checked} bills checked. Years and punctuation are ignored. ${failed?'Some records could not load. Retry this batch.':''}`;
    if(!failed)page++;
    button.hidden=!failed&&results.every(r=>!r.value.more);
    button.textContent=failed?'Retry':'Check next batch';button.disabled=false;
  };
}

function fundingPanel(text){
  const rows=paragraphs(text).filter(t=>/appropriat/i.test(t) && /\$[0-9]|million|billion|such sums/i.test(t));
  if(!rows.length)return '';
  const authorizes=[],allocates=[],unclear=[];
  for(const s of rows){
    if(/authorized to be appropriated|authorization of appropriations/i.test(s))authorizes.push(s);
    else if(/hereby appropriated|there (?:is|are) appropriated/i.test(s))allocates.push(s);
    else unclear.push(s);
  }
  function group(title,list){
    return `<details><summary>${title} (${list.length})</summary><div class="scroll">${list.map(t=>'<p>'+esc(t)+'</p>').join('')||'No matching paragraphs.'}</div></details>`;
  }
  return `<h3>Follow the funding</h3>
    <p>These phrases can point to different stages of funding. Check the program, year and conditions before comparing amounts. Proposed amounts may change. Actual payments require separate spending records.</p>
    ${group('Possible authorizations',authorizes)}${group('Possible appropriations',allocates)}${group('Other funding references',unclear)}
    <p class="links"><a href="#learn/appropriation">How funding works</a><a href="https://www.usaspending.gov/search" target="_blank" rel="noopener">Search federal spending ↗</a></p>`;
}

