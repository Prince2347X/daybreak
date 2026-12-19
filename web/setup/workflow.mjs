// Return only values that are safe as workflow literals or GitHub path segments.
export function project(input) {
  const match = /^(?:https:\/\/github\.com\/)?([a-z0-9-]{1,39})\/([a-z0-9._-]{1,100})\/?$/i.exec(input.trim())
  const name = match?.[2].replace(/\.git$/i, '')
  if (!name || name === '.' || name === '..') throw Error('Enter a GitHub repository URL or owner/repository.')
  return match[1] + '/' + name
}

export function sonarKey(input) {
  if (!input.trim()) return ''
  const url = URL.parse(input.trim())
  const id = url?.searchParams.get('id')
  if (url?.origin !== 'https://sonarcloud.io' || !id || !/^[a-z0-9._:-]{1,400}$/i.test(id)) {
    throw Error('Use a sonarcloud.io project dashboard link containing ?id= or leave this field empty.')
  }
  return id
}

export function buildWorkflow({revision,source,limit,sonar,nightly}) {
  if (!/^[a-f0-9]{40}$/.test(revision)) throw Error('Daybreak version unavailable. Reload this page.')
  if (!Number.isInteger(limit) || limit < 1 || limit > 20) throw Error('Choose 1 to 20 cases.')
  if (source && (source.length > 160 || !source.split('/').every(part => /^[a-z0-9_-]+$/i.test(part)))) {
    throw Error('Use a folder like src or packages/api, or leave it empty for the project root.')
  }
  const schedule = nightly ? "\n  schedule:\n    - cron: '17 1 * * *'" : ''
  return `name: Daybreak
on:
  workflow_dispatch: {}${schedule}
permissions:
  contents: read
jobs:
  check:
    runs-on: ubuntu-latest
    timeout-minutes: 30
    steps:
      - uses: actions/checkout@v4
        with:
          path: project
          persist-credentials: false
      - uses: actions/checkout@v4
        with:
          repository: Prince2347X/daybreak
          ref: ${revision}
          path: daybreak
          persist-credentials: false
      - uses: actions/setup-node@v4
        with:
          node-version: 24
      - run: npm ci --ignore-scripts
        working-directory: daybreak
      - run: npm ci --ignore-scripts
        working-directory: project
      - name: Check boundary mutations
        working-directory: project
        env:
          DAYBREAK_LIMIT: '${limit}'
          DAYBREAK_SOURCE: '${source}'
          DAYBREAK_OUTPUT: \${{ runner.temp }}/daybreak.json
        run: node ../daybreak/src/repository.mjs
      - name: Build the morning report
        working-directory: project
        env:
          SONAR_PROJECT_KEY: '${sonarKey(sonar)}'
        run: node ../daybreak/src/render-repository.mjs
      - uses: actions/upload-artifact@v4
        with:
          name: Daybreak
          path: \${{ runner.temp }}/Daybreak.html
          if-no-files-found: error
          retention-days: 7
`
}
