# Independent review: a retired swatch tool

Coordinator: run the included native fixture. Give a reviewer the two neutral-ID bundles for `retired-guarded` and `retired-late-change`, without the console summary, scenario labels or answer key. The mapping is in your local `results.json`. Both observations are bounded to the interval between release and settlement of the in-flight handler. These are synthetic share-profile bundles; inspect what you intend to hand off.

> Both retired runs finished ivory. Which one changed the visible colour after the tool was unregistered and before its call settled? Which recorded observation supports your answer?

Ask them to cite the run ID, observation name and observed fact. Record what they could and could not determine without the application or your explanation. If useful, give them the third retired bundle with the observation withheld and ask what they can conclude. Its missing observation must stay unknown. Bundle integrity alone is not an answer.

**Reading the bundle:** `bundle verify` SAFE is residual artifact assessment, not application correctness. A SAFE package can still contain failed or unknown observations. Prefer `trace.jsonl` events with `kind: "OUTCOME"` (`name` and `attributes.outcomeStatus`) and `check-results.json` findings. The check-generated `evidence.html` “Check summary” currently repeats artifact status and may omit named outcomes; use the JSON files or a standalone `agent-inspect bundle` for those views until that report is fixed.
