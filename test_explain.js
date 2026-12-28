const assert = require('node:assert/strict');
const vm = require('node:vm');
const explain = vm.runInNewContext(require('node:fs').readFileSync('public/explain.js','utf8')+'\nexplainVote');
const examples = [
  ['On Motion to Recommit', 'send the measure back to committee'],
  ['On the Motion to Recommit with Instructions','with directions'],
  ['On motion to recommit Failed by the Yeas and Nays','delay'],
  ['On Motion to Table the Motion to Recommit','block the attempt'],
  ['On the Motion to Table the Amendment','set the proposed change aside'],
  ['On the Amendment','approve the proposed change'],
  ['On Ordering the Previous Question','end debate'],
  ['On Motion to Suspend the Rules and Pass, as Amended','two-thirds'],
  ['On the Cloture Motion','limit further debate'],
  ['On the Motion to Proceed','begin considering'],
  ['On Passage of the Bill','approve this version'],
  ['Passed/agreed to in House: On motion to suspend the rules and pass the bill','fast-track'],
  ['On Motion to Concur in the Senate Amendment','accept changes'],
  ['On Motion to Reconsider','reopen']
];
for(const [label,phrase] of examples) assert.ok(explain(label).includes(phrase),label);
assert.equal(explain('Other motion concerning recommitment'),'');
assert.equal(explain(null),'');
