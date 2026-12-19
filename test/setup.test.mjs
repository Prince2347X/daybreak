import {test} from 'node:test'
import assert from 'node:assert/strict'
import {buildWorkflow, project, sonarKey} from '../web/setup/workflow.mjs'
import {standalone} from '../src/standalone.mjs'

const options={revision:'a'.repeat(40),limit:5,source:'src',sonar:'',nightly:false}
test('repository setup accepts GitHub and SonarCloud links and rejects unrelated inputs',()=>{
  assert.equal(project('https://github.com/Team/example.git'),'Team/example')
  assert.equal(sonarKey('https://sonarcloud.io/project/overview?id=org_app'),'org_app')
  assert.throws(()=>project('https://example.org/Team/example'))
  assert.throws(()=>buildWorkflow({...options,source:'../src'}))
  assert.throws(()=>buildWorkflow({...options,limit:21}))
  assert.throws(()=>sonarKey('https://example.org/?id=org_app'))
})
test('manual by default and no credentials in either checkout',()=>{
  const manual=buildWorkflow(options)
  assert.doesNotMatch(manual,/schedule:|secrets\./)
  assert.equal(manual.match(/persist-credentials: false/g).length,2)
  assert.match(buildWorkflow({...options,nightly:true}),/cron:/)
})
test('standalone report embeds data and all scripts safely',()=>{
  const html=standalone({mode:'repository',repository:'</script><test>'})
  assert.doesNotMatch(html,/<script src=|<\/script><test>/)
  assert.ok(html.includes('window.mountVoice'))
})
