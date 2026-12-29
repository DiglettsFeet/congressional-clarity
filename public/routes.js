const statePaths={
  "AL": "alabama",
  "AK": "alaska",
  "AZ": "arizona",
  "AR": "arkansas",
  "CA": "california",
  "CO": "colorado",
  "CT": "connecticut",
  "DE": "delaware",
  "DC": "district-of-columbia",
  "FL": "florida",
  "GA": "georgia",
  "HI": "hawaii",
  "ID": "idaho",
  "IL": "illinois",
  "IN": "indiana",
  "IA": "iowa",
  "KS": "kansas",
  "KY": "kentucky",
  "LA": "louisiana",
  "ME": "maine",
  "MD": "maryland",
  "MA": "massachusetts",
  "MI": "michigan",
  "MN": "minnesota",
  "MS": "mississippi",
  "MO": "missouri",
  "MT": "montana",
  "NE": "nebraska",
  "NV": "nevada",
  "NH": "new-hampshire",
  "NJ": "new-jersey",
  "NM": "new-mexico",
  "NY": "new-york",
  "NC": "north-carolina",
  "ND": "north-dakota",
  "OH": "ohio",
  "OK": "oklahoma",
  "OR": "oregon",
  "PA": "pennsylvania",
  "RI": "rhode-island",
  "SC": "south-carolina",
  "SD": "south-dakota",
  "TN": "tennessee",
  "TX": "texas",
  "UT": "utah",
  "VT": "vermont",
  "VA": "virginia",
  "WA": "washington",
  "WV": "west-virginia",
  "WI": "wisconsin",
  "WY": "wyoming",
  "AS": "american-samoa",
  "GU": "guam",
  "MP": "northern-mariana-islands",
  "PR": "puerto-rico",
  "VI": "us-virgin-islands"
};
const statePath=code=>statePaths[code]?'/members/'+statePaths[code]:'/members';
const slug=text=>text.normalize('NFKD').replace(/[\u0300-\u036f'’]/g,'').toLowerCase()
  .replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
function memberSlug(name){
  const [last,...rest]=name.split(',').map(x=>x.trim());
  return slug([...rest,last].join(' '));
}
function legacyPath(hash){
  const path=hash.slice(1);
  if(path==='bills')return '/';
  if(path==='transparency')return '/legislation';
  if(/^(members|about|learn|legislation|bill\/\d{2,3}\/[a-z]+\/\d+)$/.test(path))return '/'+path;
  const m=path.match(/^members\/([A-Z]{2})(?:\/([A-Z]\d{6}))?$/i);
  if(m)return m[2]?'/members/'+m[2].toLowerCase():statePath(m[1].toUpperCase());
  if(path.startsWith('learn/')){
    try{return '/learn/'+slug(decodeURIComponent(path.slice(6)))}catch{return '/learn'}
  }
  return null;
}
function route(path){
  const bill=path.match(/^\/bill\/(\d{2,3})\/(hr|s|[hs](?:j|con)?res)\/([1-9]\d{0,4})$/);
  if(bill)return {section:'legislation',bill};
  const [,part,key]=path.split('/');
  if(part==='members'&&key){
    const state=Object.keys(statePaths).find(code=>statePaths[code]===key);
    return state?{section:'members',state}:{section:'profile',member:key};
  }
  if(part==='learn')return {section:'learn',topic:(key||'').replace(/-/g,' ')};
  return {section:['members','about','legislation'].includes(part)?part:'bills'};
}
