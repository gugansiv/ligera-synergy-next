import test from 'node:test';
import assert from 'node:assert/strict';
import {savedCampaigns,campaignCopyDraft} from '../src/planner.js';
const rule={campaign:'Offers',playlist:'p',start:'08:00',end:'17:00',from:'2026-12-17',until:'2026-12-31',days:[1,2,3,4,5],mode:'mixed',every:5};
test('campaigns with identical settings are grouped across screens, different intervals stay distinct',()=>{
  const entries=savedCampaigns([{id:'a',rules:[rule,{...rule,every:3},{playlist:'other'}]},{id:'b',rules:[{...rule,days:[5,3,2,1,4]}]}]);
  assert.equal(entries.length,2);
  assert.deepEqual(entries.find(c=>c.rule.every===5).targets,['a','b']);
  assert.deepEqual(entries.find(c=>c.rule.every===3).targets,['a']);
});
test('copy retains targets, exact hours, dates, frequency and weekdays without mutating source',()=>{
  const entries=savedCampaigns([{id:'a',rules:[rule]},{id:'b',rules:[rule]}]);
  const copy=campaignCopyDraft(entries[0],entries);
  assert.equal(copy.name,'Offers (copy)');
  assert.deepEqual(copy.rule,{...rule,campaign:'Offers (copy)'});
  assert.equal(copy.repeat,'weekdays');
  assert.deepEqual(copy.targets,['a','b']);
  copy.rule.days.push(6);copy.targets.pop();
  assert.deepEqual(entries[0].rule.days,[1,2,3,4,5]);
  assert.equal(entries[0].targets.length,2);
});
test('infer single date, all-day replacement, custom days; generate unique bounded name',()=>{
  const once={rule:{...rule,mode:'replace',start:'00:00',end:'00:00',until:rule.from,days:[]},targets:['a']};
  assert.equal(campaignCopyDraft(once).repeat,'once');
  assert.equal(campaignCopyDraft({...once,rule:{...once.rule,until:'',days:[]}}).repeat,'every');
  assert.equal(campaignCopyDraft({...once,rule:{...once.rule,days:[2,4]}}).repeat,'custom');
  assert.equal(campaignCopyDraft(once,[{rule:{campaign:'Offers (copy)'}}]).name,'Offers (copy 2)');
  assert.equal(campaignCopyDraft({...once,rule:{...once.rule,campaign:'a'.repeat(100)}}).name.length,100);
});
