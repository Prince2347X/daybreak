import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve, delimiter } from 'node:path'
import { homedir } from 'node:os'

export function configure() {
  const env = process.env
  const url = new URL(env.OPENAI_BASE_URL || 'https://api.openai.com/v1')
  if (url.username || url.password || url.search || url.hash) throw Error('Use a clean API base URL')
  if (url.protocol !== 'https:' && !['localhost','127.0.0.1'].includes(url.hostname)) throw Error('HTTPS required')
  url.pathname = url.pathname.replace(/\/$/,'').replace(/(\/v1)?$/,'/v1')
  env.OPENAI_BASE_URL = url.href
  env.PATH += delimiter + join(homedir(),'.local','bin')
  env.SONAR_PROJECT_KEY ||= 'Prince2347X_daybreak'
  env.TIRION_HOME = resolve('runs','tirion')
  const dir = join(env.TIRION_HOME,'config')
  mkdirSync(dir,{recursive:true})
  writeFileSync(join(dir,'user-settings.toml'),`[provider_profiles.openai_compatible]
base_url = ${JSON.stringify(url.href)}
[provider_profiles.openai_compatible.authentication.primary]
source = "environment"
name = "OPENAI_API_KEY"
[model_profiles.daybreak]
provider_profile = "openai_compatible"
base_model = ${JSON.stringify(env.OPENAI_MODEL)}
[roles]
build = "daybreak"
`, {mode:0o600})
}
