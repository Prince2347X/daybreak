# Daybreak core plan

1. Define a serializable case format and a small allow-listed expression interpreter. Build at least 26 SaaS boundary cases with independent baseline expectations and a mix of existing kills and survivors.
2. Build one Omega workflow per case: probe → Scout → proposal → repeated verification → Editor → gate → result. Only survivors request a proposal; only a validated numeric vector can become a regression proof. Agent prose and gate metadata cannot change the verdict.
3. Persist Omega checkpoints and validated proposals with atomic replacement. Resume the same case and model from the last committed boundary; reuse a completed result without calling integrations again. Reject mismatched or corrupt state rather than silently rerunning.
4. Test the lab, workflow, negative controls, and interruption/recovery with Omega's scripted provider and local scratch directories. Run the Node test suite without live integrations.

Out of scope: UI, README, CI, and live services. See the module contracts in `src/lab.mjs` and `src/crew.mjs`.
