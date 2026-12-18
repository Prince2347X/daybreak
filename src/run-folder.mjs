import { readdirSync } from 'node:fs'
import { join } from 'node:path'

export function runFolder(request) {
  const match = readdirSync('runs', { withFileTypes: true }).find(entry =>
    entry.isDirectory() && /^[a-z0-9_-]{1,64}$/i.test(entry.name) &&
    request === 'runs/' + entry.name)
  if (!match) throw new Error('Expected a run folder under runs/')
  return join('runs', match.name)
}
