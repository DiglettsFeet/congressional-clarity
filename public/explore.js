const congressNow=()=>{const d=new Date();return Math.floor((d.getUTCFullYear()-(d<Date.UTC(d.getUTCFullYear(),0,3,17)?1:0)-1789)/2)+1};
const pastTerms=()=>Array.from({length:congressNow()-116},(_,i)=>congressNow()-i);
function matchesView(row,mode,gap){
  const law=/became (?:public|private) law|signed by (the )?president/i.test(row.action);
  if(mode==='ended')return !law;
  if(mode==='quiet')return !law&&row.days>=gap;
  if(mode==='sent')return /received in (house|senate)|held at the desk|passed (the )?(house|senate)|message on .*action sent|read twice and referred/i.test(row.action)&&!law;
  if(mode==='consent')return /voice vote|without objection|unanimous consent/i.test(row.action);
  return true;
}
function explorer(){
  if($('browseForm'))return;
  const terms=pastTerms().map(c=>`<option value="${c}">${ordinal(c)} · ${1787+2*c}–${1788+2*c}</option>`).join('');
  $('transparency').innerHTML=`<small>TRANSPARENCY</small><h1>What happened to a bill?</h1>
    <p>Look for bills that stopped moving or expired. Compare proposals to see where their language appeared again.</p>
    <details id="pair"><summary>Compare bills across Congresses and chambers</summary>
    <p>Choose a pair to look for reused provisions, companion bills or language carried into a larger bill. Try two versions of the Social Security Fairness Act.</p>
    <form class="filters" id="pairForm">${['Earlier','Later'].map((name,i)=>`<label>${name} Congress<select>${terms}</select></label><label>${name} bill<input required value="H.R. 82"></label>`).join('')}<button>Compare bills</button></form>
    <div id="pairResults" aria-live="polite"></div></details>
    <h2>Explore legislation</h2>
    <form class="filters" id="browseForm">
      <label>View<select id="mode"><option value="quiet">Stalled bills</option><option value="ended">Legislative graveyard</option><option value="sent">Between chambers</option><option value="consent">Voice or consent actions</option><option value="all">All bills</option></select></label>
      <label>Congress<select id="browseTerm">${terms}</select></label>
      <label>Origin<select id="origin"><option value="hr">House</option><option value="s">Senate</option></select></label>
      <label>Days without action<select id="gap"><option>90</option><option>180</option><option>365</option></select></label>
      <label>Title or number<input type="search" id="findTitle" placeholder="Filter loaded bills"></label>
      <button>Search</button></form>
    <p id="scopeNote"></p><p id="scan" role="status"></p>
    <div id="review" hidden><h3>Check support and votes</h3>
    <p>Check up to ten matching bills at a time. Only checked bills appear when one of these filters is active. A voice vote may still have occurred.</p>
    <div class="filters"><label>Minimum cosponsors<select id="minimum"><option value="0">Any number</option><option value="100">100 or more</option><option value="half">Sponsor + cosponsors exceed half the chamber</option></select></label>
    <label><input id="biparty" type="checkbox"> Sponsor group includes D and R</label>
    <label><input id="unvoted" type="checkbox"> No recorded floor vote</label>
    <button id="inspect">Check next 10</button></div><p id="verified" role="status"></p></div>
    <div id="found"></div><div class="links"><button id="moreResults" hidden>Show more matches</button><button id="nextBatch" hidden>Load next 250 bills</button></div>`;
  const fields=$('pairForm').elements;
  fields[0].value='117';fields[2].value='118';
  $('pairForm').onsubmit=e=>{e.preventDefault();comparePair(fields)};
  let rows=[],page=0,limit=12,c,kind,hasMore=false,reading=false,checking=false,run=0;
  function configure(){
    const mode=$('mode').value;
    const choices=$('browseTerm');
    for(const option of choices.options)option.disabled=(mode==='ended'&&+option.value===congressNow())||(mode==='quiet'&&+option.value!==congressNow());
    if(choices.selectedOptions[0]?.disabled)choices.value=mode==='ended'?congressNow()-1:congressNow();
    $('gap').parentElement.hidden=mode!=='quiet';
    $('scopeNote').textContent=({
      quiet:'The latest action is at least the selected number of days old. This does not tell us why activity stopped.',
      ended:'Bills from a finished Congress with no enactment in the latest action. Language may have become law in another measure.',
      sent:'The latest action suggests movement between chambers. Open the timeline to check how far it got.',
      consent:'Latest actions mentioning voice votes, unanimous consent or no objection. These can be procedural steps.',
      all:'Browse bills in order of record update. Search by title or number within the loaded records.'
    })[mode];
  }
  function candidates(){
    const q=$('findTitle').value.trim().toLowerCase();
    return rows.filter(r=>matchesView(r,$('mode').value,+$('gap').value)&&
      (r.title.toLowerCase().includes(q)||r.number===q.replace(/^(h\.?r\.?|s\.?)\s*/,'')||r.action.toLowerCase().includes(q)));
  }
  function draw(){
    const list=candidates();
    const min=$('minimum').value,bi=$('biparty').checked,noRoll=$('unvoted').checked;
    const valid=list.filter(r=>{
      if(!r.check)return min==='0'&&!bi&&!noRoll;
      const count=r.check.cosponsors;
      if(min!=='0'&&(count==null||count<(min==='half'?(kind==='hr'?217:50):+min)))return false;
      if(noRoll&&r.check.votes.length)return false;
      if(bi&&!(r.parties?.D&&r.parties?.R))return false;
      return true;
    });
    $('scan').textContent=`${rows.length} bills loaded · ${list.length} candidates · ${valid.length} shown by filters${reading?' · Loading…':hasMore?' · More batches available':''}`;
    $('review').hidden=!list.length;
    const done=list.filter(r=>r.check).length;
    $('verified').textContent=`${done} checked · ${list.filter(r=>r.error).length} unavailable${checking?' · Checking records…':''}`;
    $('inspect').disabled=checking||list.every(r=>r.check);
    $('nextBatch').hidden=!hasMore||reading;
    $('moreResults').hidden=valid.length<=limit;
    $('found').innerHTML=valid.slice(0,limit).map(r=>{
      const info=r.check;
      const counts=r.parties?Object.entries(r.parties).map(([k,n])=>esc(k)+' '+n).join(' · '):'';
      const duration=info?.introduced?days(r.date,info.introduced):null;
      return `<article><small>${ordinal(c)} · ${prefixes[kind]} ${r.number} · ${esc(r.date)}${c===congressNow()?' · '+r.days+' days ago':''}</small>
      <h3>${billLink({c,kind,number:r.number},r.title||'Read the bill')}</h3><p>${esc(r.action)}</p>
      ${info?`<p>${esc(info.sponsor)} · ${info.cosponsors??'Unknown'} cosponsors ${counts?' · Including sponsor ('+counts+')':''} · ${info.votes.length} recorded floor votes</p>
        <p>${duration===null?'':'Introduced '+esc(info.introduced)+' · '+duration+' days from introduction to last listed action.'} ${info.timeline.some(a=>/voice vote|unanimous consent|without objection/i.test(a.text))?'Voice or consent action found.':''}</p>`:''}
      ${r.error?'<p>Some details could not be checked.</p>':''}<button class="minor" data-pair="${r.number}">Compare with another bill</button></article>`;
    }).join('')||(reading?'':'<p>No matches in these results. Check more bills, load another batch or adjust the filters.</p>');
    $('found').querySelectorAll('button').forEach(b=>b.onclick=()=>{
      fields[0].value=c;fields[1].value=prefixes[kind]+' '+b.dataset.pair;
      $('pair').open=true;$('pairResults').textContent='';$('pair').scrollIntoView();
    });
  }
  async function batch(reset=false){
    if(reset){
      run++;rows=[];page=0;limit=12;hasMore=false;checking=false;
      c=+$('browseTerm').value;kind=$('origin').value;
      $('minimum').value='0';$('unvoted').checked=$('biparty').checked=false;
    }
    const id=run;reading=true;draw();
    try{
      const data=await apiData({c,kind,browse:page});
      if(id!==run)return;
      const numbers=new Set(rows.map(r=>r.number));
      rows.push(...data.items.filter(r=>!numbers.has(r.number)).map(r=>({...r,days:days(data.today,r.date)})));
      hasMore=data.more;page++;reading=false;draw();
    }catch(e){if(id===run){reading=false;draw();$('scan').textContent=e.message}}
  }
  $('inspect').onclick=async()=>{
    const id=run;
    const queue=candidates().filter(r=>!r.check).sort((a,b)=>Number(!!a.error)-Number(!!b.error)).slice(0,10);
    checking=true;draw();
    async function worker(){
      while(queue.length&&id===run&& !$('transparency').hidden){
        const row=queue.shift(),p={c,kind,number:row.number};
        try{
          row.error=false;
          const check=await apiData({...p,view:'review'});
          row.parties=check.cosponsors?await apiData({...p,view:'support'}):{};
          if(check.sponsorParty)row.parties[check.sponsorParty]=(row.parties[check.sponsorParty]||0)+1;
          row.check=check;
        }catch{row.error=true}
        if(id===run)draw();
      }
    }
    await Promise.all([worker(),worker()]);
    if(id===run){checking=false;draw()}
  };
  $('browseForm').onsubmit=e=>{e.preventDefault();batch(true)};
  $('mode').onchange=()=>{configure();batch(true)};
  $('browseTerm').onchange=$('origin').onchange=()=>batch(true);
  for(const field of ['gap','minimum','unvoted','biparty','findTitle'])$(field).oninput=()=>{limit=12;draw()};
  $('nextBatch').onclick=()=>batch();$('moreResults').onclick=()=>{limit+=12;draw()};
  configure();batch(true);
}

async function comparePair(fields){
  const box=$('pairResults'), token=box.token=Symbol();
  const pair=[0,2].map(i=>{
    const m=fields[i+1].value.toLowerCase().replace(/[.\s]/g,'').match(/^(hr|s|[hs](?:j|con)?res)([1-9]\d{0,4})$/);
    return m&&{c:fields[i].value,kind:m[1],number:m[2]};
  });
  if(pair.includes(null)){box.textContent='Enter two bill numbers, for example H.R. 82.';return}
  box.textContent='Finding the latest available texts…';
  try{
    const data=await Promise.all(pair.map(async p=>{
      const versions=await apiData({...p,view:'versions'});
      const v=versions.filter(r=>r.code).sort(versionOrder).at(-1);
      if(!v)throw Error('No comparable text found for '+prefixes[p.kind]+' '+p.number+'.');
      return {...await apiData({...p,view:'text',code:v.code}),v};
    }));
    if(box.token!==token)return;
    const [a,b]=data;
    const later=new Set(paragraphs(b.body));
    const same=[...new Set(paragraphs(a.body).filter(s=>s.length>=90&&later.has(s)))];
    box.innerHTML=pair.map((p,i)=>`<p>${ordinal(p.c)} · ${billLink(p)} · ${linkOut(data[i].url,data[i].v.label+' '+data[i].v.date)}</p>`).join('')+
      `<details><summary>${same.length} identical passages of 90 or more characters</summary><p>Matching language can include standard wording. It cannot establish that one bill became part of another.</p><div class="scroll">${same.map(s=>'<p>'+esc(s)+'</p>').join('')}</div></details>`;
    renderDiff(box,a.body,b.body);
  }catch(e){if(box.token===token)box.textContent=e.message}
}

