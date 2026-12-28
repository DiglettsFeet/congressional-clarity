const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const code=['reader','learn','explore'].map(name=>fs.readFileSync('public/'+name+'.js','utf8')).join('\n');
const {diffGroups, matchesView, lessons}=vm.runInNewContext(code+'\n;({diffGroups,matchesView,lessons})');
for(const [a,b,expected] of [
  ['One\n\nTwo','One\n\nThree','Unchanged,Changed'],
  ['One','One\n\nTwo','Unchanged,Added'],
  ['One\n\nTwo','Two','Removed,Unchanged'],
  ['A B\nC','A B C','Unchanged']
])assert.equal(diffGroups(a,b).map(g=>g.kind).join(','),expected);
assert(!matchesView({action:'Became Public Law No: 118-1.'},'ended'));
assert(matchesView({action:'Referred to committee.',days:90},'quiet',90));
assert(!matchesView({action:'Referred to committee.',days:89},'quiet',90));
assert(matchesView({action:'Passed by voice vote.'},'consent'));
console.log(Object.values(lessons).flat().length,'lessons');
const utils=vm.runInNewContext(code+'\n;({versionOrder,normalizedTitle})');
assert.equal(utils.normalizedTitle('Fairness Act of 2025'),utils.normalizedTitle('Fairness Act of 2023'));
assert.ok(utils.versionOrder({code:'enr',date:''},{code:'eh',date:'2025-01-01'})>0);
