const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const routing=fs.readFileSync('public/routes.js','utf8');
const {statePaths,statePath,route,legacyPath,memberSlug}=vm.runInNewContext(
  routing+'\n;({statePaths,statePath,route,legacyPath,memberSlug})'
);
assert.equal(Object.keys(statePaths).length,56);
for(const code of Object.keys(statePaths)){
  assert.equal(route(statePath(code)).state,code);
  assert.equal(legacyPath('#members/'+code),statePath(code));
}
assert.equal(memberSlug('Ossoff, Jon'),'jon-ossoff');
assert.equal(memberSlug("O’Neil, José"),'jose-oneil');
assert.equal(route('/members/jon-ossoff').member,'jon-ossoff');
assert.equal(legacyPath('#members/GA/O000174'),'/members/o000174');
assert.equal(legacyPath('#transparency'),'/legislation');
assert.equal(legacyPath('#bills'),'/');
assert.equal(legacyPath('#learn/voice%20vote'),'/learn/voice-vote');
assert.equal(route('/learn/voice-vote').topic,'voice vote');
assert.equal(route('/learn/filibuster').topic,'filibuster');
for(const kind of ['hr','s','hres','sres','hjres','sjres','hconres','sconres']){
  const path='/bill/118/'+kind+'/82';
  assert.equal(legacyPath('#'+path.slice(1)),path);
  assert.equal(route(path).bill[2],kind);
}
console.log('Route checks passed');
