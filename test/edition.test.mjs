import { test } from 'node:test'
import assert from 'node:assert/strict'
import { digest, verify } from '../src/edition.mjs'

test('evidence chain rejects a changed label or dropped checkpoint',()=>{
  const one = {label:'probe',previous:'0'}
  const two = {label:'propose',previous:digest(one)}
  const events = [one,two].map(event=>({...event,hash:digest(event)}))
  assert.ok(verify(events))
  assert.ok(!verify(events.slice(1)))
  events[0].label='verified'
  assert.ok(!verify(events))
})

import {parseAnswer} from '../src/services.mjs'
test('Tirion 0.5 aggregate carries the regression in final_text',()=>{
  const value = {args:[10],expected:true}
  assert.deepEqual(parseAnswer(JSON.stringify({final_text:JSON.stringify(value)})),value)
})
