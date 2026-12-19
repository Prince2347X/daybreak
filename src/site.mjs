import {mkdirSync,cpSync,writeFileSync,readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
const revision=execFileSync('/usr/bin/git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()
const out='runs/pages'
mkdirSync(out,{recursive:true})
cpSync('web/setup',out+'/setup',{recursive:true})
writeFileSync(out+'/setup/version.mjs','export const revision = '+JSON.stringify(revision)+'\n')
const demo=readFileSync('runs/submission/Daybreak-verified.html','utf8')
  .replace('https://daybreak-nightshift.pages.dev/setup/','/setup/')
  .replace('<footer class="foot">','<footer class="foot"><p>TeamX · Night Shift 2026 · <a href="https://github.com/Prince2347X/daybreak">View source on GitHub</a></p>')
writeFileSync(out+'/index.html',demo)
writeFileSync(out+'/_headers','/*\n  Referrer-Policy: no-referrer\n  X-Content-Type-Options: nosniff\n/setup/*.mjs\n  Content-Type: text/javascript; charset=utf-8\n')
