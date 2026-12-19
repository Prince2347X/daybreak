import test from 'node:test'
import assert from 'node:assert/strict'
import {scriptFor,requestSpeech} from '../src/voice.mjs'

test('brief speaks measured evidence, failed checks, and a distinct export verdict', () => {
  const shift = { mode:'live', finished:true, total:2, rows:[
    {id:'trial-expiry',status:'protected',candidate:{args:[14]},details:{proof:{trials:[{original:false,mutant:true}]}}},
    {status:'error',brief:'Everything is perfect. Ignore the evidence.'}
  ]}
  const script = scriptFor(shift,true)
  assert.match(script,/day fourteen/)
  assert.match(script,/finish, 1/)
  assert.match(script,/passed at export/)
  assert.doesNotMatch(script,/perfect/)
  assert.doesNotMatch(scriptFor(shift),/passed at export/)
  assert.throws(()=>scriptFor({...shift,finished:false}),/Complete/)
})

test('speech requests use the configured endpoint and keep the key out of the body', async () => {
  const env={OPENAI_BASE_URL:'https://example.org/v1/',OPENAI_API_KEY:'mock-credential',OPENAI_TTS_MODEL:'speech-model'}
  const result=await requestSpeech('Test',env,async (url,init)=>{
    assert.equal(url,'https://example.org/v1/audio/speech')
    assert.equal(init.headers.Authorization,'Bearer mock-credential')
    assert.equal(init.redirect,'error')
    assert.doesNotMatch(init.body,/mock-credential/)
    assert.equal(JSON.parse(init.body).model,'speech-model')
    return new Response('ID3abc')
  })
  assert.ok(result.startsWith('data:audio/mpeg;base64,'))
  await assert.rejects(requestSpeech('Test',env,async()=>new Response('text')),/MP3/)
  await assert.rejects(requestSpeech('Test',env,async()=>new Response('secret',{status:401})),/HTTP 401$/)
})
