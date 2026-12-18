import { configure } from "./configure.mjs"
import { mkdirSync, writeFileSync, readFileSync, unlinkSync, existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { execFileSync } from 'node:child_process'
import { items } from './lab.mjs'
import { runCase } from './crew.mjs'
import { gate, makeModel, writeTest } from './services.mjs'
import { digest, edition } from './edition.mjs'
import { rehearsal, summarize } from './bridge.mjs'

const mode = process.argv[2]
const offline = mode === 'rehearsal'
const id = process.env.SHIFT_ID || mode
if (!['night','live','rehearsal'].includes(mode) || !/^[a-z0-9_-]{1,64}$/i.test(id)) throw Error('Invalid run')
if (!offline && (!process.env.OPENAI_MODEL || !process.env.OPENAI_API_KEY)) throw Error('Check .env')
if (!offline) configure()
const root = resolve('runs',id)
mkdirSync(root,{recursive:true})
const lock = join(root,'pid')
if (existsSync(lock)) {
  try { process.kill(Number(readFileSync(lock)),0); throw Error('Shift already running') }
  catch (error) { if (error.code !== 'ESRCH') throw error }
  unlinkSync(lock)
}
writeFileSync(lock,String(process.pid),{flag:'wx'})
process.on('exit',()=>unlinkSync(lock))

const queue = mode === 'live' ? items.slice(0,3) : items
const interval = mode === 'night' ? Math.ceil(370*60000/(queue.length-1)) : 0
const signature = digest({queue,mode,interval})
const revision = execFileSync('/usr/bin/git',['rev-parse','HEAD'],{encoding:'utf8',env:{PATH:'/usr/bin:/bin'}}).trim()
const {state,record,publish} = edition(root,{mode:offline?'rehearsal':'live',revision,signature,total:queue.length})
console.log(join(root,'report/index.html'))
if (state.finished) {
  publish()
  process.exit(0)
}
record(state.events.length ? 'Process restarted' : 'Shift opened',revision)

async function processItem(item,index) {
  const dir = join(root,String(index))
  mkdirSync(dir,{recursive:true})
  const label = String(item.id)
  record(label+' / start')
  const log = event => {
    record(label+' / '+[event.kind,event.step,event.from,event.to,event.next?.join(',')].filter(Boolean).join(' '),digest(event))
  }
  const dependencies = offline ? rehearsal(item) : {model:makeModel(),writeTest,gate}
  const result = await runCase({dir,item,log,...dependencies})
  return summarize(result)
}

for (let i=state.rows.length; i<queue.length; i++) {
  const due = Date.parse(state.started)+i*interval
  if (due>Date.now()) {
    record('Next case scheduled for '+new Date(due).toISOString())
    await wait(Math.max(0,due-Date.now()))
  }
  let row
  try { row = await processItem(queue[i],i) }
  catch (error) {
    if (offline) throw error
    console.error(error.name, error.message.slice(0,220))
    row = {id:queue[i].id,title:queue[i].title||queue[i].id,status:'error',brief:'Workflow interrupted. Inspect the local log before retrying.',candidate:null,gate:{status:'UNKNOWN',reason:'Incomplete case'}}
  }
  row.time = new Date().toISOString()
  state.rows.push(row)
  record(row.id+' / '+row.status,digest(row))
}
state.finished=true
record('Shift closed')
if (state.rows.every(row=>row.status==='error')) process.exitCode=1
