const test = require('node:test');
const assert = require('node:assert/strict');

test('recursive frames, pointer slots and reused heap addresses retain separate identities', async () => {
  const {WorkshopJournal} = await import('../../workbench/workshop-journal.js');
  const journal = new WorkshopJournal();
  const events = [
    {kind:'enter'},
    {kind:'alloc',ptr:'0x40',bytes:2},
    {kind:'pointer-store',ptr:'0x80',name:'p',bits:'0x40'},
    {kind:'enter'},
    {kind:'pointer-store',ptr:'0x90',name:'p',bits:'0x80'},
    {kind:'exit',returnTo:{fn:'rec'}},
    {kind:'free',ptr:'0x40'},
    {kind:'alloc',ptr:'0x40',bytes:4},
  ].map(e=>({...e,thread:1,fn:'rec'}));
  journal.move(events,5);
  const [outer,inner]=journal.stacks.get(1);
  assert.equal(journal.slots.get(inner.vars.get('p').bits),outer.vars.get('p'));
  journal.move(events,8);
  assert.equal(journal.slots.has('0x90'),false);
  assert.equal(outer.vars.get('p').target.free.at,7);
  assert.notEqual(outer.vars.get('p').target,journal.block('0x40'));
  journal.move(events,3);
  assert.equal(journal.block('0x40').id,1);
  assert.equal(journal.block('0x40').free,undefined);
  journal.reset();
  assert.equal(journal.block('0x40'),undefined);
});
