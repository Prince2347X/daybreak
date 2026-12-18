import { spawn, execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import { promisify } from 'node:util'

const run = promisify(execFile)

// ---------------------------------------------------------------- redaction

const SECRET_ENV = ['OPENAI_API_KEY', 'SONAR_TOKEN']

/** Removes known secret values and common credential shapes from text destined for logs or errors. */
export function redact(text, env = process.env) {
  let out = String(text)
  for (const name of SECRET_ENV) {
    const value = env[name]
    if (value && value.length >= 4) out = out.split(value).join('[redacted]')
  }
  return out
    .replace(/\bBearer\s+[\w.~+/=-]+/gi, 'Bearer [redacted]')
    .replace(/\bsk-[\w-]{8,}/g, '[redacted]')
    .replace(/\b(api[_-]?key|token|secret|password)(["']?\s*[:=]\s*["']?)[^\s"',}]+/gi, '$1$2[redacted]')
}

// ---------------------------------------------------------------- model provider

/** Normalizes an OpenAI-compatible base URL: clean, https (or loopback), ending in /v1. */
export function baseUrl(raw) {
  const url = new URL(raw || 'https://api.openai.com/v1')
  if (url.username || url.password || url.search || url.hash) throw new Error('Use a clean API base URL')
  if (url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname)) throw new Error('HTTPS required')
  const pathname = url.pathname
  let end = pathname.length
  while (end > 0 && pathname[end - 1] === '/') end--
  const path = pathname.slice(0, end)
  url.pathname = path.endsWith('/v1') ? path : `${path}/v1`
  return url.href
}

const wireName = name => String(name).replace(/[^\w-]/g, '_').slice(0, 64)

function textOf(content) {
  if (typeof content === 'string') return content
  return (content ?? []).map(part => (typeof part?.text === 'string' ? part.text : '')).join('')
}

function wireMessage(message) {
  const content = textOf(message.content)
  if (message.role === 'tool') return { role: 'tool', tool_call_id: message.toolCallId ?? message.name ?? 'tool', content }
  const role = message.role === 'developer' ? 'system' : message.role
  if (role !== 'assistant' || !message.toolCalls?.length) return { role, content }
  const tool_calls = message.toolCalls.map(call => ({
    id: call.id,
    type: 'function',
    function: { name: wireName(call.name), arguments: JSON.stringify(call.arguments ?? {}) }
  }))
  return { role, content, tool_calls }
}

function wireToolChoice(choice) {
  if (typeof choice === 'string') return choice
  return choice?.type === 'tool' ? { type: 'function', function: { name: wireName(choice.name) } } : undefined
}

function wireBody(model, request) {
  const tools = (request.tools ?? []).map(tool => ({
    type: 'function',
    function: { name: wireName(tool.name), description: tool.description, parameters: tool.inputSchema }
  }))
  const optional = {
    temperature: request.temperature,
    max_tokens: request.maxOutputTokens,
    top_p: request.topP,
    seed: request.seed,
    stop: request.stop ? [...request.stop] : undefined,
    ...(tools.length ? { tools, tool_choice: wireToolChoice(request.toolChoice) } : {})
  }
  const defined = Object.entries(optional).filter(([, value]) => value !== undefined)
  return { model, stream: false, messages: request.messages.map(wireMessage), ...Object.fromEntries(defined) }
}

const count = value => (Number.isSafeInteger(value) && value >= 0 ? value : undefined)

function wireUsage(raw) {
  if (!raw || typeof raw !== 'object') return undefined
  const reasoning = count(raw.completion_tokens_details?.reasoning_tokens)
  const completion = count(raw.completion_tokens)
  const usage = {
    inputTokens: count(raw.prompt_tokens),
    outputTokens: completion !== undefined && reasoning !== undefined ? Math.max(0, completion - reasoning) : completion,
    reasoningTokens: reasoning,
    totalTokens: count(raw.total_tokens)
  }
  return Object.fromEntries(Object.entries(usage).filter(([, value]) => value !== undefined))
}

function parseToolCall(call, names) {
  const name = String(call?.function?.name ?? '')
  const base = { id: String(call?.id ?? `call_${Math.random().toString(36).slice(2)}`), name: names.get(name) ?? name }
  try {
    const args = JSON.parse(call?.function?.arguments || '{}')
    if (args && typeof args === 'object' && !Array.isArray(args)) return { ...base, arguments: args }
  } catch {}
  return { ...base, arguments: {}, argumentsError: 'Tool arguments were not a JSON object' }
}

function parseCompletion(raw, request) {
  const message = raw?.choices?.[0]?.message
  if (!message) throw new Error('Model response had no choices')
  const names = new Map((request.tools ?? []).map(tool => [wireName(tool.name), tool.name]))
  const toolCalls = (Array.isArray(message.tool_calls) ? message.tool_calls : []).map(call => parseToolCall(call, names))
  const content = (typeof message.content === 'string' ? message.content : '') + (typeof message.refusal === 'string' ? message.refusal : '')
  const usage = wireUsage(raw.usage)
  return { content, ...(toolCalls.length ? { toolCalls } : {}), ...(usage ? { usage } : {}) }
}

function failure(cfg, message, retryable, retryAfterMs) {
  return Object.assign(new Error(redact(message, cfg.env)), { retryable, retryAfterMs })
}

function retryAfter(response) {
  const seconds = Number(response.headers?.get?.('retry-after'))
  return Number.isFinite(seconds) && seconds >= 0 ? Math.min(seconds * 1000, 10_000) : undefined
}

async function attempt(cfg, body, callerSignal) {
  const timeout = AbortSignal.timeout(cfg.timeoutMs)
  const signal = callerSignal ? AbortSignal.any([callerSignal, timeout]) : timeout
  const headers = { 'content-type': 'application/json', authorization: `Bearer ${cfg.key}` }
  let response
  try {
    response = await (cfg.fetch ?? globalThis.fetch)(cfg.endpoint, { method: 'POST', headers, body: JSON.stringify(body), signal })
    if (response.ok) return JSON.parse(await response.text())
  } catch (error) {
    if (callerSignal?.aborted) throw failure(cfg, 'Model request aborted', false)
    const reason = timeout.aborted ? `timed out after ${cfg.timeoutMs} ms` : error.name
    throw failure(cfg, `Model request failed: ${reason}`, !(error instanceof SyntaxError))
  }
  const detail = (await response.text().catch(() => '')).slice(0, 200)
  const retryable = response.status === 408 || response.status === 429 || response.status >= 500
  throw failure(cfg, `Model request failed: HTTP ${response.status} ${detail}`, retryable, retryAfter(response))
}

async function post(cfg, body, signal) {
  for (let n = 0; ; n++) {
    try { return await attempt(cfg, body, signal) }
    catch (error) {
      if (!error.retryable || n >= cfg.retries) throw error
      await cfg.sleep(error.retryAfterMs ?? Math.min(500 * 2 ** n, 8000))
    }
  }
}

/** Builds an Omega-compatible Chat Completions provider from OPENAI_BASE_URL, OPENAI_API_KEY and OPENAI_MODEL. */
export function makeModel(options = {}) {
  const env = options.env ?? process.env
  if (!env.OPENAI_API_KEY || !env.OPENAI_MODEL) throw new Error('OPENAI_API_KEY and OPENAI_MODEL are required')
  const cfg = {
    env,
    key: env.OPENAI_API_KEY,
    model: env.OPENAI_MODEL,
    endpoint: `${baseUrl(env.OPENAI_BASE_URL)}/chat/completions`,
    timeoutMs: options.timeoutMs ?? 120_000,
    retries: options.retries ?? 2,
    sleep: options.sleep ?? pause,
    fetch: options.fetch
  }
  return {
    id: 'daybreak-chat',
    supports: ['text'],
    honorsMaxOutputTokens: true,
    async generate(request) {
      return parseCompletion(await post(cfg, wireBody(cfg.model, request), request.signal), request)
    }
  }
}

// ---------------------------------------------------------------- Tirion regression test

const ANSWER_FIELDS = ['final_text', 'result', 'output', 'text', 'message', 'content', 'answer', 'response', 'final']

function jsonFromText(text) {
  let body = text.trim()
  if (body.length >= 6 && body.startsWith('```') && body.endsWith('```')) {
    body = body.slice(3, -3)
    if (body.slice(0, 4).toLowerCase() === 'json') body = body.slice(4)
    body = body.trim()
  }
  try { return JSON.parse(body) } catch { return undefined }
}

const looksLikeAnswer = value => value && typeof value === 'object' && !Array.isArray(value) && 'args' in value && 'expected' in value

function findAnswer(value, depth = 0) {
  if (looksLikeAnswer(value)) return value
  if (typeof value === 'string' && depth < 4) return findAnswer(jsonFromText(value), depth + 1)
  if (!value || typeof value !== 'object' || depth >= 4) return undefined
  for (const field of ANSWER_FIELDS) {
    const found = findAnswer(value[field], depth + 1)
    if (found) return found
  }
  return undefined
}

/** Strictly validates {args:number[], expected:number|boolean}; throws on anything else. */
export function validateAnswer(answer) {
  const keys = Object.keys(answer ?? {}).sort((a, b) => a.localeCompare(b)).join()
  if (keys !== 'args,expected') throw new Error('Tirion answer must have exactly args and expected')
  const { args, expected } = answer
  if (!Array.isArray(args) || args.length < 1 || args.length > 16 || !args.every(Number.isFinite)) {
    throw new Error('Tirion answer args must be 1 to 16 finite numbers')
  }
  if (typeof expected !== 'boolean' && !(typeof expected === 'number' && Number.isFinite(expected))) {
    throw new Error('Tirion answer expected must be a finite number or boolean')
  }
  return { args: [...args], expected }
}

/** Extracts and validates the answer from the stdout of `tirion --format result-json`. */
export function parseAnswer(stdout) {
  let outer
  try { outer = JSON.parse(stdout) } catch { throw new Error('Tirion output was not JSON') }
  const answer = findAnswer(outer)
  if (!answer) throw new Error('Tirion output had no {args, expected} answer')
  return validateAnswer(answer)
}

function clip(value, limit) {
  const text = typeof value === 'string' ? value : JSON.stringify(value ?? null)
  return text.length > limit ? `${text.slice(0, limit)}…` : text
}

function buildPrompt(item, advice, env) {
  return redact([
    'A mutation was applied to one SaaS billing rule. Write the regression test that distinguishes the original rule from the mutant.',
    'Do not use tools or files. Reply with only a JSON object {"args": number[], "expected": number|boolean}:',
    'args are the numeric arguments for the rule function and expected is the result the ORIGINAL rule returns for them.',
    `Item: ${clip(item, 6000)}`,
    `Advice: ${clip(advice ?? '', 2000)}`
  ].join('\n'), env)
}

function minimalEnv(env) {
  const names = ['PATH', 'HOME', 'TMPDIR', 'LANG', 'TIRION_HOME', 'OPENAI_API_KEY']
  return Object.fromEntries(names.filter(name => env[name] !== undefined).map(name => [name, env[name]]))
}

function runProcess(command, args, { cwd, env, timeoutMs, maxBytes }) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, env, shell: false, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
    let out = ''
    let err = ''
    let done = false
    const finish = (settle, value) => {
      if (done) return
      done = true
      clearTimeout(timer)
      settle(value)
    }
    const stop = message => {
      child.kill('SIGKILL')
      finish(reject, new Error(message))
    }
    const timer = setTimeout(() => stop(`tirion timed out after ${timeoutMs} ms`), timeoutMs)
    child.stdout.setEncoding('utf8').on('data', chunk => {
      out += chunk
      if (out.length > maxBytes) stop('tirion output too large')
    })
    child.stderr.setEncoding('utf8').on('data', chunk => { err = (err + chunk).slice(-2000) })
    child.once('error', error => finish(reject, error))
    child.once('close', (code, signal) => {
      if (code === 0) finish(resolve, out)
      else finish(reject, new Error(`tirion exited with ${code ?? signal}: ${err.trim()}`))
    })
  })
}

/** Asks the user's Tirion (ask mode, empty temp dir, minimal env) for a regression test of a mutated billing rule. */
export async function writeTest(item, advice, options = {}) {
  const env = options.env ?? process.env
  const dir = await mkdtemp(join(tmpdir(), 'daybreak-tirion-'))
  try {
    const args = ['--mode', 'ask', '--prompt', buildPrompt(item, advice, env), '--format', 'result-json']
    const stdout = await runProcess(options.command ?? 'tirion', args, {
      cwd: dir,
      env: minimalEnv(env),
      timeoutMs: options.timeoutMs ?? 180_000,
      maxBytes: 1_000_000
    })
    return parseAnswer(stdout)
  } catch (error) {
    throw new Error(redact(error.message, env))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

// ---------------------------------------------------------------- SonarQube Cloud gate

const SONAR_API = 'https://sonarcloud.io'
const PROJECT_KEY = /^[A-Za-z0-9_.:-]{1,400}$/

const verdict = (status, reason, revision = null, url = null) => ({ status, reason, revision, url })

async function defaultGit(args) {
  const { stdout } = await run('git', args, { timeout: 10_000, maxBuffer: 1_000_000 })
  return stdout
}

async function headRevision(git) {
  const revision = (await git(['rev-parse', 'HEAD'])).trim()
  if (!/^[0-9a-f]{40}([0-9a-f]{24})?$/.test(revision)) throw new Error('Could not read the git HEAD revision')
  return revision
}

async function isClean(git) {
  return (await git(['status', '--porcelain', '--untracked-files=no'])).trim() === ''
}

async function sonarJson(cfg, path, params) {
  const url = new URL(path, SONAR_API)
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value)
  const headers = { accept: 'application/json', ...(cfg.token ? { authorization: `Bearer ${cfg.token}` } : {}) }
  const response = await (cfg.fetch ?? globalThis.fetch)(url, { headers, signal: AbortSignal.timeout(cfg.timeoutMs) })
  if (!response.ok) throw new Error(`SonarQube Cloud returned HTTP ${response.status}`)
  return JSON.parse(await response.text())
}

async function latestAnalysis(cfg) {
  const data = await sonarJson(cfg, '/api/project_analyses/search', { project: cfg.key, ps: '1' })
  return Array.isArray(data?.analyses) ? data.analyses[0] : undefined
}

async function qualityGate(cfg, analysisId) {
  const data = await sonarJson(cfg, '/api/qualitygates/project_status', { analysisId })
  return data?.projectStatus?.status
}

/** Fails closed: PASS only when the newest analysis is for the exact clean HEAD and its quality gate is OK. */
export async function gate(options = {}) {
  const env = options.env ?? process.env
  const key = env.SONAR_PROJECT_KEY
  if (!key || !PROJECT_KEY.test(key)) return verdict('UNKNOWN', 'SONAR_PROJECT_KEY is missing or invalid')
  const url = `https://sonarcloud.io/project/overview?id=${encodeURIComponent(key)}`
  const cfg = { key, token: env.SONAR_TOKEN || '', fetch: options.fetch, timeoutMs: options.timeoutMs ?? 15_000 }
  let revision = null
  try {
    const git = options.git ?? defaultGit
    revision = await headRevision(git)
    if (!(await isClean(git))) return verdict('UNKNOWN', 'Tracked sources have uncommitted changes', revision, url)
    const analysis = await latestAnalysis(cfg)
    if (!analysis?.key) return verdict('UNKNOWN', 'SonarQube Cloud has no analysis for this project', revision, url)
    if (analysis.revision !== revision) return verdict('UNKNOWN', 'Latest analysis is stale: it is not for the current HEAD', revision, url)
    const status = await qualityGate(cfg, analysis.key)
    if (status === 'OK') return verdict('PASS', 'Quality gate passed for the current HEAD', revision, url)
    if (status === 'ERROR') return verdict('FAIL', 'Quality gate failed for the current HEAD', revision, url)
    return verdict('UNKNOWN', `Quality gate status was ${String(status).slice(0, 40)}`, revision, url)
  } catch (error) {
    return verdict('UNKNOWN', redact(`Gate check failed: ${error.message}`, env).slice(0, 300), revision, url)
  }
}
