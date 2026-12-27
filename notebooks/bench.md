# The story bench (#241)

Drafted 2026-12-15 as a plan. Phase 0 and a first slice of phase 1 were built and run on 2026-12-17, in `packages/bench`: "The bench as built" says what, and where it departs from the plan, and "The first run" gives its results. The rest is still the plan. The plan rests on:

- the code on `main` at `dd2f587f`:
  - the three evals in `packages/mcp/scripts/` (`manual-eval.ts`, `review-eval.ts`, `series-eval.ts`) and their notebook entries (`notebooks/authoring.md`, "The eval: `pnpm --filter @vizmode/mcp manual-eval`" and "The series eval, run"; `notebooks/review-agent.md`, step 8 on);
  - the tools (`packages/core/src/tools.ts`), the manual and guides (`primer.ts`, `guides.ts`), the catalog's search (`catalog.ts`), and what review draws of a story (`review.ts`);
  - the local host and its CLI (`packages/host-local/src/cli.ts`, `catalog.ts`, `e2e/offline.ts`);
- PLAN.md, in particular "What belongs in the standard library", whose rule that "test prompts for measuring how well Claude draws never shape what Claude reads" this bench has to enforce;
- Anthropic's current prices and API surface (the claude-api reference, cached 2026-11-03, which agrees with the repo's `PRICES` in `reviewer.ts`, read 2026-12-07);
- the literature and benchmarks cited inline. Each citation is placed where it informs a decision.

Numbers marked **assumed** are planning figures. The pilot (phase 1) measures them, and the plan is re-sized from what it finds.

## What it is, in one paragraph

A model is given a short request, as a person would type it ("how does a frog grow?"). It has VizMode's tools on a local server with no voice and no network, and it makes a whole narrated story until it says it is done or reaches a cap. The run is recorded whole: the transcript, the session, the exported story, and the pictures the reviewer will see. Objective measures are read from the record alone, for example beats refused and recovered, warnings left standing, whether a ready asset was searched for and used, and tokens, dollars and time. A reviewer model then judges the story as a viewer meets it. It reads the narration, the storyboards and contact sheets, and a hidden rubric of what this explanation must show. It scores coverage and five dimensions, each score citing the frame or line it rests on. The person running the bench spot-checks the reviewer on a few stories each run, chosen where the reviewer is least sure, plus a random slice. It runs every Claude model, starting with Fable 5.2, Opus 5.5, Sonnet 5.5 and Haiku 5.5, and each new Claude release the day it ships, as a board in which every score links to the story behind it. Other vendors' models (GPT, Gemini, Grok) join it later. The same runs, on two arms, tell whether a guide, tool or component change helped.

## What exists, and what it teaches

| Eval          | Measures                                                            | Model                                    | Spent                         | Lessons kept here                                                                                                                                                                                                                                                                                                                 |
| ------------- | ------------------------------------------------------------------- | ---------------------------------------- | ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `manual-eval` | the first beat only, as a draft; what was read before it            | Sonnet 5.5, 4 runs × 12 prompts × 2 arms | $43.8 in all                  | the MCP-over-stdio harness; keys stripped; `--yes`, `--budget`, `--dry-run` with a fake model; arms interleaved so neither runs at a quieter hour; output caps cut thinking off at 24,000 tokens (settled at 32,000); 4 runs × 12 prompts could not separate 21 from 14 clean beats of 48 with confidence (p ≈ 0.13 on round 1)   |
| `series-eval` | whether stories are grouped and the user told                       | Haiku, Sonnet, Opus, 1 run               | $4.88                         | a narrow judge (Haiku) is enough for a yes/no; a judge must answer through a schema, not free text read for "yes"                                                                                                                                                                                                                 |
| `review-eval` | the gallery's abuse filter against a corpus with expected decisions | Haiku, Sonnet, Opus                      | about $0.05 a full Haiku pass | `reviewInput` and `drawReview` already draw a story as a model should see it (an end frame and six moments per chapter, at sizes priced in visual tokens); findings without a quote count for nothing (`evidenced`); one schema under `$defs` (13 inline copies overflowed the grammar); every verdict records its prompt version |

None of them runs a whole story from a prompt. The review agent judges standards, never quality, so its prompt is not reused. Its drawing, evidence rule, versioning and cost guard are.

Two facts about the platform shape the runner:

- **Sampling can't be fixed.** On API version `2026-10-21` a Messages request carrying `temperature`, `top_p` or `top_k` is refused on every Claude model, and thinking can't be turned off on Opus 5.5 or Sonnet 5.5 ([API version 2026-10-21](https://platform.claude.com/docs/en/api/migration-2026-10-21); [the Opus 5.5 migration guide](https://platform.claude.com/docs/en/models/opus-5-5/migration-guide)). So nondeterminism is handled by repeats and statistics, never by a seed.
- **Forced tool choice is refused** on Opus 5.5 and Sonnet 5.5, so the reviewer answers through structured outputs (`output_config.format`), as the review agent does, and never through a forced tool, as `series-eval`'s judge did.

## The bench as built

`packages/bench`, a workspace package of its own, as section 2 asks:

```
pnpm --filter @vizmode/bench bench [--models fable,opus,sonnet,haiku] [--runs 1]
    [--prompts …] [--categories …] [--split dev|<file>] [--effort high]
    [--judges opus] [--samples 1] [--no-judge] [--budget 300]
    [--parallel 3] [--judge-parallel 8] [--out <dir>] [--dry-run] [--yes]
pnpm --filter @vizmode/bench judge <run> [--judges …] [--samples 2] [--dry-run] [--yes]
pnpm --filter @vizmode/bench report <run>
```

| File                            | What it does                                                                                                                                          |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `prompts/dev.json`              | the dev split with its rubrics and canary                                                                                                             |
| `src/prompts.ts`                | the prompt rules (`promptProblems`) and the leakage check (`leaks`, 5-word shingles)                                                                  |
| `src/model-text.ts`             | every text a model reads before it writes: instructions, tool and argument descriptions, the manual, every page of every guide, from a running server |
| `src/author.ts`                 | one story: the server, the client, the loop, the stops, the record                                                                                    |
| `src/draw.ts`                   | the story drawn once for its judges and for people, in a process of its own                                                                           |
| `src/measures.ts`               | the objective measures, from the record alone                                                                                                         |
| `src/judge.ts`                  | the reviewer: its brief, the two calls, the schemas, the evidence rule, the scores                                                                    |
| `src/report.ts`, `src/stats.ts` | report.md and results.json; Spearman's ρ, Krippendorff's α, the cluster bootstrap                                                                     |
| `src/fake.ts`                   | the fake Messages API of a dry run, as author and as judge                                                                                            |
| `src/cli.ts`                    | the commands, the estimate and `--yes`, the budget, the queue, carrying on a run                                                                      |
| `test/bench.test.ts`            | the rules, the leakage check against a live server, the scoring, the statistics, the measures, and a whole dry run                                    |

A run writes to `~/.vizmode/bench/<run>/`: `run.json`, `results.json`, `report.md`, and a folder a story, `<prompt>/<author>-<n>/`, holding `meta.json`, `transcript.jsonl`, `mcp.jsonl`, `pictures/` (each picture a tool answered with, by content hash), `server.log`, `network.log` (empty unless something was refused), `home/` (the server's home as it left it, the session among it), `review/` (what the judges see, with `input.json` and `pictures.json`), `sheet-dark-N.png` and `sheet-light-N.png`, `story.html`, and `judge/<judge>-<sample>.json`. A run given a folder that holds one carries it on: stories already written are kept, but those the infrastructure failed, and verdicts already given are not asked again.

**As the plan has it:**

- the server: `vizmode serve` from the checkout, a temporary home, `VIZMODE_TTS=off`, both keys removed, preloaded with `e2e/offline.ts`'s guard, its log the story's `network.log`;
- the client: MCP over stdio, the MCP Apps capability advertised under the neutral name `vizmode-bench`, the tools only the view calls (`visibility: ["app"]`) hidden, as a host that renders views hides them;
- the system prompt, the prompt alone as the first turn, tool calls one after another in order, pictures in tool results sent as images;
- the stops: done, one `ifAsked` reply, the four caps (80 calls, 60 requests, 45 minutes, and 64,000 output tokens a request since harness 2; 32,000 in harness 1, which cut Fable off twice), a dollar breaker at about four times the plan's cost a story, refusal, context, and three failed requests in a row as the infrastructure's;
- the record, the objective measures, the version of the harness (2) and of the reviewer (1) on every row;
- the reviewer: its brief (890 words, about 1,200 tokens), the rubric shuffled on every call by a seed of the story, judge and sample, the words from `reviewInput`, the pictures from `drawReview` plus a storyboard a chapter, two calls sharing a cached prefix, structured output with one item under `$defs`, the evidence rule in code, the story score;
- `--yes`, `--budget`, `--dry-run`; a run checks the split's rules and its distance from the guides before it asks anything, and refuses to run on either.

**Built for it outside the package:** `VIZMODE_PICTURES=data` (host-local's `localHost` option `pictures: "data"`), under which a local server fetches no picture by address and reads none from a file, and the guides and errors say so, as on the hosted sandbox. The catalog is the seed: `VIZMODE_SITE` points at port 9 on this computer, where nothing listens, and the catalog falls back to the seed without a word in the server's log.

**Where it departs from the plan, and why:**

- **12 dev prompts, not 40.** The smoke size of section 8, one or two a category: kidneys-clean and breath-lungs (anatomy, asset traps), snake-legs and jellyfish-swim (animals, asset traps), pin-lock (mechanism), email-journey (systems), poll-margin (data), circle-area (math), moon-phases (physical science), silk-road (history), quicksort (code), stock-market (ambiguous). No near misses yet: the catalog now draws cephalopods (`common_octopus`, `longfin_inshore_squid`, `chambered_nautilus`), the plan's example of one. The held-out split isn't written. The other 28 dev prompts and the 40 held out are owed before any A/B decides a change.
- **The rubrics had one writer.** Opus 5.5 wrote every claim from the cited sources; the cross-family critique and the maintainer's approval are owed. Read them as draft rubrics.
- **The storyboard comes in sheets of nine lines.** `scene_frame` takes at most 11 moments, so a chapter of more lines gets two or more sheets, each line's tile then the end. A line whose first word the beat names otherwise (a word the frame can't find) is left out of its sheet.
- **Pictures in order:** the poster, then a chapter's storyboard, end frame and six moments, then the story's own pictures, as drawReview orders them with the storyboard first.
- **Judges at effort `high`, every one,** with adaptive thinking; authors at their default, as users get them. No server-side fallback for either: a refusal is recorded as the run's ending, and a fallback would quietly put another model in the author's chair.
- **Not built yet:** the asset funnel's oracle recall; the warnings re-check against a draft of each final beat (warnings standing are read from each beat's last commit); the runner's own allowlist of API hosts (its process talks to the API and to the server over stdio only); asking again a dimension at an end of the scale with no chapter (it is flagged instead); pairwise judging; the Batch API; `bench audit`; the A/A and ablation tests. The headline judges' own-model rule needs the A/A noise floor, so the report shows both judges' gaps and doesn't yet pick a judge per author.
- **The prompts' distance from the guides** is held by a test against a live server (every text in `model-text.ts`) and by every run. Error templates aren't in it: a model meets one only after writing.

## The first run, 2026-12-17

The smoke size of the plan: the 12 dev prompts, one run, the four Claude authors at their default effort, and every story judged by all four Claude models twice, to measure the judges. The run's `report.md` links every story (`story.html` plays it with captions) and its contact sheets. 46 of the 48 stories were written under harness 1 (32,000 output tokens a request). The other two are owed: see Fable below.

### The board

The headline is the mean of the Fable 5.2 and Opus 5.5 judges. The interval is 95%, by a bootstrap over prompts.

| Author     | Stories | Score  | Interval | Coverage | Accuracy | Medium | Clarity | Sync | Visual | A story | Minutes |
| ---------- | ------- | ------ | -------- | -------- | -------- | ------ | ------- | ---- | ------ | ------- | ------- |
| Fable 5.2  | 10      | **84** | 80–88    | 95       | 4.5      | 4.5    | 4.5     | 4.0  | 3.8    | $4.28   | 10.5    |
| Opus 5.5   | 12      | **82** | 78–85    | 95       | 4.4      | 4.3    | 4.4     | 3.8  | 4.0    | $1.06   | 4.2     |
| Sonnet 5.5 | 12      | **78** | 74–81    | 86       | 4.2      | 4.1    | 4.3     | 3.8  | 3.9    | $0.58   | 3.7     |
| Haiku 5.5  | 12      | **56** | 43–65    | 71       | 3.5      | 2.9    | 3.3     | 2.7  | 3.2    | $0.01   | 1.1     |

Paired by prompt, by the same bootstrap:

| Comparison     | Mean difference | 95% interval   | Prompts the first author won |
| -------------- | --------------- | -------------- | ---------------------------- |
| Fable − Opus   | +2.1            | −1.2 to +5.5   | 6 of 10                      |
| Opus − Sonnet  | +3.9            | −0.3 to +8.2   | 7 of 12                      |
| Sonnet − Haiku | +21.8           | +11.2 to +35.7 | 11 of 12                     |

One run of 12 prompts separates Haiku from the rest and nothing else, as section 6's power analysis says it would. The order of the top three is a lead, not a finding.

### What the authors did

These readings come from the record, with no model.

- **Fable 5.2** looked hardest at its own work: 17.9 frames and films a story, against Opus's 8.8, Sonnet's 7.5 and Haiku's 1.1. It read 4.8 guide topics a story and wrote the longest stories (390 words, about 134 seconds). Its first commit came at a median of 276 seconds.
  - Twice, on snake-legs and poll-margin, it thought for all of a request's 32,000 output tokens before its first beat and was cut off. Harness 1 read that as the end of the turn, so those stories have no beats.
  - Harness 2 doubles the cap to 64,000 and records such an ending as `cap-output`, not `done`. The two stories were set aside, not scored as zero.
  - Writing them again under harness 2 failed at the account's usage limit (below). They stand in the report as the infrastructure's failures, out of every number, so Fable's row covers 10 prompts.
- **Opus 5.5** left no warning standing in any story. On all four prompts whose subject the catalog draws, it found the catalog's asset and drew it.
- **Sonnet 5.5** was refused most often: 2.7 times a story, 11 of them for references to things that don't exist. It left the most warnings standing: 1.6 a story, mostly slow, wrapping and "other" kinds.
  - On two of the four asset prompts it drew its own subject in place of the catalog's: the lungs, without searching, and the jellyfish.
- **Haiku 5.5** wrote short stories: 2.3 beats and about 47 seconds. It barely looked at its work (1.1 times a story). On poll-margin it answered in text, having judged that a picture didn't suit. Its medium score, 2.9, is the lowest of any cell. It cost a cent a story.
- **Every author:**
  - No author asked a clarifying question, even on stock-market, the deliberately vague prompt, so `ifAsked` never fired.
  - Refusals were almost always recovered from: none were abandoned, but for Sonnet's 0.2 a story.
  - Every story with a beat called `scene_show` exactly once.
  - No server tried to reach another computer.

### Choosing the judge

Each judge is measured as section 5 plans, against itself and against the others, with no human labels yet. Each pairing below compares two means of two samples, so every judge stands on the same footing. Agreement with the mean of two judges, as the report's first draft computed it, flatters a small judge.

| Judge      | A story | Itself, \|Δ\| | With Fable, α and \|Δ\| | With Opus, α and \|Δ\| | Accuracy, ρ with the strong | Its board: Fable / Opus / Sonnet / Haiku |
| ---------- | ------- | ------------- | ----------------------- | ---------------------- | --------------------------- | ---------------------------------------- |
| Haiku 5.5  | $0.01   | 4.7           | 0.71, 10.4              | 0.79, 8.6              | 0.49                        | 71 / 70 / 68 / 54                        |
| Sonnet 5.5 | $0.08   | 3.3           | 0.85, 7.3               | 0.89, 5.8              | 0.43                        | 77 / 77 / 72 / 53                        |
| Opus 5.5   | $0.20   | 3.0           | 0.95, 3.7               | –                      | 0.76                        | 83 / 81 / 76 / 54                        |
| Fable 5.2  | $0.48   | 2.5           | –                       | 0.95, 3.7              | 0.76                        | 85 / 82 / 79 / 57                        |

|Δ| is in points of 100 on the story score. α is Krippendorff's α (interval).

- **Coverage** is the narrow judgment, read claim by claim, and every judge makes it alike. Each pair's α is 0.96 to 0.98, |Δ| is 2 to 4 points, and 90 to 95% of claims are credited alike. Haiku reads coverage as well as Sonnet does.
- **The five dimensions** are where the small judges fall away:
  - On accuracy, Sonnet and Haiku rank stories unlike either strong judge (ρ 0.43 and 0.49), and the strong judges agree with each other at 0.76.
  - On sync, Haiku and Fable barely agree (α 0.34).
- **The board.** Every judge ranks the authors in the same order, but the small judges compress it. Under Haiku the top three sit within 3 points of each other. Under Sonnet, Fable and Opus tie. Telling those authors apart is the bench's whole purpose.
- **Self-preference.** On its own model's stories, Fable outscores Opus by 0.2 points more than on the others' stories, and Opus outscores Fable by 0.8 points more. Neither shows a preference at this size. Fable is simply about 2 points more generous on everyone's stories. The A/A noise floor is owed before self-preference is ruled out.

**The decision.** Opus 5.5, at effort `high` with one sample, is now the bench's default judge (`--judges opus`), for these reasons:

- It differs from Fable by 3.7 points a story, about as much as either differs from itself on a second reading (2.5 to 3.0).
- It ranks the authors in the same order, with about the same gaps.
- It costs 40% as much as Fable.

Sonnet and Haiku don't measure well enough for the headline. A run that asks for Fable as well gets the mean of the two (`--judges fable,opus`). `--judges haiku,sonnet,opus,fable --samples 2` measures the choice again.

**Not yet measured:**

- whether Opus agrees with people: section 5's human calibration is owed, and it decides whether agreeing with Fable is agreeing with a viewer;
- a judge below effort `high`;
- a split reviewer, with Haiku reading coverage and Opus the rest. Haiku measures well enough for the coverage call, but the saving would be about $0.10 a story, so it isn't built.

The evidence rule flagged 10 of 368 verdicts. All 10 gave scores to a story with no beats, and the score sets such a story to 0 regardless.

### What it cost

- **Writing:** $62.63 for the 46 stories, plus $3.44 for Fable's two cut-off stories, which were set aside.
- **Judging:** $70.48 for 368 verdicts.
- **In all:** about $138 at list prices, with the pilot's verdicts that were redone after the storyboard fix.

Section 8 has the measured profile.

**The run ended at the account's usage limit.** The last two Fable verdicts, on stock-market/fable-1, failed with the API's "You have reached your specified API usage limits", which says access returns on 2027-01-01. So did the attempt to write Fable's two stories again. A spend limit on the account binds where section 8 assumed nothing would. What remains of this run waits on that limit:

- the two Fable stories;
- two verdicts;
- runs 2 and 3 for the variance within a prompt.

## 1. The prompt set

### Size and splits

| Split                 | Prompts | Where it lives                                                                                   | Who looks at its stories                                                   | Purpose                                                                                      |
| --------------------- | ------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| **dev**               | 40      | in the repo, `packages/bench/prompts/dev.json`                                                   | anyone, freely                                                             | diagnosis and A/B runs for changes                                                           |
| **held-out**          | 40      | outside the repo, as review-eval keeps its private cases; its digest is recorded in every result | only the human audit, and only as failure modes, never as text for a guide | confirming that a change helped before it is called an improvement; watching for overfitting |
| **public** (phase 3)  | 60      | published with each release                                                                      | everyone                                                                   | the leaderboard's visible half                                                               |
| **private** (phase 3) | 40      | never published                                                                                  | the maintainer's audit                                                     | the leaderboard's hidden half; a quarter rotated each release                                |

**Why 40 and 40.** This is the smallest set for which a paired A/B at 3 runs a prompt can detect a difference of about 5 points out of 100 (see section 6, under assumed variances). It is also the largest whose rubrics one session can write and the maintainer can skim in an afternoon. The pilot measures the variances, and the size is set again from them. The repo is public (MIT, on GitHub), so the dev split is public too. That is why the public benchmark's held-back half is a split of its own, never the dev split.

**Rejected:**

- **One split, as manual-eval has.** Guides would be tuned against the very prompts that score them. "AI Agents That Matter" names missing holdouts as the main route to overfitting in agent benchmarks ([Kapoor et al. 2024](https://arxiv.org/abs/2407.01502)).
- **Hundreds of prompts from the start.** Every prompt needs a rubric worth trusting, and writing them is the real limit. The pilot tells whether more prompts or more runs per prompt buy more precision (section 6).

### Categories

The dev split has 40 prompts, and the held-out split mirrors it:

| Category                         | Dev | What it tests                                                                      | Examples of the kind (not the bench's prompts)                   |
| -------------------------------- | --- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| Anatomy, a ready figure exists   | 5   | finding and using catalog figures; labeling parts; accuracy                        | a torn ACL, what the liver does                                  |
| Animals, a ready species exists  | 5   | the species catalog, found by kind as well as by name; motion (gaits, life stages) | why cats land on their feet, how a frog grows                    |
| Mechanisms with no ready asset   | 5   | writing a component that draws the thing; motion                                   | how a zipper works, why a toilet refills                         |
| Systems and diagrams             | 4   | layout, connectors, sequence                                                       | what happens when you type a web address, how a bill becomes law |
| Data and charts                  | 4   | plots tied to a drawing; accurate numbers                                          | compound interest over decades, mean against median              |
| Math                             | 4   | Math and Plot; terms lit as their parts move                                       | why the derivative of sin is cos, the Pythagorean theorem        |
| Physical science                 | 5   | molecules, light, orbits; misconceptions                                           | why the sky is blue, why ice floats, the seasons                 |
| History and geography            | 3   | maps, eras and timelines                                                           | how the printing press spread                                    |
| Code and algorithms              | 2   | Code with emphasis, stepping through state                                         | binary search, a hash map                                        |
| Ambiguous or underspecified asks | 3   | choosing a focus and saying so; scope                                              | "explain inflation", "how does the internet work"                |

Two kinds of prompt cut across these categories:

- **Asset traps.** In at least 6 prompts a ready asset exists but the prompt never names it ("why do cats always land on their feet" for the cat; "what happens when you tear your ACL" for `knee_cruciates`). These measure discoverability, not recall of a name.
- **Near misses.** In 2 prompts the catalog has something close but wrong, such as a cephalopod, which no body plan draws yet. These measure whether a model forces an asset that doesn't fit.

**Why these categories.** They follow the guides' kinds of visual (diagrams, stages, code, math, interaction, 3d, motion, figures) and the catalog's families. A change to one guide can then be read in the category it touches, and anatomy and species, where the catalog is growing fastest, get enough prompts for the asset funnel (section 3) to mean something.

### Writing prompts that read like real users

The rules every prompt meets, held by a schema test:

- 3 to 25 words, median about 9, like the questions people type into a chat box. The ELI5 dataset's questions are the reference for phrasing ([Fan et al. 2019](https://arxiv.org/abs/1907.09190)); the bench copies none of them.
- No VizMode vocabulary: no "beat", "scene", "component", "Callouts" or "narrate".
- At least 70% say nothing about how to draw. About 20% say "show me" or "visually", as the home page's first prompt does. A few name an audience ("for my 9 year old") or a context ("I have an exam on this tomorrow").
- About 10% are in lower case, or carry a typo or a missing question mark.

**Sources:**

1. **The maintainer's own sessions.** The first messages under `~/.vizmode/sessions` and `scene_feedback` reports. These give the distribution of subjects and phrasings, and are paraphrased, never copied.
2. **The gallery's public titles.** These show which subjects people choose. Only topics are taken from them, never text.
3. **A writer model.** It drafts three candidates for each slot (category, subject, persona, length). A second model from another family rates each with "would a person type this?" and checks the rules above, and the maintainer skims the result once.

Hosted users' private prompts are never a source. The docs' example prompts ("What to ask for") are never bench prompts either, because the site would publish them.

**Rejected:**

- **Prompts written by the maintainer alone.** They take too long and carry one person's phrasing.
- **Public QA datasets verbatim.** Those datasets are in every model's training data, and their questions are written to be answered in text.

### Each prompt's hidden rubric

Each prompt carries a rubric, held in the same file as the prompt and versioned with it:

```json
{
  "id": "frog-growth",
  "version": 1,
  "category": "animals",
  "prompt": "how does a frog grow?",
  "must": [
    {
      "id": "m1",
      "claim": "eggs (spawn) hatch into tadpoles that live in water and breathe with gills",
      "weight": 2
    },
    {
      "id": "m2",
      "claim": "the tadpole grows hind legs before front legs",
      "weight": 1
    },
    {
      "id": "m3",
      "claim": "lungs develop and the gills are lost; the tail is absorbed, not dropped",
      "weight": 2
    },
    {
      "id": "m4",
      "claim": "the change is metamorphosis, and the young froglet leaves the water",
      "weight": 1
    }
  ],
  "show": [
    {
      "id": "v1",
      "claim": "the viewer sees one animal change through its stages in order, not only labels or text",
      "weight": 2
    }
  ],
  "avoid": [{ "id": "a1", "claim": "the tail falls off" }],
  "assets": { "expected": ["anuran species, any"], "acceptable": [] },
  "ifAsked": "Just the basics, for someone who's curious.",
  "sources": [{ "title": "…", "url": "…" }]
}
```

- **`must`**: 3 to 7 atomic claims the explanation conveys, in narration or picture. They are written as claims and not as checklist steps, so any valid route earns credit, as MCP-Atlas's claim rubric does ([Bandi et al. 2026](https://arxiv.org/abs/2602.00933)). Each claim's facts cite a source.
- **`show`**: 1 to 3 things a viewer sees, written as what is on screen and never as which component draws it. Naming a component would turn the rubric into a guide.
- **`avoid`**: 1 to 3 misconceptions common on the subject.
- **`assets`**: the catalog assets that fit, by name or family, at the bench's catalog version. A test fails when a named asset leaves the seed. For prompts with no ready asset, the bench's own oracle queries are run against the catalog at each release, and the prompt is re-categorized when one starts to match.
- **`ifAsked`**: one fixed reply in case the model asks a clarifying question (section 2).

**How rubrics are written.** A strong model drafts each rubric from cited references. A model from another family critiques it for errors, for over-specification (an item only one approach could meet) and for items no picture or line could evidence. The maintainer approves the batch. This follows HealthBench (expert-written per-conversation criteria, graded one by one: [Arora et al. 2025](https://arxiv.org/abs/2505.08775)) and the checklist results of CheckEval ([Lee et al.](https://arxiv.org/abs/2403.18771)) and TICK ([Cook et al. 2024](https://arxiv.org/abs/2410.03608)): yes/no questions per criterion raise agreement between judges, and between judges and people. Rubrics are expected to change after the first audits. Criteria drift once people look at outputs ([Shankar et al. 2024](https://arxiv.org/abs/2404.12272)), so every rubric has a version and every score records it.

**Rejected:** a reference story per prompt, judged against. Making one is expensive. It anchors the judge to one style where VizMode stories legitimately differ, and it would need remaking whenever the medium gains a component.

### Keeping the prompts out of the guides

PLAN.md already states the principle: model-facing text names no topics, and test prompts never shape what Claude reads. The bench enforces it four ways:

1. **A test** in `pnpm test`, which calls no model. It reads the dev prompts and rubrics and fails if the manual, any guide, any tool description or any error template shares a normalized 5-word shingle with a prompt or a rubric claim. Subject words alone are allowed, since "heart" legitimately appears in the anatomy guide. The runner runs the same check against the held-out and private splits before every run on them, and refuses to run if it finds an overlap.
2. **A canary string** (a GUID, as BIG-bench's) in every bench file and every published story page. A canary detects training on the data afterward but doesn't prevent it; GPT-4's base model could reproduce BIG-bench's ([Alignment Forum, 2023](https://www.alignmentforum.org/posts/kSmHMoaLKGcGgyWzs/big-bench-canary-contamination-in-gpt-4)). That is why the held-out and private splits are never published at all.
3. **The three-subjects test applied to fixes.** A guide or component change prompted by a bench failure names three unrelated subjects it serves, as a standard component must. A change that serves only the failing prompt is a template, and PLAN.md forbids templates.
4. **Improvement is claimed only on held-out.** The dev split diagnoses, and the held-out split confirms. The gap between them is watched (section 6). If dev keeps rising while held-out stays flat across several changes, the guides are fitting the dev prompts. A quarter of the held-out split is replaced each quarter, and at once if that gap opens.

## 2. The runner

### Shape

A new workspace package, `packages/bench`. It does not live in `packages/mcp/scripts/` beside the other evals:

- the public phase needs other vendors' SDKs, and they must stay out of the Worker's dependencies;
- it owns data (prompts, rubrics, labels) and a report generator.

It imports `costMicros`, `apiKey` and the review drawing from where they live today.

```
pnpm --filter @vizmode/bench run [--split dev] [--models sonnet] [--runs 2]
    [--arms main=<path>,change=<path>] [--prompts frog-growth,…] [--categories animals]
    [--budget 300] [--parallel 4] [--dry-run] [--yes]
pnpm --filter @vizmode/bench judge <run-dir> [--reviewer opus] [--batch]
pnpm --filter @vizmode/bench report <run-dir> [--against <baseline-run-dir>]
pnpm --filter @vizmode/bench audit [<run-dir>]
```

- **A run spends money deliberately**, as `review-eval` does: without `--yes` it estimates the cost from the pilot's measured token profile and stops. `--budget` stops starting new stories once it is spent. `--dry-run` drives the whole harness with a fake model that commits a canned story, and spends nothing. Nothing in `pnpm test` or `pnpm e2e` imports it, and the dry run is the only part a unit test exercises.
- **Arms are checkouts:** a path to each built worktree, with each arm's runs interleaved by prompt as manual-eval interleaves them, so API drift and load fall on both alike. `manual-eval`'s snapshot of one tool's text generalizes to a whole checkout, since a change may touch the manual, a component and the check at once.

### Driving the tools

- Each story gets its own `vizmode serve --no-open --port 0`, started from the arm's checkout:
  - in a temporary home (`host-local/test/temp.ts`);
  - with `VIZMODE_TTS=off`;
  - with both keys removed from its environment;
  - preloaded with `e2e/offline.ts`'s guard, so any connection off this computer is refused and logged.
- **The runner's own process** may reach only the model vendors' API hosts, by an allowlist, and a run that touches anything else fails loudly.
- **The client** connects over MCP stdio and advertises the MCP Apps capability, as an MCP Apps host does, so `scene_show` is listed. It does this by capability, never by naming itself `claude-ai`. The product's main surfaces are hosts that render views, and a neutral client name keeps the tool surface the same for every vendor.
- **The catalog** is the seed at the arm's commit. `VIZMODE_SITE` points at a closed local port so no site index is fetched. Phase 0 verifies that the local catalog falls back to the seed quietly. The catalog's digest is recorded in each result.
- **Pictures by web address** would be refused offline, but the local guides offer them. Phase 0 adds a host setting, say `VIZMODE_PICTURES=data`, under which the local host serves `PICTURE_WAYS_DATA` and refuses by address, as the sandbox already does. The guides then describe what the bench allows.
  - Rejected: a recorded cache of web pictures. It isn't reproducible, and it invites licensing questions.
- **The model** has a system prompt that frames it neutrally for every vendor: "You are an AI assistant in a chat app. The user has connected VizMode, an MCP app whose tools are available to you", then VizMode's own instructions. It is never "You are Claude". The user's turn is the prompt alone.
- **Tool calls** in one answer run in the order given, one after another, so a run is reproducible given the model's outputs.
- **Pictures** in tool results reach the model as images. This differs from manual-eval, which left them out because it measured only the first beat: using drafts, frames and films to look at one's own work is part of the medium. Where an API takes no image inside a tool result, the adapter sends the picture in the next user message, labeled as that tool's.

### When a run stops

- **Done:** the model ends its turn without a tool call. This is the normal end.
- **One clarifying question:** if the model ends its first turn with a question and no committed beat, the rubric's `ifAsked` is sent once, as the user's reply. A second question ends the run.
  - This is the smallest user simulator that is fair to a sensible question on an ambiguous ask and stays deterministic. τ-bench's simulated user is the general form ([Yao et al. 2024](https://arxiv.org/abs/2406.12045)). It isn't needed here, where the user only asks once.
  - Asking is recorded as a measure.
- **Caps:** the run ends as it stands if it reaches any of these:
  - 80 tool calls;
  - 60 model requests;
  - 45 minutes;
  - 32,000 output tokens a request (manual-eval's thinking ran through 24,000);
  - a dollar breaker of four times the model's planned cost per story.

  No warning is sent near a cap, since no chat app sends one. The caps are set at 1.5 times the pilot's 99th percentile, so a run that behaves well never meets one. A capped run is scored on what it committed, and counted.
  - Published benchmarks state their caps and keep them fixed: MCPMark runs 100 turns and 3,600 s ([Wu et al. 2025](https://arxiv.org/abs/2509.24002)), MCP-Bench 20 rounds ([Wang et al. 2025](https://arxiv.org/abs/2508.20453)). OSWorld rows run at 15, 50 or 100 steps and can't be compared across caps ([OSWorld-Verified](https://xlang.ai/blog/osworld-verified)). So the caps are part of the bench's version.

- **Out of context:** the vendor's context-length error ends the run as it stands, recorded as such.
- **Infrastructure failure:** three API failures in a row after the SDK's own retries, or a server crash, discard the run and queue it once more. It is reported as a count and never scored as the model's failure.

### Nondeterminism, repeats and settings

- **No seeds, no temperature.** Claude's API refuses sampling parameters, and other vendors' seeds are best-effort at most. Each vendor runs at its default sampling, recorded.
- **Repeats:** 3 runs a prompt, on the board and in every A/B. Repeats measure reliability as well as reduce noise. τ-bench's pass^k (all k tries succeed) falls far below pass@1: gpt-4o went from about 61% to under 25% at k = 8 ([Yao et al. 2024](https://arxiv.org/abs/2406.12045)). The bench reports "dependable" as the share of prompts whose every run scores at least 60 (section 6).
- **Reasoning effort:** A/B runs set it explicitly (each Claude model at `high`), so a change of default by the vendor never reads as a change of VizMode. The board runs each model at its vendor's default, which is what users get. It may add a labeled row for a model's highest setting.

### What is recorded

Under `~/.vizmode/bench/<run-id>/<prompt>/<arm>-<model>-<n>/`:

- `meta.json`: the bench version (see below), arm commit, model id and settings, API version, prompt and rubric versions, catalog digest, manual digest, outcome, caps hit, timings, usage and cost;
- `transcript.jsonl`: every model request's new messages and its response, with usage and latency, thinking summaries where the vendor gives them;
- `mcp.jsonl`: every tool call and its full result; pictures saved by content hash beside it;
- `session/`: the session directory as the server left it (`session.json`, drafts, assets);
- `story.html`: `vizmode export html`, the whole story playing with no server, captions only;
- `review/`: the pictures the reviewer sees, drawn once at run time, PNG and labels, in the dark theme, plus the story sheet (`film --story`) in both themes for people.

**The reviewer judges only the stored pictures.** Re-judging a run with a new reviewer, months later, never redraws. A renderer change after the run can then never change a past story's score.

**The bench version** is the tuple (prompt-set version, rubric versions, harness version with its caps, reviewer version with its brief, prompt, schema and model, scoring version). Every row records it. Scores are compared only under one reviewer and scoring version, and old runs are re-judged to bring them onto a new one. lm-eval-harness versions each task and asks that results name it ([its repository](https://github.com/EleutherAI/lm-evaluation-harness)). A task's version alone would miss a change in how the harness runs it, such as its caps or its picture policy, so the harness's own version is in the tuple too.

## 3. Objective measures

Each measure is read from the record alone, with no model:

| Measure                   | Definition                                                                                                                                                                                                                                                                                                                                                                                                   | Why                                                                                                                                                                                         |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Completed**             | at least one committed beat, and the run ended by itself                                                                                                                                                                                                                                                                                                                                                     | the floor; a story never made scores 0 everywhere and stays in every mean                                                                                                                   |
| **Beats**                 | committed at the end; narration words; estimated length at 2.9 words a second                                                                                                                                                                                                                                                                                                                                | length, also used to check the judge for verbosity bias                                                                                                                                     |
| **Refusals**              | `scene_beat` calls answered with errors, per story, by class: format (a string for a boolean, a wrong shape), reference (an unknown node or part), timing (words not in the line), geometry or check, other                                                                                                                                                                                                  | what manual-eval's tables tracked; each class points at a different fix                                                                                                                     |
| **Recovery**              | of beats refused, the share committed within three tries, the manual's own rule; beats abandoned                                                                                                                                                                                                                                                                                                             | whether errors teach, as `#158` intended                                                                                                                                                    |
| **Warnings standing**     | for each beat of the final story, the warnings its last successful commit or replacement returned, by kind (overlap, off camera, small text, edge, Callouts, slow render)                                                                                                                                                                                                                                    | "treat warnings as defects"; independent of the judge, which may not see overlaps (below)                                                                                                   |
| **Looked at its work**    | drafts, `scene_frame` and `scene_film` calls                                                                                                                                                                                                                                                                                                                                                                 | not scored good or bad; correlated with quality in the report                                                                                                                               |
| **Guide reads**           | the manual, topics, searches, `scene_library` calls, and characters read                                                                                                                                                                                                                                                                                                                                     | the guides' cost, as manual-eval measured it                                                                                                                                                |
| **Asset funnel**          | for prompts whose rubric names assets: **exists**, the asset is in the seed; **searched**, any `scene_library {"assets"}` or `scene_guide` search before the beat that draws the subject; **found**, an expected asset among the candidates its searches returned; **used**, an expected or acceptable asset pinned in the final story; and **oracle recall**, whether the bench's canonical queries find it | separates the model not looking (guides) from search not finding (ranking) from the model not using what it found (the figures guide or the component); measures #240's discoverability     |
| **Own components**        | components written, lines of TypeScript, standard components used                                                                                                                                                                                                                                                                                                                                            | "draw the thing": a story with no drawing of its subject shows up here                                                                                                                      |
| **Text beside the story** | characters of chat text written to the user outside the story                                                                                                                                                                                                                                                                                                                                                | VizMode's question is whether the user reads far less text                                                                                                                                  |
| **Asked a question**      | yes or no                                                                                                                                                                                                                                                                                                                                                                                                    | judged against the prompt's category                                                                                                                                                        |
| **Cost**                  | model requests, tool calls, input (cached, written, uncached) and output tokens, dollars at list price, wall time, time to first commit                                                                                                                                                                                                                                                                      | a model or change that costs three times as much is not the same result (HAL reports accuracy against dollars as a Pareto frontier: [Kapoor et al. 2025](https://arxiv.org/abs/2510.11977)) |

**Warnings standing** come from the transcript, since each commit returns its warnings. Phase 0 checks this against a re-check: each final beat is submitted again as a draft replacing itself, in a copy of the session, and the warnings must match. If they differ, the bench uses the re-check and records why. No new tool is needed either way.

## 4. The reviewer

### What it is given

1. **A reviewer's brief** of at most 8,000 tokens. It states what a good VizMode story is, for a viewer:
   - draw the thing, with labels, charts and equations supporting the drawing and never standing in for it;
   - motion that happens as the narration says it;
   - one idea at a time;
   - legible text and an uncluttered frame;
   - a length that fits the ask.

   It draws on the manual's "DRAW THE THING" and the gallery's craft, and it is written for judging, not authoring. It is versioned, and published with the public board.

2. **The rubric** for the prompt: `must`, `show` and `avoid` in random order on each call. MCP-Bench shuffles its rubric five times per task against order bias ([Wang et al. 2025](https://arxiv.org/abs/2508.20453)).
3. **The words:** `reviewInput`'s document, with the title, each chapter's lines, the words on screen and the sources.
4. **The pictures,** labeled in order, for each chapter:
   - its end frame (768 px wide, 448 visual tokens);
   - its six-moment sheet (1,024 px, 3 columns);
   - a **storyboard**: the frame as each line begins, labeled with the line's words, drawn with `scene_frame`'s `at` list. This is the one addition to what review draws today. Without it the judge cannot tell whether a picture arrives when it is spoken of.
   - the poster.

   An 8-chapter story comes to about 14,000 visual tokens.

**Not given:**

- **The author model's name, or anything that implies it.** The story's text carries no author, and the transcript is withheld.
- **The objective measures:** refusals, cost, warnings. They would anchor the judge on process (a halo), and they are reported beside its scores anyway. Whether the judge's visual score tracks the warnings standing is checked as a validity test instead (phase 1).
- **The authoring manual.** The judge judges what a viewer meets, not how well the API was used. "It could have used the catalog's frog" is not the viewer's concern; whether the frog looks like a frog is. The asset funnel measures the former.

**Rejected:**

- **Video of the story to a video-reading model.** It would show motion better, but costs more, ties the judge to the few vendors that read video, and has no voice to judge since TTS is off. Deferred to phase 3, as an experiment with a third family's judge.
- **A "teaching quiz"**, in which a model answers questions from the story alone (Code2Video's TeachQuiz: [Chen et al. 2025](https://arxiv.org/abs/2510.01174)). The quiz model already knows how a frog grows. Code2Video asks its model to "unlearn" the concept first, which is hard to trust. Kept as a phase-3 experiment.

### Absolute scores, with pairwise for close calls

**The primary score is absolute:** checklist items and anchored 1–5 dimensions, each story judged alone.

- **Regression tracking needs a stable scale.** One story scores the same whatever else is in the run, so a run compares with any past run judged under the same reviewer version.
- **Absolute scoring is harder to game.** When one response carries a feature that distracts the judge, pairwise preferences flipped in about 35% of cases but absolute scores in only 9% ([Tripathi et al. 2025](https://arxiv.org/abs/2504.14716); also [the "Comparative Trap"](https://arxiv.org/abs/2406.12319)).
- **Checklists are reliable even with small graders.** HealthBench grades each criterion as met or not, with a macro F1 of 0.709 against physicians ([Arora et al. 2025](https://arxiv.org/abs/2505.08775)). RocketEval's checklists let a 2B model reach 0.965 correlation with human preferences ([Wei et al. 2025](https://arxiv.org/abs/2503.05142); figures from the abstract).

**Pairwise is the second instrument**, for internal decisions whose absolute difference falls inside the noise:

- the same prompt's stories from two arms are shown together, in both orders;
- a win counts only if it holds in both orders, and anything else is a tie (MT-Bench's rule; GPT-4 kept its verdict on a swap only 65% of the time: [Zheng et al. 2023](https://arxiv.org/abs/2306.05685); balanced position calibration: [Wang et al. 2023](https://arxiv.org/abs/2305.17926)).

Pairwise judging in both orders has been measured to shrink judge-related error far below absolute scoring's floor ([Anand 2026](https://arxiv.org/abs/2609.27787), a single-author preprint, treated as provisional). Phase 1 tests that on this bench rather than assuming it. Vision judges, too, agree with people better on pairs than on scores ([Chen et al. 2024, MLLM-as-a-Judge](https://arxiv.org/abs/2402.04788)). That is the case for keeping pairwise at hand.

**Rejected:**

- **Pairwise against a fixed reference story.** See section 1.
- **Pairwise across all models for the headline.** It is O(n²), the ranking moves as models join, and it measures relative taste where the bench also needs an absolute floor ("is this story acceptable at all?").

### What it scores

Each story is judged in two calls that share a cached prefix: the brief, the words and the pictures.

**The content call:**

- **Coverage.** Each `must` and `show` claim is met (1), partly met (0.5) or not met (0), and each `avoid` claim is present or absent. Coverage is the weighted share of claims met, out of 100.
- **Accuracy**, 1–5: every statement in narration and picture is true. Each error is quoted with its chapter. An `avoid` misconception present caps accuracy at 2.

**The craft call:**

- **Use of the medium**, 1–5: the subject is drawn and the drawing carries the explanation. Text, boxes and formulas alone, "however correct", score 1 or 2, in the manual's own terms.
- **Clarity**, 1–5: a newcomer could follow it; one idea at a time; the order builds.
- **Sync and pacing**, 1–5: what is shown matches what is said when it is said (the storyboard); no beat overloaded; a length that suits the ask.
- **Visual quality**, 1–5: legible text, nothing crossing or hiding words, composition, consistency.

Each 1–5 has written anchors for 1, 3 and 5, and the judge reasons before scoring, as G-Eval does ([Liu et al. 2023](https://arxiv.org/abs/2303.16634)).

**Why two calls.** One call that scores everything lets an impression of the content color the craft, and the reverse. The second call reads the cached prefix at a tenth of the input price.

**Story score** (0–100) = the mean of six components on one scale: coverage, and the five dimensions each mapped as (s − 1)/4 × 100. Equal weights are arbitrary, and they are stated as such. Every component is reported beside the composite, and phase 3 checks that rankings hold under other weights. Changing weights is a scoring-version change.

### Evidence

Every verdict's items carry evidence: the chapter, the picture's label or the line, and a short quote or a description of what is visible. Code checks it, as `reviewer.ts`'s `evidenced` does:

- a "met" with no evidence counts as not met;
- a dimension scored 1, 2 or 5 without a cited chapter is asked again once, then flagged;
- evidence naming a picture that doesn't exist is flagged too, since it is a sign of hallucination.

Wang et al. found that asking for evidence before the score brought judgments closer to people's ([2023](https://arxiv.org/abs/2305.17926)). The citations are also what makes the human audit cheap (section 5).

The verdict is structured output against one schema, with one item definition under `$defs`. That is the review agent's fix for "The compiled grammar is too large".

### Self-preference

Judges score their own outputs higher. Panickssery et al. found models tell their own text apart and favor it, the two correlated ([2024](https://arxiv.org/abs/2404.13076)). Wataoka et al. trace part of the effect to familiarity, low perplexity ([2024](https://arxiv.org/abs/2410.21819)). A later study, controlling for judge quality, finds only about half the reported cases survive ([Roytburg et al. 2026](https://arxiv.org/abs/2601.22548)). Either way, a judge of the same family as the author is a risk.

- **A/B runs** compare two arms of the same author models under the same judges. Any self-preference shifts both arms alike, so the difference is unbiased. The residual risk is that a change makes stories more like the judges' own, and phase 2 checks it: held-out confirmations are judged by a second family too once one is wired in, and the judges must agree on the sign of the difference.
- **The Claude board.** Every author and every judge is a Claude model, so leaving the author's family out can't apply, and a judge may still favor the stories its own model wrote. Fable 5.2 and Opus 5.5 both judge every story, blind to its author.
  - **Each judge's own-model gap** is measured: its score for its own model's stories minus the other judge's score for the same stories.
  - **Where that gap exceeds the A/A noise floor,** that author's headline score comes from the other judge alone.
  - Both judges' scores, and both gaps, are reported beside the headline.
- **Other vendors' models** (phase 3) bring a panel of three judges, one each from Anthropic, OpenAI and Google, each the vendor's strongest vision model at the release, pinned by id. A panel of judges from different families correlated better with people than one large judge, with less self-favoring, at lower cost ([Verga et al. 2024, PoLL](https://arxiv.org/abs/2404.18796)).
  - **The headline is the leave-own-family-out mean:** a story by family F is scored by the judges of the other families. A model from a family with no judge is scored by all three.
  - The all-judge mean and each judge's raw scores are published beside it, with each judge's measured own-family gap.
- **Blinding:** stories carry no author, and judges never see the transcript. Blinding alone is not enough, since a judge can recognize its own family's prose (Panickssery). That is why the own-model gap is measured on the Claude board, and why the cross-vendor panel excludes the author's family.

### Which models, and what judging costs

**The plan was for Fable 5.2 and Opus 5.5 both to judge every story, at effort `high`, with adaptive thinking.** The first run measured that choice ("Choosing the judge"): Opus 5.5 alone agrees with Fable as closely as either agrees with itself, and now judges by default. Fable joins it when a run asks. Below is the plan as written. On the calibration set (section 5), both are held to the agreement thresholds; a judge that fails them on a call stops judging that call until it is recalibrated, and the other judges it alone. Haiku 5.5 and Sonnet 5.5 judge the calibration set too, for the record: coverage, a narrow yes or no per claim, may well be within a small model's reach, as `series-eval`'s judge and RocketEval's small grader were, and a small judge that agrees is worth knowing for quick checks. Craft, read from pictures, likely needs a larger model, since vision judges miss overlaps and near shapes: "VLMs are blind" measured 58.6% on overlapping primitives people get every time ([Rahmanzadehgervi et al. 2024](https://arxiv.org/abs/2407.06581)). That is also why warnings standing are measured in code.

**Cost per story**, kept for planning, 8 chapters, two calls, about 23,000 input tokens shared and cached, about 5,000 output tokens a call with thinking:

| Judge                                          | First call (cache write 23k + 1k) | Second call (cache read 23k + 1k) | Output 10k | Per story | Through the Batch API (−50%) |
| ---------------------------------------------- | --------------------------------- | --------------------------------- | ---------- | --------- | ---------------------------- |
| Opus 5.5 ($4 / $20; write $5, read $0.20)      | $0.115 + $0.004                   | $0.005 + $0.004                   | $0.200     | **$0.33** | **$0.17**                    |
| Sonnet 5.5 ($2 / $10; write $2.50, read $0.10) | $0.058 + $0.002                   | $0.002 + $0.002                   | $0.100     | **$0.16** | **$0.08**                    |
| Haiku 5.5 ($0.10 / $0.50)                      | $0.003                            | $0.000                            | $0.005     | **$0.01** | **$0.005**                   |

Fable 5.2's price is read at the run, not assumed. Measured on the first slate, at about 4 chapters a story, a story cost $0.48 to judge by Fable 5.2, $0.20 by Opus 5.5, $0.08 by Sonnet 5.5 and $0.01 by Haiku 5.5, unbatched. Judging is not interactive, so it runs through the Batch API except in the pilot, where speed matters more.

## 5. Reviewing the reviewer

The aim is the smallest human workload that keeps the judge honest. Two facts set its size:

- Judges agreeing with people on percent agreement can still differ by points in score. "Judging the Judges" recommends a chance-corrected statistic and found the best judges about 8 points of Scott's π below human-human agreement ([Thakur et al. 2025](https://arxiv.org/abs/2406.12624)).
- A judge's agreement varies widely by dataset, so it must be validated on its own task ([Bavaresco et al. 2025, JUDGE-BENCH](https://arxiv.org/abs/2406.18403)).

### The work, and its size

| When                    | What the human does                                                                                                                               | Stories                                                                              | Time, assumed at 4–5 min a story      |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------- |
| **Once (phase 1)**      | label the calibration set **blind**: each claim met or not, each dimension 1–5, and an overall 1–5; then 20 pairs, which of two stories is better | 40 stories, stratified across the pilot's score range, categories and runs; 20 pairs | about 3½ hours, over several sittings |
| **Once, a week later**  | relabel 10 of the 40, to measure the human's own consistency                                                                                      | 10                                                                                   | about 45 minutes                      |
| **Each routine run**    | 2 random stories, blind; 4 targeted stories in **verify** mode                                                                                    | 6                                                                                    | about 20 minutes                      |
| **Monthly**             | 10 random held-out stories, blind                                                                                                                 | 10                                                                                   | about 45 minutes                      |
| **Each public release** | 5 random stories per model, blind, plus 10 targeted                                                                                               | about 40                                                                             | about 2½ hours                        |

**Two modes.**

- **Blind:** the human scores first, then sees the judge. These labels measure agreement without anchoring on the judge.
- **Verify:** the human sees each of the judge's verdicts with the picture or line it cites, and marks agree or disagree, with a correction. Checking a cited claim is much faster than judging from scratch, which is the point of requiring evidence. Verify labels lean toward the judge (automation bias), so they find the judge's errors but never count toward the agreement statistic.

**Which cases are targeted:**

1. **Disagreement:** the largest gap between the judge's two samples of the same story (phase 1 judges every story twice), or between judge families where there are two.
2. **Low margin:** claims judged "partly", and stories near the dependable threshold of 60.
3. **Leverage:** the prompts that move an A/B difference most, since a wrong judgment there changes the decision.

This is the principle of active statistical inference, which spends labels where the model is unsure and keeps valid intervals while saving most of the label budget ([Zrnic and Candès 2024](https://arxiv.org/abs/2403.03208)), and of Trust or Escalate, which accepts a judgment only above a confidence set on a calibration set and sends the rest on ([Jung et al. 2025](https://arxiv.org/abs/2407.18370)). The judge's own stated confidence is not used to pick cases, since self-reported confidence is the least calibrated signal of the three.

There is a limit: when the judge is no more accurate than the model it judges, no debiasing cuts the human labels needed by more than half ([Dorner et al. 2025](https://arxiv.org/abs/2410.13341)). The audit is therefore sized to monitor the judge, not to replace human measurement of the frontier. The public board's aggregates also carry an interval corrected by the random audit slice (below).

**The audit page:** `bench audit` writes one local page per story:

- the exported story, playing with captions;
- the storyboard and sheets;
- the narration;
- the rubric, with the judge's verdicts hidden until a blind label is saved.

Labels go to `~/.vizmode/bench/labels/*.jsonl`, each recording the reviewer version, the rubric version, the mode and the time.

### Agreement, and when to recalibrate

- **Claims (yes, partly, no):** Krippendorff's α, ordinal, between human and judge. It generalizes Scott's π, which "Judging the Judges" prefers to Cohen's κ, and it handles missing labels. **Threshold α ≥ 0.80.** A narrow factual check should be reliable.
- **Dimensions (1–5):** ordinal α, **threshold α ≥ 0.667.** That is the conventional floor for tentative conclusions; 0.80 is reliable ([Hayes and Krippendorff 2007](https://www.tandfonline.com/doi/10.1080/19312450709336664)).
- **Story score:** Spearman ρ ≥ 0.7 against the human's overall score, and the mean signed difference within ±5 points, since judges tend toward leniency.
- **Ceiling:** each threshold is read against the human's own week-apart consistency. A judge can't be asked to agree with one person more than that person agrees with themself.

**Recalibration is triggered by any of:**

- the rolling α over the last 20 audited stories falling below its threshold with the bootstrap 90% interval's upper bound below it too, so a few noisy labels don't trigger it;
- a mean signed bias on one dimension whose 95% interval excludes 0 by more than 0.5 points;
- three disagreements of the same kind, such as "missed text crossing a line" or "credited a claim spoken but never shown".

### How a human verdict feeds back

1. Each disagreement is classed: the **judge** was wrong (missed or invented something in a picture), the **rubric** was wrong (an ambiguous or wrong claim), or the **human** was wrong on reflection.
2. **A rubric fault** is fixed in the rubric. Its version goes up, and the stories it touched are re-judged.
3. **A judge fault that recurs** changes the reviewer's brief, prompt or model, as a new reviewer version. That version must meet the thresholds on the 30% of calibration labels kept back from prompt changes, since a judge tuned on every label it is scored against is overfit to them. HealthBench warns that it tuned its grader with GPT-4.1, which may favor it ([Arora et al. 2025](https://arxiv.org/abs/2505.08775)). On adoption, every stored story in the comparison window is re-judged, so the time series stays under one reviewer.
4. **No human label overwrites a score in a report.** Public aggregates are reported twice:
   - as the judge's mean;
   - corrected by prediction-powered inference, the judge's mean plus the mean human-minus-judge difference on the random audit slice, with an interval valid whatever the judge's quality ([Angelopoulos et al. 2023](https://arxiv.org/abs/2301.09633); PPI++ for its power tuning, [Angelopoulos et al. 2023](https://arxiv.org/abs/2311.01453); applied to model evaluation in [Boyeau et al. 2025](https://arxiv.org/abs/2403.07008)).

   The authors of that last paper caution that AI labels may not support claims of a significant difference between models. So the board shows rank ranges from intervals, never single ranks.

## 6. Statistics and reporting

### The unit, and the intervals

- **The prompt is the unit.** Runs of a prompt, and the two calls on one story, are clustered within it. Clustered standard errors on popular evals can exceed naive ones by over three times ([Miller 2024, "Adding Error Bars to Evals"](https://arxiv.org/abs/2411.00640); [Anthropic's summary](https://www.anthropic.com/research/statistical-approach-to-model-evals)).
- **Arms and models are compared as paired differences** on the same prompts, which removes prompt difficulty from the error (Miller).
- **Intervals** come from a cluster bootstrap: 10,000 resamples of prompts, and of runs within each prompt. A mean's interval and a difference's interval are reported alike. Rates such as completion and the asset funnel get the same bootstrap. For small cells, such as the 10 anatomy and species prompts, the interval is shown, and the cell is called exploratory.

### How many prompts and runs

With a paired difference between two arms over _n_ prompts at _k_ runs each, σ_w the spread of one story's score between runs of the same prompt (judge noise included), and σ_d the spread across prompts of the true arm effect:

Var(difference) = (2σ_w²/k + σ_d²) / n, and the minimum detectable effect (two-sided 5%, 80% power) ≈ 2.8 × its square root.

**Assumed** σ_w = 12 and σ_d = 6 on the 0–100 story score:

| prompts | k = 1 | k = 2   | k = 3 |
| ------- | ----- | ------- | ----- |
| 20      | 11.3  | 8.4     | 7.2   |
| 40      | 8.0   | **5.9** | 5.1   |
| 60      | 6.5   | 4.9     | 4.2   |
| 100     | 5.0   | 3.8     | 3.2   |

So 40 prompts at 3 runs detect about 5 points. A third run buys less than going from 40 to 60 prompts would, because σ_d is divided only by more prompts; it is kept because repeats also measure dependability. Miller makes the same point, and Ai2's signal-to-noise work makes the corresponding one about dropping prompts whose noise exceeds their signal ([Heineman et al. 2025](https://arxiv.org/abs/2508.13144)).

**The pilot measures σ_w, σ_d and the judge's share of σ_w, and this table is recomputed.** If judge noise is a large share, each story is judged twice and the two are averaged, which costs less than authoring another story. Across models on a board σ_d is larger, assumed 10: 100 prompts at k = 3 then detect about 4 points.

### Telling a regression from noise

A change is called a regression or an improvement when **both**:

1. the paired 95% interval of the story score's difference excludes 0; and
2. the difference is at least the A/A noise floor, measured once in phase 1 by running the same commit as two arms. Changes smaller than the run's own resolution are reported as "within noise (resolution ±x)", never as small wins. Anand finds that most published win claims on MT-Bench fall below that benchmark's own floor ([2026](https://arxiv.org/abs/2609.27787), provisional).

The six components and the categories are secondary. Their intervals are adjusted with Benjamini–Hochberg across the family reported, and a category's change is called exploratory unless it was the change's stated target. Objective measures with large effects, such as refusals per story or the asset funnel, are reported as they are. They have their own intervals and are rarely in doubt.

**Length bias** is checked on every run. The story score is regressed on log narration words and beats, and the slope is compared with the human labels' slope on the calibration set. If the judge's slope is steeper, the judge rewards length, which length-controlled AlpacaEval corrects in the same way ([Dubois et al. 2024](https://arxiv.org/abs/2404.04475)). The correction is reported as a diagnostic, never in the headline.

### The internal report

A run writes `report.md` (and `results.json`) with:

1. **The header:** the bench version tuple, arms and commits, model and settings, runs, spend, wall time, infrastructure failures and caps hit.
2. **The verdict line:** "change vs main: story score +3.1 [−0.8, +7.0], within noise (resolution ±5.9)" or "regression".
3. **Components:** coverage and the five dimensions per arm, with paired differences and adjusted intervals.
4. **Objective measures** per arm: completion, refusals by class, recovery, warnings standing by kind, the asset funnel, own components, text beside the story, requests, tokens, dollars per story and per dependable story, wall time.
5. **Reliability:** dependable, the share of prompts whose every run scores at least 60.
6. **Per category**, marked exploratory.
7. **The movers:** the five prompts that fell most and the five that rose most, each with:
   - its two story sheets side by side (PNG);
   - its two `story.html` files (paths);
   - the judge's verdicts with the pictures they cite;
   - the transcripts.

   A reader can see what each number means.

8. **Judge health:** two-sample consistency, and the audit's rolling α and status.

The same tables can be read against a stored baseline run (`--against`), when only one arm is run.

### The public report

A page on vizmode.ai, apart from the gallery:

- **The board:**
  - each model by its exact API id and run date;
  - story score with its interval, and a rank range from the intervals, as Chatbot Arena shows ranks ([Chiang et al. 2024](https://arxiv.org/abs/2403.04132));
  - coverage, accuracy, medium, clarity, sync and visual quality;
  - dependable, completion, dollars per story and minutes per story;
  - vision or text only, and context window.
- **A Pareto chart** of story score against dollars per story, as HAL and LiveMCPBench report ([Kapoor et al. 2025](https://arxiv.org/abs/2510.11977); [Mo et al. 2025](https://arxiv.org/abs/2508.01780)).
- **Per category**, with intervals.
- **Every story behind every score:**
  - for each model, prompt and run, the story playing (its static export), the judges' verdicts with the frames they cite, and the transcript of tool calls;
  - this covers the public split only; the private split's stories are summarized, never shown.

  The precedents are SWE-bench, which requires a trajectory for every instance ([submission rules](https://github.com/swe-bench/experiments)); HELM, which published every raw prompt and completion ([Liang et al. 2022](https://arxiv.org/abs/2211.09110)); and HAL, which releases its logs.

- **Methods:**
  - the harness and its caps;
  - the public prompts and their rubrics;
  - the reviewer's brief, prompt and schema;
  - the judges;
  - the PPI-corrected aggregates;
  - each judge's own-family gap;
  - a changelog of bench versions.

## 7. Fairness across models

- **The same harness for every model:** the same tools, as `vizmode serve` lists them; the same server instructions; the same neutral system framing; the same prompt; the same caps; the same picture policy. SWE-bench's Bash Only board is the precedent for comparing models in one fixed scaffold ([swebench.com](https://www.swebench.com/bash-only.html)).
- **No vendor's own system prompt.** A chat app's system prompt is not available through the API and differs by product. Allowing "each vendor's best" turns the board into a prompt contest and invites tuning on the public split. If vendors ask, a second board can show "open" entries with their scaffold named on each row, as SWE-bench's and Terminal-Bench's main boards do. It stays apart from the fixed-scaffold headline.
- **We run every model ourselves.** No vendor submits outputs, and no private testing happens on the public split. Every run counts, never the best of several. "The Leaderboard Illusion" documents the bias that private variant testing gave Chatbot Arena ([Singh et al. 2025](https://arxiv.org/abs/2504.20879)). Terminal-Bench and OSWorld-Verified moved to maintainer-run evaluation for the same reason.
- **Models without vision** run the same bench, and every picture reaches them as its text label ("[a picture: chapter 3, end frame]"). They are listed as text only. The medium is visual, and how well a model works without seeing its drawings is a finding, not a reason to leave it out.
- **Context limits:** in the pilot, the 95th-percentile transcript is measured in tokens. If a listed model's window is smaller, one rule applies to every model on the board: pictures older than the latest six are replaced by their labels. It is written in the methods. No vendor-specific context handling is done, since real hosts differ and the bench can't copy each. A model that still runs out is recorded so, and scored on what it committed.
- **Adapters** translate MCP tool schemas to each vendor's function format without loss. `scene_beat`'s schema has unions and deep nesting, and an adapter that cannot express a feature passes the schema loosely and lets VizMode's own validation answer, as any MCP host would. Each adapter is tested with a fake model through the dry run, and with a round-trip test of every tool's schema. A refusal caused by a translation fault is a harness bug, and its runs are discarded.
- **Output limits:** 32,000 tokens a request, or the model's maximum where smaller, recorded.
- **Cost** at each vendor's list price, with caching as that vendor offers it. Caching differs by vendor, so the methods state what each one got.

## 8. Cost

### A story's authoring, assumed

The planning profile for one story of about 8 beats is assumed, and the pilot replaces it:

- **Requests:** about 24.
- **Context:** grows from about 25,000 tokens (tools, instructions and the manual, about 11,000 tokens) to about 140,000, about 80,000 on average.
- **Input:** about 1.92 million tokens in all: 1.75M read from cache, 0.15M written to it, 0.02M uncached.
- **Output:** about 100,000 tokens. Manual-eval's first beats averaged about 16,000 output tokens each, thinking included, so 8 beats at 10,000 to 16,000 is about this.

Cross-check: manual-eval's first beat cost about $0.25 on Sonnet (about 4 requests to 107,000–134,000 cumulative input); a whole story is about six times the requests at larger contexts.

| Author     | Cache reads                                                                                      | Cache writes          | Uncached           | Output              | **Per story** |
| ---------- | ------------------------------------------------------------------------------------------------ | --------------------- | ------------------ | ------------------- | ------------- |
| Sonnet 5.5 | 1.75M × $0.10 = $0.18                                                                            | 0.15M × $2.50 = $0.38 | 0.02M × $2 = $0.04 | 0.10M × $10 = $1.00 | **≈ $1.60**   |
| Opus 5.5   | × $0.20 = $0.35                                                                                  | × $5 = $0.75          | × $4 = $0.08       | × $20 = $2.00       | **≈ $3.20**   |
| Haiku 5.5  | half under 100k: $0.009 + $0.009 + $0.025; half over, at $0.50 / $2.50: $0.044 + $0.047 + $0.125 |                       | $0.004             | (in the cells)      | **≈ $0.26**   |

The range is ±50%, until the pilot measures it. Prices: Haiku 5.5 $0.10 / $0.50 per million (prompts up to 100,000 tokens; $0.50 / $2.50 beyond), Sonnet 5.5 $2 / $10 (cache reads $0.10), Opus 5.5 $4 / $20 (cache reads $0.20), cache writes at 1.25 times input. Authoring is interactive, so it can't use the Batch API.

### A story, measured

Measured on the first slate (means over the 46 stories, at each author's default effort):

| Author     | A story | Minutes | Requests | Input tokens | Output tokens | A verdict as judge |
| ---------- | ------- | ------- | -------- | ------------ | ------------- | ------------------ |
| Fable 5.2  | $4.28   | 10.5    | 27       | 2.9M         | 57,000        | $0.48              |
| Opus 5.5   | $1.06   | 4.2     | 19       | 1.1M         | 25,000        | $0.20              |
| Sonnet 5.5 | $0.58   | 3.7     | 21       | 1.4M         | 27,000        | $0.08              |
| Haiku 5.5  | $0.01   | 1.1     | 8        | 0.3M         | 13,000        | $0.01              |

Stories are shorter than the assumed profile: 2 to 5 beats, not 8. The assumed costs above were about three times too high for Opus and Sonnet, and 26 times too high for Haiku. Input counts every token sent, almost all of it read from the cache.

With Opus as the judge at one sample, a smoke run of 48 stories costs about $71 to write and $10 to judge, and takes about 2 hours at three at a time. `cli.ts` estimates from these means.

### Runs on Claude models

Runs on Claude models are sized by statistics and by time. What binds is wall time, the API's rate limits, and the account's own spend limit: the first slate stopped at the account's limit, at about $138. Every run prints its estimate before `--yes`, in stories, dollars and hours, from the measured means.

All four Claude authors run in every A/B, since a guide change can help one model and hurt another.

| Run                                      | Arithmetic                                                  | Stories |
| ---------------------------------------- | ----------------------------------------------------------- | ------- |
| **Smoke** (any change, catches breakage) | 12 prompts × 1 run × 4 authors, against the stored baseline | 48      |
| **Targeted A/B** (a change to one guide) | about 12 prompts × 3 runs × 2 arms × 4 authors              | 288     |
| **Full A/B on dev**                      | 40 × 3 × 2 × 4                                              | 960     |
| **Held-out confirmation**                | 40 × 3 × 1 × 4, against the held-out baseline               | 480     |
| **A new Claude release on the board**    | 40 held-out + 40 dev, × 3 runs                              | 240     |

**Phase 1, once:**

| Step            | Arithmetic                                          | Stories        |
| --------------- | --------------------------------------------------- | -------------- |
| Pilot           | 20 prompts × 3 runs × 4 authors                     | 240            |
| Pilot judging   | 240 stories × 2 samples × 4 judge models, unbatched | 1,920 verdicts |
| A/A test        | 40 × 1 × 2 identical arms × 4 authors               | 320            |
| Ablation test   | 40 × 1 × 2 arms × 4 authors                         | 320            |
| The first board | 80 prompts × 3 runs × 4 authors                     | 960            |

### Other vendors' models (phase 3)

These do cost money. The authoring cost of models from other vendors is **assumed** to average $2.00 a story across a mix of price tiers. The bench quotes no other vendor's price as fact before reading it at the run. Each panel judge is assumed at about $0.25 a story through each vendor's batch discount, $0.75 for the panel.

| Run                                                               | Stories   | Authoring              | Judging                | **In all**        |
| ----------------------------------------------------------------- | --------- | ---------------------- | ---------------------- | ----------------- |
| **Full:** 100 prompts (60 public, 40 private) × 3 runs × 6 models | 1,800     | 1,800 × $2.00 = $3,600 | 1,800 × $0.75 = $1,350 | **≈ $4,950**      |
| **Lean:** 80 prompts × 2 runs × 6 models                          | 960       | $1,920                 | $720                   | **≈ $2,640**      |
| **Each model added** (full / lean)                                | 300 / 160 | $600 / $320            | $225 / $120            | **≈ $825 / $440** |

HAL spent about $40,000 on 21,730 rollouts, about $1.84 each, which is the same order of cost per rollout ([Kapoor et al. 2025](https://arxiv.org/abs/2510.11977)). A full public release is a deliberate spend of several thousand dollars, so it is decided as such, with the estimate printed before `--yes`, and never run on a schedule.

**Human time:** about 4½ hours once (calibration and the relabel), about 20 minutes per routine run, about 45 minutes a month, and about 2½ hours per public release.

**Storage:** each story's record is a few MB (pictures, export, transcript). The exports share the player, so `story.html` files are stored with the player split out, and a full public run is a few GB.

## 9. Phasing

### Phase 0: the harness, with no model and no spend

**Build:**

- `packages/bench`: the runner with the fake model (`--dry-run`), MCP over stdio to `vizmode serve`, the offline guard on the server, the API-host allowlist on the runner, the recording layout, the objective measures, the review drawing with storyboards, the report, and `bench audit`'s page.
- **Host changes:** the data-only picture setting, and the catalog check that the seed answers with no site.
- **The dev split:** 40 prompts with rubrics; the held-out split's 40 kept outside the repo.
- **The leakage test** and the canary.
- **Re-judging** from stored pictures with a fake judge.

**Verification:**

- A dry run makes a complete report from a fake model that replays a fixture story (`host-local/test/fixtures/story-6502`'s beats), with one deliberately refused beat and one recovered.
- The measures match a hand count of that fixture.
- The network log is empty.
- A planted prompt sentence in a guide fails the leakage test.
- The warnings standing read from the transcript match the re-check.
- Re-judging gives the same verdicts from stored pictures after a renderer change on a branch.

### Phase 1: the Claude board, and the internal signal

**Steps:**

1. **The pilot:** 20 dev prompts × 3 runs of each of Fable 5.2, Opus 5.5, Sonnet 5.5 and Haiku 5.5. It measures the token profile and cost, the cap percentiles, and σ_w and σ_d with the judge's share. The caps and the prompt count are then set again from it.
2. **Calibration:** 40 pilot stories, drawn evenly across the four authors, labeled blind, 20 pairs, and the week-later relabel. Fable 5.2 and Opus 5.5 judge the same inputs twice each and are held to the thresholds in section 5; Haiku 5.5 and Sonnet 5.5 judge them too, for the record.
3. **The A/A test:** the same commit as two arms, which sets the noise floor.
4. **The ablation test:** an arm with a known harm, which the bench must detect in the expected direction. Two candidates:
   - `scene_library`'s `assets` search removed: the asset funnel's "searched" must fall, and coverage and medium on anatomy and species with it;
   - the manual's "DRAW THE THING" section removed: "use of the medium" must fall.

   The second is the stronger test, since the effect is spread across every category. A bench that cannot see the medium's founding instruction removed is not measuring the medium.

5. **The first board:** every Claude model on the held-out split at 3 runs, with dev beside it. From then on each Claude release is run the day it ships.

**Verification:**

- The A/A difference's interval covers 0.
- The ablation's interval excludes 0, in its direction.
- The judge meets α ≥ 0.80 on claims and α ≥ 0.667 on dimensions against the held-back labels.
- Two-sample judge consistency is at least the human's own.
- Each judge's own-model gap is measured, and the headline rule for it applied.

**The measurements that would show the bench isn't measuring what matters,** and send it back for revision:

| Signal                                                                                             | What it would mean                              | Revision                                                                                               |
| -------------------------------------------------------------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| The story score's Spearman ρ against the human's overall score on the calibration set is below 0.6 | the composite is not what a viewer values       | change the components or weights, or the reviewer brief                                                |
| The judge's slope on length exceeds the human's                                                    | verbosity bias                                  | anchor length in the brief; report length-controlled                                                   |
| Visual quality doesn't fall with warnings standing at all (ρ near 0)                               | the judge is blind to layout                    | lean on the lint in code; give the craft call region crops (`scene_frame`'s `region`) of crowded areas |
| The objective measures explain most of the judge's variance (R² > 0.7)                             | the judge adds nothing a count doesn't          | lean on the counts, and rewrite the brief toward what counts can't see                                 |
| Over 30% of stories at the top of a dimension, or over 30% at the bottom                           | ceiling or floor; no room to see changes        | harder prompts, or anchors spread out                                                                  |
| The ablation is not detected                                                                       | the bench is insensitive to what VizMode is for | revise before using it for any decision                                                                |
| A failure the `scene_feedback` reports keep describing never scores low                            | the rubric or dimensions miss it                | add the failure mode to the brief, and prompts that elicit it                                          |

### Phase 2: routine internal use

**Build:**

- the held-out confirmation run;
- stored baselines per model and commit;
- the smoke tier;
- the audit cadence (6 stories a run, 10 a month);
- a second-family judge on held-out confirmations only, its agreement on the sign of differences checked;
- re-judging on each reviewer version.

A change to the guides, tools or components that aims at quality runs a targeted or full A/B on dev before it merges, and a held-out confirmation before it is called an improvement in a notebook. The bench informs the merge; it gates nothing by itself.

**Verification over the first three months:**

- dev and held-out agree on the direction of the changes measured on both;
- the audit's rolling α stays above its thresholds;
- the judge families agree on the sign of every held-out difference called real.

**The overfitting signal:** dev rising across three or more changes while held-out stays within noise. Then held-out is rotated, and the three-subjects test is re-applied to the changes since.

### Phase 3: other vendors' models, and a public board

**Build:**

- adapters for OpenAI's, Google's and xAI's APIs, and others by their own first-party APIs (not through a router, so the model's id and pricing are the vendor's);
- the three-family judge panel and leave-own-family-out aggregation;
- the public and private splits, written fresh (never the dev split);
- the canary on every published page;
- the PPI-corrected aggregates;
- the public page with every story;
- a release named `story-bench@1.0`, whose version tuple is fixed for the release;
- for later: the open-scaffold board, if asked for, and the video-judge and teaching-quiz experiments.

**Verification:**

- Cross-family judge agreement α ≥ 0.667 on dimensions.
- A blind human audit of 5 stories per model ranks the models in agreement with the panel (Spearman ≥ 0.8 over models).
- A rerun of two models a week apart gives rank ranges that overlap.
- The ranking holds when each component's weight is moved by ±50%. Where it doesn't, the board says which component decides it.
- Each judge's own-family gap is measured and published.

**The revision trigger:** a model tops the board while the blind audit finds its stories worse than those of the model below it. Or the ranking turns on one component's weight.

## 10. Risks and open questions

**Risks:**

- **Goodhart through the judge's taste.** Guides tuned until the judge likes the stories may drift from what viewers like. The defenses are the human audit's random blind slice, the held-out split, and phase 2's second-family judge. The deeper defense is that the brief is written from VizMode's own principles, not from what the judge happened to reward.
- **Stills can't show everything.** The judge never hears narration (TTS is off), never sees motion between frames, and never drags a slider. Sync is judged from storyboards, motion from six moments. Stories built on interaction (`Slider`, `"drag"`) are under-credited, so the bench reports which stories use controls, and their scores are read with that in mind.
- **Single-turn only.** Real use continues a story over follow-ups ("now show what happens if…"). A multi-turn category with scripted follow-ups is the natural next step after phase 2, and it needs a simulated user richer than `ifAsked`.
- **Render and API drift.** Pictures are stored, so judging never drifts. Authoring at a later commit against an old baseline mixes VizMode's change with the vendor's. Interleaved two-arm runs avoid this, and baselines are re-run when a model id or API version changes.
- **One labeler.** Every human label is one person's judgment. A second labeler for part of the calibration set would measure how much people differ. Without one, the judge is held to one person's taste, measured by that person's own consistency.
- **Contamination of public stories.** Published stories and rubrics enter training data. The private split and its rotation are the defense, and the canary only detects it.
- **The manual's size.** At 45,000 characters, read whole, the manual may weigh on models with small windows or weak long-context reading. That is true of the product, so the bench reports it rather than adapting to it.

**Open questions:**

- **Where the public stories live.** Static exports under the bench's page, or unlisted stories on the hosted service. Static exports keep them out of the gallery, review and accounts entirely, and are the likely choice.
- **The stand-in costs.** Whether the assumed $2.00 a story and $0.25 a judge hold for other vendors, read from their price pages at the run.
- **Weights.** Whether equal weights are right, or whether coverage and accuracy should outweigh craft. The calibration set's human overall scores can fit the weights, at the risk of fitting one person's taste.
- **The data-only picture setting.** Built as `VIZMODE_PICTURES=data` (host-local's `pictures: "data"`) and kept a bench setting: the local product's pictures by address and by file are features, and the bench needs only the hosted rule, not a change to the product.
- **`scene_show` in the local server.** Answered: with no view attached it answers `ok`, names the session, and says each beat committed plays in order. Every story with a beat called it exactly once, as a chat app's model would, and nothing broke.
