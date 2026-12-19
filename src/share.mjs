import {runFolder} from './run-folder.mjs'
import {existsSync,readFileSync,statSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
const root=runFolder(process.argv[2] ?? 'runs/rehearsal')
import {standalone} from './standalone.mjs'
const state=JSON.parse(readFileSync(join(root,'shift.json'),'utf8'))
const {rows,total,mode,started,updated,finished,events}=state
const reviewPath=join(root,'review.json')
let exported
if (finished && mode==='live' && existsSync(reviewPath)) {
  const {check,tests}=JSON.parse(readFileSync(reviewPath,'utf8'))
  const time=statSync(reviewPath).mtime
  if (check?.status==='PASS' && check.revision===state.revision && time>=new Date(started) && Array.isArray(tests)) {
    exported={time:time.toISOString(),count:tests.length}
  }
}
const voicePath=join(root,'voice.json')
const recording=existsSync(voicePath)?JSON.parse(readFileSync(voicePath,'utf8')):null
const voice=recording?.started===started ? recording : undefined
const html=standalone({rows,total,mode,started,updated,finished,exported,voice,events:events.map(({time,label})=>({time,label}))})
writeFileSync(join(root,'Daybreak.html'),html)
