import { scriptedModel } from '@future-agi/omega-core/testing'
import { runCase } from '../src/crew.mjs'
import { items } from '../src/lab.mjs'

await runCase({
  dir: process.argv[2],
  item: items.find(item => item.id === 'trial-expiry'),
  model: scriptedModel({ id: 'daybreak-test', turns: ['Try day 14.'] }),
  writeTest: async () => ({ args: [14], expected: false }),
  gate: async () => { throw new Error('gate should not be reached') },
  log(event) {
    if (event.kind === 'workflow.step.finished' && event.step === 'propose') {
      process.kill(process.pid, 'SIGKILL')
    }
  }
})
