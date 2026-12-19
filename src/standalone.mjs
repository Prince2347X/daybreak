import {readFileSync} from 'node:fs'
const read=name=>readFileSync(new URL('../web/'+name,import.meta.url),'utf8')

export function standalone(state) {
  const data=JSON.stringify(state).replaceAll('<','\\u003c')
  let html=read('index.html').replace('<link rel="stylesheet" href="style.css">',()=>'<style>'+read('style.css')+'</style>')
  for(const name of ['data','queue','alerts','voice','report']){
    const script=name==='data'?'window.SHIFT='+data+';':read(name+'.js')
    html=html.replace('<script src="'+name+'.js"></script>',()=>'<script>'+script+'</script>')
  }
  return html
}
