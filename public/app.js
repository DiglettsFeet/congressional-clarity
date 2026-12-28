const $ = id => document.getElementById(id);
const states = 'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY AS GU MP PR VI'.split(' ');
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => '&#'+c.charCodeAt(0)+';');
const options = states.map(s=>'<option>'+s+'</option>').join('');
$('state').innerHTML = options;
$('state').value = 'GA';

function page(){
  const current = ['members','about'].includes(location.hash.slice(1)) ? location.hash.slice(1) : 'bills';
  document.querySelectorAll('section').forEach(s=>s.hidden=s.id!==current);
  document.querySelectorAll('nav a').forEach(a=>a.toggleAttribute('aria-current',a.hash==='#'+current));
  window.scrollTo(0,0);
}
window.onhashchange=page;
page();

async function load(target, params, render){
  const token = target.token = Symbol();
  target.textContent='Loading official records…';
  try {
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

function rollCall(target, data){
  target.innerHTML=`<h2>${esc(data.question)} · ${esc(data.result)}</h2>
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

$('search').onsubmit=e=>{
  e.preventDefault();
  const match=$('number').value.toLowerCase().replace(/[.\s]/g,'').match(/^(hr|s|[hs](?:j|con)?res)([1-9]\d{0,4})$/);
  const target=$('results');
  if(!match){
    target.token=null;
    target.textContent='Include the bill type and number, for example H.R. 82 or S. 5.';
    return;
  }
  const [,kind,number]=match, c=$('term').value;
  load(target,{c,kind,number},data=>{
    target.innerHTML=`<small>${c}TH CONGRESS · ${kind.toUpperCase()} ${number} · ${esc(data.topic)}</small>
      <h2>${esc(data.title)}</h2><a href="${esc(data.url)}" target="_blank" rel="noopener">View on Congress.gov ↗</a>
      <details><summary>Bill summary ${esc(data.summaryDate)}</summary><p>${esc(data.summary || 'No summary published yet.')}</p></details>
      <h2>Recorded votes (${data.votes.length})</h2>
      <p>${data.votes.length?'Read the motion before interpreting a vote. Some votes concern amendments or procedure.':'No recorded floor votes found for this measure.'}</p>`;
    for(const v of data.votes){
      const {chamber,session,roll}=v;
      const card=document.createElement('article');
      card.innerHTML=`<small>${esc(chamber)} · ROLL ${esc(roll)} · ${esc(v.date)}</small>
        <p>${esc(v.text)}</p><button>Show member votes</button> &nbsp; <a href="${esc(v.url)}">Official XML ↗</a><div hidden></div>`;
      const button=card.querySelector('button'), panel=card.lastElementChild;
      button.onclick=()=>{
        panel.hidden=!panel.hidden;
        button.textContent=panel.hidden?'Show member votes':'Hide member votes';
        if(!panel.hidden && !panel.querySelector('form'))
          load(panel,{c,chamber,session,roll},data=>rollCall(panel,data));
      };
      target.append(card);
    }
  });
};
document.querySelectorAll('[data-id]').forEach(button=>button.onclick=()=>{
  [$('term').value,$('number').value]=button.dataset.id.split(',');
  $('search').requestSubmit();
  $('search').scrollIntoView({block:'start'});
});
$('directory').onsubmit=e=>{
  e.preventDefault();
  load($('people'),{state:$('state').value},members=>{
    $('people').innerHTML=members.length ? table(['Member','Party','Seat'],members.map(m=>[
      `<a href="https://bioguide.congress.gov/search/bio/${encodeURIComponent(m.id)}">${esc(m.name)} ↗</a>`,
      esc(m.party),esc(m.chamber==='Senate'?'Senate':'House · '+(m.district||'At large'))])) :
      '<p>No current members returned.</p>';
  });
};
