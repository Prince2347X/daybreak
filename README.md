# Daybreak

Which bugs can your green test suite miss? Daybreak changes one billing rule at a time, asks Tirion for a regression test and checks the answer against both versions. Omega coordinates the crew and stores its progress. The morning edition separates demonstrated catches from questions for a maintainer.

Built for [Night Shift](https://www.wemakedevs.org/hackathons/nightshift). Tirion is the primary coding agent. Codex assists with research, integration, evaluation and release engineering.

## Run it

Use Node 24 and a Git checkout. Install with `npm ci`. Run `npm test` and `npm run demo` without credentials. Open `runs/rehearsal/report/index.html`. This offline edition uses a scripted Omega provider and a deterministic boundary search. It is clearly marked and does not count as a night shift.

For live work install [Tirion](https://www.tirioncode.com/docs/quickstart/) and copy `.env.example` to `.env`. Set your OpenAI-compatible Chat Completions endpoint, key and model. The model must support Tirion. Only use a trusted provider. The launcher creates an isolated Tirion profile referencing the key by environment variable. The model receives sample rules and agent outputs. Use a public SonarQube Cloud project key or provide an optional read token.

- `npm run live` runs three cases immediately.
- `npm run night` distributes 28 different rules over 370 minutes to limit provider bursts. Each scheduled check reads the current gate. On macOS use `caffeinate -i npm run night` with the lid open. Expect two Omega agent calls per case and one Tirion request per survivor, plus any retries. There are idle intervals between checks.
- Open `runs/night/report/index.html` locally. Refresh to see progress. Expand a row to compare observed values, listen to the brief or print a handover.
- `npm run audit -- runs/night --night` checks the hash chain, evidence digests, duration, restart count and completion. Hashes detect accidental edits. They are not signatures. Keep the event log and shift.json together. Never publish raw model sessions or environment files.
- `npm run review` independently rechecks the Sonar gate for the exact clean run revision and replays proposed tests before exporting `runs/night/review.json`. It never merges. Sonar checks the source revision, not uncommitted proposals. Require a fresh analysis on any subsequent PR.

## Pull the plug

Run `npm run crash`. A child actually receives SIGKILL between the Tirion proposal cache write and the Omega checkpoint in an offline fixture. The test starts another runner, forbids a second proposal, and checks that Scout and probe never repeat. To resume a real interrupted process repeat the original command. Use a fresh `SHIFT_ID` for a separate run. A provider call interrupted before its result is saved can repeat. A handled workflow failure becomes an error row and the next case proceeds. A restarted shift is not claimed as uninterrupted.

## What the crew does

This is a sample billing-policy project. Add a serializable rule, mutant, parameter ranges and independently expected baseline vectors in `src/lab.mjs`. No generated JavaScript executes. Omega Scout reads measured baseline results. When a mutation survives, the proposal tool invokes headless Tirion for a declarative regression test. Three trials must agree on the original and reject the mutation. Omega Editor writes the brief. An independent SonarQube Cloud API check reports PASS, FAIL or UNKNOWN. The dashboard and export use measured outcomes even if a model claims success.

The evaluation includes incorrect expectations, invalid arguments, a lying agent, stale analyses, network failures, duplicate suppression, baseline kills and the real process interruption. See `test/` and the [Omega recovery recipe](https://github.com/future-agi/omega/tree/main/examples/cookbook/39-crash-safe-workflow).
