import {runFolder} from './run-folder.mjs'
import {readFileSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
const root=runFolder(process.argv[2] ?? 'runs/rehearsal')
const read=name=>readFileSync(join('web',name),'utf8')
const state=JSON.parse(readFileSync(join(root,'shift.json'),'utf8'))
const {rows,total,mode,started,updated,finished,events}=state
const data=JSON.stringify({rows,total,mode,started,updated,finished,events:events.map(({time,label})=>({time,label}))}).replaceAll('<','\\u003c')
let html=read('index.html').replace('<link rel="stylesheet" href="style.css">',()=>'<style>'+read('style.css')+'</style>')
for(const name of ['data','queue','report']){
  const script=name==='data'?'window.SHIFT='+data+';':read(name+'.js')
  html=html.replace('<script src="'+name+'.js"></script>',()=>'<script>'+script+'</script>')
}
writeFileSync(join(root,'Daybreak.html'),html)
