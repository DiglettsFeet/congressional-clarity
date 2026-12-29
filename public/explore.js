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
function prepareComparison(c,kind,number){
  const fields=$('pairForm').elements;
  fields[0].value=c;
  fields[1].value=prefixes[kind]+' '+number;
  fields[2].value=c;
  fields[3].value='';
  $('pairResults').token=null;
  $('pairResults').textContent='';
  $('pair').open=true;
  $('pair').scrollIntoView();
  fields[3].focus({preventScroll:true});
}
function explorer(){
  if($('browseForm'))return;
  const option=c=>`<option value="${c}">${ordinal(c)} · ${1787+2*c}–${1788+2*c}</option>`;
  const terms=pastTerms().map(option).join('');
  const earlier=Array.from({length:24},(_,i)=>option(116-i)).join('');
  $('finder').innerHTML=`<small>LEGISLATION</small><h1>Find a bill</h1>
    <p>Search bill titles or enter a full number like H.R. 82 or S.Res. 10 to open a measure directly.</p>
    <form id="browseForm" autocomplete="off">
      <label style="flex:auto">Title or measure number<input type="search" id="findTitle" placeholder="Infrastructure or H.R. 82"></label>
      <label>Congress<select id="browseTerm">${terms}<optgroup label="By number only">${earlier}</optgroup></select></label>
      <label>Introduced in<select id="origin"><option value="hr">House</option><option value="s">Senate</option></select></label>
      <button>Search</button></form>
    <div class="examples">Try <a href="#bill/118/hr/82">Social Security Fairness Act</a> or <a href="#bill/117/hr/3684">Infrastructure Investment and Jobs Act</a>.</div>
    <details id="pair"><summary>Compare bills across Congresses and chambers</summary>
    <p>Choose a pair to look for reused provisions, companion bills or language carried into a larger bill. Try two versions of the Social Security Fairness Act.</p>
    <form class="filters" id="pairForm">${['First','Second'].map((name,i)=>`<label>${name} Congress<select>${terms}${earlier}</select></label><label>${name} bill<input required value="H.R. 82"></label>`).join('')}<button>Compare bills</button></form>
    <div id="pairResults" aria-live="polite"></div></details>
    <p id="olderNote" hidden>For the 93rd–116th Congresses, enter the full bill or resolution number. Title search starts with the 117th Congress.</p>
    <div id="browsePanel">
    <div class="filters" style="margin-top:16px;max-width:540px">
      <label>Status or action<select id="mode"><option value="all">All bills</option><option value="quiet">Stalled bills</option><option value="ended">Expired without becoming law</option><option value="sent">Between chambers</option><option value="consent">Voice or consent actions</option></select></label>
      <label>Days without action<select id="gap"><option>90</option><option>180</option><option>365</option></select></label>
    </div>
    <p id="scopeNote"></p>
    <details id="review" hidden><summary>Filter by cosponsors or recorded votes</summary>
    <p>Check up to ten matching bills at a time. Only checked bills appear when one of these filters is active. A voice vote may still have occurred.</p>
    <div class="filters"><label>Minimum cosponsors<select id="minimum"><option value="0">Any number</option><option value="100">100 or more</option><option value="half">Sponsor + cosponsors exceed half the chamber</option></select></label>
    <label><input id="biparty" type="checkbox"> Sponsor group includes D and R</label>
    <label><input id="unvoted" type="checkbox"> No recorded floor vote</label>
    <button id="inspect">Check next 10</button></div><p id="verified" role="status"></p></details>
    <div class="links"><p id="scan" role="status"></p><button class="minor" id="pauseScan" hidden>Pause search</button></div>
    <div id="found"></div><button id="moreResults" hidden>Show more results</button></div>`;
  const fields=$('pairForm').elements;
  fields[0].value='117';fields[2].value='118';
  $('pairForm').onsubmit=e=>{e.preventDefault();comparePair(fields)};
  let rows=[],page=0,limit=12,c,kind,hasMore=false,reading=false,checking=false,run=0;
  let query='',paused=false,failure='',target=12;
  const seen=new Set();
  function configure(){
    const mode=$('mode').value;
    const choices=$('browseTerm');
    if(mode==='ended'&&+choices.value===congressNow())choices.value=congressNow()-1;
    if(mode==='quiet')choices.value=congressNow();
    $('gap').parentElement.hidden=mode!=='quiet';
    $('scopeNote').textContent=({
      quiet:'The latest action is at least the selected number of days old. This does not tell us why activity stopped.',
      ended:'Bills from a finished Congress with no enactment in the latest action. Language may have become law in another measure.',
      sent:'The latest action suggests movement between chambers. Open the timeline to check how far it got.',
      consent:'Latest actions mentioning voice votes, unanimous consent or no objection. These can be procedural steps.',
      all:'Leave the search blank to browse bills by most recent update.'
    })[mode];
  }
  const billNumber=value=>value.replace(/[.\s]/g,'').match(/^(hr|s)?([1-9]\d*)$/i);
  const exactMatch=()=>seen.has(billNumber(query)?.[2]);
  function candidates(){
    const q=query.toLowerCase();
    const number=billNumber(q);
    return rows.filter(r=>matchesView(r,$('mode').value,+$('gap').value)&&
      (number ? (!number[1]||number[1]===kind)&&r.number===number[2] : r.title.toLowerCase().includes(q)));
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
    const active=min!=='0'||bi||noRoll;
    const count=valid.length;
    const label=query?' for “'+query+'”':'';
    const progress=failure?'Search incomplete. '+failure:paused?'Search paused.':reading?'Searching…':hasMore&&!exactMatch()?'More bills available.':'Search complete.';
    $('scan').textContent=`Showing ${Math.min(limit,count)} of ${count} ${count===1?'result':'results'}${label} · ${rows.length.toLocaleString()} bills searched · ${progress}`;
    $('pauseScan').hidden=exactMatch()||(!hasMore&&!reading&&!failure);
    if(!query&&!failure&&!paused)$('pauseScan').hidden=true;
    $('pauseScan').textContent=reading?'Pause search':failure?'Retry':'Resume search';
    $('review').hidden=!list.length&&!active&&!$('review').open;
    const done=list.filter(r=>r.check).length;
    $('verified').textContent=`${done} checked · ${list.filter(r=>r.error).length} unavailable${checking?' · Checking records…':''}`;
    $('inspect').disabled=checking||list.every(r=>r.check);
    $('moreResults').hidden=count<=limit&&(!!query||!hasMore||reading||!!failure);
    $('moreResults').fetchMore=count<=limit;
    $('moreResults').textContent=count<=limit?'Browse more bills':'Show more results';
    const html=valid.slice(0,limit).map(r=>{
      const info=r.check;
      const counts=r.parties?Object.entries(r.parties).map(([k,n])=>esc(k)+' '+n).join(' · '):'';
      const duration=info?.introduced?days(r.date,info.introduced):null;
      return `<article><small>${ordinal(c)} · ${prefixes[kind]} ${r.number} · ${esc(r.date)}${c===congressNow()?' · '+r.days+' days ago':''}</small>
      <h3>${billLink({c,kind,number:r.number},r.title||'Read the bill')}</h3><p>${esc(r.action)}</p>
      ${info?`<p>${esc(info.sponsor)} · ${info.cosponsors??'Unknown'} cosponsors ${counts?' · Including sponsor ('+counts+')':''} · ${info.votes.length} recorded floor votes</p>
        <p>${duration===null?'':'Introduced '+esc(info.introduced)+' · '+duration+' days from introduction to last listed action.'} ${info.timeline.some(a=>/voice vote|unanimous consent|without objection/i.test(a.text))?'Voice or consent action found.':''}</p>`:''}
      ${r.error?'<p>Some details could not be checked.</p>':''}<button class="minor" data-pair="${r.number}">Compare with another bill</button></article>`;
    }).join('')||(reading||paused||failure?'':active?'<p>Check more bills above or remove the support and vote filters.</p>':'<p>No matches. Try a shorter title, a different chamber or another Congress.</p>');
    if($('found').lastHTML===html)return;
    $('found').lastHTML=html;
    $('found').innerHTML=html;
    $('found').querySelectorAll('button').forEach(b=>b.onclick=()=>{
      prepareComparison(c,kind,b.dataset.pair);
    });
  }
  async function search(){
    const id=++run;
    const term=+$('browseTerm').value, chamber=$('origin').value;
    if(term!==c||kind!==chamber){
      c=term;kind=chamber;rows=[];seen.clear();page=0;hasMore=true;
    }
    reading=true;paused=false;failure='';checking=false;
    draw();
    try{
      while(hasMore&&!exactMatch()&&(query||candidates().length<target)){
        if($('finder').hidden){paused=true;break}
        const data=await apiData({c,kind,browse:page});
        if(id!==run)return;
        for(const row of data.items){
          if(seen.has(row.number))continue;
          seen.add(row.number);
          rows.push({...row,days:days(data.today,row.date)});
        }
        hasMore=data.more;page++;
        draw();
      }
    }catch(e){if(id===run)failure=e.message}
    if(id===run){reading=false;draw()}
  }
  function start(){
    const older=+$('browseTerm').value<117;
    $('olderNote').hidden=!older;
    $('origin').parentElement.hidden=$('browsePanel').hidden=older;
    $('findTitle').setCustomValidity('');
    if(older){run++;reading=checking=false;return}
    query=measureId($('findTitle').value)?'':$('findTitle').value.trim();
    limit=target=12;
    search();
  }
  $('inspect').onclick=async()=>{
    const id=run;
    const queue=candidates().filter(r=>!r.check).sort((a,b)=>Number(!!a.error)-Number(!!b.error)).slice(0,10);
    checking=true;draw();
    async function worker(){
      while(queue.length&&id===run&& !$('finder').hidden){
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
  $('browseForm').onsubmit=e=>{
    e.preventDefault();
    const input=$('findTitle'),term=$('browseTerm').value;
    if(measureId(input.value)||+term<117){
      $('finder').returnY=0;
      return submitBill(term,input);
    }
    start();
  };
  $('findTitle').oninput=()=>{
    $('findTitle').setCustomValidity('');
    if(!$('findTitle').value&&query)start();
  };
  $('mode').onchange=()=>{configure();start()};
  $('gap').onchange=start;
  $('browseTerm').onchange=()=>{
    const term=+$('browseTerm').value;
    if(term<117||($('mode').value==='ended'&&term===congressNow())||($('mode').value==='quiet'&&term!==congressNow()))$('mode').value='all';
    configure();start();
  };
  $('origin').onchange=()=>{
    if(/^(hr|s)[1-9]\d*$/i.test($('findTitle').value.replace(/[.\s]/g,'')))$('findTitle').value='';
    start();
  };
  for(const field of ['minimum','unvoted','biparty'])$(field).oninput=()=>{
    $('review').querySelector('summary').textContent=$('minimum').value!=='0'||$('unvoted').checked||$('biparty').checked?'Cosponsor or vote filters active · Checked bills only':'Filter by cosponsors or recorded votes';
    limit=12;draw();
  };
  $('pauseScan').onclick=()=>{
    if(!reading)return search();
    run++;reading=checking=false;paused=true;draw();
  };
  $('moreResults').onclick=()=>{
    limit+=12;target=limit;
    if($('moreResults').fetchMore){target=Math.max(limit,candidates().length+1);search()}
    else draw();
  };
  $('finder').hasResults=true;
  configure();start();
  // Browsers can restore form values after the initial request has started.
  window.addEventListener('pageshow',()=>{
    if(+$('browseTerm').value!==c||$('origin').value!==kind){
      $('browseTerm').onchange();
    }
  },{once:true});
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

