import {readFileSync} from 'node:fs'
import {gate} from './services.mjs'
import {items,runRule} from './lab.mjs'
import {digest,verify,save} from './edition.mjs'
import assert from 'node:assert/strict'

const state=JSON.parse(readFileSync('runs/night/shift.json'))
assert.ok(state.finished && state.mode==='live' && verify(state.events),'Require completed live run')
process.env.SONAR_PROJECT_KEY ||= 'Prince2347X_daybreak'
const check=await gate()
assert.ok(check.status==='PASS' && check.revision===state.revision,'Export held. '+check.reason)
const tests=[]
for (const row of state.rows.filter(r=>r.status==='protected')) {
  assert.ok(state.events.some(e=>e.evidence===digest(row)))
  const item=items.find(i=>i.id===row.id)
  const {args,expected}=row.candidate
  assert.equal(runRule(item,'original',args),expected)
  assert.notEqual(runRule(item,'mutant',args),expected)
  tests.push({id:row.id,args,expected})
}
save('runs/night/review.json', JSON.stringify({check,tests},null,2))
console.log(tests.length,'tests ready for human review')
