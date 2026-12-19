// Run only in a disposable checkout of a trusted npm project. Its tests execute locally.
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, lstatSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import ts from 'typescript'

const git = (cwd, ...args) => execFileSync('/usr/bin/git', args, {
  cwd, encoding: 'utf8', timeout: 15_000, maxBuffer: 16_000_000, stdio: ['ignore', 'pipe', 'ignore']
})
const now = () => new Date().toISOString()
const swaps = new Map([['<', '<='], ['<=', '<'], ['>', '>='], ['>=', '>']])
const excluded = /(^|\/)(?:\.[^/]+|node_modules|vendor|coverage|dist|build|out|__tests__|__fixtures__|__mocks__|tests?|specs?|fixtures?|e2e)(\/|$)/i

function eligible(file, prefix) {
  return file.startsWith(prefix) && !excluded.test(file) &&
    /\.(?:[cm]?[jt]s|[jt]sx)$/i.test(file) &&
    !/(?:^|[./_-])(?:spec|test|tests|min|generated|d)\.[^.]+$/i.test(file)
}

function comparisons(file, text, limit) {
  const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest)
  if (tree.parseDiagnostics.length) return []
  const matches = []
  function visit(node) {
    if (matches.length >= limit) return
    if (ts.isBinaryExpression(node)) {
      const op = node.operatorToken.getText(tree)
      if (swaps.has(op)) {
        const offset = node.operatorToken.getStart(tree)
        const { line, character } = tree.getLineAndCharacterOfPosition(offset)
        matches.push({ file, offset, op, swapped: swaps.get(op), location: file + ':' + (line + 1) + ':' + (character + 1) })
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(tree)
  return matches
}

function sourcePrefix(source) {
  if (!source || source === '.') return ''
  const parts = source.split('/')
  if (parts.at(-1) === '') parts.pop()
  if (!parts.length || parts.some(p => !p || p === '..' || p === '.')) throw Error('Use a repository-relative source folder')
  return parts.join('/') + '/'
}

export function discover(cwd, limit, source) {
  const prefix = sourcePrefix(source)
  const cases = []
  for (const file of git(cwd, 'ls-files', '-z').split('\0')) {
    if (!eligible(file, prefix)) continue
    const path = join(cwd, file)
    const stat = lstatSync(path)
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > 1_000_000 || realpathSync(path) !== path) continue
    const text = readFileSync(path, 'utf8')
    if (text.includes('\uFFFD')) continue
    for (const match of comparisons(file, text, limit - cases.length)) cases.push({ ...match, text })
    if (cases.length === limit) break
  }
  return cases
}

function checkClean(cwd) {
  if (git(cwd, 'status', '--porcelain', '--untracked-files=no').trim()) {
    throw Error('Tracked files changed. Run in a fresh, disposable Git checkout.')
  }
}

// npm starts a shell for the project's own test script. Stop its whole process group on timeout.
export function runTests(cwd, timeoutMs = 60_000) {
  return new Promise(resolveResult => {
    const bin = dirname(process.execPath)
    const child = spawn(join(bin,'npm'), ['test'], {
      cwd, detached: true, stdio: 'ignore', shell: false,
      env: { ...process.env, PATH: bin + ':/usr/bin:/bin', CI: 'true' }
    })
    const timer = setTimeout(() => {
      if (child.pid) {
        try { process.kill(-child.pid, 'SIGKILL') } catch { child.kill('SIGKILL') }
      }
    }, timeoutMs)
    child.once('error', () => { clearTimeout(timer); resolveResult('error') })
    child.once('exit', (code, signal) => {
      clearTimeout(timer)
      if (signal || code == null || code >= 126) resolveResult('error')
      else resolveResult(code === 0 ? 'pass' : 'fail')
    })
  })
}

async function probe(cwd, change, run) {
  const {file, text, offset, op, swapped} = change
  const path = join(cwd, file)
  checkClean(cwd)
  if (realpathSync(path) !== path || readFileSync(path, 'utf8') !== text) throw Error('Source changed before mutation')
  const modified = text.slice(0, offset) + swapped + text.slice(offset + op.length)
  try {
    writeFileSync(path, modified)
    const outcome = await run(cwd)
    return readFileSync(path, 'utf8') === modified ? outcome : 'error'
  } finally {
    writeFileSync(path, text)
  }
}

const notes = {
  review: ['npm test exited successfully with both versions.', 'The simulated change survived.', 'Inspect the equality boundary and verify the test command exercises this file.'],
  caught: ['npm test passed on the original and failed on the simulated change.', 'The command detected a difference. Compilation or a flaky test can also cause failure.', 'Reproduce before treating this as an assertion failure.'],
  error: ['The modified test run did not produce a usable result.', 'No conclusion about coverage.', 'Check the timeout, test process and build steps.']
}

export async function runRepository({cwd = process.cwd(), env = process.env, run = runTests} = {}) {
  cwd = realpathSync(cwd)
  const limit = Number(env.DAYBREAK_LIMIT ?? 5)
  if (!Number.isInteger(limit) || limit < 1 || limit > 20) throw Error('DAYBREAK_LIMIT must be an integer from 1 to 20')
  if (relative(cwd, git(cwd, 'rev-parse', '--show-toplevel').trim())) throw Error('Run from the Git repository root')
  checkClean(cwd)
  const revision = git(cwd, 'rev-parse', 'HEAD').trim()
  const cases = discover(cwd, limit, env.DAYBREAK_SOURCE)
  if (!cases.length) throw Error('No eligible comparisons in tracked JavaScript or TypeScript source')
  const started = now()
  const events = [{ time: started, label: 'Shift opened' }]
  const rows = []
  if (await run(cwd) !== 'pass') throw Error('Baseline npm test failed or timed out. Check it before mutating source.')
  events.push({ time: now(), label: 'Baseline npm test passed' })
  for (const change of cases) {
    const id = 'comparison-' + (rows.length + 1)
    events.push({ time: now(), label: id + ' / start' })
    const result = await probe(cwd, change, run)
    const status = { pass: 'review', fail: 'caught' }[result] ?? 'error'
    const [proof, brief, advice] = notes[status]
    const time = now()
    rows.push({ id, title: change.location, change: change.op + ' to ' + change.swapped,
      status, proof, brief, advice, candidate: null, gate: {status: 'UNKNOWN', reason: 'No gate queried'}, time })
    events.push({time, label: id + ' / ' + status})
  }
  checkClean(cwd)
  const updated = now()
  events.push({time: updated, label: 'Shift closed'})
  return {mode: 'repository', repository: env.GITHUB_REPOSITORY || 'Local repository', revision,
    started, updated, finished: true, total: cases.length, rows, events}
}

export async function main() {
  const output = process.env.DAYBREAK_OUTPUT
  if (!output || !isAbsolute(output) || existsSync(output)) throw Error('Set DAYBREAK_OUTPUT to a new absolute JSON path')
  const report = await runRepository()
  writeFileSync(resolve(output), JSON.stringify(report, null, 2), { flag: 'wx', mode: 0o600 })
  console.log('Daybreak checked %d comparisons. Review the report for failures and survivors.', report.total)
}

if (import.meta.main) await main()
