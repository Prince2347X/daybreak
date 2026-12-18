import {runFolder} from './run-folder.mjs'
import { readFileSync } from 'node:fs'
import { digest,verify } from './edition.mjs'
import assert from 'node:assert/strict'
import {join} from 'node:path'
const folder=runFolder(process.argv[2] ?? 'runs/night')
const state=JSON.parse(readFileSync(join(folder,'shift.json')))
const events=readFileSync(join(folder,'events.jsonl'),'utf8').trim().split('\n').map(line=>JSON.parse(line))
assert.deepEqual(events,state.events)
assert.ok(verify(events),'Broken chain')
for(const row of state.rows) {
  assert.ok(events.some(e=>e.evidence===digest(row)),'Row mismatch '+row.id)
}
const minutes=(Date.parse(events.at(-1).time)-Date.parse(events[0].time))/60000
const restarts=events.filter(e=>e.label==='Process restarted').length
console.log({mode:state.mode,minutes,revision:state.revision,restarts,events:events.length,cases:state.rows.length,results:Object.fromEntries(['caught','protected','review','error'].map(k=>[k,state.rows.filter(r=>r.status===k).length])),lastHash:events.at(-1).hash})
if(process.argv.includes('--night')) {
  assert.equal(state.mode,'live')
  assert.equal(restarts,0)
  assert.ok(minutes>=360 && state.finished && state.rows.length===state.total)
  assert.ok(state.rows.some(row=>row.status!=='error'))
}
