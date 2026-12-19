import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {gate} from './services.mjs'
import {standalone} from './standalone.mjs'
import assert from 'node:assert/strict'
const root=process.env.RUNNER_TEMP
const state=JSON.parse(readFileSync(join(root,'daybreak.json'),'utf8'))
assert.equal(state.mode,'repository')
assert.equal(state.revision,process.env.GITHUB_SHA)
const check=process.env.SONAR_PROJECT_KEY
  ? await gate({env:{SONAR_PROJECT_KEY:process.env.SONAR_PROJECT_KEY}})
  : {status:'UNKNOWN',reason:'No SonarQube Cloud project configured.'}
for(const row of state.rows) row.gate=check
writeFileSync(join(root,'Daybreak.html'),standalone(state),{flag:'wx'})
