[![Daybreak. Overnight mutation testing with Tirion and Omega. A sunrise over forested hills.](docs/images/daybreak.png)](https://daybreak-nightshift.pages.dev/)

<p align="center">
  <a href="https://daybreak-nightshift.pages.dev/"><strong>Explore the morning report</strong></a>
  &nbsp; &middot; &nbsp;
  <a href="https://daybreak-nightshift.pages.dev/setup/"><strong>Set up your repository</strong></a>
  &nbsp; &middot; &nbsp;
  <a href="runs/evidence/night-shift.jsonl">Inspect the run log</a>
</p>
<p align="center">
  <a href="https://github.com/Prince2347X/daybreak/actions/workflows/checks.yml"><img alt="Daybreak tests" src="https://github.com/Prince2347X/daybreak/actions/workflows/checks.yml/badge.svg?branch=main"></a>
  <a href="https://sonarcloud.io/project/overview?id=Prince2347X_daybreak"><img alt="SonarQube quality gate" src="https://sonarcloud.io/api/project_badges/measure?project=Prince2347X_daybreak&amp;metric=alert_status"></a>
</p>

## Would your tests catch one extra day of free access?

The trial ends after 14 days. Tests for days 1 and 15 pass on both sides of this one-character change.

```diff
- elapsedDays < 14
+ elapsedDays <= 14
```

Daybreak deliberately makes a small change like this and checks whether the tests notice. In our overnight billing lab, Tirion proposed the missing test. **On day 14, access must be denied.** The test passed on the original rule and failed on the simulated change three times in a row.

[![The Daybreak report with 18 proposals, nine existing catches and one incomplete case](docs/images/report.png)](https://daybreak-nightshift.pages.dev/)

## What happened overnight

On December 19, TeamX ran [revision 3fb86ed](https://github.com/Prince2347X/daybreak/tree/3fb86ed) for **6 hours and 10 minutes**. Omega recorded [958 events](runs/evidence/night-shift.jsonl) with zero process restarts. The crew checked 28 sample billing rules at scheduled intervals.

| Result | Cases | What to do next |
| --- | ---: | --- |
| New tests verified | 18 | Review the proposed inputs and expected values |
| Existing tests caught the change | 9 | No additional test needed |
| Check interrupted | 1 | Investigate the 10,000-event overage alert |

SonarQube passed for the source revision at export. The crew exported 18 proposals for review. Nothing was merged.

Open the [interactive report](https://daybreak-nightshift.pages.dev/) and press **Listen to brief** for the 34-second handover. Select **Trial access** in the queue, compare the results, then open the evidence. The bell keeps a history of the shift. Review marks clear on reload and never approve code.

![Day 14 in the review queue. Expected false, original false, simulated true.](docs/images/review.png)

## Try your own repository

[Prepare a GitHub Actions workflow](https://daybreak-nightshift.pages.dev/setup/) for a trusted JavaScript or TypeScript project with a root `package-lock.json` and a working `npm test` command on Node 24. No Daybreak account or AI key required.

1. Paste your GitHub repository URL. Optionally add a public SonarQube Cloud dashboard URL, a source directory and a daily schedule.
2. Choose **Prepare workflow** and review the YAML. Commit it under `.github/workflows/` on the default branch. If the branch has a different name, update it in the form.
3. In **Actions**, select **Daybreak**, run the workflow and download the resulting artifact. Unzip it and open `Daybreak.html`.

[![Repository setup with source folder, run size and scheduling options](docs/images/setup.png)](https://daybreak-nightshift.pages.dev/setup/)

The [repository runner](src/repository.mjs) uses your GitHub Actions minutes. It installs dependencies with lifecycle scripts disabled, runs your baseline, then switches up to 20 tracked comparisons between strict and inclusive operators. Each test invocation has a 60-second limit. It restores the file after each check. Only run it on trusted branches because it executes your test script.

A passing test command after a mutation identifies a gap to investigate. A failure can also come from compilation or a flaky test. This workflow measures those outcomes. The separate billing lab below adds Omega orchestration and AI-generated proposals.

## Run the billing lab

Use Git, Node 24.2+ and npm on macOS or Linux. The rehearsal uses a scripted model and deterministic boundary search. No credentials or provider calls are needed.

```sh
git clone https://github.com/Prince2347X/daybreak.git
cd daybreak
npm ci --ignore-scripts
npm test
npm run demo
npm run share
```

Open `runs/rehearsal/Daybreak.html` or send that one file to a teammate. The report labels rehearsals separately from live runs.

### Who does what

| Stage | Responsibility |
| --- | --- |
| [Billing lab](src/lab.mjs) | Evaluate baseline inputs against both versions of the rule |
| [Omega Scout](src/crew.mjs) | Identify a boundary worth testing when a change survives |
| [Tirion](src/services.mjs) | Propose numeric inputs and an expected result through the headless CLI |
| [Verifier](src/crew.mjs) | Run three comparisons using an allow-listed interpreter. Generated code never executes |
| [Omega Editor](src/crew.mjs) | Write the handover from measured evidence |
| [Export](src/export.mjs) | Recheck the exact clean revision in SonarQube and replay each proposal before export |

### Pull the plug

Run `npm run crash`. A separate offline test kills a child with SIGKILL just after the proposal is cached and before Omega saves the next checkpoint. A fresh runner must reuse the proposal, skip the completed probe and Scout steps, and finish verification. See the [recovery test](test/crew.test.mjs) and [Omega recipe](https://github.com/future-agi/omega/tree/main/examples/cookbook/39-crash-safe-workflow).

<details>
<summary><strong>Run a live shift and audit the evidence</strong></summary>

Install [Tirion](https://www.tirioncode.com/docs/quickstart/) and copy `.env.example` to `.env`. Set `OPENAI_BASE_URL`, `OPENAI_API_KEY`, `OPENAI_MODEL` and `SONAR_PROJECT_KEY`. Use an OpenAI-compatible Chat Completions model supported by Tirion. A private Sonar project may need a read token. The provider receives sample rules and agent outputs. Keep keys and raw model sessions private.

- `npm run live` runs three cases immediately.
- `npm run night` schedules 28 cases across 370 minutes. On macOS use `caffeinate -i npm run night` with the lid open. Allow for two agent calls per case and a Tirion proposal per survivor, plus retries.
- Refresh `runs/night/report/index.html` to see progress. To resume after an interruption, repeat the command. An interrupted provider call can repeat before persistence. A restarted shift is excluded from the uninterrupted audit.
- Use a fresh `SHIFT_ID` for a separate run. The review command expects the default `runs/night` folder.

After the default shift finishes, keep the working tree on the same clean revision.

```sh
npm run audit -- runs/night --night
npm run review
npm run share -- runs/night
```

The audit checks duration, restarts, the event chain and row digests. The hashes detect accidental edits and are not signatures. Review the model notes before sharing the HTML. Run a fresh analysis on any proposed pull request.

</details>

<details>
<summary><strong>Generate narration or build the public site</strong></summary>

For local narration install `npm install --no-save --package-lock=false kokoro-js@1.2.1`. The first run downloads the Kokoro model. Alternatively set `OPENAI_TTS_MODEL` and optionally `OPENAI_TTS_VOICE` for a provider supporting `/audio/speech`. Run `npm run voice -- runs/night` before sharing. The public example uses a prerecorded Kokoro voice. Personalizing the greeting switches to browser speech.

`npm run build` assembles the static site under `runs/pages/` using [the recorded demo](demo/), the current interface and the Git revision. Serve that folder over HTTP. The [deployment workflow](.github/workflows/deploy.yml) targets Cloudflare Pages on pushes to main. It uses the repository variable `CLOUDFLARE_ACCOUNT_ID` and the Actions secret `CLOUDFLARE_API_TOKEN` with Pages Edit permission.

</details>

---

Built by **TeamX** for [WeMakeDevs Night Shift](https://www.wemakedevs.org/hackathons/nightshift). Tirion was the primary coding agent for the billing crew, tests and report. Codex assisted with research, integration, repository support, interface design, evaluation, narration and deployment.
