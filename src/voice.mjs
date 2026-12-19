import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { runFolder } from './run-folder.mjs'
import { baseUrl } from './services.mjs'

// Narrate measured results only. Agent prose and repository content stay local.
export function scriptFor(shift, exported = false) {
  if (!shift.finished || shift.rows.length !== shift.total) throw Error('Complete the shift before generating audio.')
  const count = status => shift.rows.filter(row => row.status === status).length
  const trial = shift.rows.find(row => row.id === 'trial-expiry' && row.status === 'protected')
  const lines = [
    shift.mode === 'live' ? 'Good morning. Here is the Daybreak report.' : 'Good morning. This is a Daybreak rehearsal.',
    `We checked ${shift.total} cases.`
  ]
  if (trial?.candidate?.args?.[0] === 14 && trial.details?.proof?.trials?.[0]?.mutant === true &&
      trial.details.proof.trials[0].original === false) {
    lines.push('On day fourteen, the original rule denied trial access. A simulated change let the customer in. Our new test caught the difference.')
  }
  lines.push(`Tests proposed for review, ${count('protected')}. Already covered, ${count('caught')}.`)
  if (count('error')) lines.push(`Checks that failed to finish, ${count('error')}. Start with those.`)
  if (count('review')) lines.push(`Cases that still need investigation, ${count('review')}.`)
  if (exported) lines.push('The quality gate passed at export.')
  else if (shift.rows.some(row => row.gate?.status === 'FAIL')) lines.push('A quality check failed.')
  else if (shift.mode === 'live') lines.push('Check the quality gate before exporting.')
  lines.push('Nothing was merged.')
  return lines.join(' ')
}

export async function requestSpeech(text, env, send = fetch) {
  if (!env.OPENAI_API_KEY || !env.OPENAI_TTS_MODEL) throw Error('Configure OPENAI_API_KEY and OPENAI_TTS_MODEL.')
  const endpoint = baseUrl(env.OPENAI_BASE_URL || 'https://api.openai.com/v1') + '/audio/speech'
  const response = await send(endpoint, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(90000),
    headers: { Authorization: 'Bearer ' + env.OPENAI_API_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: env.OPENAI_TTS_MODEL, input: text, voice: env.OPENAI_TTS_VOICE || 'coral', response_format: 'mp3' })
  })
  if (!response.ok) throw Error('Speech provider returned HTTP ' + response.status)
  const bytes = Buffer.from(await response.arrayBuffer())
  if (bytes.length < 4 || !(bytes.toString('ascii', 0, 3) === 'ID3' || (bytes[0] === 255 && bytes[1] >= 224))) {
    throw Error('Expected an MP3 audio response.')
  }
  return 'data:audio/mpeg;base64,' + bytes.toString('base64')
}

async function localSpeech(text) {
  const { KokoroTTS } = await import('kokoro-js').catch(() => {
    throw Error('Install optional local speech with npm install --no-save --package-lock=false kokoro-js@1.2.1')
  })
  const tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'q8', device: 'cpu' })
  const audio = await tts.generate(text, { voice: 'af_heart', speed: 1.03 })
  return 'data:audio/wav;base64,' + Buffer.from(audio.toWav()).toString('base64')
}

if (import.meta.main) {
  const folder = runFolder(process.argv[2] ?? 'runs/night')
  const read = name => JSON.parse(readFileSync(join(folder, name), 'utf8'))
  const shift = read('shift.json')
  let check
  try { check = read('review.json').check } catch (error) { if (error.code !== 'ENOENT') throw error }
  const text = scriptFor(shift, check?.status === 'PASS' && check.revision === shift.revision)
  const audio = process.env.OPENAI_TTS_MODEL ? await requestSpeech(text, process.env) : await localSpeech(text)
  writeFileSync(join(folder, 'voice.json'), JSON.stringify({ started: shift.started, text, audio }))
  console.log('Narration ready. Run npm run share -- ' + folder)
}
