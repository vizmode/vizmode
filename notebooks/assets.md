# Assets

The encyclopedia of visuals (PLAN.md, "The encyclopedia of visuals: a standing program"; issue #240): how VizMode holds assets by the tens of thousands, what each costs, and how a story finds and keeps the ones it draws. Anatomy's figures are the first family; notebooks/anatomy.md has how each was made.

## 2026-12-14: what the figures cost today (steps 1 and 2, measured first)

**What there is.** 15 figures, not the 13 the program's first step names: #228 added `hip` and `hip_side` and gave the knee's two figures a left side. 97 parts in all; 4 figures carry both sides in one file.

**Their weight,** each figure's JSON as `anatomy/figures/` holds it, compressed at the best level:

| figure                 |         raw |       gzip |     brotli |  parts |
| ---------------------- | ----------: | ---------: | ---------: | -----: |
| airways                |       8,661 |      5,169 |      4,592 |      3 |
| brain                  |       6,438 |      3,705 |      3,253 |      6 |
| digestive              |      12,156 |      6,965 |      6,099 |     10 |
| eye_inside             |       5,722 |      2,753 |      2,375 |     10 |
| heart                  |      12,172 |      6,393 |      5,581 |     11 |
| heart_inside           |      10,069 |      5,631 |      4,975 |      8 |
| hip (both sides)       |       5,897 |      3,282 |      2,866 |      3 |
| hip_side (both sides)  |       5,874 |      3,127 |      2,712 |      3 |
| kidneys                |       6,106 |      3,469 |      3,062 |     10 |
| knee (both sides)      |       5,255 |      2,738 |      2,386 |      5 |
| knee_side (both sides) |       5,694 |      2,997 |      2,614 |      5 |
| leg                    |       5,231 |      3,013 |      2,676 |      7 |
| liver                  |       2,173 |      1,187 |      1,065 |      5 |
| lungs                  |       3,540 |      2,032 |      1,805 |      5 |
| lungs_inside           |      11,222 |      5,455 |      4,835 |      6 |
| **all 15**             | **106,210** | **57,916** | **50,896** | **97** |

A figure averages 7.1 KB raw and 3.9 KB gzipped. So 10,000 figures would be about 70 MB raw and 39 MB gzipped: far too much for any bundle or package, and nothing for R2.

**Decoding one** (JSON.parse and every loop's polyline decoded, Node, median of 9): 0.04 to 0.46 ms a figure, 1.9 ms for all 15, which hold 29,865 points. The machine's load average was about 300 while this ran (other worktrees' builds), so these are upper bounds. A figure's draw, with its loops cached, was 1.2 ms (notebooks/anatomy.md).

**What a figure's chunk costs a story's load,** as the players load figures today (`chunks/loader.ts`):

- one request per figure drawn, 1.2 to 7.0 KB gzipped, which a browser keeps for good since the chunk's name is its digest;
- **asked for late:** a figure is fetched only when the first evaluation that draws it throws PendingError. So it comes after the player has booted, read the story, loaded the fonts and drawn once: one more round trip on the way to the first picture, in series with the fonts rather than beside them. The picture is then evaluated again.
- **Not the story's own bytes:** the manifest maps a figure's name to the newest chunk of that name in the player's build. When #228 redrew the knee, every story already made with the knee began to draw the new one, with no word from its author.

**What every player carries for the figures it may never draw.** The index (`FIGURES`, from `src/atlas-index.ts`) and the manifest's entries are compiled into the site's player, the in-chat view, the export template and the local window alike:

- the `FIGURES` literal is 7,363 bytes minified (1,531 gzipped) for 15 figures;
- the manifest's `atlas/<figure>` entries are 649 bytes;
- so about 535 bytes raw, and about 105 gzipped, a figure.

| figures | in every player, raw | gzipped | against the player (2.79 MB, 934 KB gzipped) |
| ------: | -------------------: | ------: | -------------------------------------------: |
|      15 |                 8 KB |  1.6 KB |                                         0.2% |
|   1,000 |               535 KB |  105 KB |                                          11% |
|  10,000 |               5.3 MB | 1.05 MB |                                         112% |

**How the source grows.** `atlas-index.ts` is 13,501 characters of formatted TypeScript for 15 figures. As JSON it is 144 characters a figure plus 63 a part. The scene package compiles it, so `core` (story.ts, guides.ts), every player and the Worker's engine carry it. Every new figure is a commit to the index and a rebuild of every player.

**What listing costs the model.** The anatomy guide (`scene_guide {"topic": "diagrams/anatomy"}`) answers with 5,438 characters, of which its figure list is 2,411: 161 characters a figure, 79 for its name and title and 12.6 for each part's key.

|   figures |  the list | against GUIDE_ANSWER_BUDGET (25,000) | tokens, about |
| --------: | --------: | -----------------------------------: | ------------: |
|        15 |     2,411 |                                  10% |           690 |
| about 136 |    22,000 |          the guide passes its budget |         6,300 |
|     1,000 |   160,700 |                            6.4 times |        46,000 |
|    10,000 | 1,607,000 |                             64 times |       460,000 |

The full skeleton alone (step 3), some 200 bones with whole-skeleton figures, passes the budget. Claude Code keeps a tool result over about 50,000 characters out of the model's context, so past about 300 figures the guide could not be read at all.

- **The manual** (`MANUAL_BUDGET`, 45,000) is 30,119 characters. It doesn't list figures. Its index line for anatomy is 685 characters, though: a hand-written roll of what the figures cover, which grows with every subject.

**A defect found on the way:** the local window that follows a session in Claude Code sets no figure loader (`viewer/src/main.ts`). Its bundle carries "this host draws no anatomy figures" and no figure chunk names, so any story that draws anatomy fails to draw there. Only the in-chat view, the site's player, exports and the engine's frames had figures.

## 2026-12-14: the design, as built

Each decision in the brief held against the numbers above; the measurements chose some of the details.

**The contract** (`packages/scene/src/catalog.ts`). An asset is one JSON object, `format: 1`, with a head and a body:

- the head holds:
  - `name`, `family` ("anatomy") and `kind` ("figure"), and a `title`;
  - `views`; `sides` where it is drawn for each; `regions` and `systems` for search; `subject`, the keys of the parts it is of, where it draws the rest only as their setting (notebooks/anatomy.md, 2026-12-19, "A figure states what it is of"); `lacks`, what a reader may look for in it and not find (notebooks/anatomy.md, 2026-12-17); `notes`, what a reader must be told of it (2026-12-18, "Dinosaur");
  - `parts`, each with a stable `key`, a plain `name`, a `system`, and its source `terms` (`{"fma": [...]}`, both sides' concepts for a figure drawn for each), and `"laid": true` where it was laid by landmark and not modeled from a body, which the source `nerve_courses` then credits (notebooks/anatomy.md, 2026-12-18);
  - `anchors` (none yet); `sources`, each with its license and credit; `provenance` (`made: {by, at}`, `checked: [{by, at, how}]`); `standing` ("draft", "checked" or "retired"); and `follows`, the version a redrawn one replaces;
- the `body` is the family's own: a figure's drawing as it was, each part's loops by key, and the left's drawing beside the right's.

`assetProblems` checks the contract. `encodeAsset` writes it in a fixed key order on one line, so a version is exactly its bytes.

**Versions.** A version is the first 16 hex digits of the SHA-256 of the object's bytes, as the player's chunks are named. An object is immutable and served at `/catalog/<name>/<version>.json`.

**Pins.** A story keeps the version of each asset it draws, `SessionRecord.assets`, by name, and every beat carries the table as it stood when that beat committed, `BeatEntry.assets`, as it carries its pictures.

- The first time a submission names an asset the story has no pin for, the session resolves it (`#takeAssets`). It takes the catalog's current version (`Host.catalog.resolve`) or, with no catalog, the one this build ships.
- A name the story's committed beats drew before pins keeps the version they drew.
- After that the pin stands. A new version in the catalog changes no story until it is told to take it: `{"story": {"assets": "newest"}}` checks the call with the newest version of everything the story draws and, on commit, restamps every beat, as a change of audience does.
- A call is checked and drawn with pins of its own; the story takes them only in the commit (see the fix below). A draft keeps the versions it was checked with, and its commit takes them.
- Every engine job carries the table (`assets` beside `images`). The evaluator draws `pinOf(table, name)`, and the memo and the stills cache key on it.

**Stories made before pins** draw what they drew. `scene/src/catalog-legacy.ts`, `LEGACY_PINS`, names the version each figure had when figures became assets. The migration writes it and only ever adds to it. A beat with no table, or a name its table lacks, draws that version.

- A pin whose version is later redrawn must stay drawable, so whatever replaces a published version keeps it. `scripts/published.ts` is the one rule for both generators: what is published is what main has, a new version follows that one, and that one is kept, in `anatomy/kept/<name>/<version>.json` or `rigs/kept/<name>/<version>.json`. An asset main has not got follows nothing, however often a branch writes it. A version missing from `kept/` is found in main's history of the file by its sha256 (`scripts/migrate-figures.ts`'s `keepPinned`), and a test holds every figure and species to it.
- A source's entry in `SOURCES` may be reworded after a version that credits it was made. The version can't change, so only a current one must credit its sources as `SOURCES` does now. A kept or pinned one need only name sources that are known (`assetProblems`' `pinned`), and what a reader sees is `SOURCES`' own words.
- 70 early assets (4 figures and 66 species; 72 until two figures were redrawn) follow a version that was only ever on the branch that made them, so it can't be kept, and no story pins it. Main had no version of them before the one it has, but for `leg_veins`, whose earlier version is kept. They are listed by name in `published.test.ts`, and each leaves the list when it is next redrawn.
- The publish script publishes `kept/` as non-current versions.

**Parts keep their keys.** A story names parts by key, and "newest" restamps beats that name them. So the publish refuses a new current version that drops a key of the one it follows, naming the key: a part that goes makes a new asset.

**Credit** stays per asset and per source. A pin carries its version's source ids, and `assetCredits(entries)` gives the sources a story owes by its pins, never by a list compiled into the build. The viewer's sources and every export read it.

- An id must be one `SOURCES` knows (`scene/src/sources.ts`), and the contract check holds an asset's sources to `SOURCES`' entries. So a new source is a change to `scene` first, then its assets.
- A story's pins are checked by their ids' form (`SOURCE_ID`), not against `SOURCES`. The table grows with every species, and vizmode-mcp's Worker, which reads pins when a story forks, doesn't hold it, so its startup doesn't grow with the catalog (notebooks/ci.md, "2026-12-16: the Worker's startup"). A credit lists only the sources known where it is shown.

**Loading.** Each host says once how an asset version reaches it (`setAssetLoader`, `scene/src/catalog-load.ts`). A version asked for before it has come makes the picture wait (PendingError); one that failed is asked again at the next real need, as fonts are. Nothing of the library is in any bundle; `FIGURES` and `atlas-index.ts` are gone.

| where                                        | how a version comes                                                                                               |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| the site's player, a view framed by the site | the page around the frame fetches `/catalog/…` (`relay.ts`'s `chunkPath`), checked against the digest in its name |
| the view in Claude                           | from the site, or through the hidden `scene_view_chunk`, which takes an asset's file too (`VIEW_FILE`)            |
| the local window                             | `/catalog/…` from the local server: the defect above, fixed                                                       |
| an exported page                             | inlined in the page's data by file, `assets["knee/<version>.json"]`; the page reaches nothing                     |
| the local engine                             | the seed and the cache on disk; its process may now read `$VIZMODE_HOME/catalog/objects` and nothing else new     |
| the hosted engine and exporter               | R2, through the binding they already get fonts by (`FONTS.asset`)                                                 |

Playback merges each beat's table into the player and starts fetching each pinned version its beat draws as the story loads, beside the fonts rather than after the first picture. A name in the table that no beat draws is never fetched (`viewer/test/assets.test.ts`).

**The figures' files** (`scene/anatomy/figures/*.json`) are now the objects themselves. They are both the seed every local install draws offline and the publish script's input.

- `scripts/anatomy.ts` writes the contract directly, keeps a figure's `made` when a redraw leaves its body the same, and sets `follows` when it does not.
- Specs gained `regions`, `systems` and `checked`.
- `scripts/migrate-figures.ts` converts any figure still in the old format, using its spec and its file's last commit date as `made`. It works over whatever `anatomy/figures/` holds and whatever `atlas-index.ts` registered, then deletes the index. It is idempotent: run again after the skeleton's figures merge, it converts those and leaves the rest.

**Search, not listing.** `core/src/catalog.ts` holds the index's schema (`CATALOG_SCHEMA`), its writes (`publishStatements`) and its search (`searchCatalog`), one SQL for D1 and node:sqlite alike.

- The index has three tables:
  - `CatalogAsset`: an asset's current version and its entry, as JSON;
  - `CatalogVersion`: every version published, kept for good;
  - `CatalogSearch`: a contentless FTS5 table over name, title, parts, places and terms, porter-stemmed, with prefixes 2 and 3, as the gallery's is.
- A query is read for its words, a side and a view ("side", "lateral" and "profile" are the lateral view; "inside", "cutaway" and "section" a section), with stopwords dropped. Plain words for regions and systems are added: leg to lower limb, chest to thorax, bones to skeletal.
- FTS5 finds up to 200 candidates. `scoreOf` ranks them by how many of the query's words each has and in which column (name 6, title 5, parts 4, places 3, terms 3). It adds the side and view asked for, a bonus for the exact name, and a small penalty for a draft, and retired assets never come back.
- `scene_library {"assets": "…"}` answers with up to 5 candidates (at most 12), each with its name, title, views, sides and parts. Parts are capped at 24 unless the query names the asset exactly.
- The anatomy guide no longer lists figures: it says how to search and names ten to start from. Its `when` line in the manual is a fixed statement of coverage, so neither grows with the catalog.

**Hosted** (`packages/mcp/src/catalog/`). Objects live in the media bucket under `catalog/`, and the index in the read model, `vizmode-reads`.

- No Durable Object is in the read path:
  - a session resolves and searches in D1 (`catalogOf(env)`, the StoryDomain host's `catalog`);
  - the engine reads R2 through its binding;
  - the site serves `/catalog/<name>/<version>.json` (immutable, any origin) and `/catalog/index.json` (5 minutes) through `SiteRpc.catalog`, from R2.
- The writer is the publish script, `packages/mcp/scripts/catalog.ts`:
  - it applies the schema;
  - it checks every file against the contract and the key rule, with nothing written if any is refused;
  - it uploads each version not yet in R2, writes the rows and the search words, and writes `catalog/index.json`;
  - it only adds, can be run again, and a run broken off part way is put right by the next, which rewrites any entry whose words are not indexed.
- The deploy runs it before it deploys the Workers, and checks it in memory in a dry run, which CI runs on every push. `scripts/dev.ts` publishes into wrangler's local state.

**Local.** `host-local/src/catalog.ts`'s `LocalCatalog` uses the same contract and the same SQL.

- Its index is the seed's figures with the site's index over them, `<site>/catalog/index.json`, kept for a day in `$VIZMODE_HOME/catalog/index.json`, in SQLite kept on disk (see the startup entry below). The site's entry wins only with a version the checkout has never had. One the seed has, or keeps as replaced, gives way to the seed's, so an index kept from before a checkout was updated never brings the old drawing back.
- Objects come from the seed, then the cache `$VIZMODE_HOME/catalog/objects/<name>/<version>.json`, then the site, checked against the digest and the contract before they are kept.
- `resolve` fetches each version it pins into the cache, and a copied story fetches its pins (`forkInto`), so the engine's process, which never reaches the network, finds them on disk.
- Only `vizmode serve` and the CLI make a catalog that reaches the site (`catalogFromEnv`, VIZMODE_SITE as scene_new uses it). `localHost` without one gets the seed's alone, so no test reaches the network. A site out of reach leaves the seed and the cache: it works offline.

## 2026-12-14: what it measures now

**Drawing is unchanged.** Fourteen frames of three stories that draw all 15 figures were drawn before any change, from records committed then:

- the heart and its cutaway with highlight, hide, colors and Callouts; the chest; the joints, left and right, from the front and the side;
- at the end, at a step and at a word, in both themes.

Drawn again from the same records after the change, all 14 PNGs are byte-identical (`cmp`). A new story committed after it pins `knee` at `0c2657e8715e4bbd`, the version `LEGACY_PINS` names, in its record and on its beat.

**Search finds the right figures** (`core/test/catalog.test.ts`, over today's 15):

| query                        | first                                     |
| ---------------------------- | ----------------------------------------- |
| left femur side view         | knee_side and hip_side, then hip and knee |
| heart chambers, heart valves | heart_inside                              |
| knee from the side           | knee_side                                 |
| kneecap                      | knee (and knee_side)                      |
| bronchi                      | airways                                   |
| lungs inside                 | lungs_inside                              |
| gallbladder                  | digestive                                 |
| frontal lobe                 | brain                                     |
| retina                       | eye_inside                                |
| FMA24474 (right femur)       | the five figures with it                  |

**Search at scale,** over synthetic entries built from BodyParts3D's part-of lists (each parent concept a figure, its children its parts, in four views), in node:sqlite on this computer. The load average was about 340 while this ran, so the times are upper bounds.

| assets | index built | index on disk | median query | slowest query | longest answer | index.json raw |   gzip |
| -----: | ----------: | ------------: | -----------: | ------------: | -------------: | -------------: | -----: |
|     15 |       10 ms |         64 KB |       0.2 ms |          2 ms |    1,084 chars |          11 KB | 1.6 KB |
|  1,000 |       1.8 s |        1.4 MB |       3.3 ms |        398 ms |    1,470 chars |         583 KB |  57 KB |
| 10,000 |        22 s |         13 MB |        11 ms |    600–700 ms |    2,382 chars |         5.8 MB | 567 KB |

- The answer stays near 1 to 2.4 thousand characters whatever the count, against the listing's 160,700 at 1,000 and 1.6 million at 10,000.
- The slow queries are those whose words match thousands of entries ("bones of the hand", "cranial nerves"): FTS5 orders every match by bm25 before the 200 candidates are ranked. It is within a tool call's time, and D1's own index does the same work at the edge.
- The local index was built in memory once a process, 22 s at 10,000 on this loaded machine. It is now kept on disk; the entry below has what that saves.
- The players carry nothing per asset now: the 535 bytes a figure of every player's bundle are gone.

**What the hosted deploy needs.** Nothing to create:

- the objects go in the existing R2 bucket `vizmode-media` under `catalog/`;
- the tables go in the existing D1 database `vizmode-reads`, made by the publish script itself the first time it runs (CREATE … IF NOT EXISTS);
- the deploy runs the publish before the Workers. To publish without a deploy: `node packages/mcp/scripts/catalog.ts publish --production`.

The program's next figures, the skeleton's (step 3), merge in today's format. After they merge, run `node packages/scene/scripts/migrate-figures.ts`: it converts them, pins them in `LEGACY_PINS` (no story draws them yet, so that only names their first version), and deletes the `atlas-index.ts` their branch brings back.

## 2026-12-14: a refused call changes no pins

**The defect:** a call with `{"story": {"assets": "newest"}}` that was refused left the newest versions held (`#repin`) until the next call. In between, every picture, readout and view of the story drew the newest versions it had not taken. A refused beat that named a figure for the first time was worse: `#pinAssets` wrote the pin into the record before the beat was checked, so it stayed for good. A draft did the same. Both broke the rule that a beat commits whole or is rejected.

**Reproduced first** (`host-local/test/pins.test.ts`, against a fixture catalog and a redrawn knee in the run's cache). All three tests failed before the fix:

- a refused "newest" call leaves the pins, the stored record and every beat's table as they were;
- a refused beat pins nothing it named;
- a draft pins nothing until it commits.

**The fix:**

- The pins a call is checked with are the call's own (`#asked`). Every turn that can check or draw a beat (submit, draft, the `#inTurn` work behind frames, films and sheets of a draft) starts and ends without them (`#call`).
- The story takes them in the commit itself (`#takeAsked`, in `#submit` and `#commitSet`), after `#kept`. So a save that fails puts them back (`#restore`), and `{"undo": true}` takes them back with the change set.
- **Drafts keep their own:** a draft keeps the versions it pinned (`Draft.assets`), and its commit, a revision and a picture of it draw those versions, even if the catalog has moved on. A draft stands for what it showed. The third test checks this.

## 2026-12-14: the local index on disk

**What a start cost before:** a first search built the whole index in memory. That is per process, every time: every `vizmode serve`, CLI call and engine start. The site's index was a fixture kept fresh in the catalog's folder, and the seed's 15 figures were added on top. Times are the first search after `new LocalCatalog`, so they include the build, on a machine at load average 250.

|  site entries | first search, before | cold build, after | warm start, after |
| ------------: | -------------------: | ----------------: | ----------------: |
| 0 (seed only) |         58 to 437 ms |            108 ms |      63 to 103 ms |
|         1,000 |         1.3 to 1.4 s |             1.2 s |      19 to 171 ms |
|        10,000 |       12.6 to 13.9 s |             6.8 s |     230 to 394 ms |

**After:**

- The index is `index-<key>.sqlite` in the catalog's folder (`$VIZMODE_HOME/catalog`; with no folder given, the seed-only catalog of tests and fallbacks keeps it in the system's temporary folder, never in the home).
- The key is a digest of:
  - the index's format (`INDEX_FORMAT` and the schema's text);
  - the seed's files, their names and bytes;
  - the site's index as kept.
- A start opens the index that matches. Only when the seed or the site's index changed does it build a new one, beside it first, then renamed into place, with the old ones removed. A disk that can't keep one gets an index in memory, as before.
- **The cold build is about twice as fast** because it now runs in one transaction.
- **What remains of a warm start** is mostly the first query, on a cold page cache: 260 ms for "left femur side view" over 10,000 entries, 42 ms the second time. Reading and hashing the 5.8 MB index.json takes 7.5 ms and opening the database 1 ms.
- **Keying by the seed's content** means reading every seed file: 84 to 180 ms at 1,000 files of 7 KB, and about 1 s at 10,000. So the seed's digest is kept beside the index (`seed.json`), with the files' names, sizes and times it was taken over, and taken again only when one of those changes. Listing those costs 12 to 120 ms at 1,000 files and 82 to 376 ms at 10,000.

## 2026-12-14: merging with the skeleton

The skeleton (worktree-agent-a18b6c8ca86597307: 57 new figures, hip, hip_side and leg redrawn, still in the old format) **does not merge cleanly** with this branch. It conflicts in 9 files: guides.ts, atlas.ts, atlas.test.ts, anatomy.ts, specs/leg.json, figures/hip.json, figures/hip_side.json, figures/leg.json, and atlas-index.ts (deleted here, regenerated there). The resolution is on the branch `scratch-assets-skeleton`: this branch with the skeleton merged in. Merged into main after the skeleton, it is clean.

**How each conflict was resolved:**

- **Figures:** the skeleton's redraws, for the migration to convert. `LEGACY_PINS` keeps the versions stories drew, which the migration writes into `kept/` from git's history.
- **atlas-index.ts:** the skeleton's, for the migration to check and delete.
- **atlas.ts:** assets, with the skeleton's tooth color and its error for a figure of many parts.
- **guides.ts:** search, not a list, with the skeleton's paragraphs on how bones are keyed and on views.
- **anatomy.ts:** one asset writer, `writeFigure`, which `skeleton.ts` now uses in place of `writeIndex`. A spec the skeleton generator writes again keeps its regions, systems and checks.
- **The 57 new specs** gain:
  - regions, by figure;
  - systems, `["skeletal"]`;
  - `checked`, from the skeleton notebook's vetting: each drawn through the component, labeled, in both themes.

  So they migrate as checked and are filed for search.

- **skeleton.test.ts and atlas.test.ts** read figures as assets.

**The migration, run in the scratch tree only** (not committed):

- It converted 60 figures and found 12 already assets.
- It kept the three versions stories had pinned and the skeleton redrew: `kept/hip/70f07de6a679ad3e.json`, `kept/hip_side/5c5f71d0c09e233a.json` and `kept/leg/b1d9030eeb7bf31d.json`.
- That first needed a fix: `keepPinned` ran git from its own folder, where a path given after `--` is read from that folder, so it never found a redrawn figure's pinned version.
- Over the migrated 72 figures, the scene, core, viewer and host-local tests touched pass (125; 35 of them again after the scratch branch was rebuilt on this branch's last commits), and check and lint are clean (the scratch tree's site was not built, so its Astro types were missing).

**Search over the 72**, first results:

| query                    | first results                    |
| ------------------------ | -------------------------------- |
| left femur side view     | thigh_side, hip_side, knee_side  |
| skull base               | skull_base                       |
| foot from the inner side | foot_inner                       |
| pelvis from above        | pelvis_top                       |
| left hand                | hand, hand_side                  |
| lumbar vertebra          | lumbar_vertebra                  |
| c7                       | cervical_spine                   |
| ribs                     | thorax_back, thorax, thorax_side |

- This needed two changes to search:
  - **New view words:** above, below, base and inner. "Inner" had meant a section; "inside" and "cutaway" still do.
  - **A tie-break:** with no view asked, the front view wins a tie.
- **Tests that named today's figures** now say what a result must be: core's catalog test and the hosted catalog test.
- **Still weak:** "radius and ulna" ranks the elbow before the forearm. Both have both bones, and nothing in the query says which figure is whole.

## 2026-12-14: what a figure is of

"Radius and ulna" tied five figures at 24.5: the elbow, upper arm, forearm, wrist and hand all have both bones as parts. Nothing in a figure says which parts are its subject and which are context, but the drawing does: how much of it each part takes up.

- **The share:** scene's `partShares` measures each part's outline area (holes subtracted, as they wind the other way) over the figure's. The faint context skeleton behind an organ figure counts for none. The index computes it and carries it in each entry's parts; no asset changes, so no version changes.
- **The score:** a figure gains up to 6 for the share of it the query's words name. A word that names every part of a figure, as "bones" may, tells none apart and counts for none there.
- **Measured:** "radius and ulna" → forearm, forearm_side, then the elbow's two. "humerus" → upper_arm; "femur" → thigh; "scapula" → shoulder_back; "patella" → knee. Every earlier ranking in core's catalog test holds.
- **Rebuilt:** the local index's format goes to 2, so every index on disk is built again. The hosted publish compares each entry's JSON, so the next deploy rewrites every current entry with its shares.
- **Still missing, a class's words:** "carpal bones" finds nothing of the wrist, as no part is named "carpal": the hamate is a carpal bone only in FMA's hierarchy. Indexing each part under its FMA classes' plain names (carpal bone, metacarpal, phalanx, vertebra, rib) would let a class word find the figure; it belongs to the anatomy pipeline, which has FMA. Done below, in "what a part is a kind of".

## 2026-12-14: places and systems in a query

With the organ systems' and the muscles' figures in (step 4), four queries went wrong. Each fix is a rule about what a word in a query means:

- **"Muscles of the back"** read "back" as a view and found the lower leg from behind. A view's word that is also a region (today, only "back") is a place after "of", before a possessive ("the back's"), or alone. A place is met only by the regions a figure is filed under, never by a part's name ("Back of the skull" no longer answers it), and more by a figure of that place alone than by one with many regions: the spine, for "bones of the back", over the skeleton.
- **"Muscular system"** matched "system" in "tear system". "System" is a stop word, and a system's word now has its plain one as an alternate (muscular, muscles; skeletal, bones). A query that names only a system gains for a figure of that system alone, of the most regions: the whole body's muscles, the veins and arteries.
- **"Bones of the back"** found the back's muscles, whose figure draws bones as parts. A system's word is met by a figure filed under that system, never by its parts' names, and it names no part for the share of a figure (the skeleton's bones are all "… bone").
- **The figure's own name** is met only by the query's own words, never by an alternate: "bones" has "skeleton" in mind, but "bones of the foot" is not the skeleton.
- **"Blood"** names the circulatory system, so "blood vessels" finds the veins and arteries, and "blood supply of the brain" the brain's arteries.
- **Measured** against the step-4 figures: "radius and ulna" → forearm; "humerus" → upper_arm; "biceps" → arm_muscles; "hamstrings" → thigh_muscles_back; "bronchi" → bronchial_tree; "liver" → liver; "heart" → heart; "skeletal system" and "bones" → skeleton. "Nervous system" finds nervous-system figures, the ventricles first; nothing yet says the brain is the system's center.

## 2026-12-14: what a part is a kind of

"Carpal bones" found the arm's arteries, the pelvis and the hip: no part is named "carpal", since the hamate is a carpal bone only in FMA's hierarchy. "Phalanges", "molars", "gyri" and "atria" found nothing at all, and "cranial nerves" found the retina. Settled before this began, and not reopened: a part's classes are applied when the index is built, never written into the figures, which are their bytes.

**The source:** FMA 5.1.0's OWL, `fma.owl`. It is 208,047,132 bytes, sha256 `beb3dc47979ad5434ef70fd02af4307f147f2023f7d8c2c57103b995191194c3`. purl.org/sig/ont/fma.owl redirects to the University of Washington's release folder for it. It is kept in `~/.vizmode/data/anatomy/fma-owl/` and only read as text, line by line.

**The table:** `packages/scene/src/fma-classes.ts`, written by `packages/scene/scripts/fma-classes.ts` (`--explain <FMA id>` says why a concept has each class).

- It holds only the concepts the figures name: 998 of their 1,356 have a class, under 588 class names.
- It is 48,935 bytes, 9,128 gzipped, and no viewer bundle carries it: the core's catalog is server-side only.
- Two ids the figures name are not in FMA 5.1.0: FMA50532 and FMA50533.
- Run it again when figures are added.

**A concept's classes:**

- **Its kinds:** the classes above it in the is-a tree (`subClassOf`, and the named class of an `equivalentClass` intersection, which is how the right atrium is an atrium). A kind with more than 300 classes beneath it is left out as uselessly general: "Bone organ", "Organ", "Anatomical structure". So is its own unsided concept ("Hamate" for "Right hamate").
- **What it is a branch of,** and that whole's kinds. A branch of the oculomotor nerve is so a cranial nerve's.
- **The sets it is a member of**, FMA's "Set of carpal bones" and "Set of rotator cuff muscles".
- **The organ clusters it is a part of,** such as "Quadriceps femoris".

These are taken from the concept itself, from its unsided concept, and from its kept kinds.

**Each class's names:** its label and English synonyms, lowercased, without a side, a parenthesis, or "set of". Three rules keep a name to what the thing is:

- **The head of an "of" name only.** "Lobe of cerebral hemisphere" gives "lobe"; its synonym "cerebral lobe" gives itself. A synonym that is only an "of" name's words in another order is dropped: "cardiac chamber wall" for "wall of cardiac chamber" would otherwise say "chamber", and "chambers of the heart" found the heart's outside before its inside.
- **Names with "organ" or "anatomical" are dropped.**
- **Names ending in a word of FMA's frame are dropped**, such as "anterior branch" or "abdominal part" once "of the aorta" is gone. The frame words are branch, cluster, component, content, division, layer, part, portion, region, segment, side, subdivision, subsegment, trunk, tributary and zone.

**The index:**

- Each entry's part gains `classes`: the distinct words of its concepts' class names, less its own key and name's words and the stop words. The hamate's are "bone carpal bones distal short skeleton".
- The FTS row puts them after the terms, so the schema does not change.
- Scoring reads them as a column of weight 2, under the name (6), title (5), parts (4), places (3) and terms (3).
- In the subject share and the many-parts bonus below, a part a class names is named as if by its own name.

**Plurals:**

- **Latin plurals** have their singular as an alternate: vertebrae → vertebra, phalanges → phalanx, -ices → -ex and -ix, -ia → -um and -on, teeth, feet.
- **-i → -us is left out on purpose.** It made "bronchi" a "bronchus", which every segmental bronchus is, and so put segmental_bronchi above the bronchial tree. A part named "bronchial" still meets "bronchi".
- **Number agreement:** a plural query word no longer meets a figure's own name in the singular. "Vertebrae" stopped finding cervical_vertebra_side, the figure of one vertebra, first.
- **The many-parts bonus.** A query in the plural ("carpal bones", "the vertebrae") gains up to 4 more for a figure that draws many kinds of what it names. It is linear in the kinds, sides counted once, to 24. It is scaled by the share of the figure they are. So the spine, of 24 vertebrae, wins "vertebrae" over the side view of one, and the wrist, mostly its carpal bones, wins "carpal bones" over the hand, which has all eight but is mostly fingers.
  - **Which words count.** Only the parts every non-system word of the query names count. A plural word that is the figure's own name counts all its parts ("lobes of the brain" → brain_lobes).
  - **Linear, not logarithmic.** A log scale tried here helped "lumbar vertebrae" but put the side views of the hand first for "metacarpals" and "phalanges".

**Before and after**, the first three with their scores:

| query                    | before                                                               | after                                                       |
| ------------------------ | -------------------------------------------------------------------- | ----------------------------------------------------------- |
| carpal bones             | arm_arteries, pelvis, hip                                            | wrist 26.11, wrist_side 24.58, hand 24.22                   |
| bones of the wrist       | wrist 31, wrist_side, hand                                           | the same                                                    |
| metacarpals              | hand 26.78, wrist_side 26.75, wrist                                  | hand 27.41, wrist_side 27.37, wrist                         |
| phalanges                | nothing                                                              | hand, hand_side, foot                                       |
| vertebrae, the vertebrae | cervical_vertebra_side, lumbar_vertebra_side, thoracic_vertebra_side | spine_side, spine_back, spine                               |
| ribs                     | thorax, thorax_side, thorax_back                                     | the same                                                    |
| tarsal bones             | tear_system, leg_arteries, leg_arteries_back                         | foot_inner, ankle_side, foot                                |
| cranial bones            | pelvis, hip, knee                                                    | skull, jaw, skull_side                                      |
| cervical vertebrae       | cervical_vertebra_side, atlas_axis, atlas_axis_side                  | cervical_spine, cervical_spine_side, cervical_vertebra_side |
| rotator cuff             | shoulder_muscles, shoulder_muscles_back, muscles                     | the same                                                    |
| quadriceps               | thigh_muscles, muscles, thigh_muscles_back                           | the same                                                    |
| hamstrings               | thigh_muscles_back, muscles_back, thigh_muscles                      | the same                                                    |
| chambers of the heart    | heart_inside, heart, great_vessels                                   | the same                                                    |
| heart valves             | heart_inside, heart, great_vessels                                   | the same                                                    |
| lobes of the brain       | brain_lobes 32, brain_top 31.48, brain_base                          | brain_lobes 33, brain_top 32.14, brain_base                 |
| cranial nerves           | retina, ventricles_front, tear_system (all 12, no match)             | eye_nerves, skull, jaw                                      |

Rotator cuff, quadriceps, hamstrings and the heart's queries were already right: the figures' part names say "(rotator cuff)", "(quadriceps)" and "valve". The same holds for the queries tested before this, and a wider set of 96 more queries changed in 14 places, each where it had found nothing or worse before:

- molars, incisors and premolars → skull;
- glutes → hip_muscles_side;
- basal ganglia → brain_deep_top;
- carotid artery → neck_arteries;
- disks → spinal_cord_side;
- gyri → brain_top;
- atria → cardiac_veins;
- thoracic vertebrae → thoracic_spine;
- sacral vertebrae → spine_side.

**Still weak:**

- **"Lumbar vertebrae"** → lumbar_vertebra_side (31.31) by a hair over lumbar_spine_side (30.58). The lumbar spine draws the sacrum and T12 as well, so its five vertebrae are 0.65 of it, against 0.96 of the figure of one.
- **"Metacarpals"** → the hand over wrist_side by 0.04. Both draw all five, so either is right, but the margin is fragile.
- **"Atria" and heart-chamber words** rank the context figures, the cardiac veins and coronary arteries, which draw the heart's chambers behind their vessels, before heart_inside. Nothing yet says which parts are context.
- **"Aortic valve"** → abdominal_arteries first: no figure draws the aortic valve as a part, and the classes' "aortic tree" matches "aortic".
- **"Carpal tunnel"** → the wrist, but only weakly (13.65): no figure draws the flexor retinaculum.

**Rebuilt:**

- **Locally:** `INDEX_FORMAT` goes to 3, and the table itself is in the local index's key, so a table made again builds every index on disk again.
- **Hosted:** the publish compares each entry's JSON, and the new `classes` makes every current entry differ, so the next deploy rewrites all of them. It was checked in memory: a target holding every entry as the code before wrote it, published again, rewrote 156 current entries, then answered "carpal bones" with the wrist. A third publish changed nothing.
- **A fix outside scope:** that check found that the publish script's in-memory target (`catalog-memory.ts`, the dry run's) threw on the rewrite. After a contentless FTS row is deleted, SQLite reports a last rowid past 2^53, so its statements now read BigInts.

## 2026-12-14: species as assets (step 5a)

PLAN.md's step 5: a species is data a body plan draws, as a figure is data Anatomy draws, never a component of its own.

**The contract,** on the assets' own:

- Family `rig`, kind `species`. The body is `{"plan": "Quadruped", "build": {…}, "cites": […]}`. The build is the plan's own props, checked by its own schema, and holds only what the animal is (`BUILD_PROPS` in `scene/src/species.ts`): its parts, proportions and colors, never a pose, a mood, a facing or a stride, which are the story's. `cites` says what was read in each source.
- The head gains `terms`, each vocabulary's terms for the asset as a whole: `common` (its plain names), `scientific` and `ncbitaxon` ("NCBITaxon:9627"). Figures still keep theirs on their parts.
- A node names one with `"asset": "red_fox"`, on Quadruped or Avian. The component says which prop names its species (`presets` on its spec), and `withSpecies` puts the build under the node's props wherever a component's props are read (evaluate's `propsIn`, flatten's `renderComponent`).
  - What the node gives wins. Objects merge, so `"proportions": {"tail": 1.3}` keeps the build's other proportions, and a null takes the build's value away.
  - It is pinned as a figure is: `ASSET_PROPS` gains `Quadruped`/`Avian: "asset"`, and `assetOf` throws `PendingError` while it comes.
- Refusals name the prop and say what to do:
  - a name the story has no pin for (`Quadruped has no species "red_fxo" (did you mean "red_fox"?); scene_library {"assets": "red fxo"} finds species…`);
  - a figure named as a species;
  - a species another component draws (`"red_fox" is drawn by Quadruped, not Avian: {"use": "Quadruped", "props": {"asset": "red_fox"}}`);
  - a stored build the component's schema now refuses.
- Parts are the plan's keyed parts the species' drawing holds (`PLAN_PARTS`, with plain names), so Callouts reach them as `node.part`. Anchors are the plan's.
- Specs, the person's decisions, are in `scene/rigs/specs/`. `node packages/scene/scripts/species.ts [name…]` writes the assets into `scene/rigs/species/`, a sibling of `anatomy/figures/`, in the contract's bytes. A same body keeps its making, and a new version follows the one it replaces, as `anatomy.ts` does; `rigs/kept/` keeps replaced versions. The seed (`host-local/src/figures.ts`'s `SEED_DIRS`), the local index (`INDEX_FORMAT` 4) and the hosted publish (`mcp/scripts/catalog.ts`'s `FAMILIES`) take both folders. The dry run checks 181 files: the 11 species are new, and no figure entry changes.
- **Rig takes no `asset` (yet).** Every species here fits Quadruped or Avian, and Biped is not a component, so no person-shaped species was made. A prop that finds nothing would only teach the model a dead end, and when a species needs the generic Rig, `presets: "asset"` and a `BUILD_PROPS` entry are all it takes.

**The taxa.** "Canid" should find the dog and the fox, though neither is named so. `scene/src/taxa.ts` is written by `scene/scripts/taxa.ts` (`--explain <taxon id>` says why each name is there).

- It is NCBI Taxonomy's `taxdump.tar.gz`: 89,397,728 bytes, md5 `3f93f518d6bc68426e4fb7da610899e5` (NCBI's `.md5` agrees), sha256 `ffbf396ca92f15a08e98e61c32230862ff190c5f7786ed103afd597a2bff3c34`. Only `nodes.dmp` and `names.dmp` are extracted, into `~/.vizmode/data/taxonomy/taxdump/`, and they are only read as text.
- Each species gets the plain names of the taxa above it:
  - Species and subspecies ranks are skipped: the dog's parent, _Canis lupus_, made it a "gray wolf".
  - So are the unranked clades above the class: the birds were "dinosaurs". They are named "avian dinosaurs" since the dinosaurs came (2026-12-18, "Dinosaur").
  - The names are NCBI's common, GenBank common and BLAST names. A name that lists members is dropped ("dog, coyote, wolf, fox"; "even-toed ungulates & whales"). So is a name a member on another branch goes by: Phasianidae is "turkeys" in NCBI, which made the chicken a turkey.
  - A family or subfamily also gets the English its Latin makes: Canidae a canid, Murinae a murine.
  - A taxon of a named rank, class to genus, gets its scientific name.
  - The birds of prey, no one taxon, get "birds of prey" and "raptors" by hand, on Accipitriformes, Falconiformes and Strigiformes.
- The table: 11 taxa, 82 group names, 2,630 bytes (1,035 gzipped), sha256 `0cce33a0…`. It joins the local index's key, so a new table rebuilds the index.
- The index puts the group words that a species' own names lack in the classes column (weight 2), as a part's FMA classes are. The species' own names and taxon go in its terms (weight 3).

**Search** (local catalog, every figure and species):

| query         | first                                                     |
| ------------- | --------------------------------------------------------- |
| canid         | dog 22, red_fox 22                                        |
| bird of prey  | bald_eagle 22, barn_owl 22 (chicken 11, for "bird" alone) |
| rodent        | house_mouse 22, brown_rat 22                              |
| fox           | red_fox 26                                                |
| carnivores    | dog, red_fox, cat                                         |
| raptor        | bald_eagle, barn_owl                                      |
| Vulpes vulpes | red_fox 23                                                |
| hen           | chicken 23                                                |
| bones         | skeleton …, no species                                    |

"Carnivores" found nothing at first, because the plural rule took "-es" off whole ("carnivor"). A word's plural now gives both "-e" and bare stems: "carnivores" meets carnivore, "branches" still meets branch. The catalog's tests all held.

The answer says which component draws each candidate (`"red_fox": Red fox · drawn by Quadruped`) and opens with the form, `{"use": "Quadruped", "props": {"asset": "red_fox"}}`.

**The species.** Each spec cites its Animal Diversity Web account (University of Michigan; every URL fetched) and a Wikipedia article for shape and markings. Cornell's All About Birds refused every fetch (403), so it is not a source.

| species                | plan      | made from                                                | rejected first, and why                                                                                                    |
| ---------------------- | --------- | -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| dog                    | Quadruped | Dog's build, tan                                         | none: it is Dog                                                                                                            |
| house_mouse, brown_rat | Quadruped | Rodent's mouse and rat                                   | none: they are Rodent                                                                                                      |
| red_fox                | Quadruped | rufous, white throat, black legs, white-tipped full tail | the first draft's thin curled tail read as a dog's                                                                         |
| cat                    | Quadruped | gray-brown mackerel tabby                                | none (ears enlarged a little)                                                                                              |
| horse                  | Quadruped | bay: red-brown, black mane, tail and lower legs          | chestnut with a light head read beaky, not equine                                                                          |
| cow                    | Quadruped | Holstein: white with black patches, pink muzzle, udder   | none                                                                                                                       |
| rabbit                 | Quadruped | gray-brown, pale belly, white scut, tall ears            | on short legs with pointy ears it was a mouse under a cone                                                                 |
| barn_owl               | Avian     | heart-shaped white disc, golden-buff back                | none                                                                                                                       |
| bald_eagle             | Avian     | dark brown, white head and tail, yellow hook and feet    | the brown tail made it a dark hawk; then, at review, its thin straight bill and round eye made it an owl or a gull (below) |
| chicken                | Avian     | Rhode Island Red hen: comb, wattles, raised dark tail    | a level tail and bare head read as a pigeon                                                                                |

What the bodies gained, all off by default, so no story draws differently:

- **Quadruped:** `ears: "long"` (tall, narrow, on a round head), `tail: "bush"` (full, to a point), `socks` (a color for the lower legs and feet), `tailTip` (the tail's last 0.3), and `joints` in a build.
- **Avian:** `comb` (a color for a comb and wattles), `tailUp` (degrees), and `plumage.tail`.

The guides gained a sentence each in the figures guide's animals section, which names no species. The manual is unchanged.

**Vetting.** Every species was drawn through its component by the local CLI, with Callouts on every listed part, in both themes:

- Quadruped: standing calm, sitting happy, alert in stride, and lying afraid.
- Avian: perched, pecking and flying.

Each was looked at, and each is `checked`.

**The aliases draw as before.** A beat of Dog sitting happy, Rodent, Rodent `kind: "rat"` running, the default Quadruped, a hoofed Quadruped, Bird `kind: "owl"`, a flying Avian and a lying Quadruped, framed with main's code and with this branch's, gives byte-identical PNGs in dark and light. `species.test.ts` checks that `{"use": "Quadruped", "props": {"asset": "dog"}}` draws Dog's marks, and the same for the mouse and the rat. Two things are left out of the comparison: the root key, and whether a stroke scales with the figure, which an alias keeps as it drew.

**A fix outside scope:** a stub tail's `tail` anchor sat where a long tail would end, so the rabbit's "tail" label pointed at empty space. It is now the stub's end.

**The hook, redrawn at review.** Avian's `"beak": "hook"` was a thin wedge with a slight droop, the depth of a songbird's bill. Under a white head and a large ringed eye, the eagle read as an owl or a gull. The brow was a line above the eye, drawn under it, so the eye stayed round.

- **In profile, the hook is now a raptor's:**
  - deep at the base (0.45 of its length, plus a little);
  - the culmen curving down to a tip that hooks below the lower mandible, sharp, not smoothed;
  - the back rounded into a cere where it meets the face;
  - a deep lower mandible ending under the hook.

  It scales with `proportions.beak`, and the `beak` anchor is at the hook's tip.

- **From the front** (owls), a hook is drawn from the front: narrow, pointing down its length. Before, it was the profile turned down, which showed one side's curl and the lower mandible beside it.
- **The brow** is now a ridge drawn over the eye, lower toward the beak, covering about a fifth of the eye's top, with a dark line under it. The bird looks out from under it.

Every hooked bird changed, and nothing else did:

- the bald eagle and the barn owl;
- the retired Bird's hawk and owl, through the alias;
- one Quadruped/Avian rebuild golden, the front-faced hooked owl.

The goldens in `rigs.test.ts` (three Bird entries) and `rig.test.ts` (that one) were hashed again on purpose, and each comment says why. Every other golden held.

Before and after, both themes: the scratchpad's `vet/hooks-before*.png` and `vet/hooks-after*.png`.

**Still weak:**

- "Mouth" finds the animals first: no anatomy figure draws a mouth, and every species lists one.
- A short-legged species' `legsFar` lies under its body when it stands, so a label on it warns there.
- The horse's sit is the plan's sit, a dog's.

## 2026-12-14: merging the tissue units and the species, search's words met whole

The tissue units and the species each changed search, and meeting on main they disagreed in three places, decided as follows.

- **Plurals:** the tissue branch took "es" off only after the sounds that take it ("branches", "arteries", "boxes"), else the "s"; the species branch gave both "-e" and "-es" forms of any "-es" word. The second cuts "lobes" to "lob", which begins "lobule", the defect the first fixed. The first already reads "carnivores" as "carnivore" ("-res" takes no "es"), so it is kept, in the second's list form.
- **Taxon ids:** the tissue branch indexes a "prefix:number" id as one word ("CL0000182") and reads it so in a query only for the prefixes it lists. "ncbitaxon" joins "cl", so "NCBITaxon:9627" finds the red fox.
- **Words met whole:** with both on main, "hen" found the nephron before the chicken: "hen" begins "Henle", and a prefix weighed as much as a whole word, in a column (the nephron's parts, 4, against the chicken's terms, 3) and in the share of the drawing a query names. Measured: nephron 23.56, chicken 23.00. Now a column met only by a prefix gives half its weight, and a part is named only by a word met whole: nephron 22.00, chicken 23.00. "Henle" still finds the nephron (25.56) and "chick" the chicken (23.00), since a prefix still finds what nothing meets whole. Tested both ways in core's catalog test.

## 2026-12-14: Fish, the first body plan the species list asked for (step 5b)

PLAN.md's breadth rule: a body plan joins when the species list asks for it. Fish are the largest group people ask about that no plan drew.

**What it is.** `Fish` (`scene/src/fish.ts`) is a dressed form, as Quadruped and Avian are: a resolved build drawn flat in the fish's own colors, sharing the rigs' vocabulary (`asset` and `presets`, a counted gait at rest on whole numbers, moods as numbers a param can drive, `turning` for a change of facing, `painted`/`silhouette` for an outline, `tonesOf` for near and far). It is not a bone skeleton: a fish's body is one outline, and nothing in it hangs from a joint a story would turn. Rig keeps its four skeletons; a "fish" plan for Rig was not made, since nothing asked for one.

**The body is one outline from snout to tail,** drawn from a few numbers per shape: depth over length, where it is deepest, the stalk before the tail, how the snout comes in, how much of the depth is above the midline, how it narrows behind its deepest point, and the head's and the tail fin's share. Four shapes name sets of them:

- fusiform (0.27 depth to length), deep (0.5, pressed side to side), elongate (0.12), and flat;
- **flat is a flatfish seen on its eyed side,** which is anatomically its side, so a lateral view is honest: an oval fringed by long dorsal and anal fins, both eyes on its upper half (`eye`, `eyeUpper`), and no darker back or paler belly, since the eyed side is all one color. A right-eyed flatfish facing right shows its eyed side (forward × up points to the viewer, so a fish facing right shows its right side).

Fins hang from the outline where a fish has them, each a part: `dorsalFin` (single, double, long, notched), `dorsalFin2`, `adiposeFin`, `analFin` (short, long), `pelvicFin` (belly, chest, none), `pectoralFin` and `tailFin` (forked, rounded, truncate, lunate, heterocercal). A bony fish's fins are rayed fans; `"rays": false` draws a shark's stiff blades, which neither fold nor rise with a mood. `gills` is a gill cover (an edge, and a plate a shade lighter under the markings) or a shark's five slits. `mouthAt` puts the mouth at the front, turned up, or under a snout that overhangs it. Markings are bars, stripes or spots, counted by `marks`, sized by `proportions.marks`, with `fringe` edging the fins and bars.

**Swimming is drawn as it is seen from the side.** A fish beats its tail from side to side, toward and away from the viewer, so in profile nothing waves up and down (that is a whale's flukes). The tail fin is foreshortened as it swings (its length times the cosine of 1.5 times the swing, held to 0.42 or more), lit on the swing toward you and shaded on the swing away; the pectoral fins row; a wave runs along the dorsal and anal fins. `swim` counts tailbeats, at rest on whole numbers, as `stride` and `flap` do.

**Moods** are three numbers, each winning over the mood's when given: alert (midline fins raised by 0.3, pectorals spread), flee (fins clamped to 0.38, a wider swing, a wake), feed (the mouth open, the gill covers flared to show the red gills, the head tipped down 9°, pectorals held forward to brake). `gulp` counts bites, `mouth` and `flare` set the opening and the flare, `tilt` pitches the head. The layout box is the calm fish's whatever it does.

**Refusals,** in the evaluator's form (node, prop, line): an unknown mood with a suggestion and the list; `marks` with no markings ("give \"markings\" too, such as …"); an adipose fin with a long dorsal fin, which leaves it no room; any enum by its schema.

**What looking changed** (every frame drawn through the component with resvg, Callouts on every listed part, dark and light):

- A fringe stroked round a whole fin made each paired fin a bean on the flank. The fringe now runs only along a fin's free edge, and never on the pectoral, where over the flank a dark rim round its end read as a hook.
- Rays ended outside raked fins; they now end 0.93 of the way to the edge.
- The gill plate, drawn over the body at 0.55 opacity, tinted the clownfish's white head bar pink. It is drawn under the markings now, and the edge and the red gills over them.
- Spot size was one formula for every fish: the plaice's spots were the salmon's specks. Spot size, bar and stripe width are now a proportion (`marks`), and spots are strewn by the plastic number's sequence (the golden ratio's pairs clumped).
- A fish fleeing between beats, its tail held at the end of a swing, read as a fish with its tail cut off. Fleeing now keeps the whole tail, swings wider while swimming, and leaves a wake: three short streaks of disturbed water just behind the tail.
- The wake was first drawn as `spill`, and Callouts set "tail fin", "pectoral fin" and "gill cover" across its streaks in every fleeing frame (the maintainer's review). `spill` is for light, a star's corona or a lamp's pool, which is no part of what a node draws: Callouts measures a node by its ink (`inkOf`), every mark but spilled light, wherever it lies, inside the layout box or past it. So there was no gap in Callouts, only a wake mislabeled as light. It is ink now, and `fish.test.ts` holds that no label's words touch a streak. As ink, the first streaks, 0.28 of the body long, took the whole left side from the labels, and leaders ran along them; they are now 0.11 long at most and within the tail's height.
- The lateral line was drawn among the body's tones, under `body/colors`. It is a part on the body, as the gill cover is, and is drawn over it now in the same outline (`lateralLine/line`).
- A feeding mouth, its jaw dropping 34°, was too small to read on a small-mouthed fish. The jaws now push forward as they open (a fish's protrusible jaws), and drop 50°; feeding opens them to 0.85.
- A shark's dorsal fin folded when it fled. Stiff fins hold.
- A flatfish feeding tipped its head down in the picture, which, seen from above, is a turn, not a pitch. Feeding no longer pitches a flat body.

**Rejected:**

- An undulating body in the picture's plane: it is wrong for a fish seen from the side, and would make every fish read as a cetacean.
- Motion drawn only by a moving node: a still frame of a fleeing fish must say so, hence the wake.
- A seahorse: an upright body, a curled tail and no tail fin are not this plan's outline; it would be a plan of its own.
- A "fish" plan on Rig, and a separate component per family (shark, flatfish): the options are the families.

**The species.** Each cites its Animal Diversity Web account and its Wikipedia article (fetched 2026-12-14), as 5a's do:

| species           | build                                                                                                                                             | from the sources                                                                                                                                                                 |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| goldfish          | deep (0.39), forked tail, a long-based dorsal (`dorsalBase` 1.4), large eye, orange with a redder back and yellow belly                           | ADW: 15–45 cm, yellow-orange, one dorsal fin; Wikipedia: a more pointed snout than the crucian carp's                                                                            |
| atlantic_salmon   | fusiform, adipose fin, truncate tail, large mouth, silver with a blue-gray back, 26 black spots above the belly, black fin edges                  | ADW: deepest under the dorsal fin, X-shaped black spots, slightly emarginate tail; Wikipedia: fusiform, spots mostly above the lateral line, fins but the adipose bordered black |
| clownfish         | deep, notched dorsal, rounded tail, orange, three white bars edged black, fins edged black                                                        | ADW: three white bands outlined in black, rounded caudal fin; Wikipedia: compressed, oval, all fins outlined black                                                               |
| great_white_shark | fusiform, stiff fins, two dorsals (the second tiny), lunate tail, five gill slits, underslung mouth with teeth, gray back, white belly, black eye | ADW: crescent tail with nearly symmetrical lobes, onyx eyes; Wikipedia: torpedo-shaped, cone-shaped snout, countershaded, tiny second dorsal and anal fins                       |
| european_plaice   | flat, long dorsal and anal fins, rounded tail, brown with 16 large orange spots                                                                   | ADW: a classification only (a righteye flounder); Wikipedia: oval, both eyes on the right side, conspicuous orange spots, small terminal mouth                                   |

The great white's tail is `lunate`, not `heterocercal`: ADW's "long, nearly-symmetrical upper and lower lobes". `heterocercal` is there for sharks with a longer upper lobe. ADW has no full account for any right-eyed flatfish asked (plaice, Atlantic halibut, winter flounder, European flounder, yellowtail flounder all show classification only), so the plaice's ADW cite is its family alone, and its look is Wikipedia's.

**The taxa** (`scripts/taxa.ts`, 5a's rules, regenerated): 16 taxa, 129 group names, 3,961 bytes (1,444 gzipped), sha256 `73a0550f…`. NCBI gives the bony fish "fish", "fishes", "ray-finned fishes" and "teleost fishes" (Actinopterygii is a superclass, a named rank, so it is kept above the class), and the shark "sharks", "elasmobranchs", "cartilaginous fishes" and "fish". One plain name is added by hand: Cyprinidae, the carp family ("carp family", "carps"), which NCBI names only in Latin.

| query                   | first                  |
| ----------------------- | ---------------------- |
| fish                    | the five fish, 22 each |
| shark, sharks           | great_white_shark      |
| salmonid                | atlantic_salmon 22     |
| flatfish                | european_plaice 23     |
| damselfish, anemonefish | clownfish              |
| carp family             | goldfish 22            |
| Salmo salar             | atlantic_salmon        |

"Carp" alone puts the goldfish fifth, 22.0 to the forearm's muscles' 22.5 (FMA's "flexor carpi …", met by a prefix), a ranking question left for search. "Mackerel" finds the great white, which NCBI files under Lamnidae, the "mackerel sharks".

**The manual** lists each component under its page, so Fish adds a line. Before it the manual was 44,948 characters of its 45,000 budget. Fish's line is `Fish(mood="calm", swim=0): A fish in profile, built from its parts.`, and Quadruped's and Avian's first sentences were shortened to match ("built from its parts", not "composed from its parts and proportions"): 44,980.

**Nothing else drew differently.** No geometry of Rig, Person, Quadruped or Avian changed (their only edit is that first sentence of `describe`); `rig.test.ts`'s and `rigs.test.ts`'s goldens, hashed by `drawingDigest`, all hold unchanged, as do `species.test.ts`'s byte comparisons of the aliases.

**Rejected after measuring:** letting a leader cross the rest of a part that holds where it starts, its tones as well as its outline, in Callouts and the lint alike. A leader from a part drawn on a toned body (the mouth, an eye, the pectoral fin, the lateral line) crosses the body's back or belly band on its way out, and both warn that it "runs through" the body. With the rule, the warnings went, but the great white's fleeing layout went from one warning to three, with leaders across the length of its body: a fin's root lies inside the body's outline, so the body held every fin's leader, and only its bands had stopped Callouts running a leader the length of it. Callouts would need to know that a leader leaves the body it starts on by the short way. That is a rule for every figure, not for this step. It is that rule now: notebooks/callouts.md, 2026-12-15.

**Still weak:**

- The tail's swing shows only as foreshortening and tone: a still frame of a swimming fish reads as a fish, not as one mid-stroke.
- Every frame, calm or not, at story size with all eleven or twelve parts labeled, has one to three leaders from parts on the flank that cross the body's tones, warned as running "through" the body; on the plaice fleeing, Callouts finds no clear place for "gill cover" and runs its leader across the body. A leader may cross a wake streak, a hairline, as Callouts allows. Fixed: the leaders leave the body by the short way, and the five species went from 21 such warnings to 2 (notebooks/callouts.md, 2026-12-15).
- Fins are one color; a clownfish's pectoral is unfringed by rule, though the sources outline all its fins.

**Later the same evening: a prefix below any whole word.** With Fish on main, "carp" ranked the goldfish sixth: "carp" begins the forearm muscles' "carpi", and a prefix halved in a part's name (4 / 2) still tied a whole word among the goldfish's class words (2), the front view's 0.5 breaking the tie the wrong way. Halving was a guess at the principle, which is that a word met whole anywhere answers better than a word only begun anywhere. So a prefix gives `PREFIX_SHARE` of its column's weight, derived from the weights: 0.75 × the lightest ÷ the heaviest (0.25 today), so the heaviest prefix match (name, 1.5) stays below the lightest whole one (classes, 2) whatever the weights become. Measured over every asset: "carp" goldfish 22.00 over the forearm's 21.50; "cruciate ligaments" knee_cruciates 26.07 over knee_joint 25.85 (the knee review's open question, settled by the whole-word rule); "hen", "Henle", "chick", "carpal bones" and "cervical vertebrae" unchanged in order.

## 2026-12-15: Serpent and Reptile, limbless and sprawling bodies on one 3D tube (step 5b)

The species list asks for snakes, lizards and crocodilians, and no plan drew a long body that bends in depth. A snake coils over itself and rears toward you; a lizard's trunk bows side to side as it walks. Neither can be drawn as an outline in the picture's plane, as Fish is.

**One tube in 3D, two plans** (`scene/src/tube.ts`). Both are drawn from a spine of stations in 3D, x forward, y away from the viewer, z up. Each station is an ellipse: rx is its half width, ry its half depth.

- Each station has a frame carried along the spine without twisting, so a neck reared upright has its back to the tail, as a snake's has.
- There are two views: `side`, from 26° above, and `above`, straight down, where a pattern shows whole. Both project orthographically.
- Markings are patches of the surface, by angle round the body (0 the back, 180 the belly) and share along a segment, so the same marking reads from either view.
- Segments are ordered by a closest-points capsule test and a topological sort, so a coil's turns cross correctly. Where a segment lies over another, a soft contact shadow is clipped to the one under it.
- Serpent (`serpent.ts`) and Reptile (`reptile.ts`) differ only in their spine and their parts.

**What looking changed**, every frame drawn through the components with resvg, dark and light, Callouts on every listed part:

- _Every segment drew a full cross-section._ The test for a segment seen end-on compared its projected length with its radius, and segments are always shorter than the body is thick. Each one painted an ellipse over its neighbor's markings, which gave a sawtooth on the belly's edge and blotches missing on a reared neck. Coloring each segment apart showed it. The test now compares the projected length with the segment's true length, and draws the ellipse only at the end nearer the viewer.
- _Markings vanished where the body runs toward the viewer._ A segment's skin was the box between its four silhouette points, and on a foreshortened loop that box covered the segment beyond it. The skin is now the band between the near halves of the segment's two rings, traced round: the crescent that actually shows.
- _Seams crossed every blotch._ A marking ended exactly where the next segment's skin began. Each marking now reaches a little further into the next segment than the skin does, the higher layers further than the lower ones, so no edge lies on another.
- _Bands stair-stepped._ Pieces were constant along a segment. They now have corners per end. Crossing pieces (bands, a tail's rings) are drawn where they lie along the body and clipped by each segment, so a chevron stays one shape.
- _Spots stretched into streaks down a thinning tail, then came out as pointed lenses._ A spot was sampled as a strip at each station, so one spanning two or three stations was a polygon of that many points. Each spot is now one piece with its own round outline, clipped by each segment it crosses as bands are, and as long along the body as it is wide on the skin. A snake's blotches are still sampled per station: each spans many stations, and they read round.
- _A cobra reared upright showed only the edge of its hood from straight above._ That is right geometrically but reads as a fin. From above, the column leans forward, so the back of the hood faces the viewer, as in a photograph of a cobra from above and behind.
- _A king cobra's black tongue was invisible on the dark ground._ A dark tongue is edged a step lighter.
- _A garter snake's dark eye vanished on its dark head._ An iris as dark (or as light) as the head is ringed by the scales round the eye, in a tone apart.
- _The rattle_ was 13% of the body's length. It is now shorter than the body is thick.
- _Lizards from the side stood like mammals_, their sprawl foreshortened toward the viewer. The forefeet are now planted ahead of the shoulders and the hind feet behind the hips, the more so the lower the belly, so the sprawl reads in profile. The far legs lie behind the body from the side, which is true; the lint says so when a label points at one, and they show from above.
- _A walking lizard's tail lay dead straight_ at a quarter stride, because its swing was a standing wave with a node there. The tail's swing now travels down it.
- _A crocodile's scutes, ridges seen end-on from above, vanished._ The plates are now patches of the skin, in rows, so they read from either view; the tail's two crests stay ridges.
- _A monitor's teeth showed with its mouth shut._ A lizard's lips cover its teeth; only a crocodile's show closed.
- _Parts hidden at rest were missing from the species list._ A snake's tongue and fangs are drawn only with its tongue out or its mouth open, and a species' parts were read at rest. Now a plan names the poses that show what rest hides (`PLAN_SHOWS` in species.ts: alert and striking for a snake, alert and threatening for a reptile), and a species lists what it draws in any of them.
- _An outline given_ paints the head and the legs with a thin inner line, as Fish does. Along the tube it draws only the two side contours, never across, so a coil's turns read apart and the body has no ribs.

**Serpent.**

- Heads: narrow, triangular (a viper's jowls on a slender neck, a brow over the eye) and hooded; `spread` opens the hood. Pupils round or slit. Pits loreal (a pit viper's) or labial (a python's).
- Options: fangs, rattle, an eye stripe, and tail rings in two colors.
- Markings: bands (chevrons pointing to the head), diamonds, blotches (on the back and on each side, staggered) and stripes.
- Gait: lateral undulation, `crawl` counting waves, at rest on whole counts. `flick` counts tongue flicks and `buzz` shakes of the rattle.
- Moods: calm, alert (head raised, tongue out, hood half open), defensive (coiled, forebody reared in an S, or a cobra's column with the hood spread, a rattle raised and buzzing) and striking (lunged, mouth agape, fangs swung down). Each mood is four numbers (rear, coil, strike, spread), and a number given wins over the mood's.

**Reptile.**

- Heads: lizard, monitor (long, a forked tongue), crocodile (a long flat snout, eyes and nostrils on top, teeth that show closed) and gecko (broad, big-eyed). Feet: claws, pads or webbed.
- Options: crest, scutes, dewlap, frill, teeth, and an iguana's cheek shield. Markings: spots, bands, and bands on the tail alone.
- Legs: two bones in 3D (`twoBone3`), the elbow or knee out and up. Each bone is drawn as the capsule it projects to, which is exact for a swept sphere seen orthographically. The toes fan out on the ground, a hind foot's fourth toe the longest.
- Gait: `stride` counts the sprawling walk. The feet go in diagonal pairs, each swinging forward lifted and sliding back planted. The trunk bows as a standing wave between the girdles, and a wave travels down the tail a quarter step behind.
- Moods: calm, alert (raised, head up, a monitor's tongue out), basking (belly down, legs splayed) and threatening (high, mouth open, the dewlap or frill out, the body puffed). Each is four numbers (raise, lift, gape, display).

**Rejected.**

- Sidewinding and concertina locomotion: drawn honestly, each needs the body lifted off the ground in sections and points of static contact, which this spine does not model. Serpent's one gait is lateral undulation, and its enum (`gait`) leaves room for them.
- Turtles: a shell is a rigid box with the limbs coming out of it, not a tube with sprawled legs. They are left for a plan of their own.
- A separate component per family (viper, cobra, crocodile): the head options are the families.
- Stroking each segment of the tube when an outline is given: it ribs the body.

**The species.** Each cites its Animal Diversity Web account and its Wikipedia article (fetched 2026-12-15), as 5a's do. The ADW account of the Nile crocodile is only its classification, so it is cited for that, and its look comes from Wikipedia. A pupil's shape is cited where a source states it (the king cobra's round, the tokay's slit); the others are their families' and uncited, as are the tokay's iris and the iguana's cheek shield. The iguana's banded tail is cited for the young (ADW) and drawn on the adult.

| species                                | plan    | build                                                                                                           |
| -------------------------------------- | ------- | --------------------------------------------------------------------------------------------------------------- |
| king cobra (NCBITaxon:8665)            | Serpent | hooded, round pupils, olive with pale chevrons edged black, golden iris, black tongue                           |
| western diamondback rattlesnake (8730) | Serpent | triangular, loreal pits, fangs, rattle, dark diamonds edged white, umber eye stripe, black-and-white tail rings |
| ball python (51751)                    | Serpent | stout, labial pits, dark brown with light brown blotches, a yellow stripe through the eye                       |
| common garter snake (35019)            | Serpent | thin, three yellow stripes on black, red tongue                                                                 |
| green iguana (8517)                    | Reptile | crest, dewlap, cheek shield, banded tail, yellow iris                                                           |
| Nile crocodile (8501)                  | Reptile | crocodile head, teeth, scutes, webbed hind feet, dark bronze over an off-yellow belly, green eyes               |
| Komodo dragon (61221)                  | Reptile | monitor head, heavy build, tail as long as its body, yellow forked tongue, teeth when it opens its mouth        |
| tokay gecko (36310)                    | Reptile | gecko head, slit pupils, toe pads, blue-gray with orange-red spots                                              |

**Search.** taxa.ts is regenerated by its generator with 5a's rules. "Reptile" and "lizard" name no clade, so PLAIN gives "reptiles" to Squamata, Crocodylia and Testudines, and "lizards" to Iguania, Gekkota and Anguimorpha (Wikipedia, "Reptile", "Lizard"). Crocodylia gets "crocodilians" and Viperidae "vipers". The words "snake", "viper", "python", "lizards", "crocodilian" and "reptile" each find their species (catalog.test.ts).

**The manual's budget.** The manual had about 20 characters to spare, and two components need well over a hundred. The five animal plans' manual lines now say only what each draws ("A bird.", "A snake.", "A lizard or crocodilian."); "built from its parts, in profile" moved into each full description. Serpent and Reptile list only `mood` as a key prop there; `crawl` and `stride` are in their descriptions and in the figures guide. The manual is 44,963 characters.

**At review (2026-12-15): the mouth anchor was on the far side.** Both plans placed `mouth` at a positive angle round the head (Serpent 110°, Reptile 104°), while the eye and the drawn lips are on the side the camera sees, which is negative facing right. Seen from a little above, the far side's lips project onto the top of the head, so a label to the mouth pointed behind the eye. The anchor is now on the lips' line on the near side, chosen as the drawing chooses it. A test in each plan holds the mouth across the eye from the head's top, facing either way, in three moods; both fail on the old angle.

**A count's frame builds what the eye can tell apart (2026-12-16, #240).** The survey (Insect and Arachnid, below) found every Serpent case over a phone's 4 ms, 12.9 to 45.2, and every Reptile case, 7.7 to 11.6: any count drew the whole tube again, a crescent of two 13-point rings for each of some 80 segments, with its belly, sheen and pattern.

- A segment drawn from the same stations, style and segments under it as one drawn before was that element (`drawSegments` with `keep`, a cache of 4,096 segments by a digest of their inputs). Removed on 2026-12-17 with the rest of the frame budget's machinery (below): it drew nothing different, and cached poses only to meet the budget.
- Every outline of both plans is drawn to a thousandth of the body's length, 0.004, a third of a pixel on an animal 330 px long: a point is kept only where it stands more than that off the chord between the points kept beside it, and a closed outline is taken as two chains from its first point to its farthest, so a tooth or a sliver keeps both its ends (`P.simplifiedLoop`). A ring seen nearly edge on is close to a line, and keeps few points.
- A contact shadow is clipped to each run of segments it falls on as one outline, the union of their crescents (`bandOutline`), where it was clipped to each segment's own: a coiled snake's shadows went from 28,000 numbers to 3,200.
- Readings now: Serpent `crawl` up to 7.5 ms (11 of 12 over), `rear` 7.3 (10 of 12), `coil` 5.3–10.4 and `strike` 4.6–10.3 (all over), `buzz` 5.5–7.0, `spread` 6.3 in 1 of 3; Reptile `stride` 2.6–5.4 (9 of 15 over), `raise` 5.0 at most (4 of 15). A crawl, a coil or a walk bends the whole body, so every segment is drawn anew. A calm ball python's crawl builds 22,400 numbers, 20,000 of them its segments: a skin of 73 numbers each, about 12 points, and each blotch about 40. Going lower would take fewer segments or plainer markings, which would change the animal, so these stay over, the drawings kept. Fitting curves through the rings (`P.outlined`) needed as many segments as lines did, and was dropped.
- 45 drawings of the library's 904 changed, every species of both plans in each show (ball python, common garter snake, king cobra, western diamondback; American alligator, green iguana, Komodo dragon, Nile crocodile, tokay gecko, each plain, facing left, alert, from above, and striking or threatening) and both components plain, by the tolerance alone. Drawn black in a frame 800 pixels wide that the figure fills, every one lies within 1.0 pixel of the drawing before; through `crawl`, `coil` and `stride` at every 0.05 from 0 to 1, in every show, within 1.4 pixels (the garter snake and the ball python coiling). The sheets before and after, in both themes, show no difference to the eye. Over the Callouts corpus, the snakes' and lizards' layouts moved with their outlines: the rattlesnake striking trades one warning for two, and the corpus as a whole is level (warnings 830 to 831, leaders across bodies 485 to 484).

**Carrying segments from kept points, built and removed (2026-12-16 to 2026-12-17, #240).** For a frame budget of a phone's 4 ms, Serpent and Reptile kept each body at points of a count or a drive (tube.ts's `Waves`: 32 points of a crawl's cycle, 64 of a coil, 32 of a strike, 8 of the other drives) and carried every segment of a frame from the nearest point by a map fitted in the plane, drawing a segment anew where its markings or its outline strayed more than 0.004. Each frame drew up to 7,000 numbers of the points ahead, and later the player drew a beat's points before it played (`keepWaves`, registered with `keepWarm`). Insect's curl and Arachnid's rear carried their plates the same way.

That budget was never a measurement. Its rates were timed on an M1 and slowed four times by Lighthouse's convention for a "mid-tier phone", and it allowed 4 of a frame's 16.7 ms; no phone was measured, and recent phones run JavaScript about as fast as the M1. The machinery drew approximately (every silhouette within 2.0 pixels of the direct drawing through a crawl or a coil, 1.4 through a curl or a rear), and a warmed python held 1.7 million numbers for a coil. So it is removed: `Waves`, the carries and fitted maps, draw-ahead, the kept points, warming's steps, the segment cache and the tests that held these plans to the budget. Every plan draws its body directly again. Drawings at rest hash as on main, the frames through every carried count and drive are the direct drawings they were checked against, and the Callouts corpus is drawn identically.

What was learned stays true. A segment's shape at rest carried by one map in the plane does not hold 0.004 through a crawl: from the camera 26° above, a yaw brings other longitudes into view, and the median error is 0.016 from rest, 0.0028 at 1/32 of a wave. A coil strays further: midway through it, a carry half a 64th of the drive from its point misses on 80 of a cobra's 92 segments, by 1.1 to 5 times the tolerance, and its tail barely carries at all.

## 2026-12-15: Insect and Arachnid, arthropods on rigid plates (step 5b)

The species list asks for insects, spiders and a scorpion. They are the first plans with a hard outer skeleton: plates that keep their shape and turn only where soft membrane joins them.

**Rigid plates, not the tube** (`scene/src/arthropod.ts`). The question was whether arthropods belong on Serpent's and Reptile's tube, which bends smoothly along its whole length, or on rigid segments. Measured on the honey bee's build in its defensive curl (the abdomen 0.454 of the body long, 0.138 deep, curled 105°): a tube bent through that angle stretches its back by ry·θ, 0.253 of the body's length over an abdomen 0.454 long, 56%, and squeezes its belly as much. A cuticle plate does not stretch at all. On rigid plates the stretch is 0% inside every ring, and the curl is taken at the five joints between six rings, 21° each, which open on the back as an arthropod's intersegmental membranes do. So each plate's stations share one frame (`chain()`): a plate is straight and rigid, and turns only at its joints. The plates are still drawn with the tube's drawing (skin, pieces, depth order, the 3D camera, both views), so nothing about drawing is forked: only the pose model differs. Looked at, a curled abdomen reads as rings, which is what an insect's is; a tube was not drawn for comparison, since the measurement settled it.

- Shared in arthropod.ts: `chain` and `onPlate` for the body; `ellipsoid`, an exact outline of an ellipsoid seen orthographically (a 2×2 eigen decomposition), for eyes, chelicerae and a scorpion's hands; `drawLimb`, jointed legs as capsules (moved from reptile.ts to tube.ts as `capsule`, unchanged); `patch` and `spotOn`, markings on the plates; `stepOf`, the gait.
- The gait: each count is one stride. One set of feet swings forward lifted in the first half and pushes back planted in the second; the other set does the reverse. Every foot is at its stance at a whole count, so a gait rests on whole counts.

**Insect** (`insect.ts`): head, thorax, an optional waist, and the abdomen's rings; six legs in five segments (coxa, femur, tibia, tarsus, claw) from three roots on the thorax; antennae (thread, elbowed, clubbed, bristle); compound eyes and optional ocelli; mouthparts (mandibles, lapping, proboscis).

- Wings: none, membranous (two clear pairs), net (a dragonfly's four, densely veined, with a pterostigma), scaled (a butterfly's, its border, margin dots and veins from a discal cell) or elytra (a beetle's hard covers, lifted only to fly on clear hind wings); at rest folded, spread or upright. Each wing is a flat shape on two hinge angles, lift and sweep, so it projects truly in either view, its upper or under side showing as it faces.
- Markings: bands, spots (counted), a stripe widening to the tip, and pale patches on a beetle's thorax.
- Gait: the alternating tripod, the near foreleg, the far middle leg and the near hind leg against the other three. `flap` counts wingbeats, at rest on whole counts.
- Moods: calm, alert (raised, antennae up), flying (legs drawn up, wings out), defensive (reared, mandibles open, the abdomen curled under, its sting out), feeding (head bowed, mouthparts out). Each is six numbers a prop can give (raise, fly, spread, gape, curl, feed).
- Refusals: an unknown mood, with a suggestion; `marks` without spots; `flap`, `fly` or flying with no wings; a `rest` for elytra or no wings.

**Arachnid** (`arachnid.ts`): a cephalothorax (a jumping spider's a high box with a flat face), a pedicel and one abdomen; eight legs in six segments (coxa, femur, patella, tibia, metatarsus, tarsus) whose knees arch higher the longer they are; pedipalps; chelicerae with fangs that swing out; eyes in four arrangements (a tarantula's cluster, an orb weaver's rows, a jumping spider's great forward pair, eight each, and a scorpion's median pair and two lateral pairs); spinnerets as an option.

- The scorpion's form: `palps: "pincers"` (an arm, a hand and two fingers that open), `abdomen: "segmented"` (seven broad rings) and `tail: true` (five narrow rings and a sting). Drawn honestly on the same plates, so scorpions are in.
- Markings: a garden spider's cross (a darker leaf and pale dots in a cross), a jumping spider's spots and front band, chevrons; knees and rings color the legs' joints.
- Gait: four legs at a time, the first and third of one side with the second and fourth of the other. Moods: calm, alert, threat (reared, first legs or pincers raised, fangs out, sting forward), five numbers (raise, rear, fangs, sting, open).
- Refusals: a tail without a segmented abdomen, `sting` without a tail, `open` without pincers, spinnerets on a scorpion, an unknown mood.

Both plans: two views (`side`, from 26° above, and `above`), facing either way, a layout box that is the union over every mood and gait sample so a mood never moves it, and anchors on what the camera sees as drawn: the eye anchor on the near eye (Insect) or the eye facing the camera most (Arachnid), the mouth below the eye on the near side.

**What looking changed**, every frame drawn through the components with resvg, dark and light, Callouts on every listed part, in the gait and in each mood:

- _A pale marking drew as stripes with dark gaps._ A piece that began or ended inside a segment was not a full strip, so the next segment's skin covered it. `patch` now snaps a marking's ends to stations, so its pieces are whole strips and run on without seams.
- _A monarch's veins fanned out like a hand fan._ A butterfly's veins run from the base to a cell in the wing's middle and out from the cell's edge; they are drawn so. Its spread wings were swept too far forward; the forewing now sweeps back 10° from straight out and the hind wing 24°.
- _Leg bristles read as zigzags._ Three short ones per segment, not five.
- _A dark eye vanished on a dark head_ (an ant's, a jumping spider's). An eye as dark or as light as the head is ringed a step apart, in both plans.
- _A ladybird in flight was a gray slug with red sticks._ The elytra were drawn as thin blades. Each is now half the dome, as wide as half the abdomen, with its spots, and the abdomen they bare is flatter and narrower than the dome, as a beetle's soft abdomen is.
- _A ladybird's defense folded its dome in two._ Shut elytra are one rigid cover, so the abdomen under them does not curl, and a beetle's elytra open only to fly, never to flash.
- _An ant's thorax was as broad as a bee's._ Flight muscles fill a winged insect's thorax; a wingless one is slender (0.7 as wide, 0.78 as deep).
- _An ant could fly._ Flight with no wings is refused in words, and a species' parts are read only from the poses it can take (`speciesParts` skips a pose its component refuses).
- _A spider's abdomen had shoulders._ The tube's `profile` eases to a stop at every point it passes through, which puts a shoulder on a hard, round plate at each. The plates take their outline from `rounded`, a monotone cubic through the same points, smooth through each and never overshooting; Serpent and Reptile keep `profile`. A spider's abdomen has twenty stations, not fourteen.
- _A jumping spider's great eyes hid behind its first legs._ They now sit high on the face and larger (a radius a third of the carapace's half-width), as its high carapace carries them.
- _A scorpion's pincers were thin and small, and its tail lay low._ The hand and fingers are larger and the arm thicker; the first tail ring rises steeply and the rest curl over the back.
- _Rings on a tarantula's legs were whole segments of color._ A ring is now a band at a segment's far end.

**Rejected.**

- The tube for arthropods: it bends where a plate cannot (above).
- A stag beetle: its mandibles barely read at story size in profile, so the ladybird stands for beetles. Drawn since ("Beetles", below).
- A dragonfly's hind wings beating out of phase with its forewings: a phase lag would leave the wings mid-beat at whole counts, and a gait must rest on whole counts.
- The ADW account of the red wood ant is only its classification, so it is cited for that, and its look comes from Wikipedia.

**The species.** Each cites its Animal Diversity Web account and its Wikipedia article (fetched 2026-12-15), as 5a's do.

| species                            | plan     | build                                                                                                                             |
| ---------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------- |
| western honey bee (NCBITaxon:7460) | Insect   | elbowed antennae, lapping mouth, clear wings, narrow waist, pointed banded abdomen, sting, hairy thorax, ocelli                   |
| monarch butterfly (13037)          | Insect   | clubbed antennae, proboscis, scaled orange wings with black veins and border and white margin dots, held upright, forelegs tucked |
| seven-spot ladybird (41139)        | Insect   | round dome, red elytra with seven black spots, pale patches on the black pronotum                                                 |
| red wood ant (258706)              | Insect   | wingless, node waist, large head and mandibles, red head and thorax, brownish-black abdomen                                       |
| common green darner (214820)       | Insect   | net wings spread, long blue abdomen with a black stripe widening to the tip, green thorax, large green eyes                       |
| Mexican red-knee tarantula (54074) | Arachnid | eye cluster, hairy, thick legs with orange-red knees and pale rings, a light border on the carapace, the fourth leg the longest   |
| European garden spider (45920)     | Arachnid | eye rows, round abdomen with a pale cross, long fanned legs                                                                       |
| bold jumping spider (304576)       | Arachnid | great forward eyes, black with a white spot, two smaller ones and a front band, iridescent green chelicerae, banded legs          |
| emperor scorpion (55084)           | Arachnid | pincers (blackish-red), seven broad rings, a tail curling over the back to a sting                                                |

The red-knee is cited under Brachypelma smithi, the name ADW and NCBI give it; a 2017 revision moved most captive "smithi" to B. hamorii (NCBITaxon:1750707), whose ADW page is only its classification.

**Search.** taxa.ts is regenerated by its generator with 5a's rules: 33 taxa, 303 group names, 9,077 bytes (2,866 gzipped), sha256 `c796bc92…`. NCBI names every group asked for, so no plain name is added: "insects", "bees", "honey bees", "butterflies", "beetles", "ladybirds", "ants", "dragonflies", "darners", "spiders", "tarantulas", "orb weavers", "jumping spiders", "scorpions", "arachnids". The words "insect", "bee", "butterfly", "beetle", "ant", "dragonfly", "spider", "arachnid", "scorpion" and "tarantula" each find their species (catalog.test.ts). A word met whole answers first: "bee" finds the honey bee before the ladybird, which it only begins ("beetles"), and "ant" the ant before every insect's antenna.

- _"dragonfly" found nothing._ A plural in "ies" is stemmed to "…i", and the full-text index matched "dragonfly*", which "dragonflies" never begins. A query word ending in a consonant and "y" now also asks for its plural in "ies" (core/src/catalog.ts). Every other search in the catalog test is unchanged.

**The budgets.** Insect and Arachnid add two manual lines (`Insect(mood="calm"): An insect.`, `Arachnid(mood="calm"): A spider or scorpion.`). The manual was 44,963 characters; the figures guide's line now says "any animal composed from its build" for the list of three it had outgrown, and two bullets that each said to read a kind of visual's guide before its first use are one. The manual is 44,934 characters; the animals page is 24,956 of its 25,000.

**Nothing else drew differently.** `tube.ts`'s `capsule` moved there from reptile.ts unchanged. Every species on main (24) in two or three moods each, and plain builds of every plan, were drawn by origin/main's scene package and by this branch and hashed with `drawingDigest`: 73 drawings, all identical. The goldens in rig.test.ts and rigs.test.ts hold.

**At merge (2026-12-15): forms and glosses.** The guides test that what teaches bodies names forms, never a species, listed "spider" and "insect" among the forbidden kinds, from when a spider could only be composed on the generic legs plan. Insect and Arachnid made both forms, as "fish" and "snakes" are, so they left the list, and "bee", "ant" and "tarantula" joined it. The test covers the guide's bodies and animals sections and the core figures' descriptions. A plan's own description glosses its options by an animal that has the shape, such as "elbowed (an ant's or a bee's)" or "hooded (a cobra's)", in every plan since Fish. That stays: a gloss says what a value looks like, in words the model already knows, while how to draw that animal is the catalog's.

**A count's frame builds only what it moves (2026-12-16, #240).** A survey read every animated prop of each species in each of its plan's shows by the frame-cost check (notebooks/authoring.md: a phone's 4 ms a frame is 12,500 numbers built that neither a kept part nor the frame before holds). Every Insect and Arachnid case was over, 4.3 to 7.0 ms, because any count drew the whole animal again.

- The body is drawn once, kept apart from `stride` and `flap` (`keptPart`). The legs, the wings and the halteres are slots posed at the count (`slots.ts`): each leg is drawn at the stride asked from the same solve as before, and the wings are sorted behind and over the body by depth as they were. `lastOf` keeps the last stride a slot was asked at, so the legs share one solve.
- The plates went through `drawChain` with `keep`, the segment cache Serpent and Reptile used (above). It was removed on 2026-12-17 with the rest of the frame budget's machinery; the slots stay, as they draw exactly what drawing directly would.
- Readings, base to now: Insect `stride` 4.3–7.0 to 0.96–1.76 ms, `flap` to 0–1.27, `feed` to 3.35 at most, `gape` and `spread` to 2.82; Arachnid `stride` 4.6–6.4 to 1.77–3.17, `open` to 2.49, `sting` to 3.92.
- Still over: `raise`, `rear` and `curl` move or turn the body itself, so every plate is drawn anew (Insect `raise` 4.3–7.0 ms in all 31 cases, `curl` up to 6.0 in 20 of 31; Arachnid `raise` and `rear` 4.6–6.4, `fangs` 4.5 in 2 of 10), and Insect `fly` lifts the body (4 of 28 over, up to 4.46 ms). Two remedies were weighed and declined. The tube's tolerance (Serpent and Reptile, above) brought the worst only to 5.4 ms and changed 55 Insect and 25 Arachnid drawings. Keying a segment by its stations less a translation would serve `raise` from a copy moved in the picture, but the copy differs from a fresh drawing by rounding, so a drawing would depend on what was drawn before it. A pose prop is seldom animated; walking and flying are under.
- The drawings are unchanged: every species in each show, plain and at 0.2, 0.8, 1.45 and 2.8 of `stride`, `flap` and `stroke`, hashes as before (1,056 frames, `drawingDigest`), and so do the 904 drawings of the library's digest. A test holds each walk and wingbeat under 6,000 numbers.

**Spreading the wings and baring the fangs move parts (2026-12-16, #240; revised 2026-12-17).** Insect `spread` moves only the wings, so it joins the counts the slots are drawn at, and the body is kept apart from it; Arachnid `fangs` swings only the fangs, so the chelicerae and the palps with them are a slot. Both draw exactly what drawing directly would: every frame at every 0.05 of either, in every show, hashes as the direct drawing does.

As first built, `fly` was a count too, and `raise` moved the kept drawing up in the picture by the difference from the mood's height, the legs drawn from the build at the height asked. Both are taken back. The raise was a carry, a kept pose moved, within rounding of the direct drawing but not it. And `fly` was wrong: the kept body was drawn at the mood's flight, so a ladybird's closed elytra stayed drawn on its abdomen at every value of `fly`, while in flight they lift away and are drawn with the wings. At full flight its silhouette lay 23.5 pixels from the direct drawing's; through every other count and drive the silhouettes before and after this change lie within the tolerances checked when the carries were built (1.4 pixels at most, a scorpion's rear and a garter snake's coil, in a sample of two species for each drive), the shifted raise, stand and splay the same to the pixel. Both are now in the kept drawing's props, so a flight or a raise draws the insect anew.

The curl and the rear carried the plates from kept points for a while, as Serpent's body was carried (Serpent and Reptile, above), and no longer do. A tarantula's rear spends most of a frame on its legs and their hairs, and a scorpion's on its plates.

## 2026-12-15: Cetacean and Chelonian, whales on the tube and turtles in a rigid shell (step 5b)

The species list asks for whales and dolphins, and for turtles, which Serpent and Reptile left to a plan of their own. Each body is modeled as what holds its shape.

**Cetacean on the tube, bent up and down** (`scene/src/cetacean.ts`). A whale's body is a smooth spindle that bends along its length, which is what the tube draws. The tube stays as it is for Serpent and Reptile: the whale's spine bends in its own vertical plane, never sideways, because a whale's flukes are horizontal and beat up and down by flexing the tail stock dorsally and ventrally, where a fish's tail beats from side to side. Measured on the default build: at a quarter beat the fluke tip rises 0.24 above its rest, at three quarters it falls 0.31 below it, and seen from above its sideways position stays at −0.520 throughout. The describe says so, and a unit test holds it.

- Heads: beak (a dolphin's beak under its melon), blunt, broad (a rorqual's, flat and U-shaped from above) and block (a third of the length, standing above the back behind it, over a narrow underslung jaw). The mouth is teeth (one blowhole) or baleen (two, in a V).
- Fins are flat blades on the tube (`Blade`, `bladeOutline`, shared in tube.ts): the dorsal fin (falcate, tall, small, a hump with ridges, or none), the flippers (pointed, paddle, or long with a knobbed leading edge) and the flukes (swept, broad, or scalloped).
- Also: throat grooves, tubercles, wrinkled skin, an eye patch, a saddle behind the dorsal fin, a pale flank lobe, and mottling. The belly, flanks and cape are bands laid on the tube as whole patches along a run of stations (`patchOn`), so a band never shows a seam where segments meet.
- The spout is a plume of mist widening as it rises: puff, bushy, column, or forward (a sperm whale's, angled forward and to the left).
- `swim` counts fluke beats and `blow` counts breaths, each a spout that rises and fades. Both rest on whole counts.
- Moods: calm, diving (head down, back arched), feeding (mouth open, a pleated throat filled) and resting (still, the tail hanging), from five numbers (pitch, arch, gape, throat, droop).

**Chelonian, a rigid shell** (`scene/src/chelonian.ts`). A turtle's body is a box of bone, and only the head, legs and tail move. Neither the tube nor rigid plates fit: the tube bends, and plates turn at joints. So the carapace is one fixed surface, a dome whose height is H·(1 − ρ^p)^e over an oval plan, with ρ the distance from the middle and p and e shaping it. It sits over a flat plastron, and a bridge joins the two on the near side.

- Shells: domed (H 0.86), flat (H 0.3, slightly narrower behind), or a sea turtle's teardrop (H 0.26, wider in front).
- The legs are two bones each (`twoBone3`), with feet of four kinds: columns (a tortoise's), claws, webbed, or flippers (flat blades, as the whale's are). The neck is a curve out of the front opening, with the head on it.
- The neck either draws straight back in (hidden-necked), folds sideways under the rim (side-necked), or never draws in (a sea turtle's).
- A box turtle's `hinge` swings the plastron's front lobe up to close the shell when it withdraws.
- Scutes are the shell's own pattern, laid on the dome: five vertebrals, four costals a side and 24 marginals, with the seams drawn as lines over the horn. The patterns are rings (growth rings), rays, lines (a slider's bars) and spots. Head marks are stripes, spots or a sea turtle's plates.
- `stride` counts the walk, on diagonal pairs (near fore with far hind) and at rest on whole counts. `stroke` counts swimming strokes, with a sea turtle's fore flippers beating together. These are two counts, not a gait enum, because a body has one or the other: refused in words are `stride` with flippers, `stroke` with a tortoise's columns, swimming for a tortoise, and withdrawing for a neck that cannot.
- Moods: calm, alert (standing tall, head up), withdrawn (head and legs in, the shell set down), basking (lying on the plastron, legs stretched behind, head raised) and swimming. They come from six numbers: neckOut, lift, legs, stand, splay and swim.

Both plans share the earlier plans' conventions:

- two views, `side` and `above`;
- facing either way;
- a layout box that is the union over every mood and gait sample, so a mood never moves it;
- anchors on what the camera sees as drawn.

**A part wholly hidden behind what is drawn over it is left out.** Such a part would be drawn but never seen, named and found nowhere, and Callouts refuses a label on a hidden part. This applies to:

- the whale's far flipper and fluke when the body covers them;
- its jaw when the head covers it from above;
- the turtle's far legs when the shell, its near legs or its tail cover them;
- its tail, its neck when the head covers it, and its head when withdrawn.

Each test is against the occluder's outline as drawn. A far leg's reach counts each joint as wide as it is drawn and each toe's tip.

**What looking changed.** Every frame was drawn through the components with resvg, in dark and light, with Callouts on every listed part, in each gait and mood.

- _Bands across the belly broke apart in a dive and from above._ `patchOn` turned each point of a patch by whole turns separately, so a patch across the seam at ±180° split in two. It now turns the whole patch at once.
- _Seams and stripes showed where segments met._ The body is now drawn in one tone over an underlay of its whole outline, with bands drawn as whole patches.
- _The head met the body at a hard edge, with a white spike at the jaw._ The head now carries its own belly bands, and a belly-colored throat fills the space between the mouth's corner and the body.
- _The sperm whale's block did not stand out, and its wrinkles read as scales._ The block now stands above the back (its top 1.1 of the radius), and the wrinkles are longer, flatter strokes in seven soft rows.
- _Diving, seen from above, the sperm whale's blowhole floated ahead of its head._ A tube's outline runs along its sides, and the face of a blunt front tipped toward the camera bulges past it. Each ring whose visible face reaches past the outline is now drawn in under the head (`frontFaces`). On a pointed head no ring does.
- _The blue whale read as a whale shark._ Its spots are finer, longer and lighter, and its body slimmer.
- _The orca's saddle sat under its fin._ It is now behind the fin, as the species' descriptions place it.
- _A spout read as a mushroom._ It is now a plume of nine puffs widening as it rises. It has no outline, as no part does in the flat style, and its mist is gray enough to show on white.
- _The tortoise's dome was flat, and its marginals covered most of its side._ H went from a low dome to 0.86. Scutes are now laid out by the share of the way over the dome (arc length), not by plan position, so a high dome's marginals stay a band at the bottom.
- _The slider's lines read as wedges, and its ear patch was too small to find._ The lines are now bars, two down each costal and one across each vertebral. The head is 1.15 and the patch larger.
- _The sea turtle's flippers hung straight down._ At rest they lie back and out. Its rays are thinner and uneven, and its head plates fewer.
- _The box turtle's spots were too regular, and its hinge was missing from its parts._ The spots are now uneven, stretched blotches. A species' parts are read from the default pose and from the poses its plan shows (`PLAN_SHOWS`), now alert and withdrawn for Chelonian, so the hinge counts.
- _Scutes were outlined, against the flat style's rule._ The seams were each scute's stroke. They are now lines of their own over the horn, as the grooves between scutes are, and the flat-figure test holds for both plans.

**Rejected.**

- A breach: there is no sea surface to break, and a near-vertical pose would swell the layout box for every mood.
- A gait enum for Chelonian: two counts, `stride` and `stroke`, say it, and each is refused where the body cannot do it.
- The box turtle's hooked upper jaw: not modeled at story size.
- The far legs among a turtle's species parts: hidden from the side, so never named.

**The species.** Each cites its Animal Diversity Web account and its Wikipedia article, both fetched 2026-12-15, quoting only facts on those pages.

| species                             | plan      | build                                                                                                                    |
| ----------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------ |
| bottlenose dolphin (NCBITaxon:9739) | Cetacean  | beak, teeth, falcate dorsal fin, a darker cape over gray flanks, pale belly                                              |
| orca (9733)                         | Cetacean  | blunt head, tall dorsal fin, paddle flippers, white eye patch, gray saddle behind the fin, white flank lobe              |
| humpback whale (9773)               | Cetacean  | broad head, baleen, small humped dorsal fin, long white flippers with knobs, scalloped flukes, throat grooves, tubercles |
| sperm whale (9755)                  | Cetacean  | block head, lower teeth, a hump and ridges for a dorsal fin, a forward spout, wrinkled skin                              |
| blue whale (9771)                   | Cetacean  | broad head, baleen, small dorsal fin near the tail, mottled with pale spots, slender, a tall column spout                |
| Galápagos tortoise (66189)          | Chelonian | domed, column legs, plain dark scutes, long neck                                                                         |
| green sea turtle (8469)             | Chelonian | teardrop shell, flippers, a neck that never draws in, rayed scutes, head plates, yellow plastron                         |
| red-eared slider (31138)            | Chelonian | flat, webbed feet, yellow lines on the scutes, striped head and legs, red ear patch                                      |
| eastern box turtle (391345)         | Chelonian | high dome, clawed feet, hinged plastron, orange spots on shell and head, red iris                                        |

The sperm whale's ADW account is under Physeter catodon, the name ADW gives it. The test of each whale is at story size: the humpback's flippers reach down more than 1.6 times as far as the blue whale's, and the sperm whale's block is 0.31 of its length.

**Search.** taxa.ts is regenerated by its generator: 42 taxa, 346 group names. NCBI names every group asked for: whales and cetaceans (Cetacea), marine dolphins (Delphinidae), tooth whales, baleen whales, turtles (Testudines), tortoises (Testudinidae), sea turtles (Cheloniidae) and hidden-necked turtles. So no plain name is added. In catalog.test.ts:

- "whale", "whales" and "cetacean" find the five whales;
- "dolphin" finds the bottlenose and the orca, which is a dolphin;
- "baleen whales" ranks the humpback and the blue whale first;
- "orca", "killer whale", "sperm whale", "sea turtle", "box turtle" and "slider" each find their species;
- "turtle" finds all four turtles, and "tortoise" the tortoise;
- "reptile" now finds the turtles too.

**The budgets.**

- The animals page had 44 characters to spare, too few for two plans. So it is split: Insect and Arachnid move to a new page, figures/insects ("SIX LEGS AND EIGHT"), and the animals page keeps the vertebrates with one sentence per new plan, naming no species. The animals page is 24,750 of 25,000 characters, and the insects page about 5,900.
- The manual gains two component lines and one page line. Room came from the figures guide's summary, whose opening list ("bodies, people, animals, plants and everyday things") repeated what follows it, and from both describes, tightened clause by clause with no fact dropped. The manual is at most 44,991 of 45,000 characters.

**Nothing else drew differently.** tube.ts gains only new exports. Every species on main (33), each drawn plain, facing left, mid-stride and from above, and every standard component drawn plain, were drawn by origin/main's scene package and by this branch and hashed with `drawingDigest`: 225 drawings, all identical. The goldens in rig.test.ts and rigs.test.ts hold.

**Cetacean: a swim within a phone's frame (2026-12-16, #240).** Every whale case was over a phone's 4 ms, 4.1 to 5.8, as each fluke beat bends the whole body and the body was drawn at every sampled point. The tube's segments are drawn as Serpent's are (the tolerance of a thousandth of the length, a shadow clipped to each run; Serpent and Reptile, above; the segment cache, `keep`, was removed on 2026-12-17), and so is every polygon of the whale: its head, jaw, fins, flukes, bands and spots. The front faces of a blunt head are drawn exact: simplified, the sperm whale's open mouth lost slivers 4 pixels long, and they are few. `swim` reads 1.5–2.7 ms, `blow` 2.0 at most, `gape` 1.9, `pitch` 3.2, `arch` 2.7, `throat` 2.8, `droop` 2.6: every case under. 25 drawings of the 904 changed (blue whale, bottlenose dolphin, humpback, orca and sperm whale, each plain, facing left, from above, feeding and blowing) and the component plain, all within 1.0 pixel of before at rest and through `swim` (as Serpent's are measured), with no difference to the eye on the sheets in either theme. Over the Callouts corpus, the orca's label for its saddle now ends where the dorsal fin is drawn over the saddle, one warning more; the leader-end work of #242 is the remedy for that class. A test held every swim under 12,500 numbers until the frame budget was withdrawn (2026-12-17).

**Chelonian: a walk or a stroke builds the legs (2026-12-16, #240).** The survey (Insect and Arachnid, above) found a walk or a stroke drew the whole turtle again, 2.9 to 5.6 ms, over a phone's 4 in 62 of 81 cases. The shell, the head and the tail are now drawn once, kept apart from `stride` and `stroke`, and the legs are three slots in the places they were drawn in: the far legs, those the shell hides being left out as before, and the near legs under the shell and over it. One solve at the counts serves all three (`lastOf`). `stride` reads 0.50–1.10 ms and `stroke` 0.07–1.10. The pose drives (`neckOut`, `lift`, `splay`, `legs`, `stand`, `swim`) move the shell or what it covers and draw the turtle anew: 2.9–5.6 ms, over in 8 of 11 cases each, left as they are, as a drive is seldom animated. Every drawing is unchanged (Insect and Arachnid's 1,056 frames and the library's 904).

**Chelonian: the drives keep the carapace (2026-12-16, #240; revised 2026-12-17).** 12,600 to 15,800 of the numbers each frame of a pose drive built were the carapace's scutes and marks. `neckOut` and `lift` move only the neck and head, `legs` the legs, the tail and the hinge, and `swim` the legs. So the carapace is a part kept apart from them and the counts, and the rest (the head, legs, tail, bridge, hinge and the shell's dark inside) is drawn at the drives: exactly the direct drawing, every frame hashing as it does. `stand` and `splay` raise or lower the shell whole, and for a while the kept carapace was moved up in the picture by the difference in the shell's height. That was a carry, a kept pose moved, and is taken back: the carapace is drawn again at the height they give.

## 2026-12-15: the species fleet (step 5c)

Nineteen species, chosen by what lessons most often ask for: the model organisms, the large mammals of every picture book, common birds, and a few others. Each is drawn through its plan's component with nothing of its own. Where a plan could not draw a species honestly, the plan grew in its shared mechanism, tested, and every other species stayed byte for byte as it was.

**What grew, and why.**

- _Quadruped._ An elephant needs a `trunk` in place of the snout (the snout's length sets how far it hangs), `tusks` beside it, `"ears": "fan"` and `"feet": "columns"` (round pads with three nails). A giraffe needs `"horns": "ossicones"` (skin-covered columns with dark tufts) and a neck that grows longer past 2, not broader. A cheetah needs `tears`, a dark line from the eye to the mouth. Three coats are patterned all over, the neck and legs too, where spots and stripes cover only the body: `dots` (a cheetah's), `patches` (a giraffe's, staggered cells parted by pale lines) and `bands` (a zebra's, the face and muzzle too). A trunk asks for a round head and tusks for a trunk, refused in words otherwise.
- _Avian._ `plumage` gains `wing` (a hummingbird's are near black over a green back), `cheek` (pale under a dark hood, parted by a malar stripe from the eye: a falcon's), `throat` (a hummingbird's gorget) and `collar` (a drake mallard's white ring). Each draws only when given.
- _Fish._ `finlets`, counted, run above and below before the tail, as a tuna's do.
- _Insect._ `"wings": "halteres"` is a fly's one pair, with the knobbed halteres behind beating against them; `"mouth": "piercing"` is a mosquito's straight proboscis, always out; `"mouth": "sponging"` is a fly's, a stout stem with a pad put down to feed. `rings` colors pale bands on the legs, as Arachnid's does.
- _Arachnid._ `"markings": "hourglass"`: red spots down the back, and the hourglass beneath, where it is, so neither view shows it.
- _Reptile._ `"head": "alligator"`: a broader, rounder snout than the crocodile's, and shut it shows only the upper row of teeth, the lower ones fitting inside the upper jaw.
- _Cetacean, a defect from review._ The bushy spout read as a soft gray blob. A humpback's blow is a spray, so `bushy` is now a narrow jet that breaks at its top into arcs falling away either side, drops thrown off at their ends. Only the bushy spout changed: the humpback and the orca, blowing.
- _Chelonian, a defect from review._ Mid-stroke (0.75) the sea turtle's raised near flipper lay edge-on across the front of the shell, a pale sliver. A sea turtle flies, its flippers raised higher than lowered, so the upstroke now rises 72° where the downstroke falls 38°, and the raised near flipper shows its whole blade. Only the green sea turtle's upstroke changed.

**What read wrong, and the fix.** Every frame was drawn through the components with resvg, in dark and light, with Callouts on every listed part, in each gait and mood, and looked at.

- _The zebra's leg stripes ran together._ Round caps closed the dashes. Bands use butt caps; a cheetah's dots keep round ones.
- _The elephant's ears filled the head, and its trunk was short._ Fan ears are scaled in the species, and the trunk's drop was raised.
- _The giraffe's neck was a wedge, its patches small, and its base bare._ Neck width stops growing past a neck of 2, the patches are larger (cells 0.3), and the neck's patches start at its base, where the seam's cover had hidden the body's.
- _The zebra's muzzle was plain._ The head's bands are drawn after the snout, so they cross it.
- _The tuna's finlets read as a comb._ They are larger, with less rake.
- _The fruit fly read as a wasp._ It is shorter and stouter, its abdomen smaller and its wings longer.
- _The mosquito's proboscis vanished at story size._ Its width is a share of the body's length.
- _A house fly had no mouth to label._ It lapped as a bee does, its tongue shown only to feed and thin; the sponging mouth is a fly's own.
- _The hummingbird's wings were green._ The sources give near-black wings and tail; `plumage.wing` draws them.
- _The tiger's tail was a hairline, and the cheetah's had no white tip._ Both take a slim brush tail, which ends in its tip color.

**Left out, and why.**

- _American flamingo._ Avian's neck is a short stub that stretches for a gulp. A flamingo is its long S-neck and its bent bill; drawn on Avian it would be a pink duck. It needs a wading bird's growth: a long neck as a curve of its own, a bill bent at its middle, and legs past the body's height.
- _Chameleon._ Reptile draws a lizard's sprawling walk. A chameleon is four things Reptile lacks: grasping feet in two bundles of toes, a prehensile tail coiled below, a casque on the head and turret eyes that turn apart. Four growths for one species, left for a later step.

**Subjects no plan draws.**

- Frogs and toads, and other hopping amphibians: a new plan (Anuran), long folded hind legs that extend in a hop, no tail, a wide head.
- Primates: Person is a human; apes and monkeys need a plan of their own (or Person grown to walk on its knuckles, with a long tail for monkeys).
- Penguins: an Avian growth for an upright body, flippers for wings and a waddle.
- Octopus and squid: a Cephalopod plan, a mantle with eight or ten arms as tubes that curl.
- Jellyfish: a Medusa plan, a bell that pulses and trailing tentacles.
- Worms: an Annelid plan on the tube, segmented and crawling by waves of contraction.
- Crabs and other crustaceans: a Crustacean plan on Arthropod's rigid plates, ten legs, a carapace and claws.

**The species.** Each cites its Animal Diversity Web account and its Wikipedia article, fetched 2026-12-15, quoting only facts on those pages. The zebra cites ADW's Equus burchellii account, because its Equus quagga account describes the extinct quagga. ADW has no account of Aedes aegypti beyond its classification, which is all it is cited for.

| species                            | plan      | build                                                                                      |
| ---------------------------------- | --------- | ------------------------------------------------------------------------------------------ |
| zebrafish (NCBITaxon:7955)         | Fish      | slim, five dark blue stripes along a pale flank                                            |
| Atlantic bluefin tuna (8237)       | Fish      | fusiform, lunate tail, two dorsal fins, eight yellow finlets, dark blue back, silver belly |
| fruit fly (7227)                   | Insect    | tan, red compound eyes, banded abdomen, one pair of clear wings, halteres                  |
| yellow fever mosquito (7159)       | Insect    | slender, dark with white bands on legs and abdomen, piercing proboscis, halteres           |
| house fly (7370)                   | Insect    | gray, red eyes, sponging mouth, halteres                                                   |
| African bush elephant (9785)       | Quadruped | trunk, tusks, fan ears, column feet, gray                                                  |
| giraffe (9894)                     | Quadruped | long neck and legs, ossicones, patches all over                                            |
| lion (9689)                        | Quadruped | tawny, ruff mane, tufted tail                                                              |
| tiger (9694)                       | Quadruped | orange, black stripes, white belly and muzzle                                              |
| gray wolf (9612)                   | Quadruped | gray, pointy ears, bushy black-tipped tail                                                 |
| polar bear (29073)                 | Quadruped | cream, round ears, stub tail, heavy                                                        |
| plains zebra (89248)               | Quadruped | bands all over, the face too, upright mane, hooves                                         |
| cheetah (32536)                    | Quadruped | slim, small head, dots all over, tear marks, white-tipped tail                             |
| peregrine falcon (8954)            | Avian     | slate back, dark hood, pale cheek parted by a malar stripe, barred breast, hooked beak     |
| ruby-throated hummingbird (190676) | Avian     | green, near-black wings and tail, ruby throat, long straight bill                          |
| mallard (8839)                     | Avian     | gray, green head, white collar, chestnut breast, flat yellow bill                          |
| American robin (9188)              | Avian     | gray-brown back, dark head, orange-red breast                                              |
| American alligator (8496)          | Reptile   | alligator head, dark, scutes, upper teeth shown                                            |
| southern black widow (6924)        | Arachnid  | black, round abdomen, red spots on the back, the hourglass beneath                         |

**Search.** taxa.ts is regenerated by its generator: 61 taxa, 448 group names. NCBI names most groups asked for (elephants, falcons, hummingbirds, ducks, thrushes, flies, alligators). PLAIN gains the names NCBI lacks: "big cats" (Pantherinae), "bears" (Ursidae), "tunas" (Thunnini), "mosquitoes" (NCBI writes "mosquitos") and "songbirds" and "perching birds" (NCBI's "song birds"). Search itself gained one rule: a short word's "ies" is its "y", so "flies" is "fly" and no longer the start of "flipper", which had answered "flies" with the whales. In catalog.test.ts, each species is found by its own name; "big cats" finds the lion and the tiger first, "felid" the cats, "bears", "tunas", "mosquitoes", "flies", "diptera", "songbirds", "ducks", "falcons", "equid" and "canid" their species; "carnivores", "raptor", "crocodilian", "insect", "spider" and "fish" now find the new ones too. "Reptile" has thirteen answers, one more than a search lists, so the test holds that the twelve listed are reptiles.

**The budgets.** The animals page grew with the plans' new options and is back within its budget at 24,992 of 25,000 characters: the describes were tightened clause by clause (an enum's own list no longer repeats "none"), and two sentences of the guide's prose that repeated the Quadruped describe (socks, tailTip, the bush tail, long ears, wag, lick and sniff) were cut, their facts kept in the describe on the same page. The manual is 44,977 of 45,000.

**Nothing else drew differently but on purpose.** Every species on main (42), each drawn plain, facing left, mid-gait, in each plan's moods and from above, and every standard component drawn plain: 301 drawings, drawn by origin/main's scene package and by this branch and hashed with `drawingDigest`. All are identical but three, each changed on purpose: the humpback and the orca blowing (the spray), and the green sea turtle at stroke 0.75 (the upstroke). The goldens in rig.test.ts and rigs.test.ts hold.

## 2026-12-15: the fleet's mammals and birds, measured

Review found the zebra reading as a striped dog and the giraffe sitting low on short legs, its mouth a long dark cut across its head. The patterns carried them while the bodies were wrong, because the mammals had been proportioned by eye. So every Quadruped species in the fleet is now measured against reference proportions, and the specs are fixed to them.

**How each is measured.** Each species is drawn standing, facing right, through Quadruped, and measured from its marks (`scratchpad measure.ts`):

- SH is the shoulder height, from the ground to the top of the body;
- HB is the head-and-body length, from the rump anchor to the nose anchor, without the tail, as zoology measures it;
- D is the body's depth, and leg is the clear leg below it, from the belly to the ground;
- head is the head's length along the body, its ears and a lion's mane included, so it reads high.

**The references.** SH/HB comes from the shoulder heights and head-and-body lengths that Wikipedia and ADW give, at the middle of each range:

- plains zebra: 127–140 cm tall, 217–246 cm long, so 0.57;
- lion: 1.2 m at the shoulder (ADW), males 184–208 cm long, so 0.61;
- tiger: 0.8–1.1 m and 1.4–2.8 m, so about 0.5, though the ranges allow 0.39 to 0.79;
- gray wolf: 80–85 cm and 105–160 cm, so 0.63;
- polar bear: 130–160 cm and 200–250 cm, so 0.64;
- cheetah: 67–94 cm and 1.1–1.5 m, so 0.62.

Head length comes from the skull lengths Wikipedia gives, as a share of the head-and-body length: lion 0.32–0.40 m (about 0.18), tiger 0.335 m (about 0.15), wolf 0.23–0.28 m (about 0.19).

For the giraffe, ADW gives 3.3 m at the shoulder, 5.7 m to the horns and a 2.4 m neck, so the whole animal stands 1.73 times its shoulder height, and its front legs are longer than its hind. Neither source gives the African bush elephant's length, so SH/HB is not checked for it.

Leg/D is the one number no cited source states. Its targets are estimates, marked so:

- about 1.0 for the cats and the wolf, whose belly is near half the shoulder height;
- about 1.2 for the zebra and the cheetah;
- about 0.8 for the polar bear;
- about 0.9 for the elephant.

| species               | SH/HB before → after (ref)                   | leg/D before → after (est.)    | head/HB before → after (ref)          |
| --------------------- | -------------------------------------------- | ------------------------------ | ------------------------------------- |
| plains zebra          | 0.57 → 0.57 (0.57)                           | 0.98 → 1.23 (~1.2)             | 0.20 → 0.18                           |
| giraffe               | — (whole height 1.81 → 1.64 of SH, ref 1.73) | 1.46 → 1.01, hind 0.82 of fore | 0.17 → 0.17                           |
| African bush elephant | not checked                                  | 0.52 → 0.84 (~0.9)             | 0.37 → 0.37                           |
| lion                  | 0.56 → 0.63 (0.61)                           | 0.69 → 0.86 (~1.0)             | 0.26 → 0.23 (0.18, the mane included) |
| tiger                 | 0.54 → 0.57 (~0.5)                           | 0.60 → 0.78 (~0.9)             | 0.30 → 0.23 (0.15)                    |
| gray wolf             | 0.56 → 0.65 (0.63)                           | 0.71 → 0.98 (~1.0)             | 0.22 → 0.22 (0.19)                    |
| polar bear            | 0.53 → 0.66 (0.64)                           | 0.28 → 0.69 (~0.8)             | 0.23 → 0.21                           |
| cheetah               | 0.67 → 0.68 (0.62)                           | 0.98 → 1.18 (~1.2)             | 0.21 → 0.20                           |

The giraffe's leg/D fell because its body now slopes and the body's box deepens with the slope. Its legs are longer: the shoulder height went from 2.24 to 2.76 in the drawing's units, against a neck that kept its length, so the legs are now about as long as the neck.

**What the zebra read as, and the fix.**

- The zebra was a dog's build, striped: a short body, a heavy hunched neck, short legs, a short pointed head, and a black mane lost against black stripes.
- Its build now starts from the horse's: longer legs (height 1.7), a longer body (1.55), a longer, blunter head (snout and jaw 2.1, muzzle 1.15) and a slimmer neck (neckWidth 1.5).
- Quadruped grew `"mane": "upright"`: short and stiff, standing straight up from the neck in tufts, banded with the coat where the coat is banded. A zebra's mane is "short, sticking straight up, and striped" (ADW).
- Its ears stay pointy. Round ears drew a mouse's, pink inside.

**What the giraffe read as, and the fix.**

- The legs were short against a long neck. Height went from 2.0 to 2.6, and the neck stays at Quadruped's limit of 3.
- Quadruped grew `proportions.hind`: the hind legs' height as a share of the fore's. Hind legs shorter than the fore slope the back down to the rump. The giraffe's is 0.82.
- The mouth was drawn from a fixed share of the snout. On a long snout it ran from below the eye to the nose, a long diagonal like a cut. It is now no longer than a dog's, at the muzzle's end, for every long-headed build, because a horse's or a giraffe's lips meet far forward of the eye. This changed the horse, the cow and the red fox on purpose, and the horse's golden in rig.test.ts was hashed again.

**Birds.** The references are a body length of 7–9 cm and a bill up to 2 cm for the hummingbird (Wikipedia), 23–28 cm and a culmen of 1.8–2.2 cm for the robin, and 34–58 cm and a tail of 13–19 cm for the peregrine.

- hummingbird: bill 0.25 of its length, against 0.25;
- robin: bill 0.11, against 0.08, now 0.08 (beak 0.7);
- peregrine: tail 0.33, against 0.35.

Neither source gives a head length for either bird, so the head shares, 0.20 for the falcon and 0.24 for the robin without the bill, are not checked.

**Looked at again.** All eight mammals and the robin were drawn again through their components, in dark and light, with Callouts on every part, in each gait and mood. The zebra reads as an equid, its mane standing and banded. The giraffe stands on long legs, its back sloping to the rump, with a short mouth at the end of a long, tapered head. The elephant, bear, cats and wolf stand taller and read as themselves.

**Goldens.** drawingDigest over the 301 drawings on main shows 18 changed, each on purpose: the horse, the cow and the red fox, 5 each, for the mouth on a long snout; and the three from before (the humpback and the orca blowing, the green sea turtle mid-stroke). `hind` at 1 and every other mane draw exactly as before.

## 2026-12-15: Anuran, frogs and toads from spawn to adult (step 5b)

The species list asks for frogs and toads, and for their life cycle, which no plan drew: a body that changes shape as it grows. Anuran (`scene/src/anuran.ts`) draws an adult frog or toad, and its whole life before it, as one body whose `stage` runs from spawn to adult.

**The body is two rigid parts hinged at the hips.** A frog's spine is short and stiff: "no more than 10 free vertebrae and fused tailbones (urostyle)", and "the ilium has elongated and formed a mobile joint with the sacrum" (Wikipedia, "Frog"). The trunk does not bend along its length, as a fish's or a snake's does; it folds at one joint. So the forebody (head, trunk) and the pelvis (hips) are two rigid frames of ellipsoids pitched about the sacrum, and a sitting frog's hump is the angle between them. The measurement that decided it: sitting calm, the pelvis is pitched 26° more than the forebody (42° against 16°). A tube bending through that angle along the trunk would stretch its back by r·θ = 0.145 × 0.45 rad ≈ 0.066 snout–vent lengths, 11% of the trunk's length, and crease its belly; at a hinge the back stretches 0%. The tadpole's tail is the one part that bends, side to side, as a tube: tadpoles have "large tail fins which provide thrust when the tail is moved from side to side" (Wikipedia, "Tadpole").

**The legs are measured.** Leavey et al. 2023 ("Locomotor, ecological and phylogenetic drivers of skeletal proportions in frogs", Journal of Anatomy 243: 404–420, table 2) give each locomotor group's hindlimb over snout–vent length (HL/SVL), tibiofibula over femur, foot and calcaneum over HL, and mean forelimb and SVL. The hind leg is four segments (femur, tibiofibula, calcaneum and the foot, the foot's metatarsus with its longest toe), from the terrestrial jumpers' means: calcaneum 0.177 and foot 0.282 of HL, the tibia 1.101 times the femur; HL is 1.507 SVL and the forelimb 0.718 (3.549 cm over 4.944 cm). The Z-fold at rest is those segments folded, the femur forward from the hip, the shin back beside it, the calcaneum and foot forward along the ground; a jump unfolds them to a straight line behind. Each species' group is a judgment from its habits, and `proportions` scales the group's ratios against the jumpers':

| species                | group              | HL/SVL ref → drawn | FL/SVL ref → drawn | foot/HL ref → drawn | tympanum/eye                                     |
| ---------------------- | ------------------ | ------------------ | ------------------ | ------------------- | ------------------------------------------------ |
| American bullfrog      | terrestrial jumper | 1.507 → 1.507      | 0.718 → 0.718      | 0.282 → 0.282       | 1.35 (a male's, "much larger than the eye", ADW) |
| common toad            | walker-hopper      | 1.290 → 1.296      | 0.739 → 0.740      | 0.285 → 0.282       | 0.6                                              |
| red-eyed tree frog     | arboreal jumper    | 1.526 → 1.522      | 0.734 → 0.732      | 0.237 → 0.237       | 0.6                                              |
| African clawed frog    | aquatic            | 1.249 → 1.251      | 0.670 → 0.668      | 0.313 → 0.313       | 0 (none to see)                                  |
| strawberry poison frog | walker-hopper      | 1.290 → 1.296      | 0.739 → 0.740      | 0.285 → 0.282       | 0.6                                              |

The tibia-to-femur ratio is the jumpers' 1.101 for all; the groups' range (0.989 to 1.101) is under a tenth and reads the same at story size. The paper's own aquatic example is a Xenopus. The common toad's "hind legs are shorter than those of other frogs" and it moves by "walking rather slowly or making short shuffling jumps" (Wikipedia, "Common toad"), a walker-hopper; the poison frog, a small leaf-litter hopper, the same.

_What measuring found._ The limbs were first measured in the drawing's body units, while the adult as drawn is 1.05 units from snout tip to vent, so every leg was 5% short of its ratio. The limbs are now measured in that drawn SVL (`SVL`, from the frog's own shape), and the table's drawn column is what the drawing holds.

**The adult's parts:** the head with eyes on top, nostrils and a wide mouth; the tympanum, sized by its diameter over the eye's, grown in after metamorphosis; a vocal sac (none, under the throat, or a pair at the mouth's corners) that fills with `call`; toes plain or with pads, webbing none, half or full (a bullfrog's fourth toe runs past it); claws on three hind toes; smooth or warty skin, parotoid glands, a dorsolateral fold round the eardrum, a lateral line's stitches; markings (spots, blotches, bars down the flanks, flecks) and a flank color. The pupil is horizontal, vertical or round.

**Gaits and moods.** `hop` counts jumps in place: push, take-off with the legs straightening, the arc (0.42 SVL high), the legs tucking, and landing back in the sit. `swim` counts kicks of both hind legs (drawn up, kicked back, gliding), or a tadpole's tail beats: a wave runs down the tail, swelling from straight and dying back by the count's end. All three rest on whole counts, exactly: a key the count lands on is that key, never a blend toward the next. Moods: calm, alert (sitting up), calling (the sac full), defensive (a toad's display, "inflating its body and standing with its hindquarters raised and its head lowered", Wikipedia, "Common toad"), and swimming. They come from five numbers: rise, tilt, puff, inflate and water. Refused in words: a mood other than calm or swimming before the froglet; defensive for an aquatic frog; `hop` before legs or in the water; `swim` for eggs or a frog on land; `call` without calling.

**The life cycle is `stage`, 0 to 4**, or the names egg, tadpole, hindlegs, froglet and adult. Setting it from one stage to another, or animating it, draws each stage between, by key (`blends: ["facing", "stage"]`). What is interpolated and what is a cut:

- _Spawn_ (0 to 1): a clump, a floating film, strings, single eggs, or a clutch on a leaf, "as clumps, surface films, strings, or individually" (Wikipedia, "Frog"); `eggs` counts them. Each embryo darkens above and pales below, then, from 0.75, is drawn as a curled body with a tail and an eye. That change of drawing is a cut.
- _Hatching_ (1) is a cut: the spawn gives way to one tadpole. Nothing grows across it.
- _The tadpole_: a round body, a finned tail, a small mouth, eyes at the sides, and external gills, which shrink away over 1 to 1.4 ("external gills at first, internal gills later"). From 1.3 to 2.6 the spiracle shows from above.
- _The hind legs_ grow from 1.3, as buds and then as paddles, their toes apart once they are a third grown (a cut in the drawing of the foot), to their full length by 2.8, "back legs growing first and the front legs second" (Wikipedia, "Tadpole").
- _The forelegs_ appear whole at 2.5, a cut: in life they grow under the skin and break through it.
- _Metamorphosis_, 2.5 to 3.2, is interpolated: the body's ellipsoids move from the tadpole's to the frog's, the mouth widens to "the same width as the head", the eyes rise "higher up on the head", the tadpole's colors turn to the adult's, and the pose moves from the water to the sit (2.6 to 3).
- _The tail_ is absorbed, 2.5 to 3.5, fins first: "the final stage is the disappearance of the tail".
- _The froglet becomes the adult_, 3 to 4: the eardrum grows in and the adult's skin and markings come up.

Each stage is drawn at one size, not to scale: a 2 mm egg and a 15 cm bullfrog at the same size would leave one of them unreadable, and the guide says so.

**The species** (`rigs/specs/`), each citing ADW and Wikipedia, with its NCBI taxon:

- _American bullfrog_ (NCBI 8400, Aquarana catesbeiana; ADW files it as Lithobates catesbeianus): olive green with grayish-brown blotches, a fold round a large tympanum, a yellow throat sac, fully webbed hind feet, eggs in a floating film.
- _Common toad_ (8384): brown and warty, parotoid glands set obliquely, copper irises with horizontal pupils, no vocal sac ("no external vocal sac"), unwebbed toes, black tadpoles, eggs in long double strings, and a defensive display.
- _Red-eyed tree frog_ (197464): leaf green with blue flanks barred yellow, orange feet with pads, red eyes with vertical pupils, half-webbed, and a clutch on a leaf.
- _African clawed frog_ (8355): flattened, a small wedge-shaped head with small eyes on top, no tympanum and no vocal sac, three black claws, fully webbed hind feet, a lateral line, aquatic, and single eggs.
- _Strawberry poison frog_ (51950): red with blue legs and dark flecks, pads, unwebbed, round pupils, and a clutch of four on a leaf.

_How honestly Xenopus is drawn._ Its lateral line is drawn, as stitches along its sides, and its claws. Its lack of an eardrum is drawn: none shows. Its tonguelessness is true of the drawing only because no frog's tongue is drawn: Anuran has no tongue to leave out, so the drawing neither shows nor denies it. In the water an aquatic frog's alert and calling read as calm: it floats as it rests, and having no sac, it calls with no change to see. Its males call with the larynx, which is inside.

**Search.** The taxa table was regenerated: "frog" and "frogs" find all five (Anura's NCBI name), "amphibian" the same (Amphibia's), "tree frog" the red-eyed tree frog (Hylidae's "tree frogs" and its own name), and "toad" the common toad, by its own names; Bufonidae's "true toads" stays its group's. Anura's list name, "frogs & toads", is dropped as every list name is; no plain name was added, since the distinction between frogs and toads is informal and every toad here has "toad" in its own names. "Tadpole" finds every frog by its parts, "tadpole's tail" and "tadpole's external gills": every species draws its tadpole.

**The guide.** The animals page had 6 characters to spare and the manual 9, so Anuran has a page of its own, figures/frogs ("FROGS AND TOADS"), as figures/insects was split out. The new page and the manual's line for it cost about 80 characters of the manual and 15 on each figures page (the list of the other parts). They were freed by tightening, with no fact dropped: the figures topic's summary ("a body of bones turning at joints: …", "orbits"), Anuran's first sentence ("A frog or toad, egg to adult."), and on the animals page Chelonian's sentence ("counts its steps", "of scutes, head, legs and tail"). Now the manual is 44,995 at its longest and the animals page 24,997.

**Goldens.** Every standard component and every species on main draws byte-identical, by `drawingDigest` over 506 drawings (each species in its plan's poses, and each component plain); the only change is Anuran, which did not exist. Chelonian's ellipsoid helpers (`ellAt`, `ellFacing`, `ellOutline`, `hull`, `ring`) are exported for Anuran, unchanged.

**What looking changed.** Every species was drawn through the components with resvg, in dark and light, with Callouts on every listed part: calm, above, hopping, alert, calling, defensive, swimming, and the egg, tadpole, hindlegs and froglet stages. A twelve-step metamorphosis sheet runs the bullfrog from spawn to adult.

- _The sit read as a squirrel's: upright, the hips low, the fold a blob._ The forebody is now pitched 16° and the pelvis 42°, and the foot lies forward along the ground, so the Z reads from the side.
- _The belly showed as a white stripe along the flank._ From 26° above, a belly band as wide as the round shows on the near side. It is now only the underside (145° to 215° round), and the flank band sits above it.
- _The vocal sac swelled in front of the snout._ It is now centered under the lower jaw.
- _The tadpole's gills drew on its belly._ They are now tufts at the side, behind the head.
- _The webbing was labeled where it could not be seen._ A foot flat on the ground hides its web under its toes. The web is now drawn only when the foot's face turns to the viewer: from above, and mid-jump.
- _Spawn strings' jelly was a transparent circle under each egg._ The string is now the jelly, one cord the eggs lie in.
- _A hop did not rest on its whole counts._ A hand planted on the ground and a hand reaching were two kinds of key, blended through a placeholder. A key now holds both its reach and how far the hand is planted, blended as numbers, and a count landing on a key draws that key.
- _A tadpole's swim never rested._ A traveling wave is straight at no phase. Its amplitude now swells from straight and dies back within each count.

**Rejected.**

- A tube for the whole body, as Serpent and Cetacean have. It would bend a frog's trunk along its length, which a frog's does not do, and would stretch its back 11% to sit.
- Drawing the stages to scale. The egg would be a dot beside the adult.
- A tongue. No frog in the list needs one, and drawing one only to leave it out of Xenopus would be a fact with no picture to carry it.
- "Toads" as a plain name for Anura. That would rank every frog for "toad".

**What is left.**

- Moods in the water read as calm for an aquatic frog: only swimming moves it.
- The froglet and the adult differ only by the tail stub and the eardrum, since stages are drawn at one size.
- Only the hind leg's segment ratios are measured; the forelimb's split (humerus 0.4, radioulna 0.33, hand about 0.3 of it) is a judgment from skeletons, not a citation.

**Posed from kept shapes** (2026-12-16, #240; the shared helpers in `scene/src/kept-shapes.ts`).

**Removed (2026-12-17).** None of what follows is in the code any more. Its only reason was the frame-cost check's phone budget, and that budget was never measured on a device (notebooks/authoring.md, under the check's budget). So a pose is drawn whole again, exactly, as before 2026-12-16, and `kept-shapes.ts` is gone. The rest of this section is the record of what was built. Every drawing at rest is the same as before the removal; a posed drawing is the exact one these carried shapes stood in for.

- _Animating `stage` through the spawn cost a phone 15 ms a frame_ (2026-12-16, #240): by the frame-cost check's own count (`madeEachFrame`), the guide's example, `stage` carried from 0.2 to 0.8, read 9.3 ms, and the bullfrog's and the red-eyed tree frog's clumps 15.1 ms at stage 0.5, 47,000 numbers a frame: every egg's embryo, ten capsules each, drawn anew in every egg. The animal from hatching to adult read 0.4 to 2.9 ms (the strawberry poison frog from above, stage 2.7 to 3.3, a third of it its flecks), and `rise`, `tilt`, `puff`, `inflate`, `hop`, `swim` and `call` 0.6 to 2.9 ms in every show, all under the 4 ms budget.
  - _The principle._ A stage count rests on whole numbers, and a story stops on the stages it names, so the drawing at each rest and at each cut (hatching at 1, the forelegs breaking out at 2.5) is the truth and stays exactly as it was. Between neighboring rests each part moves by the cheapest motion that stays within a tolerance of the drawing drawn afresh, and a part is kept apart from what moves it only where drawing it anew costs more than a frame allows. Through the spawn (0 to 1), the eggs, their jelly, a string's cord and a clutch's leaf hold still while the embryos grow: they are drawn once at stage 0, in a part kept apart (`keptPart`) that reads neither `stage` nor any pose prop, and taken by identity each frame. The embryo truly bends as it lengthens and curls, so no transform of a kept one follows it; it is drawn anew, once a frame, since every egg of a spawn is one size, and each egg holds it at its own middle. Before stage 0.35 the embryo is a ball, as at 0, and the kept spawn is the frame. From hatching to adult the animal is drawn afresh as before: it costs at most 2.9 ms, and keeping each rest and morphing between them would make every in-between an approximation to save time the budget does not ask for. No cross-fade is used anywhere: hatching is the cut it always was.
  - _Readings_, worst over the five species, before and after: the guide's example 9.3 against 0.41 ms (1,267 numbers); `stage` from the side 15.1 (red-eyed tree frog) against 2.7 ms (strawberry poison frog, its animal at stage 3.2), from above 15.1 against 2.9; `rise`, `tilt`, `puff` and `inflate` over a spawn 1.6 (common toad) against 0.0 ms, since only the figure's root is built; every other prop and show unchanged, at most 2.9 ms (`inflate` from above, the strawberry poison frog). Nothing is over the budget.
  - _What the check does not see._ The kept spawn is drawn once, on the first frame that reaches a spawn, and kept after: 344 to 4,846 numbers (0.1 to 1.6 ms on a phone, the common toad's the most), with that frame's 1,150 to 1,300 of its own, under 2 ms in all. A metamorphosis from 0 to 4 has one such frame.
  - _Silhouettes._ Every species, in each of the plan's shows and from above, with each pose prop at every 0.05 (every 0.25 of a count from 0 to 2, every 0.05 of `stage` from 0 to 4), drawn black in an 800-pixel frame the figure fills, against the drawings before: 4,704 frames, every one identical mark for mark, so within any tolerance; the 2-pixel tolerance the other plans hold to was never approached. `drawingDigest` finds all of the plan's drawings as before. There is no deliberate difference.
  - _Tests_ (scene/test/anuran.test.ts): a spawn of each kind, side and above, at every 0.05 of stage from 0 to 1, renders the very drawing `drawAnuran` draws afresh; through the spawn a frame builds under the 3,125 numbers at which the check names a node, by `madeEachFrame`, with the kept spawn reading neither `stage` nor any pose prop; the animal at stages 1.2 to 3.7 under 12,500; and a pose carried over a spawn builds under 100.

## 2026-12-15: penguins and waders, two forms Avian grew (step 5b)

The species list asks for penguins and for wading birds, which Avian could not draw: an upright body on legs set far back with stiff flippers, and a long S-curved neck over long legs whose visible joint is the ankle.

**Options of Avian, not bodies of their own.** Every bird shares one skeleton, and these forms differ from a songbird only in the lengths and carriage of its parts: a neck that is long, legs that are long or barely show, a wing that is stiff. A body of its own earns its place when the skeleton differs, as a frog's two rigid parts hinged at the hips differ from a lizard's bending trunk; here none does. Avian's own hip rule already sets the legs of an upright bird far back. The hips sit where the body is lowest, and measured along the body from its middle, as a share of its half-length (negative is toward the tail), that point moves back as the body rises:

| posture | hips  |
| ------- | ----- |
| 8       | −0.33 |
| 26      | −0.71 |
| 58      | −1.05 |
| 85      | −1.13 |

So "legs set far back" falls out of the shared mechanism at a penguin's posture (80), and a penguin is a build. One component also keeps the guide, the props and the catalog in one place: "bird" finds every bird, and each is drawn by Avian.

**What grew** (`scene/src/avian.ts`):

- _Legs._ With `legs: "long"` the body stands 2.2 times higher, and each leg is two bones solved to the ground, with the ankle bending backward. The ankle is the visible joint: flamingos' "middle joint on their legs being their ankle, not their knee" (Wikipedia, "Flamingo"). The shin is 0.6 of the hip's height and the shank 0.41, a sum of 1.01, so the leg stands nearly straight (a 16° bend) and its joint still shows. At first the sum was 1.04, a 32° bend, and a standing flamingo read as crouched.
- _Feet._ `feet: "webbed"` draws a web between the front toes.
- _Flippers._ `flippers: true` makes a stiff, narrow wing that does not spread.
- _The neck._ `proportions.neck` above 1 draws a long neck as a chain of 16 segments that fold into an S. The neck carries itself in one of four lays, blended by the pose:
  - standing, more or less folded by the mood;
  - ahead, stretched out in flight, or with `retract` folded back onto the shoulders, as a heron flies with "its neck… in an S shape";
  - reaching to the water: for a straight bill, its fold solved so the head meets a point ahead of the breast; for a bent bill, bowed in one even curve that hooks back, so the head hangs at the water under the bird;
  - sunk onto the shoulders at rest.

  Its length has its own scale, apart from the head's, so a small-headed flamingo keeps its long neck.

- _The bill._ `beak: "bent"` is a flamingo's filter bill, bent down at the middle. Plumage gains `mandible` (the lower mandible) and `billTip`, which colors the bill past 0.55 of its length on a bent bill and 0.62 on others.
- _The face._ `ear` (a patch behind the eye down to the neck), `eyeRing`, `stripe` (a band from the beak over the eye round to the throat), `crown` (from the beak over the eye to the nape), `band` (across the breast), `neck` and `primaries`. The flight feathers are clipped to the wing: a narrow band along its trailing edge and tip when folded, and the whole region when spread. A flamingo's black flight feathers are "only visible in flight" (ADW).
- _Poses:_
  - `swim`, flying underwater: the body level, the head on the body's axis, the stub neck stretched, and `flap` counting strokes;
  - `toboggan`, on the belly, for flippers only;
  - `rest`, on one leg, the other tucked under the belly, the neck sunk;
  - `peck` gains a reach for a long neck: a straight bill strikes forward and down, and a bent bill turns upside down, its tip pointing back at the legs.
- _Gaits._ `stride` counts steps, which rest on whole counts.
  - A wader lifts each foot clear of the ground and sets it down ahead.
  - On short legs the bird rocks side to side over the standing foot. In profile, the rock shows as the wings swinging out and back. The rock grows as less leg shows against the body's length: it is full when the legs that show are three tenths of the length or less (a penguin's, a duck's) and fades to nothing at four fifths.
- _Moods_ (calm, alert, stalking, display) are five numbers: neck, head, wings, mouth and crouch. Any given number wins over the mood's.
  - Alert stretches the neck up.
  - Stalking crouches, with the head low and forward.
  - Display throws the head back with the beak open and the wings half raised.
- _The penguin's tail._ A penguin rests its stiff tail on the ground behind its feet. With flippers, the tail lifts, if it must, to rest on the ground instead of passing through it; swimming and on the belly, it trails straight.
- _The layout box._ A grown build (a long neck, long legs or flippers) has a fixed box. It is the union of every mood; of the perch, peck and rest poses; and of steps at 0, ¼, ½, ¾ and 1½ counts. Every other build keeps its old box, so no drawing on main moved.
- _Refusals_, in words naming the prop:
  - an unknown mood, with the moods listed;
  - `toboggan` without flippers;
  - `fly` with flippers ("flippers are stiff wings that fly underwater and never lift a bird into the air: give "pose": "swim"");
  - `retract` without a long neck;
  - `stride` while flying, swimming, tobogganing or resting on one leg.

**The species** (`rigs/specs/`). Each species cites ADW and Wikipedia and carries its NCBI taxon. The drawn figures come from `measure`, which draws the build calm, in flight or swimming, and pecking, and measures the marks.

- _Height_ is measured standing calm, from the lowest mark.
- _Length_ is measured from bill tip to tail tip, with the neck out ahead (in flight, or swimming for a penguin).
- _Bill_ is the culmen, and _shank_ the tarsus.

The figures, and the references they were set against:

| species           | NCBI  | the references                                                                                                                                                                          | drawn                                                                                  |
| ----------------- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Emperor penguin   | 9233  | bill 8 cm of a 115 cm length, 0.07; standing 81–94 cm (Wikipedia) of 115, 0.76, or 101–132 cm tall (ADW), about 1.0                                                                     | bill/length 0.073; height/length 0.86, between the two                                 |
| Adélie penguin    | 9238  | "just above 60.96 cm tall" (ADW) of a length of 70–73 cm (Wikipedia), 0.85                                                                                                              | height/length 0.84                                                                     |
| African penguin   | 92683 | beak 4.8–6.5 cm of 60–70 cm tall (Wikipedia), 0.087                                                                                                                                     | bill/height 0.093                                                                      |
| American flamingo | 9217  | "necks and legs which in proportion to body size are the longest of any bird" (ADW); wing chord 370–425 mm (San Diego Zoo) of 120–145 cm, 0.30                                          | legs 0.43 of height; folded wing/length 0.32; torso 0.34 of height; height/length 1.14 |
| Great blue heron  | 56072 | culmen 12.3–15.2 cm, tarsus 15.7–21.0 cm, wing chord 43–49.2 cm, length 91–137 cm, height 115–138 cm (Wikipedia): bill 0.12, tarsus 0.16, chord 0.40, height 1.1 of length              | bill/length 0.114, folded wing/length 0.43, height/length 1.08                         |
| White stork       | 8928  | "half of that height being made up by the legs" (ADW); 100–115 cm long and 100–125 cm tall (Wikipedia), about 1.05; a male's wing "longer than 590 mm" (Blasco-Zumeta and Heinze), 0.53 | legs/height 0.40, folded wing/length 0.49, height/length 1.06                          |

Each wader's neck was lengthened until its peck reached the water. That length is a measured constraint, not a look: a flamingo feeds with its head at the bottom, upside down, and a heron strikes at its feet. The reach target was raised to a head and a half above the ground, so the bill, not the skull, meets the water. The stork stands a little tall for its length: its legs must reach 0.45 of its height and its neck must reach the ground, and the two together lift its head.

What each species is drawn with:

- _Emperor penguin:_ the yellow-orange ear patch ("auricular (ear-region) patches of orange and yellow", ADW; "bright yellow", Wikipedia), an orange lower mandible ("pinkish-orange stripes along their lower mandibles", ADW), a longer body and a smaller head than the others.
- _Adélie penguin:_ the white eye ring ("a white ring around their brown eyes", ADW; "conspicuous white eye ring", Wikipedia), a black head, a short bill half hidden in feathers, and pink feet.
- _African penguin:_ the white face stripe ("a horseshoe-shaped white band that goes around the eye from the chin towards the beak", ADW), the black breast band and spots, and black feet.
- _American flamingo:_ pink, with red wings ("wing coverts are red") and black primaries, a bent pale bill with a black tip, and long pink legs on webbed feet.
- _Great blue heron:_ blue-gray, with a near-white face and a black crown stripe, a long yellow dagger bill, gray legs, a rusty-gray neck, and the neck folded back in flight.
- _White stork:_ white with black wings, a red bill and red legs, and black skin round the eye. The wings are black whole, because Wikipedia gives "black flight feathers and wing coverts".

**Search.** The taxa table was regenerated:

- "penguin" finds the three penguins, from Spheniscidae's own name.
- "heron" finds the heron, from Ardeidae's "herons".
- "stork" finds the stork, from Ciconiidae's "storks".
- "flamingo" finds the flamingo. NCBI names Phoenicopteridae only in Latin, so `PLAIN` gives it "flamingos".
- "wading bird", "wading birds" and "waders" put the flamingo, the heron and the stork first. Wader "may be used instead to refer to long-legged wading birds such as storks and herons" (Wikipedia, "Wader"), and they are no one clade, so `PLAIN` gives the name to each of the three families.
- "bird" answers with birds only: twelve, the most an answer holds, of thirteen.

The species' own names stay their own: "flamingo" and "stork" are not added as a species' common names, since each names a group.

**The guide.** The animals page was 156 characters over its 25,000, because Avian's props had grown. Avian now has a page of its own, figures/birds ("BIRDS"), as figures/frogs was split out.

- _The page_ holds Avian's text, moved whole and made to stand alone, with one paragraph for each form and one for the moods. Its wording names no species.
- _The manual_ lists the page, which costs it 15 characters. Avian's key props are now `pose`, `mood` and `flap`, as the other animals show a mood, where they were `pose`, `beak` and `flap`. A build's beak is set by its species, and a mood changes beat to beat. That change frees 30 characters.
- _The sizes now:_ the animals page is 20,903 characters, the birds page 6,812, and the manual 44,986 at its longest.

**Goldens.** `drawingDigest` draws every species on main, in its plan's poses and variants: 2,329 renders, 1,228 of them drawings. Every drawing is byte-identical. The 75 that differ are refusals of an unknown pose, which now list the new poses.

**What looking changed.** Each species was drawn through Avian with resvg, in dark and light, with Callouts on every listed part. The penguins were drawn in each mood, waddling, swimming with the flippers up and down, tobogganing, pecking, resting and facing left. The waders were drawn in each mood, walking, resting on one leg, feeding, in flight and facing left.

- _The penguin's body sank into the ground and its leg crossed the breast._ Its build is now taller and slimmer.
- _Swimming, a penguin's head sat on top of its body, as a duck's does._ Underwater, the head now moves onto the body's axis and the neck stretches out, so it reads streamlined.
- _The waddle did not show._ Its strength came from a ratio that did not separate a penguin from a songbird. It now scales with the leg that shows against the body's length, and rocks up to 22°.
- _The tucked leg at rest lay on the standing one._ It now folds forward and up under the belly.
- _The flight feathers vanished on the dark theme._ Near black matched the ground, so they are now drawn through the same lift as the body.
- _Folded, a flamingo showed a black wing._ Its black is "only visible in flight", so the folded region is now a narrow trailing band.
- _A wader's peck stopped short of the water._ The necks were lengthened by measurement, and the neck's length was given its own scale.
- _The penguins' tails pierced the ground._ With flippers, the tail now rests on the ground behind the feet.
- _A standing flamingo read as crouched._ The ankle bent 32°; it now bends 16°.
- _The stork read as a white egret with red legs._ Its wings are now black, as its citation says.

**Rejected.**

- _A Penguin and a Wader of their own:_ rejected because the skeleton is the same, as above.
- _Common names "flamingo" and "stork" on the species:_ rejected; the taxa table finds them by their groups.
- _Lifting every bird's tail off the ground:_ rejected, because owls and eagles perch, and their tails hang past the branch. The tail rests on the ground only for flippers, the only birds here that prop themselves on it.

**What is left.**

- Labeling an African penguin's eye warns that its leader crosses the face, because the white band runs round the eye. The warning names its fix, `open` on the face, which the sheets use. Callouts cannot yet tell a thin band it may cross from a part.
- A penguin's `rest` looks like calm, since its legs barely show.
- A heron's plumes are its crest; there is no separate plume.
- At story size, the flamingo's black bill tip is a few pixels.

**Wings, torsos and feeding, measured again.** Looking at the sheets again found three faults.

- _Wings in flight were far too small._ An open wing was the folded wing times 1.25, tied to nothing. The drawn reach, from shoulder to tip as a share of the length from bill to tail, was 0.23 for the flamingo, 0.35 for the heron and 0.33 for the stork. A wing reaches about half the span, and the heron's span is 1.6 times its length. Avian now has `span`: wingspan over length, as the references give both. Its open wing reaches half the span less the body's half-breadth, both measured on the bird itself with its neck out ahead as in flight. The wing keeps the folded wing's breadth, and a folded wing is unchanged. Every bird with a cited span carries one:

  | species                   | the references                            | span | reach/length, box: before → after |
  | ------------------------- | ----------------------------------------- | ---- | --------------------------------- |
  | Peregrine falcon          | 34–58 cm long, span 74–120 cm (Wikipedia) | 2.11 | 0.85 → 1.01                       |
  | American robin            | 23–28 cm, span 31–41 cm (Wikipedia)       | 1.41 | 0.59 → 0.65                       |
  | Mallard                   | 50–65 cm, span 81–98 cm (Wikipedia)       | 1.56 | 0.57 → 0.70                       |
  | Ruby-throated hummingbird | 7–9 cm, span 8–11 cm (Wikipedia)          | 1.19 | 0.74 → 0.64                       |
  | Bald eagle                | 79–94 cm, span 178–229 cm (ADW)           | 2.35 | 0.78 → 1.06                       |
  | Barn owl                  | 32–40 cm, span 107–110 cm (ADW)           | 3.0  | 1.13 → 1.82                       |
  | Great blue heron          | 91–137 cm, span 167–201 cm (Wikipedia)    | 1.61 | 0.43 → 0.80                       |
  | American flamingo         | 120–145 cm, span 140–165 cm (ADW)         | 1.15 | 0.28 → 0.58                       |
  | White stork               | 100–115 cm, span 155–215 cm (Wikipedia)   | 1.72 | 0.40 → 0.81                       |

  The reach here is the longer side of the open wing's box at the top of the stroke, over the length; it runs a little past half the span by the wing's own breadth. The owl's length is measured on its front face, which shortens it, so its ratio reads high; its span is solved in profile. The hummingbird's wing shrinks: its span is barely more than its length. The chicken cites no span ("the wings are short", Wikipedia), and the penguins' flippers refuse one, in words naming the prop.

- _The flamingo's body was too small:_ its torso was 0.22 of its height and its folded wing 0.20 of its length. Its wing chord is 370–425 mm (San Diego Zoo Wildlife Alliance's fact sheet, ielc.libguides.com/sdzg/factsheets/americanflamingo/characteristics) against 120–145 cm, 0.30. Torso and wing were scaled together to that chord, which brings the torso to a third of the height (0.34). The heron and stork were measured the same way: the heron's folded wing goes from 0.31 to 0.43 of a cited 0.40, and the stork's from 0.29 to 0.49 against a male's 0.53 (a wing "longer than 590 mm", Blasco-Zumeta and Heinze's ageing guide, blascozumeta.com/specie_files/01340_ENG_Ciconia_ciconia_aranzadi.pdf). The chord sources are cited here rather than added to the catalog's sources, since each species already cites ADW and Wikipedia, and the heron's chord is Wikipedia's own. Each neck was lengthened again until the peck reached the water.

- _The feeding poses did not read._ The heron's peck tipped its body near vertical and ran the neck straight down past the legs. A heron strikes by thrusting the neck forward and down while its body stays nearly level. A straight bill now aims at a point ahead of the breast, about 57° below level, and the body leans only 6° more than standing. The flamingo's neck had been an S laid straight down. A long-neck lay now has an `arc` besides its S fold: the neck bows in one even curve. For a bent bill, the neck leaves the breast and turns past its lowest point until its end comes back up to the water. Its starting angle is chosen to land the head nearest a point just ahead of the breast, so the neck hooks back and the head hangs upside down under the bird. The body lifts 15° rather than tipping, so the legs stay under the body. Tests hold both: the flamingo's head starts behind its breast, and the heron's lies wholly ahead of it.

  _Goldens._ `drawingDigest` against main: 2,230 of 2,329 renders byte-identical. The 75 refusals list the new poses, as before. The 24 drawings that differ, on purpose, are the open wings of the six existing birds that now carry a span: the American robin, bald eagle, barn owl, mallard, peregrine falcon and ruby-throated hummingbird, each in `pose: fly`, `flap` 0.5 and 1.25, and `wings` 0.5. Every folded drawing, and every bird without a span, is unchanged.

## 2026-12-15: Primate, apes, monkeys and a lemur (step 5b)

The species list asks for apes and monkeys: a chimpanzee, a western gorilla, a Bornean orangutan, a lar gibbon, an olive baboon, a black-handed spider monkey and a ring-tailed lemur. Primate (`scene/src/primate.ts`) draws them, from the side or the front, facing either way.

**Its own plan, not Person or Quadruped grown.** A primate's bones are laid out as a person's are: hips, a trunk, a head, two-segment arms and legs. What sets one apart is the lengths of those bones, and how it carries them on all fours, upright, sitting, hanging and climbing. Two measurements decided against growing an existing plan:

- _Person._ Its bones have fixed lengths in a flat drawing, with no proportion props (its drawn intermembral index is about 81.5), and every Person drawing must stay byte-identical. Human proportions in Primate's on-all-fours stance (legs 1.10, index 72, hands 0.84, on the palms) pitch the trunk −10.7°, the shoulders below the hips, with shoulder height 0.66 of head-and-body: a crawl, not a gait. So a human stays Person's, and Primate is not a proportion table bolted onto it.
- _Quadruped._ It is drawn in profile only, and its stances are fixed tables: its sit pitches the trunk atan2(0.56, 0.36) ≈ 57°, whatever the build. It has no upright stance, no hanging and no front view, and a primate's slope on all fours must follow from its arms and legs.

What it shares is the mechanism, not a plan: skeleton.ts's two-bone solve, `gaitPhase` and its misses, posing.ts's `reach`, and anatomy.ts's tones and outlines. It is posed in three dimensions (forward, up, across), and each limb is solved in its own plane, so the same stance draws from the side and from the front.

**The contract.**

- _Body._ Arms as long as legs or longer, set by `proportions.index` (the intermembral index, arm over leg times 100). Grasping hands with a thumb (or none, `thumb: false`), and feet with an opposable first toe. A forward face over a muzzle from flat (0) to a baboon's (1.25), under a brow ridge. A tail that is none, hanging, broken (a baboon's), prehensile or a question mark. Optional parts: a sagittal crest, cheek pads, a mane, a saddle, a face ring, eye patches and banded tails. Hair is short or shaggy.
- _Gaits,_ counted and at rest on whole counts. On all fours, `walk` sets the hand: knuckles, fists or palms, and `stride` steps in a diagonal sequence (hind, fore, hind, fore). Upright it walks two-legged, the arms swinging. Hanging, it brachiates: the far hand swings first, the body a pendulum. Climbing, all four limbs climb the trunk in turn. `beat` counts chest beats in an upright display.
- _Build._ `proportions.girth` thickens the body by mass over head-and-body cubed. `proportions.chest`, where a species' chest girth is measured, rounds the chest to it, the hips taking what is left of the trunk's bulk. `proportions.segments` gives each limb segment's share of the body's mass, which sets its thickness.
- _Poses and moods._ The poses are stand, upright, sit, lie, hang and climb. The moods are calm, alert, display, grooming, feeding and resting, built from five numbers (rise, look, mouth, bristle, eyes). A mood a pose cannot show is refused in words: grooming, for example, only sitting or lying. Also refused: a stride in sit or lie, or in feeding, grooming or resting; a beat without an upright display; on all fours or climbing seen from the front.
- _Views._ Side, facing right or left; and the front, upright, sitting, lying or hanging. On all fours from the front the body is seen end on over four limbs in line: the slope of its back and its arms' length, what tell one primate from another, are hidden, and the drawing was four plain columns under a box. That view is refused in words, as climbing from the front is.

**The proportions are measured.** Arm and leg lengths come from the intermembral index (Wikipedia, "Intermembral index": Lemur catta 70, Papio anubis 97, Ateles 105, Pan troglodytes 106, Gorilla 116, Hylobates lar 130, Pongo pygmaeus 139). Ateles is the genus's figure, given for A. paniscus. The legs' length against the trunk, 1.24 by default, is a least-squares fit for the chimpanzee to ADW's span over height (1.5), Wikipedia's arm (83 cm) over height (150 cm), and ADW's height over head-and-body (1.73). A species with its own references scales it by `proportions.legs`.

Girth is the cube-root rule made square: sqrt((M/HB³) / (35 kg / 0.78³ m)), against the chimpanzee. The chimpanzee's 35 kg is the mean of Wikipedia's 40 kg and 30 kg, and 0.78 m is ADW's head-and-body. Tails are measured against head-and-body.

| species                    | NCBI | IMI | legs  | span/H ref → drawn | H/HB ref → drawn | girth (mass, HB)       | tail/HB ref → drawn | pitch on all fours |
| -------------------------- | ---- | --- | ----- | ------------------ | ---------------- | ---------------------- | ------------------- | ------------------ |
| chimpanzee                 | 9598 | 106 | 1     | 1.50 → 1.46        | 1.73 → 1.59      | 1 (35 kg, 0.78 m)      | none                | 31°                |
| western gorilla            | 9593 | 116 | 0.892 | 1.53 → 1.54        | 1.52 drawn       | 1.18 (168 kg)          | none                | 38°                |
| Bornean orangutan          | 9600 | 139 | 0.635 | 1.46 → 1.57        | 1.41 → 1.32      | 1.137 (87 kg, 0.97 m)  | none                | 41°                |
| lar gibbon                 | 9580 | 130 | 1     | 1.66 drawn         | 1.64 drawn       | 0.802 (6.0 kg, 0.50 m) | none                | 51°                |
| olive baboon               | 9555 | 97  | 1.381 | 1.45 drawn         | 1.88 drawn       | 0.879 (25 kg, 0.76 m)  | 0.737 → 0.74        | 11°                |
| black-handed spider monkey | 9509 | 105 | 1     | 1.45 drawn         | 1.59 drawn       | 0.982                  | 1.578 → 1.58        | 14°                |
| ring-tailed lemur          | 9447 | 70  | 1     | 1.10 drawn         | 1.67 drawn       | 0.623 (2.2 kg)         | 1.40 → 1.40         | −10°               |

Notes on the table:

- The baboon's legs were fitted to its shoulder height over head-and-body: 0.92, referenced and drawn.
- The gorilla's head-and-body is its 1.75 m standing height divided by the drawn height over head-and-body.
- ADW gives the orangutan's 970 mm as "height" in its text and "length" in its table. It is read as head-and-body.
- The lemur's tail is ADW's 56–63 cm over 39–46 cm.
- The gibbon's arms are long through its index alone. A zoo's "arms twice the trunk" was left out as a third source, with the plan's two already covering it.

**Build: where the mass is.** Girth from mass alone drew the gorilla as the chimpanzee's slim capsule in gray: the same shape, thicker all over. Three cited measures now shape the build, each in the shared sizing (`sizesOf`), for every species that has the measure:

- _Limb segments by mass._ Each segment (upper arm, forearm, thigh, shin) is a frustum of tissue at 1050 kg/m³, as long as the segment is drawn, holding its share of the body's mass, the mass from girth. The taper along each limb is kept. The shares, as percents of body mass:

  |                                                     | upper arm | forearm | thigh | shin | source                                                                                       |
  | --------------------------------------------------- | --------- | ------- | ----- | ---- | -------------------------------------------------------------------------------------------- |
  | chimpanzee (default, every species without its own) | 3.81      | 2.78    | 7.11  | 3.10 | Schoonaert, D'Août and Aerts 2007, J. Anat. 210: 518–531, table 2, 16 mature males           |
  | western gorilla                                     | 4.12      | 2.81    | 5.77  | 2.35 | Zihlman, McFarland and Underwood 2011, Anat. Rec. 294: 1842–1855, table 3, adult males G1–G4 |
  | Bornean orangutan                                   | 3.37      | 3.39    | 4.43  | 2.02 | the same table, adult males O1, O3, O4 (O4's mass an estimate)                               |

  So the gorilla's arms are relatively heavier against its legs than the chimpanzee's (upper arm over thigh 0.71 against 0.54). The orangutan's forearm is as heavy as its upper arm: "orangutans' equal arm and forearm mass" (Zihlman 2011). The chimpanzee's upper arm, sized by eye before, was 23% thicker than its share makes it. It is now thinner. Its forearm, thigh and shin were already within 2%.

- _Chest girth over standing height._ For the gorilla, it is 1.02: "the tallest recorded wild gorilla was a 1.95 m silverback, with … a chest breadth of 1.98 m" (Wikipedia, "Gorilla"). A breadth wider than the animal is tall is a girth, and the figure is read as one. Girth alone drew it at 0.87. `proportions.chest` rounds the chest (the half-axes in their ratio, the perimeter by Ramanujan's formula) to the measured girth. The shoulders widen with it. The hips narrow, so the trunk's bulk (a frustum between hip and chest) stays what the mass makes it: the measured chest takes mass from the hips, never adds it. Drawn, the gorilla's chest is now 2.1 times its hips across (the chimpanzee's 1.33). Its back rises from a small rump to high shoulders, and its arm span over height is 1.54 against the reference's 1.53. No chest girth is cited for the other species, so their chests follow girth. As a check, the chimpanzee's drawn chest over crown-to-rump length is 1.15, against 1.07 for one adult male's chest girth (943 mm) over sitting height (878 mm) in the Great Ape Information Network (GAIN, "Reo"). The orangutan's drawn shoulder breadth, 38.2 cm at its 0.97 m head-and-body, matches the 380 mm measured between the acromions of a flanged male (Zihlman 2011).
- _The gorilla and the orangutan are drawn as adult males._ The silver saddle and the cheek pads are adult males' marks, and the masses and the segment shares are males'. Each spec says so where it records how it was checked.

The pitch on all fours is not set but follows: the hands planted under the shoulders on knuckles, fists or palms, and the legs under the hips. So a gorilla's long arms raise its shoulders and a lemur's short ones lower them below the hips, as a lemur stands.

**The species,** each citing ADW and Wikipedia (and Wikipedia's intermembral index):

- _Chimpanzee:_ black, a pale face, large ears, a projecting muzzle and brow, knuckle-walking.
- _Western gorilla:_ the silver saddle, a sagittal crest, a large head, a flat muzzle under a heavy brow, knuckle-walking.
- _Bornean orangutan:_ shaggy red-brown hair, cheek pads, short legs, walking on its fists.
- _Lar gibbon:_ white hands and a white face ring, the arms carried raised.
- _Olive baboon:_ olive-gray, a dog-like muzzle, a mane, the tail broken at its base, on its palms.
- _Black-handed spider monkey:_ black hands, a pale face ring, no thumb, a prehensile tail that wraps the branch it hangs from.
- _Ring-tailed lemur:_ gray with a white belly, a white face with black eye patches, orange eyes, pointed ears, no opposable thumb, and a banded tail of 13 rings.

**Search.** The words "ape", "monkey", "primate", "great ape", "lemur" and "chimp" find them through NCBI's group names and the species' own. The taxa table gains plain names for four groups, each its Wikipedia article's word: Hylobatidae "gibbons", Papio "baboons", Ateles "spider monkeys" and Pongo "orangutans". "Primate" finds the seven species and nothing else. Person is a component, not an asset, so it is not ranked; its drawings are unchanged.

Search's +0.5 for a front view when none is asked no longer counts for a species. A species is first drawn in profile, and the bonus ranked the primates, the only species with a front view, first for "mammal". Now "mammal" scores a chimpanzee and a house mouse alike.

"Spider" finds the spider monkey among the spiders. The word is met whole in its name, and the search rules were kept.

**The guide.** Primate has a page of its own, figures/primates ("APES AND MONKEYS"), naming no species. The manual's line for it was paid for by tightening the primer, with no fact dropped. The manual is now 44,985 at its longest, and the primates page 2,180.

**Goldens.** Every standard component and species on main draws byte-identical by `drawingDigest`, 240 drawings, each species at rest and facing left. The only new ones are Primate's 15.

**What looking changed.** Every species was drawn through the component with resvg, labeled with Callouts, in dark and light: on all fours, walking, from the front, upright walking, display beating, sitting feeding, sitting grooming, front sitting display, lying resting, hanging, swinging, front hanging feeding, climbing, and facing left walking and sitting.

- _The gorilla's saddle was hidden under its lit band._ A dark coat is lit along its top so it shows on dark ground. The saddle now replaces the band: a pale saddle shows the back already.
- _The brow ridge drew as a gray bar over the eyes, like goggles._ It is now a shelf of the face's own color above the eye.
- _The canines were hidden under the muzzle, and showed when feeding._ The jaw, the open mouth, the muzzle and the canines are drawn in that order. The canines are bared only with the mouth wide open, as a threat, never while eating.
- _The grooming elbow flung back behind the body._ The grooming hand has its own bend, toward the body.
- _Sitting, the feet lay one inside the other._ They are now apart along the ground, and upright they are staggered by most of a foot, so each shows from the side.
- _Tails, hair and manes went into the ground._ A baboon's tail ran under the floor sitting, a lemur's lying and climbing, and the orangutan's hair and the baboon's mane lying. Now nothing drawn goes into the ground. A tail meets it and runs along it, its links turning a little across so that seen from the front none folds back over itself. Hair hangs down to the ground and no further. A mane falls toward the shoulders wherever they are. Lying, the head looks down only until its muzzle and crown meet the ground, and the chest rests on the ground as the hips do.
- _A spider monkey hanging let its tail hang._ A prehensile tail now rises behind the body to the branch and wraps it, as far as its length lets it.
- _The layout box missed parts of the drawing._ Hanging and climbing ran past it, and toes, branches and the tree were estimated, not measured. The box is now measured on the drawing's own paths, in every pose, every mood the build allows and samples of each gait, so it never moves. The branch and the tree are drawn to the box, not counted in it. A test checks every species in every pose, mood and gait, from the side and the front, for parts below the ground and parts outside the box.
- _Knuckle-walking hands sank into the ground._ The wrist now stands as high as the curled hand under it.
- _The gibbon's sheet was cropped: its feet off the bottom, its branch off the top._ The layout box was right. The test that holds every part inside the box passed, and the frames were cut by the camera, not the box. The contact sheet placed every species by its box's width. The gibbon's box is narrow for its height (3.4 by 4.6, the branch it hangs from setting the height), so at a width of 8 it stood 10.7 tall in a view about 9 tall. The sheets now place each species by its box's height, and no frame is cropped.
- _Lying read as a plank with its legs in the air._ The knees were bent upward behind. Lying is now prone and loose. The near leg folds under the belly, its knee resting on the ground a thigh's reach ahead of the hip and its foot under the body. The far leg lies out behind, bent a little to the side. The trunk rises from the hips just enough for the chest to rest on the ground, from the side and, wider, from the front. Feeding lying, the food is in a hand on the ground under the mouth; grooming, the hand lies over the far forearm. Any tail drops to the ground and lies along it. A test checks every species in every lying mood, side and front, that no arm or leg rises above the trunk.
- _"Big cats" found the lemur._ The part was named "big toe (opposable)". It is now "opposable first toe", the anatomical name.

**Rejected.**

- Growing Person or Quadruped, for the reasons measured above.
- The zoo's arm-to-trunk ratio for the gibbon, a third source the two cited ones do not need.
- Changing the search rules so "spider" skips the spider monkey. A word met whole in a name is the rule.
- Ranking Person's human for "primate". It is not an asset, and a figure of a person is found as Person.

**What is left.**

- The lemur's tail is drawn thinner than its bushy tail. Its thickness is not cited.
- Hand and foot lengths (0.45 and 0.5 of the leg) are judgments, not citations.
- Only the gorilla's chest girth is cited. The other species' chests follow their mass, and the trunk's split between chest and hips is the chimpanzee's for all but the gorilla.
- The limb shares of the gibbon, baboon, spider monkey and lemur are the chimpanzee's.
- The spider monkey's and the lemur's leg lengths take the chimpanzee's fit, unmeasured.
- Sitting in display, the arms are raised; only upright display beats the chest.

## 2026-12-15: Cephalopod, octopuses, squid, cuttlefish and nautiluses (step 5b)

Cephalopod (`scene/src/cephalopod.ts`) draws an octopus, a squid, a cuttlefish or a nautilus (`form`), from the side or from above, facing either way. The species are a common octopus, a California two-spot octopus, a longfin inshore squid, a common cuttlefish and a chambered nautilus.

**Its own plan, on the shared tube.** A cephalopod has no bones, so no skeleton plan fits it. The mantle and head are tube.ts's rings, posed in three dimensions. The arms, the tentacles and the siphon are curves. A nautilus's shell is the same tube run round a spiral.

**An arm is a curve of fixed length, bent by its curvature.** An arm is a muscular hydrostat. It bends anywhere along its length, in any plane, at constant volume (Kier 2016, Front. Cell Dev. Biol. 4:10). So an arm here is integrated from its root by a curvature at each of its steps, and its length is an input, never a result. Two ways to move one between poses were measured, the common octopus halfway from calm to resting:

| between two poses                    | length kept, arms 1 to 4   | worst over every pair of moods |
| ------------------------------------ | -------------------------- | ------------------------------ |
| blend the points                     | 0.716, 0.758, 0.714, 0.766 | 0.643                          |
| blend the angles along it (as drawn) | 1.000 each                 | 1.000                          |

Blending points shortens an arm by about a quarter, then grows it back. The tightest curl strains the arm's surface by 0.12 to 0.28 (its radius times its curvature), well within what it can bend.

The angles are the arm's heading round the body and its slope, the heading carried on through whole turns. Blending bare directions by the shortest way also keeps the length, and was drawn first. An arm swinging from behind to ahead, near a half turn, then went down through the bottom and 0.87 mantle lengths outside the layout box.

**A jet squeezes the mantle's girth, never its length.** A squid's tunic keeps the mantle's length as the muscle contracts, and up to 94% of the water in it leaves in one jet (Wikipedia, "Cephalopod"). The mantle is taken as a tube whose wall keeps its area, its wall a tenth of its radius and its organs half of it (both judged). Expelling 94% of the rest then gives an outer radius of 0.69. Drawn, the mantle fills to 1.12 of its resting volume and squeezes to 0.49 (octopus), 0.50 (squid) and 0.50 (cuttlefish), its length 1.000 throughout. Scaling it evenly by 0.69 would leave 0.33 and shorten it by a third.

**The contract.**

- _Forms and parts._ An octopus's eight arms lie on the bottom, webbed at their roots. A squid has rhombic fins at its back, and a cuttlefish a skirt of fin round its mantle. Both have two longer tentacles with clubs. A nautilus has its shell, a hood, about 90 small tentacles, and no suckers. `section` cuts its shell open to the chambers, the septa and the siphuncle. The beak is hidden, and is an anchor, so it can be labeled.
- _Counts,_ at rest on whole numbers: `jet`, `crawl` (an octopus), `swim` and `strike` (a squid or cuttlefish), and `clouds` (an octopus or cuttlefish). A strike stretches the tentacles by 1.6, inside the 40 to 80% Kier gives, and thins them to keep their volume.
- _Moods:_ calm, resting, alert, camouflaged, threatened, display and hunting, built from nine numbers, each also a prop. `camouflage` from 0 to 1 opens the chromatophores over time, and raises papillae on an octopus or cuttlefish.
- _What an animal does not do is refused in words,_ naming the prop: ink, camouflage or clouds for a nautilus, steps for a squid, clubs for an octopus, a passing cloud or a startle display for a squid. A threatened nautilus withdraws, its hood over the aperture.

**The proportions are measured,** in mantle lengths. Reference, then drawn:

| species                     | NCBI    | arm           | tentacle    | fin's share  | width with fins | mantle width  | eye                 |
| --------------------------- | ------- | ------------- | ----------- | ------------ | --------------- | ------------- | ------------------- |
| common octopus              | 6645    | 4.0 → 4.00    | none        | none         | none            | 0.70 → 0.72   | 0.13, judged        |
| California two-spot octopus | 37653   | 3.31 → 3.31   | none        | none         | none            | 0.72 drawn    | 0.13, judged        |
| longfin inshore squid       | 1051067 | 0.265 → 0.270 | 0.65 → 0.65 | 0.59 → 0.58  | 0.47 → 0.45     | 0.195 → 0.196 | 0.08 to 0.18 → 0.13 |
| common cuttlefish           | 6610    | 0.26 → 0.26   | 0.69 → 0.69 | whole → 0.94 | 0.69 → 0.68     | 0.58 drawn    | 0.09 → 0.09         |
| chambered nautilus          | 34573   | judged        | none        | none         | none            | none          | judged              |

The nautilus's coil widens 1.33 each quarter turn, the mean Wikipedia gives (range 1.24 to 1.43), and is drawn at 1.3300, or 3.13 a whorl. The figure is read as per quarter turn, because it is set beside the golden spiral's 1.618, which is.

The references:

- _Common octopus:_ Wikipedia, a 25 cm mantle with arms up to 1 m. The mantle's width is the FAO 1984 plate's.
- _California two-spot octopus:_ Wikipedia, a 17.5 cm mantle with arms to 58 cm.
- _Longfin inshore squid:_ FAO 2010, figure 93, for the fins and the mantle, and 8 to 18% for the eye. The arms and tentacles are from Staudinger, Juanes and Carlson 2009 (Fish. Bull. 107: 101–105, n = 434), whose fits of total and longest length give 0.265 and 0.65 at a 20 cm mantle. FAO's plate shows 0.40 and 0.70 on one preserved animal, so the 434 were followed.
- _Common cuttlefish:_ the FAO 1984 plate.

Each species also cites ADW. ADW's page for the two-spot octopus is classification only.

**Search.** "Octopus", "squid", "cuttlefish", "nautilus", "cephalopod", "mollusk" and "mollusc" find them through NCBI's names. The taxa table gains plain names for Octopoda ("octopuses", "octopi") and Myopsida ("squids"). The search rules are unchanged.

**The guide.** Cephalopod has a page of its own, figures/cephalopods ("OCTOPUSES AND SQUID"), naming no species. The manual's line for it was paid for by tightening the primer and four describes, with no fact dropped. The manual is 44,993 at its longest.

**Goldens.** 255 digests by `drawingDigest` match main: 79 species at rest and facing left, and the 97 standard components with no props, of which 34 draw and 63 ask for a prop. The only new ones are Cephalopod's 11.

**What looking changed.** Every species was drawn through the component with resvg, labeled with Callouts, in dark and light, in each mood it has, through each count, from both views and facing left, placed by its whole box.

- _Eight arms read as four loops._ Neighboring arms were given opposite curls and met at their tips. All eight now curl the same way round the body, by differing amounts.
- _Arms climbed into the air as they curled, and others sank into the bottom._ A curl now turns about an axis fixed for the arm. The arc down from the crown ends exactly level.
- _The layout box missed what came between its samples._ It is now measured from the solved curves through the whole of each count. Checked every twentieth of every count, in every mood, from both views, nothing leaves it.
- _The ink covered the animal that let it out._ It was a cloud the size of the animal, drawn in front, its puffs visibly polygons. Ink leaves the funnel and stays where it was left as the animal jets away. So it now runs from the funnel's mouth as a thin stream, billows clear of the head and the eyes, and is drawn behind all of the animal. Its puffs are curves. Its middle, as dark as the ground in the dark theme, read as a hole, so the ink is now paler than the ground.
- _A squid's funnel cut across its eye._ It was rooted high on the near side. A squid's and a cuttlefish's now lie on the midline under the head and hang below it. An octopus turns its own to the near side, below the eye.
- _An octopus's jet was drawn over its arms._ The funnel now turns down as it jets, and the water is drawn under the arms. A nautilus's turns down too, so its jet passes below the tentacles.
- _Ink and the startle display were one mood._ They are two responses: one hides the animal, the other shows it. They are now threatened and display.
- _An octopus's pale underside was a hard wedge._ It is now a lens, narrowing to the midline at both ends.
- _Patches on a squid's and a cuttlefish's short arms passed for suckers._ Only an octopus's arms carry them.
- _The clubs were drawn over their own suckers, and a squid's suckers all but vanished,_ their size tied to its patches. Both now show, and "suckers" points at the far arm or club, which faces the viewer.
- _From above, a squid's and a cuttlefish's eyes were missing._ They bulge past the head, and show.
- _From above, an octopus's arms sank into the dark ground._ They were toned by depth, and from above all eight lie at one depth. That view now tones them much less.
- _A squid had papillae and passing clouds._ Squid have no papillae, and no source here gives this one a passing cloud. Both are gone.
- _The nautilus's section had its septa running into the body chamber._ In a cut down the middle, a whorl's inner wall is the outer wall of the whorl before it. The wall between whorls is now drawn too.
- _In the same section, the siphuncle stopped short of the body, and a wedge lay between the body and the last septum._ The body's back is now the last septum's own curve, and the siphuncle starts in the body and runs through every septum.
- _The nautilus's head was a block behind a straight cut._ The head and the hood are now blunt domes out of the aperture, the hood's edge rounded, and the tentacles grow from a crown round the mouth, under it. Drawing in lowers the hood until it closes the shell. The lip curves forward at the flanks, the shell's outline is a curve through 88 rings, and from above the whorl over the aperture covers the back of the hood. The hood's label and the body chamber's had pointed at the shell beside them, and now land where each shows.
- _The nautilus's pinhole was black on a dark iris._ The iris is now pale, and a groove runs down from the pinhole.

**Rejected.**

- Blending an arm's points, or its directions by the shortest way, and scaling the mantle evenly, for the reasons measured above.
- The mimic octopus: ADW has no page for it, so it could not be cited as the others are.
- A squid's startle display: not drawn, so refused, rather than guessed from another animal's.

**What is left.**

- The octopuses' eyes, the two-spot's and the cuttlefish's mantle width, the width of the cuttlefish's fin, and the nautilus's eye and tentacles are judgments, not measurements.
- A nautilus's withdrawn eye, beak and tentacles are still anchors, where they lie inside the shell, so a label can point at what is hidden.
- The bottom is not drawn. A story places its own.

**Posed from kept shapes** (2026-12-16, #240; the shared helpers in `scene/src/kept-shapes.ts`).

**Removed (2026-12-17).** None of what follows is in the code any more. Its only reason was the frame-cost check's phone budget, and that budget was never measured on a device (notebooks/authoring.md, under the check's budget). So a pose is drawn whole again, exactly, as before 2026-12-16, and `kept-shapes.ts` is gone. The rest of this section is the record of what was built. Every drawing at rest is the same as before the removal; a posed drawing is the exact one these carried shapes stood in for.

A pose prop moving drew the whole animal again every frame. An octopus or squid read 19 to 25 ms on a phone by the frame-cost check, and a chambered nautilus about 104 ms, most of it its ninety tentacles, each a union of capsules (310,000 numbers). Now the animal is drawn once, at its mood's own pose with every count at rest, in a part (`keptPart("animal")`) that reads the node's props through a view answering each pose prop (rise, curl, spread, raise, paling, camouflage, ink, display, flat, jet, crawl, swim, strike, clouds) with the mood's own value. So the part is weighed by the other props alone. Each one is recorded as it is read, whether given or not, so a later show that gives a prop an earlier one lacked draws it anew; a test holds that.

Every frame then draws through the same code with a pen that remembers each shape of the kept drawing by its key path, together with what it was drawn from: the points that place it, the numbers that size it, its paint. Posing, each shape is one of four things:

- the kept shape itself, where those three hold;
- a copy keeping its outline (`restyled`), where only the paint changed, as paling, camouflage and display mostly do;
- the kept shape carried (`carry`), where its points moved together within the pen's tolerance: a squid's or cuttlefish's rise is a rigid turn, and the nautilus's shell holds whatever the pose, one kept drawing carried whole, cut open or not;
- drawn again, only where it truly bends: an arm curling, a mantle squeezed, a tentacle drawn in.

A group is the kept group where every child is the kept one, so the drawing at rest is today's, element for element. A shape that holds from one frame to the next (a pose prop given while another moves) is the one drawn the frame before. The drawing is one function of its props: an animated prop and a static one draw the same.

What is drawn again uses only the points its outline needs:

- An arm, a tentacle, its club, the siphon and the nautilus's cirri: at rest each is a union of a capsule per step, 3,443 numbers an arm and 7,283 for a siphon. Here it is the envelope of the discs its steps project to, a few cubics along each side within the tolerance, closed by a line across each end, with each end's disc added whole. A disc is also added wherever the tube runs toward the viewer or turns tighter than its own radius, where the sides fold over and leave the rim uncovered.
- The head and mantle: at rest each is a union of hulls of each two neighboring 18-cornered rings. Here it is the union of hulls of longer runs of rings, each run as long as its hull keeps within the tolerance of the pairs it stands for. That is a few hulls on a straight run and more on a bend. Its corners are the rings' own, so it lies where the drawing at rest does from any side, end on included. A first version followed the envelope of the rings' ellipses; seen end on from above, it notched the mantle by 8 px.
- A sucker's rim and pit, and an octopus arm's chromatophore spot: one cubic each, a loop within 13 percent of its radius of a circle (8 numbers, where a 10- or 8-cornered ring takes 62 or 50). A sucker is a few pixels across, so the difference is a fraction of a pixel. This one is deliberate, named below.
- A pattern patch some pixels broad: an ellipse of two cubics where one lies within a tenth of its breadth of every corner.
- The nautilus's crown, face and hood, web pieces, fins, smaller patches and papillae: as at rest. A first version drew the crown, face and hood through only the corners each curve needs; cut open, the face's edge then stood 7 px off where the shell's section meets it.

The tolerance, the pen's `fine`, is the figure's width over 2,000: 0.4 px in the 800-px frame the figure fills.

Some shapes run out to slivers or are a pixel across: a fin or a piece of web seen edge on, a patch at the edge of the visible side, a papilla. A fraction of a pixel shows or hides such a shape along its whole length, so the silhouette check read 12 to 23 px wherever one was carried or simplified within 0.4 px. These are never simplified. A fin or a piece of web is never carried. A patch is carried only within a tenth of its breadth, and one under three times `fine` broad only where it holds exactly.

Readings, worst over every show and species, before → after (ms on a phone; budget 4):

| prop                | before           | after                             | after, every 0.05 |
| ------------------- | ---------------- | --------------------------------- | ----------------- |
| rise, spread, raise | 103.9 (nautilus) | 3.16, 3.16, 0.34                  | 3.16, 3.16, 0.35  |
| curl                | 103.9 (nautilus) | 3.33 (common octopus, threatened) | 3.47              |
| jet                 | 103.9 (nautilus) | 3.48 (common octopus, threatened) | 3.64              |
| camouflage, paling  | 25.0, 24.8       | 2.43, 2.47                        | 2.45, 2.47        |
| crawl, flat         | 24.8             | 3.16, 3.13                        | 3.16, 3.16        |
| display             | 24.8             | 1.95                              | 1.95              |
| ink, clouds         | 25.2, 25.0       | 0.38, 0.21                        | 0.38, 0.21        |
| strike, swim        | 23.1, 23.2       | 1.08, 0.27                        | 1.08, 0.27        |
| guide example       | 19.4             | 0.73                              |                   |

The second column of readings is measure.ts's own four states. The third samples every 0.05 of each 0..1 prop and every 0.05 of each count. Per species, the worst after is: common octopus 3.64 (jet, threatened), California two-spot 3.47, cuttlefish 2.61, squid 2.32, nautilus 2.55 (cut open, curl). Every reading is under the 4 ms budget, but the octopus's margin is thin: its suckers are most of a posed frame (rims and pits about 3,500 of 11,000 numbers), with its arms' outlines next (about 2,200).

Silhouettes, the worst Hausdorff distance between the drawing's mask and today's, in sil.ts's 800-px frame, whole figure and each part (tolerance 2 px):

| prop                                                           | worst | where                                       |
| -------------------------------------------------------------- | ----- | ------------------------------------------- |
| rise, spread                                                   | 2.0   | squid belly, at rise 0.45 and spread 0.25   |
| curl                                                           | 2.0   | squid belly at 0.65, and at 0.35 threatened |
| jet                                                            | 1.41  | squid belly at 1.25                         |
| camouflage                                                     | 1.41  | cuttlefish pattern from above, at 1         |
| clouds, crawl, display, flat, ink, paling, raise, strike, swim | 1.0   |                                             |

The squid's belly stands at 2.0 px, on the tolerance, where its mantle's run of hulls meets the curve of a bent rise; every other part of every species keeps within 1.41 px. The octopuses, cuttlefish and squid were checked at every 0.05 of each 0..1 prop and every 0.25 of each count, in every show. The nautilus was checked so in its plain, threatened and hunting shows, except a hunting jet, which with the `{"jet":0.45}` show and the shell cut open was checked at every 0.1 and every 0.25; from above it was checked at every 0.2 and every 0.5. It reads 1.41 px at most (its body, curling at 0.75), and 1 px in every show but the plain one. Rendering a nautilus from above holds 5 to 7 GB at once through resvg's leak, so it was checked one value and one part per process, which made the finer steps too slow.

The digest of every drawing is unchanged (840 of 845), but for the `{"jet":0.45}` show of each of the five species.

Deliberate differences:

- A sucker's rim and pit, and an octopus arm's spots, posed, are one-cubic loops. At rest they are rings of 10 and 8 corners. The loop is within 13 percent of the radius, under 0.3 px in the 800-px frame, and it halves what the suckers cost. Suckers are most of an octopus's frame, so without it a curling octopus read 3.7 to 4.0 ms.
- The `{"jet": 0.45}` show gives a pose prop, so its drawing is posed even at rest, within the tolerance. Its digests differ from before; every other Cephalopod drawing's digest is unchanged.

**Cut open and drawn in, the hood met nothing** (2026-12-16). A nautilus cut open (`"section": true`) and curled past 0.9 (the resting and threatened moods, and the last tenth of a `curl`) showed a strip of the ground between the body chamber's flesh and the hood, the full height of the aperture and as wide as the head had drawn back behind the lip. The anatomy has no gap: a nautilus draws its head and tentacles into the body chamber, and the hood, the thickened fold over the head, closes the aperture over them, so behind the hood in a cut down the middle lies the head. The drawing hid the whole head once the hood closed (`withdraw` past 0.9), right for the shell seen whole, where the hood covers it; cut open, the body chamber's flesh ends at the head's eye, and what lay between it and the hood was left empty. Cut open, the head (its face and the crown round its mouth) is now drawn behind the closed hood, clipped to the body chamber as at curl 0.88, where it already filled that strip; the tentacles, funnel and eyes stay hidden. Only the cut-open drawings curled past 0.9 change; no digest of the corpus does. Sheet: pose-sheets/nautilus-cut-curl-{dark,light} (curl 0.8, 0.88, 0.9, 0.95 and 1, before and after). A curl, cut open, reads 2.51 ms at worst, under the 4.

## 2026-12-15: Crustacean, crabs, lobsters, crayfish and shrimp (step 5b)

Crustacean (`scene/src/crustacean.ts`) draws a crab, a lobster or crayfish, or a shrimp (`form`). The species are a blue crab, a Dungeness crab, an Atlantic sand fiddler crab, an American lobster, a red swamp crayfish and a giant tiger prawn.

**It shares Arthropod's plates, legs and step, and forks none of them.** A lobster's abdomen is a chain of rigid plates hinged at their joints, as a scorpion's tail is. A leg is rigid segments drawn as capsules. A walk is the same alternating step, which keeps planted feet where they stand. Those come from `arthropod.ts` unchanged: `chain`, `onPlate`, `radiiAt`, `rounded`, `drawLimb`, `ellipsoid`, `axesAbout` and `stepOf`. Three things are a crustacean's own, so their geometry is here:

- _A crab's carapace._ It is wider than long, with a toothed rim. Arthropod's plates are rings about a long axis, which would round the teeth off. It is a rim traced from plates under a dome.
- _A claw with two fingers,_ turned partly to the viewer so both show.
- _What hangs from an abdomen:_ hoops with a soft joint between them, pleopods, a tail fan, and a crab's abdomen folded under it.

**The animal is solved once and then looked at.** The body is posed in its own frame and turned whole, so a crab from the front, the side, above and below is one animal. Facing left is the mirror of facing right with the larger claw moved to the other hand, so a crusher on the animal's right stays on its right.

**The contract.**

- _Forms._ A crab has a `shell` (oval, spined or square), a `sex`, and `paddles` if it swims. A lobster has `crusher` claws, which differ, or `long` ones, which match. A shrimp has small pincers on its legs and none to raise.
- _Views._ Every form from the side and above. A crab also from the front, which is how it faces unless told, and from below, where its folded abdomen shows its sex.
- _Counts,_ at rest on whole numbers: `stride`, `sidle` (a crab), `swim` (a shrimp's pleopods, or a swimming crab's paddles), `flip` (a long body), `pinch` (claws) and `wave` (a male fiddler).
- _Moods:_ calm, resting, alert, threatened, feeding and swimming, built from nine numbers, each also a prop: `rise`, `lift`, `spread`, `open`, `eyes`, `feed`, `sense`, `curl` and `float`.
- _What an animal does not do is refused in words,_ naming the prop and what to give instead: a sideways walk or a view from below for a lobster, a tail flip for a crab, a wave for any but a male fiddler, a threat or a pinch for a shrimp, swimming for a lobster, a shell or paddles off a crab, bands on a crab, a larger claw where both are alike. A long body from the front would hide its abdomen behind its claws, so that is refused too.

**The motion, and where it comes from.**

- _A tail flip_ snaps the abdomen under and drives the animal backward, the fan its paddle, then the abdomen straightens (Wikipedia, "Caridoid escape reaction"). It lifts the animal clear of the bottom its fan would sweep.
- _Pleopods_ beat in a wave from the back pair forward. That order is measured in krill and mantis shrimp (PMC10303694; Wikipedia, "Metachronal swimming"), and taken for a prawn. No phase was found for Penaeus.
- _A fiddler's wave_ raises the claw and drops it toward itself (Wikipedia, "Fiddler crab"), out to its side first, as broad-fronted fiddlers do (a summary of Crane 1957). No description was found for this species alone.
- Planted feet move back at one speed, the same for every foot, and stay on the ground. Every segment of every leg and claw keeps its length in every mood and count. Both are tested to a millionth.

**The proportions are measured.** Reference, then drawn. CL is carapace length, CW carapace width, TL total length from the rostrum's tip to the telson's.

| species                    | NCBI  | measure                 | reference  | drawn      |
| -------------------------- | ----- | ----------------------- | ---------- | ---------- |
| blue crab                  | 6763  | CW with spines / CL     | 2.30       | 2.30       |
|                            |       | claw / CL               | 1.0        | 1.00       |
|                            |       | a leg's last three / CL | 1.03       | 1.00       |
| Dungeness crab             | 29965 | CW / CL                 | 1.51       | 1.50       |
|                            |       | claw / CL               | 0.56       | 0.56       |
| Atlantic sand fiddler crab | 6772  | CW / CL                 | 1.50       | 1.50       |
|                            |       | great claw / CW         | 1.58–1.67  | 1.62       |
|                            |       | small claw / CW         | 0.44       | 0.44       |
|                            |       | eyestalk / CW           | 0.30       | 0.30       |
| American lobster           | 6706  | CL / TL                 | 0.377      | 0.377      |
|                            |       | CW / CL                 | 0.64       | 0.64       |
|                            |       | abdomen's width / CL    | 0.50       | 0.52       |
|                            |       | tail fan's width / TL   | 0.457      | 0.445      |
|                            |       | crusher, cutter / TL    | 0.54, 0.50 | 0.54, 0.50 |
|                            |       | antenna / TL            | 1.06       | 1.06       |
| red swamp crayfish         | 6728  | CL / TL                 | 0.419      | 0.419      |
|                            |       | CW / CL                 | 0.53       | 0.54       |
|                            |       | abdomen's width / CL    | 0.47       | 0.44       |
|                            |       | tail fan's width / TL   | 0.407      | 0.405      |
|                            |       | claw / TL               | 0.46       | 0.46       |
| giant tiger prawn          | 6687  | CL / TL                 | 0.245      | 0.246      |
|                            |       | CW, depth / CL          | 0.57, 0.64 | 0.57, 0.64 |
|                            |       | rostrum / CL            | 0.67       | 0.67       |
|                            |       | sixth segment / CL      | 0.56       | 0.55       |
|                            |       | telson / CL             | 0.51       | 0.51       |

The references:

- _Blue crab:_ Williams 1974 (Fish. Bull. 72(3)), his largest male, 91 mm by 209 mm; the claw and the leg from his plate.
- _Dungeness crab:_ Arnold 1903, p. 278, by its plate (Freshwater and Marine Image Bank 52684). ADW's ranges, 18 to 23 cm by 10 to 13 cm, give about 1.8. The plate was followed, since it is one animal measured both ways and the ranges are not. White claw tips are from the Washington and Oregon wildlife departments' identification pages, read as search excerpts.
- _Atlantic sand fiddler crab:_ Wikipedia, 21 mm by 14 mm and a claw to 35 mm; the small claw and the eyestalk from Goode 1884's plate (51205). ADW says the great claw is at least four times the other. It is drawn at 3.7, the plate's.
- _American lobster:_ Holthuis 1991, FAO Species Catalogue 13, figure 106.
- _Red swamp crayfish:_ Huxley's figure 63, after Hagen (35672). CL is taken from behind the eye. The claw follows Locci et al. 2024's regression, 1.10 of that length at 45 mm. The plate shows a larger 0.57 of TL on one animal.
- _Giant tiger prawn:_ PMC4977241 for width, depth, rostrum, sixth segment and telson, and FAO's field guide, p. 154, for the carapace along the midline.

Each species also cites ADW and Wikipedia for its colors and parts. A male blue crab's fingers are blue with red tips, as Wikipedia gives from Millikin and Williams 1984. A female's are red, as ADW has them (Wikipedia has orange with purple tips). A species can now say what a sex changes of its build: its `sexes`, `{"female": {"fingers": …}}`, goes over the build when the animal is that sex and under the node's own props, so a story's color wins. `fingers` colors both fingers of a claw over `clawColor`, as `tips` colors their ends.

**Judged, not measured:** the depth of the crabs and of the lobster, the split of each arm between its segments, the length of the prawn's legs, how wide the legs stand, the poses of the antennae, the nine numbers of each mood, and every color's exact hex.

**Search.** "Crab", "crabs", "lobster", "crayfish", "crawfish", "shrimp", "prawn", "fiddler crab", "crustacean" and their plurals find them. The taxa table gains the English NCBI lacks for seven groups, such as Brachyura ("crabs") and Nephropidae ("lobsters"). "Decapod" finds the squid and the cuttlefish as well, since NCBI's Decapodiformes are the ten-armed ones.

**The guide.** Crustacean has a page of its own, figures/crustaceans ("CRABS AND LOBSTERS"), naming no species. The manual's line for it was paid for by tightening fourteen places in the primer, with no fact dropped. The manual is 44,995 at its longest.

**Goldens.** 434 digests by `drawingDigest` match main: its 84 species at rest, facing left, alert and from above, each as drawn or as refused, and its 98 standard components with no props. The only new ones are Crustacean's 25.

**What looking changed.** Every species was drawn through the component with resvg, labeled with Callouts, in dark and light, in each mood and count it has and from each view, then enlarged at the head, the claws and the joints.

- _The carapace's outline had corners_ where its dome met the spines. The dome is now a curve of its own under the rim.
- _Arms lay across the eyes._ A crab's hips now sit lower and wider, and it eats from below its eyes, a claw too long to fold back holding its tips just under the mouth. An alert fiddler holds its claw low, a threatened one holds it ahead of its eyes, and a wave comes down in front of the face.
- _A lobster's carapace ended in a straight cut behind the eye._ It is now rounded off, with the light carried over it, and the stalks show from above.
- _The tail went through the ground,_ in the middle of a flip and when a lobster rested. A flip now lifts the animal, and `curl` stops where the fan rests on the bottom.
- _Gaps opened between the hoops_ of a curled abdomen. A soft joint now shows there, and each hoop swells.
- _Fingers closed into a loop, a crusher ended in a square tip, and teeth floated in the gape._ Fingers now taper, the tip is round, and the teeth sit on the biting edges.
- _A lobster's antennae crossed its eye, and one folded into a spike in a threat._ They now leave ahead of the eye, then rise.
- _A prawn's first feet slid by 0.0002 of a unit,_ stretched past their reach. They are longer, and its step is shorter.
- _From above, the eyes were cut by the shell's rim._ They are now drawn over it.
- _A crusher's teeth read as beads in its gape._ Each was a disc centered on the biting edge. Each is now a low cusp whose root lies under the finger's shell, and a test finds every tooth rooted in its finger through the pinch, with either claw the crusher.
- _A swimming crab's last leg was called a fourth walking leg._ It has three pairs that walk and one that swims. A plan's part can now take another name where another part is drawn beside it, so `leg4` is the "swimming leg" where there is a `paddle`. Its key is the same.
- _Labels landed on the wrong part._ "Movable finger" was the box round both claws, "mouthparts" pointed at the arm over them, and "first walking leg" at the claw. Each claw's fingers now have keys of their own, a lobster's mouthparts start ahead of its arm, and from the front the hip a claw hides is not drawn.

**Rejected.**

- _A hermit crab_ (drawn since: "A hermit crab changes shells", below). Its borrowed shell is a snail's, a turban wound round an axis that leaves its own plane. Nothing here drew one then: the nautilus's shell coils flat. A cone with lines on it would be wrong.
- One set of keys by left and right for uneven claws: a label to "crusher" has to find the crusher whichever side it is on.
- A view of a long body from the front, for the reason above.

**What is left.**

- A label aims at the middle of its part, even where something is drawn over it, so in profile "leg1" can end on the claw's arm. The anchor `foot` is clear of it. That is Callouts' rule for every plan, so it was not changed here. Since changed for every plan (#242, notebooks/callouts.md): a leader now ends where its part shows, and the blue, Dungeness and fiddler crabs' "leg1" end on the leg.
- A count moves the body in place, as in every plan. A story carries the node along.
- The bottom is not drawn. A story places its own.

**Posed from kept shapes** (2026-12-16, #240; the shared helpers in `scene/src/kept-shapes.ts`).

**Removed (2026-12-17).** None of what follows is in the code any more. Its only reason was the frame-cost check's phone budget, and that budget was never measured on a device (notebooks/authoring.md, under the check's budget). So a pose is drawn whole again, exactly, as before 2026-12-16, and `kept-shapes.ts` is gone. The rest of this section is the record of what was built. Every drawing at rest is the same as before the removal; a posed drawing is the exact one these carried shapes stood in for.

- _Every pose prop drew the whole animal anew each frame_: 6.3 to 7.2 ms on a phone by the check's rates, in a lobster, a crayfish or a prawn from the side or above, and 3.0 to 3.5 ms in a crab. The guide's lobster, flipping, read 6.06 ms (18,943 numbers). The animal is now drawn once at its mood's own pose, in a part kept apart from all fifteen pose props (`rise`, `lift`, `spread`, `open`, `eyes`, `feed`, `sense`, `curl`, `float`, and the counts at rest). Each frame is posed from that drawing. The kept part reads every other prop by name, so a story that gives one and a story that omits it keep different drawings.
- _A drawing of pieces._ Each piece carries a signature of the numbers it is drawn from, and a few points that pin it in the picture: a leg segment's two joints, a claw part's corners in the plane of the claw, an eye's stalk and the ends of its ball, a plate's axis and its skin above, below and to each side, a crab part's rim, dome and belly. A posed piece whose signature has not changed is the kept piece itself. Otherwise it is the kept piece carried, if one turn, scale and move of the kept pins lands every pin within the tolerance, counting a round piece's width as scaled with it, and, for an outline smoothed through circles drawn as polygons with corners fixed on the page, the turn too. Otherwise it is drawn again. A piece made of pieces, such as a leg, a claw, the abdomen, the tail fan or a side's pleopods, is kept whole or opened. It is never carried whole, since its pins would have to be all of its pieces'. Every element keeps its key path: a carried piece takes a placement of its own, and no new group is added.
- _The tolerance_ is a thousandth of the figure's box, its width or 16/9 of its height, whichever is longer. That is three quarters of a pixel when the box fills a frame 800 pixels wide.
- _What is drawn again, and why._ A capsule turning out of the picture's plane foreshortens along its length but not across it, so a leg segment that tucks or strides is drawn again when its foreshortening passes the tolerance. The abdomen's segments bend into one another as `curl` and `flip` change, and each hoop's outline is a hull of its rings, so no transform of the old one follows. A claw's moving finger turns in the claw's plane, which the camera sees at a slant. From above that is a carry and costs nothing. From the side it is often drawn again. The carapace pitches by a degree or two in a flip or a float, which shears it seen from above, so it is drawn again there.
- _A piece drawn again is fitted as curves._ The rest drawing's outlines are polygons of 18 to 112 corners, kept so that rest is exact to the number. A posed piece's straight-sided closed outlines are refitted as the fewest cubics that pass within half the tolerance of every corner, with corners sharper than 45° kept sharp. Each long side is marked along its length so that no curve bows away from it unseen. An abdomen segment's hull of 32 corners becomes about 8 cubics, and a leg segment's 18-corner capsule about 5, for a third of the numbers. Each curve is also held to the polygon midway between points, since a fitted cubic can loop or bow between two points it passes near. That once put a crayfish's joint 3 pixels out in a flip. An outline that a fill and its edge share stays shared. Thinning the polygons alone, by dropping corners within the same half tolerance, saved only a sixth (a 16,076-number flip frame became 13,340), because the outlines are curves. Fitted, the same frame is 7,250.
- _Readings_, worst of every species and show, by measure.ts, before and after: `rise` 7.2 to 0.8 ms; `lift` 6.6 to 0.7; `spread` 6.6 to 0.7; `open` and `pinch` 6.6 to 0.2; `eyes` 7.2 to 0.2; `feed` 7.2 to 0.3; `sense` 7.2 to 0.7; `curl` 7.2 to 1.1; `float` 7.2 to 2.4; `stride` 7.2 to 0.6; `sidle` 3.5 to 0.4; `swim` 7.2 to 0.1; `flip` 7.2 to 2.5; `wave` 3.4 to 0.3. The worst are the prawn's flip and float seen from above, where the whole abdomen, the tail fan and every leg bend at once (2.5 ms, about 7,700 numbers). The guide now reads 1.40 ms (4,384 numbers).
- _At rest the drawing is the same, to the number._ Every Crustacean drawing in the digest of every species, mood and view is identical to the one before. With no pose prop given, the render returns the kept drawing. A count at a whole number poses every piece back to the kept one. Both are tested against `drawCrustacean` drawn afresh.
- _Silhouettes_, against the drawings before, at every 0.05 of each prop from 0 to 1 and every 0.25 of each count from 0 to 2, in every species and show, drawn black in a frame 800 pixels wide that the figure fills. That is 225 combinations and 2,824 drawings, 695 of them identical. Every prop's whole figure lies within 2 pixels of the one before: `feed`, `lift`, `open`, `pinch`, `spread` and `stride` 1.41, the rest 1. `flip` and `float`, drawn again after the two fixes below, lie within 1 pixel, every part with them (they read 2 and 1.41 before the fixes). Every part lies within 1.41 pixels but one. A lobster's abdomen at `curl` 0.25 reads 2.24, a single antialiased pixel that the drawing before has and this one lacks; no outline of that part lies more than 0.55 pixels from the one before. The claw's merus and carpus are the case for counting a turn. Each is smoothed through two 12-cornered circles whose corners stay put on the page. A blue crab's carpus turned 8° by `feed` was carried within its pins' tolerance, yet its outline lay 1.6 pixels out. Counted, it is drawn again, at 0.5.
- _Time on this computer_, over 237 frames of each prop, with other work running. With lint, a prawn's flip took 34 ms a frame (36 before), a lobster's lift 16 (34) and a blue crab's stride 9 (14). Without lint, the lift and the stride are faster than before, but the prawn's flip is slower, 9 to 17 ms against 8 to 10, because every fitted outline is fitted afresh each frame. The species' box test went from 10 s to 37 s. Each mood it draws is a new kept drawing, drawn and then posed, so its first frame is drawn twice.
- _A finger posed is drawn as curves_, so the test that every tooth roots in its finger now reads the finger's outline along its curves rather than through its segments' ends.

## 2026-12-15: the animals are one entry in the manual (#240)

The manual was at 44,995 of its 45,000 characters. Each of the thirteen body plans had a heading and a line in it, 66 to 89 characters for the last three, and each new plan had been paid for by tightening words elsewhere. Tightening had run out: its last round broke `unvoiced.ts`, which swaps exact passages of the manual.

**The lines did little.** Each gave a component's name, a word or two on what it is, and its mood: not enough to draw from, so a model read the plan's guide page anyway. Meanwhile nothing in the manual said plainly that an animal can be drawn by its species, posed and labeled, or how to find one.

**All the animals are now one entry.** It says what they are, what they do (views, moods, counts, named parts), and the two ways on: `scene_guide {"topic": "figures"}` lists the body plans, each with its page, and `scene_library {"assets": …}` finds a species by name. DRAW THE THING and the library's section name animals too. A search's answer names the guide page of each species it finds, so a model that starts from search reaches the page without the contents list.

**A new plan costs the manual nothing.** Which components are body plans is read from `BUILD_PROPS` (`isBodyPlan`), so a plan registered as one is left out of the key props by itself. Its place is its page under figures, whose contents have room.

| manual                             | before | after  |
| ---------------------------------- | ------ | ------ |
| on this computer                   | 44,981 | 44,866 |
| hosted, for developers             | 44,995 | 44,880 |
| hosted, for developers, with links | 44,975 | 44,860 |

No fact was dropped: each plan's key props are in its component's description and on its page. No passage `unvoiced.ts` swaps was changed. A test holds the rule: no body plan is named in the key props, and the animals' entry is printed once and names both ways on.

## 2026-12-15: Cnidarian, jellyfish, box jellyfish, anemones and hydras (step 5b)

Cnidarian (`scene/src/cnidarian.ts`) draws a jellyfish, a box jellyfish, a sea anemone or a hydra (`form`). The species are the moon jelly, the lion's mane jellyfish, the Pacific sea nettle, the Australian box jellyfish, the giant green anemone, the beadlet anemone and the brown hydra.

**Medusa and polyp are one component.** They are one body plan turned over: a sac with one opening, a skin outside, a skin inside and jelly between, with tentacles round the mouth. That is what a lesson on them wants to show, two nodes of one component side by side, cut open with the same part names. In the code they share the surface of revolution, its outline and section, the threads, the fringe, the colors and the outline. What differs is what each does, so a medusa and a polyp have their own moods and counts, and what one lacks is refused.

**What is left out, and why.**

- _The Portuguese man o' war._ It is a colony of several kinds of zooid under one float, not one animal with a bell. Drawn as a jellyfish it would teach the mistake people already make.
- _A coral polyp._ One polyp is an anemone in a cup, but what is asked for is the colony and its skeleton, which grows by a rule of its own.
- _The life cycle_ (polyp, strobila, ephyra). Two nodes show its two ends; the stages between need a form of their own.
- _Jellyfish with no tentacles_ (rhizostomes), and a view from below.

**It shares Cephalopod's soft limbs.** A curve of fixed length bent by the angles along it, its blending, and its drawing as a ribbon or a tube moved from `cephalopod.ts` to `strand.ts`, which both use. Cephalopod's drawings are unchanged.

**The contract.**

- _Forms._ A jellyfish has `lobes`, `lappets`, `senses` (in clefts or in the lobes), `clusters`, `arms` (tapered, frilled or curtains) with `coil`, `gonads`, `canals` and `rays`. An anemone has `rows`, `tubercles` and `beads`. A hydra has `buds`. All take `tentacles`, `proportions` and colors; both bells take `clarity`.
- _Views._ The side and above, for every form, and `section`, cut in half down the axis, from the side.
- _Counts,_ at rest on whole numbers: `pulse` (a bell), `feed` and `contract` (a polyp).
- _Moods._ A bell is calm, swimming or hunting; a column calm, hunting or withdrawn. They are states, not feelings, and are made of numbers each also a prop: `spread`, `trail`, `flat` and `lean`, or `spread` and `withdraw`.
- _Refused in words,_ naming the prop and what to give instead: a pulse, a lean or clarity on a polyp; a meal, a flinch or withdrawing on a bell; a jellyfish's margin, arms, gonads and canals on any other form; rows, tubercles or beads off an anemone; buds off a hydra; a proportion the form lacks; a section from above, or of an animal drawn in; a lean from above; `coil` with no arms.

**The motion, and where it comes from.**

- _A pulse_ squeezes for a fifth of its stroke, refills for three tenths and coasts for half, as the moon jelly does (Gemmell et al. 2013, PMC3816424). A box jellyfish squeezes and refills for about a third each (Colin et al. 2013). The meridian keeps its length, so a bell that narrows grows taller.
- _What hangs from the margin_ is turned by it later the farther down it is, by 0.46 of a stroke at the tips of a jellyfish and 0.3 for a box jellyfish. That lag is judged.
- _Tentacles and arms keep their length_ in every mood and at every point of a pulse or a meal, to a billionth. Real ones stretch many times over, which `proportions` does when a story wants it. A withdrawn polyp's are the exception, drawn in to buds.
- _A meal_ bends one tentacle to the mouth by its angles, and the food passes in. _A flinch_ is fast in and slow out.

**A see-through bell holds its edge on both grounds.** The bell is a veil, thin in the middle and dense toward the margin, and its margin is a full line whose lightness is set by the bell's hue at 0.62, so a white bell shows on white and a dark one on dark. A test holds it to 2.2 against white and 3 against the dark ground.

**Reference, then drawn.** For a bell, over its diameter; for a column, over its height.

| species                  | NCBI   | measure                        | reference         | drawn              |
| ------------------------ | ------ | ------------------------------ | ----------------- | ------------------ |
| moon jelly               | 6145   | bell's height, open            | 0.36              | 0.360              |
|                          |        | squeezed, a hemisphere         | 0.50              | 0.500              |
|                          |        | mouth arms                     | 0.44              | 0.440              |
|                          |        | gonads' cross                  | 0.30, 0.33        | 0.33               |
| lion's mane jellyfish    | 27804  | mouth arms                     | about 1           | 1.00               |
|                          |        | lobes, lappets, clusters       | 8, 32, 8          | 8, 32, 8           |
|                          |        | tentacles                      | 560–1,200         | 208                |
|                          |        | their length, at full stretch  | about 25          | 2.2, drawn in      |
| Pacific sea nettle       | 880219 | bell's height                  | 0.5, hemisphere   | 0.500              |
|                          |        | tentacles, and their length    | 24, 3–4           | 24, 2.98           |
|                          |        | mouth arms                     | to 6              | 3.0                |
| Australian box jellyfish | 45396  | bell's height, open            | 0.95–0.98         | 0.960              |
|                          |        | squeezed                       | 1.23–1.32         | 1.280              |
|                          |        | narrowing at the margin, above | 27%; 12%, 5%, 2%  | 25%; 9%, 2%, 0%    |
|                          |        | tentacles, length by thickness | 60, 0.94 by 0.031 | 60, 0.93 by 0.031  |
| giant green anemone      | 6112   | column's width                 | 0.58              | 0.55, 0.67 at foot |
|                          |        | crown, tip to tip              | 0.83              | 0.834              |
| beadlet anemone          | 6106   | tentacles, in rings            | to 192, in 6      | 192, in 6          |
|                          |        | width                          | wider than tall   | 1.08, 1.31 at foot |
| brown hydra              | 6088   | column's width                 | 0.10              | 0.11               |
|                          |        | tentacles, at full stretch     | 4–8, to 4–5       | 6, 1.19, drawn in  |

The references:

- _Moon jelly:_ Mayer 1910, Medusae of the World, volume 3, p. 624: a disk 140 to 250 mm wide by 50 to 90 high, and a specimen 85 mm in radius with arms of 75 mm and a genital cross 51 mm wide. His text puts the gonads a third of the way out. That and the specimen's 0.30 differ, and the third was followed.
- _Lion's mane:_ Mayer, pp. 598–599. ADW and Wikipedia agree on eight lobes and eight groups of tentacles. They differ on three things. ADW calls the bell hemispherical and Mayer a flat lens; Mayer, who describes specimens, was followed. Wikipedia sets the sense organs between the lobes and Mayer in a cleft within each; Mayer again. The count of tentacles is about 800 by Mayer and 1,200 by the other two, 70 to 150 a group. Every one would be a solid mat at the size a scene draws it, so 208 stand for them, and the guide says to give the real number in words.
- _Sea nettle:_ Morandini and Marques 2010 (Zootaxa 2464), by Plazi's treatment; Wikipedia for its colors.
- _Box jellyfish:_ Colin et al. 2013 (PLOS ONE 8(2): e56393), figures 1J and 3, read off the plots by eye. Wikipedia for its tentacles, 150 mm by 5 mm on a 16 cm bell while swimming.
- _Giant green anemone:_ Wikipedia and ADW, 17.5 cm wide, 30 tall, 25 across the crown. These are its largest figures, taken as one animal's.
- _Beadlet:_ MarLIN, species 1561, and ADW. The beads are blue acrorhagi.
- _Hydra:_ Wikipedia's genus article, 10 mm by 1 mm and 4 to 8 tentacles; ADW for where this species buds.

**Judged, not measured:** the lion's mane's bell (0.24, since Mayer says flat and gives no height) and its squeeze; the nettle's squeeze; the box jellyfish's manubrium (0.65 of the bell's height; a relative's, _Chironex yamaguchii_, is two thirds to three quarters, Lewis and Bentlage 2009); the beadlet's width as a number; the thickness of the jelly and of an anemone's walls; the lengths of anemone tentacles, fitted to the crown; six tentacles and one bud on the hydra; each mood's numbers; and every color's exact hex. No source gives the color of the giant green anemone's gonads.

**What looking changed.** Every species was drawn through the component with resvg, labeled with Callouts, in dark and light, in each mood and view and through its counts, then enlarged at the margin, the joints and the overlaps.

- _The box's crown had a corner,_ from an iteration that did not settle. It is solved by bisection.
- _A box jellyfish swelled as it squeezed._ Its height is now held against its margin's width, which is what narrows.
- _Labels pointed at the wrong thing_ in a cut anemone: the layers were drawn as full shapes one over another, so a label on the jelly landed on a gonad. Each is drawn as the wall it is. The pedal disc's label landed halfway up the column for the same reason.
- _The clefts of a moon jelly's margin were straight-sided,_ and are drawn round.
- _Swimming, a nettle's tentacles crossed_ behind it, the squeeze's swing added to the stream's. Water streaming past now damps the swing.
- _A cartoon outline buried the tentacles,_ wider than what it outlined. Threads thinner than that line take none, as whiskers do.
- _A withdrawn hydra had ears,_ tentacles shrunk in length and not in shape. They are round buds.
- _Animating a count drew the animal anew every frame_ (2026-12-16). The frame-cost check read, between a show's frames at 0.2 and 0.8 of the count: `pulse` 3.1 to 25.2 ms of a phone's 4 (33 of its 36 shows over), `contract` 8.0 to 11.8 ms (all 18 over) and `feed` 7.1 to 11.8 ms (all 24 over); the guide's jelly 9.3 ms. Three things change it.
  - A meal moves one tentacle, its neighbors on an anemone's inner ring, the mouth and the morsel. A polyp is now drawn from itself fasting, in a part kept apart from `feed` (`fasting`, `fed`): a frame solves again only the tentacles that bend, and every other piece is the same object it was, so what is drawn from it (a thread's outline, the column's body, a section's walls and mesenteries) is drawn once for it (`once`). The bend that brings the feeder to the mouth was for a while searched for once and kept; that was a pose kept, and it is searched for each frame again (2026-12-17). `feed` read 0.04 to 0.5 ms.
  - Nothing of a medusa holds still through a pulse, nor of a polyp through a flinch: the bell squeezes or the column shortens, and every tentacle and arm follows with a lag down its length, or draws in. So the parts are drawn with what the eye can tell apart and no more. A line keeps a sampled point only where it stands more than 0.004 of the drawing's units off the chord between the points kept beside it (a third of a pixel on a bell 160 px across; the Douglas-Peucker simplification Plant uses, now in path.ts, measured to the chord so a thread that comes back toward its root keeps its far end), and a smooth curve keeps more wherever the curve through those passes further than that from a point between them (`P.fitted`). A tentacle that tapers less than that tolerance is drawn as a line down its middle, a line having one edge where a filled thread has two: the moon jelly's and the lion's mane's, not the guide jelly's, whose taper is 0.0043. A round tube, a hydra's tentacle or a bud, was a capsule of fourteen points to each of its 34 steps; it is now a chain of pieces between the steps kept, whose sides bend with the curve and meet the next piece on the same line across, heading the same way, each ending in a true half circle of two cubics, and a capsule where it curls tighter than it is wide (`sweptPath`, strand.ts). Kept with straight sides, its corners showed where the steps were dropped. What moves rigidly is kept and moved: a bead or a sense organ is one shape set in place, and a tubercle is an ellipse of two cubics, within 2% of its radius.
  - Kept outlines moved as chains of short segments, each turned, were weighed for the arms and declined. Every segment is a mark: a sea nettle's four arms alone would be some 360 marks, each reckoned with by every label laid out beside them, which is why a fringe is one mark to a ring and tone. And a segment's seam opens where the bend changes from the one it was drawn at.
  - The readings now: `pulse` 0.9 to 9.5 ms (12 of 36 over), `contract` 0.3 to 4.9 ms (9 over) and `feed` 0.04 to 0.5 ms (none). The guide's jelly reads 3.8 ms, so it needs neither fewer tentacles nor a simpler form; the moon jelly reads at most 2.5, the box jellyfish 3.6, the hydra 1.2. Over: the lion's mane's six whole shows (4.5 to 9.5 ms), whose 208 tentacles each carry their own wave, about 18 points apiece, 23,000 numbers; the sea nettle's six (6.3 to 7.7 ms), whose four coiled arms carry 33 folds to an edge, 13,000; and the two anemones flinching (4.4 to 4.9 ms), 120 or 168 tentacles each a ribbon of 8 steps that keeps nearly all its points, and the giant green's 560 tubercles riding the column, each to its own point. That is the detail itself.
  - The drawings change by design, within the tolerance. Drawn black in a frame 800 pixels wide that the figure fills, at every 0.05 of the count in each of the 78 pairs of a show and its count, every mark lies within 2 pixels of where it was, at any coverage; the farthest are the moon jelly's hair tentacles, whose tips now end in a line's round cap where the thread came to a point. At rest 32 of the drawing digest's 904 drawings change, the seven species' shows and the component's, each within 2 pixels; Plant's and every other drawing are identical. The callouts corpus, laid out on outlines that moved: 84 warnings where there were 86, crossings 42 as before, but the sea nettle's farthest label moves from 5.6 to 6.0 and the moon jelly's crossings from 2 to 4. Masks cut at half ink are not a measure here: a line a pixel wide falls in and out of them as it moves a fraction of a pixel.

**Labels on a sea nettle took 12 seconds for six, and now take 1.6 for all fourteen** (three for the lion's mane, the slowest; measured as processor time on a loaded computer). Two causes, both repaired where they were. Each of a lion's mane's 208 tentacles was a mark of its own, and every label is laid out against every mark; a fringe is now a mark to each ring and tone. And Callouts measured whether the same thin line runs along the same shape for every route it tried, a frilled arm's thousand points against a bell's edge each time. `liningOf` in `lint.ts` remembers its answer for each pair. It changes no layout: main's 358 in the Callouts corpus, a species' labels and an anatomy figure's alike, are drawn the same to the last digit.

**A colored bell hides what is in it.** With every part labeled, the lion's mane and the nettle are warned that the stomach, the gonads and the underside can't be seen from outside. That is true of the animals as drawn, so the guide says to label those where the bell is cut in half.

**Goldens.** 574 digests by `drawingDigest` match main: its 90 species at rest, facing left, alert and from above, Cephalopod's moods and counts, and its standard components with no props. The only new ones are Cnidarian's 29.

**Search.** "Jellyfish", "jellies", "sea jellies", "box jellyfish", "sea anemone", "anemone", "hydra", "cnidarian" and their plurals find them. NCBI names the groups "jellyfishes" and the hydras only in Latin, so the taxa table gains the everyday words for four groups.

**The guide.** A page of its own, figures/jellyfish ("JELLYFISH AND ANEMONES"), naming no species. The manual did not grow.

## 2026-12-15: Annelid, earthworms, a leech, a ragworm, a lugworm and a fan worm (step 5b)

Annelid (`scene/src/annelid.ts`) draws a segmented worm (`form`): an earthworm, a leech, a ragworm, a lugworm or a fan worm. The species are the common earthworm, the red wiggler, the medicinal leech, the ragworm, the lugworm and the peacock worm.

**One component, five forms.** Every annelid is one plan: a tube of segments between the prostomium, the lobe over the mouth, and the pygidium round the anus, each segment a compartment of the coelom with its own nephridia and ganglion. That is what a lesson on worms teaches, and it is what one component draws well: a spine of stations in 3D (`tube.ts`), two to a segment, each with an elliptical cross-section. Lengths along it are material, segment k running from k to k + 1, so a segment drawn longer is drawn thinner, and the count of segments never changes. What differs between the forms is what each segment carries (setae, annuli, parapodia, gills, a crown) and how the segments move.

**What it draws well, and what it refuses.** It draws the five forms from the side and from above, a cut across one segment of an earthworm, a leech or a ragworm, and a cut along the front of an earthworm or a ragworm. It refuses, naming the prop:

- _a cut of a lugworm or a fan worm,_ whose insides no source used here describes; cut an earthworm, a leech or a ragworm instead;
- _a leech cut along,_ a flat body without septa, which cut down its midline is a thin strip that shows nothing well: cut it across;
- _a ragworm cut along while it swims,_ since its bends leave the plane of the cut;
- _a section from above,_ a fan worm out of its tube from above, a leech with other than 33 segments, a clitellum or gills outside the worm's segments, and every prop of another form (a crawl on a leech, gills on an earthworm), each in words saying what the form does instead.

Left out: the Christmas tree worm (its crown is two spirals on a calcareous tube, a form of its own); tube worms of the vents (no mouth or gut, so not this plan's anatomy); scale worms (elytra); the echiurans and sipunculans, which have lost their segments; and the worms that are not annelids at all.

**It shares the 3D tube** the other bodies on a spine use (`tube.ts`: frames, projection, the surface at an angle) and the threads of Cephalopod and Cnidarian (`strand.ts`), for a ragworm's palps and cirri and a fan worm's radioles. No shared drawing code changed.

**The contract.**

- _Forms._ An earthworm takes `clitellum` and `tubercles` (first and last segment), `prostomium` (tanylobic or epilobic) and `bands`; a leech `eyes`, `stripes` and `spots`; a lugworm `chaetigers`, `gills` and `annuli`; a fan worm `thorax`, `radioles` and `tube`. All take `segments`, `proportions` and colors.
- _Views._ The side and above. `section`: `"across"` (one segment, picked by `cut`, drawn about two units wide) and `"along"` (the front, to segment `cut`, drawn as long as the worm). A cut through a moving body is honest: a segment cut while squeezed is drawn as thick as the squeeze makes it, its setae out.
- _Counts,_ at rest on whole numbers: `crawl` (an earthworm), `loop` (a leech), `swim` (a ragworm), `irrigate` (a lugworm), `retract` (a fan worm).
- _Moods,_ states made of numbers each also a prop (`shorten`, `raise`, `evert`, `withdraw`, `wave`): an earthworm calm, probing or contracted; a leech calm, questing or contracted; a ragworm calm, swimming or feeding; a lugworm calm, feeding or contracted; a fan worm calm or withdrawn.

**The motion, and where it comes from.**

- _A crawl_ is one wave of peristalsis to a stride, running from head to tail. Each segment is first drawn long and thin, then short and thick, and anchored by its setae (Quillin 1999). The wave is a stretch and a squeeze of equal size, so the body's length holds to a hundredth of a unit, and each segment keeps its volume. The anchored segments do not slip, so a stride carries the worm 0.153 of its length, carried in the drawing and set back at each whole count. The stride, the wave's width (a third of the body) and its strain (0.3) are judged.
- _A loop_ arches the leech by an angle of 1.9 sin(2πu) radians along it, flat at both ends. The front sucker holds while the hind one is brought up to it, then the hind one holds while the front reaches on (ADW: it moves by looping between its suckers). The arch's chord is the length times J0(1.9), so a stride is 0.72 of its length. Both suckers stay on the ground through it, the body tipped about its head so they do.
- _A swim_ is a lateral wave that runs from tail to head, the way the worm swims, with the parapodia paddling in a wave with it (Gemmell, Colin and Costello 2024, Scientific Reports 14, doi:10.1038/s41598-024-70999-y: in swimming polychaetes the body wave runs the way the animal swims). The power stroke on the bend's convex side is judged.
- _An irrigation_ is the crawl's wave run from tail to head with the body staying put (MarLIN: peristaltic contractions from the tail to the head).
- _A retreat_ is fast in, a tenth of the count, held, then out slowly (Wikipedia: the crown retracts quickly at motion or shadow). The radioles keep their length, close and sink below the rim; a crown wholly in the tube is not drawn.

**Reference, then drawn.** Length over width at rest, widest diameter; counts as given.

| species          | NCBI   | measure                | reference                         | drawn                      |
| ---------------- | ------ | ---------------------- | --------------------------------- | -------------------------- |
| common earthworm | 6398   | length over width      | 24, of 90–300 by 6–10 mm          | 24 body, 22.3 at clitellum |
|                  |        | segments               | 120–160                           | 140                        |
|                  |        | clitellum, tubercles   | xxxi, xxxii–xxxvii; xxxiii–xxxvi  | 32–37; 33–36               |
|                  |        | prostomium             | tanylobic                         | tanylobic                  |
| red wiggler      | 6396   | length over width      | 20, of 30–130 by 3–5 mm           | 20 body, 18.7 at clitellum |
|                  |        | segments               | 80–110                            | 95                         |
|                  |        | clitellum, tubercles   | xxiv, xxv, xxvi–xxxii; xxviii–xxx | 26–32; 28–30               |
| medicinal leech  | 6421   | length over width      | 12 (120 by 10 mm)                 | 12.0                       |
|                  |        | segments, sucker       | 33, the last 7                    | 26 in rings, 7 in sucker   |
|                  |        | annuli                 | 102                               | 102                        |
|                  |        | eyes                   | 5 pairs                           | 5 pairs                    |
| ragworm          | 126592 | segments               | 90–120                            | 100                        |
|                  |        | eyes, antennae, cirri  | 4, 2, 4 pairs                     | 4, 2, 4 pairs              |
|                  |        | anal cirri             | 2                                 | 2                          |
| lugworm          | 6344   | length over width      | 13 (13 cm by 1 cm)                | 13.0                       |
|                  |        | chaetigers, with gills | 19, the last 13                   | 19, 7–19                   |
|                  |        | annuli to a segment    | 5                                 | 5                          |
| peacock worm     | 51259  | length over width      | 75 (30 cm by 4 mm)                | 76.9                       |
|                  |        | tube above the sand    | to 10 cm of 30, 0.33              | 0.330                      |
|                  |        | radioles in each fan   | 8–45                              | 24                         |

The references:

- _Earthworms:_ E-Fauna BC, after Reynolds 1977, for both: length, diameter, segments, prostomium, clitellum, tubercula pubertatis, setae and color; the length over width is the ratio of the ranges' midpoints. Wikipedia gives the common earthworm 110–200 mm by 7–10 mm and 120–170 segments; E-Fauna's, after Reynolds, was followed for both species alike. Where the clitellum starts on one of several segments (xxxi or xxxii; xxiv, xxv or xxvi), the last of them was drawn, so the clitellum covers the segments all agree on. Fox's Invertebrate Anatomy OnLine for the inside: four pairs of setae, the gut by segment, five pairs of hearts, the brain in segment 3, the body wall's layers, chloragogen, the three vessels.
- _Medicinal leech:_ Šatkauskienė and Rutkauskaitė-Sucilienė 2022 (Zootaxa 5115) for its size, colors and eyes; ADW for its stripes and looping; Wikipedia's "Leech" for its annuli, coelomic channels and the anus above the sucker; Fox's Haemopis page for the body wall and channels. The sources count the segments as 32 (Wikipedia), 33 (Fox) or 33 or 34 (ADW). Fox's 33 was followed, the count two of the three give, and Fox alone splits it, 26 and 7.
- _Ragworm:_ MarLIN species 1426 for its head, part by part, its segments and colors; Wikipedia for its parapodia and jaws. MarLIN gives it 6–12 cm and Wikipedia up to 10, and neither gives its width. Fox's Nereis page for the parapodium's lobes, aciculae and chaetae, the jaws, the anal cirri, the muscle bundles, the septa and the foregut.
- _Lugworm:_ MarLIN species 1402 for its chaetigers, gills, annuli, head and pumping; Wikipedia for 13 cm by 1 cm and its colors by region, blackish-red head, red middle and yellowish-red tail. MarLIN lists other colors (pink, green, brown, black); Wikipedia's set was followed as one animal's.
- _Peacock worm:_ MarLIN species 1717 for its size, tube, colors and crown; Wikipedia for its segments, radioles and retreat. MarLIN gives 30 cm and Wikipedia 10–25; MarLIN's, the one given with a width, was followed. Of MarLIN's two body colors, yellowish orange or grayish purple, the first was drawn.

**Judged, not measured:** the ragworm's width (no source gives it; 20 times its width) and depth; a leech's depth (half its width) and how its annuli fall at its ends, chosen to make Wikipedia's 102; the eyes' places along the head; the lugworm's segment count (60) and its tail's share of its length (0.35), its gills' size and its proboscis; the peacock worm's crown length (0.12 of the worm, no source gives it), its tube's width and color, and its segment count within 100–600; how far an earthworm's tail flattens; the crop and gizzard's spans in segments (Fox gives the crop at "about 12"); the elevation each form is seen from; every mood's numbers and every color's exact hex.

**What looking changed.** Every species was drawn through the component with resvg, labeled with Callouts, in dark and light, in each mood, through its count, from the side and above and cut where it is cut, then enlarged at the head, the clitellum, the tail, the parapodia and the joins, each cell in the camera's own frame.

- _The crawl's wave ran the wrong way round:_ each segment was squeezed before it was stretched. Quillin has the head reach out first, so the wave's tailward half is now the long one.
- _Setae were drawn as legs,_ long dark strokes under the belly. They are short points, out farther on a gripping segment.
- _A ragworm's parapodia merged into a solid band,_ the two lobes of each too fat. They are thin lobes, with their chaetae drawn over them, so the fringe reads from the side and from above.
- _A lugworm's gills were red spikes,_ branched only round the body's axis, which the side view flattens to a line. They branch along the body, into tufts.
- _A lugworm's papillae were a line of dots,_ two golden sequences that were one. They are scattered.
- _The leech's front sucker stood out ahead of its head like a second head,_ and its hind sucker behind its tail. Both are under the body, as they grip.
- _A looping leech's front sucker floated_ over the ground. The body is tipped about its head so both suckers touch.
- _Colors met in hard straight edges:_ the belly's, the tail's and the lugworm's regions. Each shades over a few segments, and the belly over the flank.
- _A fan worm's crown floated above its tube._ The worm's neck now rises from the tube to the collar the radioles grow from, and a crown drawn down is clipped at the rim rather than showing through the tube.
- _A cut along ended in a straight cut,_ and now ends in a wavy edge, a piece from a longer whole; and a contracted worm's cut slid off to one side, scaled about a fixed point, and is scaled about its tip.
- _Every worm ended in a square cut,_ its last ring rounded in half a segment, shorter than the worm is thick. The tail rounds over about its own thickness, on stations close enough to draw the curve, and a leech's ends in a dome over its sucker. The anus is drawn within that end, not past it.
- _A cut along labeled a clitellum it did not reach,_ drawn and clipped away. A cut draws only what lies within it.
- _A lugworm's papillae fell in a band_ even after the first repair: the two sequences together made a lattice. They follow the R2 sequence, which fills a square evenly.
- _Crawling, the worm jumped at each whole count_ by the bend's foreshortening. Its anchor is measured from where the rest pose puts it, so a stride ends exactly a stride on.

**Labels.** Labeling every part a frame draws, the search run to its end, takes at most 2.8 seconds of processor time: a ragworm's fifteen at rest, on a computer at a load average of 84. The rest take 0.4 to 2.5. The ragworm took 3.3 at first, against its 200 parapodia of two lobes each, 17,000 points; four steps to each lobe's round end instead of six draw them as smooth and bring it under 3. Callouts is unchanged.

**Goldens.** 603 digests by `drawingDigest` match main's at e2b8615e: its 97 species at rest, facing left, alert and from above, Cephalopod's moods and counts, and its 100 standard components with no props. The only new ones are the six worms' 24 and Annelid's.

**Search.** "Worms", "annelids", "segmented worms", "earthworm", "leech", "ragworm", "clam worm", "lugworm", "fan worm", "feather duster worm" and their plurals, the species' own names and their scientific names find them. NCBI calls the nereidids "sandworms" and names the lugworms and the fan worms only in Latin, so the taxa table gains the English for the annelids and three families, each cited to Wikipedia.

**The guide.** A page of its own, figures/worms ("WORMS"), naming no species. The manual did not change: a body plan costs it nothing.

**Posed from kept shapes** (2026-12-16, #240; the shared helpers in `scene/src/kept-shapes.ts`).

**Removed (2026-12-17).** None of what follows is in the code any more. Its only reason was the frame-cost check's phone budget, and that budget was never measured on a device (notebooks/authoring.md, under the check's budget). So a pose is drawn whole again, exactly, as before 2026-12-16, and `kept-shapes.ts` is gone. The rest of this section is the record of what was built. Every drawing at rest is the same as before the removal; a posed drawing is the exact one these carried shapes stood in for.

- _Every worm's pose cost a phone 6 to 19 ms a frame_ (2026-12-16, #240): by the frame-cost check's own count (`madeEachFrame`), the guide's example, an earthworm crawling, read 9.6 ms (29,930 numbers), and the worst of each pose prop over every show and species read: crawl and raise 11.5 ms (red wiggler), shorten and irrigate 15.9 to 16.3 ms (lugworm), evert, wave and swim 17.6 to 17.7 ms (ragworm), loop 6.0 ms (medicinal leech), withdraw and retract 19.4 ms (peacock worm out of its tube). Every frame drew the whole worm anew: every groove, seta, parapodium, gill and pinnule.
  - _The principle._ The drawing at rest is the truth and stays exactly as it was, digest for digest. It is drawn at its mood's own pose (no pose prop given, every count at 0) in a part kept apart (`keptPart("worm")`) that reads no pose prop: the props it reads are read through a proxy that answers every pose prop as unset, so the part records every other prop it reads and none of the pose's. A frame whose pose is its rest's (its mood's state, each count on a whole number) is that kept drawing itself. Any other pose is applied by posing it: what holds still is taken by identity, and only what moves is drawn again, simplified to a tolerance.
  - _What is kept, what is drawn again._ Each worm is a few dozen elements, every one a whole row of rings (every groove one path, every seta of a side one path, every parapodium of a side one path), so no element moves rigidly when the body bends, and splitting them would change the key paths and the drawing at rest. So: where only the mouth moves (`evert`), the body is kept whole and only the ragworm's pharynx and jaws or the lugworm's proboscis are drawn again, 0.4 ms; where a fan worm's crown moves and its body does not, the tube (`tube`, `tubeTop`) or the bare body is kept and only the crown is drawn again; a crown drawn all the way in (withdraw past about 0.45, most of a retract) is one shape wherever it sits, so it is drawn once in a second kept part (`keptPart("shut")`) and carried down the tube by a translation; a cut across holds still unless its ring's thickness or the ragworm's paddle moves, and a cut along unless the flat body does. Where the body itself moves (crawl, raise, shorten, loop, irrigate, swim, wave), all of it is drawn again, lean.
  - _Lean, and how close._ A posed drawing is drawn by the same functions as the rest, with one switch (`leanly`): every outline's points are thinned (Douglas-Peucker, path.ts's `simplified` measured to the chord) to 0.003 of a unit, about half a pixel on a worm filling a frame 800 wide, before they are smoothed; a smooth outline also keeps the neighbor of each point it turns sharply at (over 25 degrees) and of each point where a long thinned stretch meets a short one (over 2.5 times), because a curve through the thinned points alone leaves such a point along the wrong tangent and bows out past it, 3 to 6 pixels on the earthworm's body and its cut along before this was added. Rings' arcs (grooves, and the ends of every skin patch: bands, belly, dorsum, clitellum, stripes, spots) are drawn as the exact arcs of their ellipses, in cubics of at most 120 degrees, instead of points every 12 degrees; the ragworm's parapodial lobes and the lugworm's gill twigs, each a capsule of a dozen points at rest, are each two cubics through its ends bulging to its flanks.
  - _Readings, worst over species, before → after._ Guide (earthworm crawl) 9.6 → 2.6 ms. crawl: side 11.5 → 3.5, above 10.4 → 2.3, along 4.9 → 2.4, across 2.4 → 2.2 (red wiggler). raise: side 11.5 → 3.5 (red wiggler), above 10.4 → 2.3, along 4.9 → 2.5, across 4.0 → 0.0. shorten: side 15.9 → 3.5 (red wiggler after, lugworm before), feeding 16.3 → 3.5, above 14.8 → 2.9, along 4.9 → 2.4, across 4.0 → 3.1 (leech). irrigate (lugworm): side 15.9 → 3.2, feeding 16.3 → 3.6, above 14.8 → 2.9. loop (leech): side 6.0 → 2.9, above 5.7 → 2.0, across 4.0 → 0.0. evert: 17.7 → 0.4 (ragworm before, lugworm after), across 1.9 → 0.0, along 3.2 → 0.0. swim (ragworm): side 17.6 → 6.0, feeding 17.7 → 6.1, above 16.0 → 5.9, across 1.9 → 1.5. wave (ragworm): 17.6 → 6.0, above 16.0 → 5.9, across 1.9 → 0.0. withdraw (peacock worm): tube 9.9 → 7.2, out of its tube 19.4 → 7.2, above 9.7 → 6.8. retract: tube 10.0 → 7.3, out 19.4 → 7.4, above 9.7 → 6.8.
  - _Still over, until redesigned: the ragworm swimming and the fan worm's crown opening._ Both drew again a fan of hundreds of separate strokes: the ragworm's chaetae, three to each of 196 lobes a side, each a line of 8 numbers, 9,400 numbers a frame before its lobes (5,500) and its body; the peacock worm's pinnules, about 1,500 lines, 12,300 numbers, before its radioles and their bands. 19,100 and 22,600 numbers, 6.0 and 7.2 ms. No tolerance thins a two-point line, and with every stroke of a side in one path no placement carries part of it.
  - _The redesign_ (2026-12-16). The identity rule protects what a transition, a label, a highlight or a callout addresses, not the inner grouping of one path, so each parapodium and each radiole is now elements of its own under the part that names it today, every one carried by its own placement. Every part a label can name keeps its key: `parapodia`, `chaetae`, `radioles`, `pinnules` and the rest stay where they were, and the new elements are their children.
    - _A ragworm's parapodium._ Each lobe is a path of its own under `parapodia/near` (`parapodiaFar/far`), now a group, and each lobe's fan of three chaetae a path of its own under `chaetae/near` (`chaetaeFar/far`), now a group carrying the chaetae's stroke. Keys name the side, the ring and the lobe: `r12n` is the right notopodium of ring 12, `l12v` the left neuropodium. At rest each is drawn as it always was, in place. Posed, a lobe is one of a set of tapered strokes drawn once by aspect (length over root radius, steps of 1.1), placed at its root, turned along its axis and scaled to its radius; the same two cubics a pose drew before, but for a stretch under a twentieth that moves each end by under a twentieth of its radius. A fan is the unit fan drawn once for each degree of turn, placed by a turn and a scale along its own axes after that turn, R·S·R, which makes any linear map. A fan needs one: its three chaetae from one root lie in a plane (to a fortieth of a pixel here), and a plane seen at a slant is sheared. Its width undoes its scale's. Placed by R·S alone, fitted, the chaetae's ends strayed 1.55 px and the silhouette 2.24.
    - _A fan worm's radiole._ Its pinnules, shaft and bands are each a path of its own under `pinnules` (`pinnulesFar`), `near` (`far`) and `nearBands` (`farBands`), each now a group, so the order of drawing holds: every pinnule under every shaft under every band. Keys name the fan and the place in it: `r0` to `r23`, `l0` to `l23` for the peacock worm. Posed, a crown is drawn once at each of nine openings (0, 1/8 … 1) when first needed, kept apart from the pose props (at first a part each, `keptPart("crown<k>")`; now one growing part, below), and each radiole is carried from the crown at the opening nearest its own by the turn and scale (`fitted`, kept-shapes.ts) that take its shaft's edges nearest to where they are now. Fitted by its centerline alone, a radiole seen end on from above has its points in a line and no breadth to fit, and it swelled to 12 px; fitted by the edges either side, 1 px. The pinnules' width undoes the scale's. Which radioles are far and which near is read from the posed crown, as before, and a crown drawn all the way in is still the kept shut crown carried down its tube.
    - _Readings after._ Ragworm: swim 3.31 ms from the side (10,339 numbers), 3.34 feeding, 3.34 from above, 1.47 across; wave 3.47, 3.53 feeding (11,037 numbers), 3.36 from above; every other prop as before. Peacock worm: withdraw and retract 0.27 ms in its tube (855 numbers), 0.25 out of it and from above. A crown drawn once costs 21,300 to 23,000 numbers, 6.8 to 7.3 ms, on the frame that first needs its opening, nine times at most in a whole withdraw; the check counts a kept part only where a prop it reads moves, and these read none.
    - _The crowns, one growing part, drawn before a beat plays_ (2026-12-16, #240). The nine crowns were nine parts kept apart, each drawn in the frame that first needed its opening. The check could not see them, since they read no pose prop, and the frame was 7 ms of a phone's 4, up to nine times in a withdraw. They are now one part kept apart (`keptPart("crowns")`), which holds each crown once a frame asks for it (`crownStep`) and says, from how far `withdraw` and `retract` go in a beat, which steps of opening its frames will ask for (`crownSteps`, through memo.ts's `keepWarm`). The player draws those before the beat plays, and the check counts what a frame adds to the part (notebooks/authoring.md, 2026-12-16). A withdraw from 0 to 1 draws all nine, and a retract over a cycle does too. Played at 60 frames a second after warming, no frame draws a part or adds to one; unwarmed, frames add 22,000 numbers at a time. Every drawing is unchanged: the corpus's 1,121 drawings at rest digest as on origin/main, and so do the peacock worm's 210 posed drawings (five shows, `withdraw` and `retract` at every 0.05). Removed on 2026-12-17 with warming and with posing from kept shapes, whose only reason was a phone budget never measured on a device (notebooks/authoring.md): a posed crown is drawn whole again, exactly.
    - _Silhouettes_ against 808b8c26, every pose prop in every show, every 0.05 and every 0.25 of a count. Ragworm: the whole figure within 2.24 px (swim from above at 1.75, wave from above at 0.8), every other prop 1; its parapodia within 1.41, its chaetae 2.24 (swim at 0.25, wave at 0.8). A chaeta is 0.47 px wide in that frame, drawn at opacity 0.85. Each fan is now a mark of its own, so where two fans' antialiased edges meet the renderer lays one over the other, where one path laid them as one, and an edge pixel falls either side of the silhouette's threshold. Drawn opaque, or four times as wide, the same frames read 1.41. Peacock worm: the whole figure within 1.41 (withdraw out of its tube at 0.2), every part within 1.41.
    - _At rest._ Nine drawings of the corpus change in structure and so in digest: the ragworm from the side, facing left, from above, feeding and out of a tube; the peacock worm in its tube, facing left, from above and out of it. Their silhouettes: the ragworm's identical in every show but from above, where its near parapodia read 1 px; the peacock worm's radioles 1 px, where shafts that meet are laid one over the other as separate marks. The other 1,005 of the 1,014 digests are unchanged. Sheets, dark and light, before and after: pose-sheets/redesign-ragworm, -ragworm-above, -ragworm-close (swim at 0, 0.25, 0.5, drawn large), redesign-peacock, -peacock-bare, -peacock-above, -peacock-close. No difference shows.
  - _The layout box hung on the first pose drawn_ (2026-12-16, found in this work). `annelidBounds` measured the moods and the build's own state, but kept the box under a key without the state, so whichever pose a process drew first fixed the box for every pose after: a ragworm first drawn at wave 0 was 0.6 percent wider than one first drawn at rest, and every part moved 3 px with it in the silhouette check. The box is now measured from the moods alone, as its key says. A build at rest is in one of its moods, so no box at rest changes. A pose driven past every mood (a ragworm's wave at 0) may reach a little past the box, where a box measured from the pose would move as the prop does. A test measures one build first at rest and its twin first posed, and asks for one box.
  - _Small outlines and rings._ A ring of points (every closed outline) is thinned in two halves, split at the point farthest from its first: thinned whole, from its first point round to the one beside it, its chord is next to nothing, and a small ring keeps only two points. An outline less than 8 tolerances across (a leech's or a ragworm's eye, about a pixel) keeps every point: thinned, it lost a third of its area and fell under the silhouette's threshold, 5 pixels off on the leech's eyes before.
  - _Tolerance._ Every species, show and pose prop at every 0.05 (every 0.25 of a count from 0 to 2), drawn by the tree before and after as black silhouettes in an 800-pixel frame and compared by the Hausdorff distance. The whole figure, worst per prop: crawl 1.41 px, raise 1.41, shorten 1.41, irrigate 1.41, wave 1.41, swim 1.0, evert 1.0, loop 1.0, withdraw 1.0, retract 1.0. Each part: within 2 px everywhere but two. The lugworm's gills, 2.24 px at shorten 0.75: each twig is now a lens of two cubics where it was a capsule, and a lens's ends are pointed where a capsule's are round, a third of the twig's end radius, a deliberate difference. The red wiggler's skin, 3.16 px (raise 0.8, crawl 1.75), at the tip of its tail: every element of the skin taken alone is within 1.41 px there (its body within 1), and the gap is where the renderer's anti-aliased edges of a dozen marks overlapping the thin tip add up past the silhouette's threshold in one drawing and not the other, not a shape that strays.
  - _At rest._ Every drawing at rest is identical, digest for digest, in every show: all 48 of the Annelid's among the corpus's 845 drawings.
  - _Tests_ (annelid.test.ts). At rest, in every show and mood, and on a whole count, the frame's drawing is the kept part's drawing itself, and equals the drawing drawn afresh (`drawAnnelid`). Posed, every species, show and pose prop, frame 0.25 after 0.5 and 0.5 after 0.25: the kept part reads no pose prop, and the render builds under 12,500 numbers a frame, with no exception since the redesign (the ragworm's swim and wave and the fan worm's withdraw and retract were held at 19,500 and 23,000 before it). The layout box is the same whichever pose was measured first.
  - _Contact sheets_ (pose-sheets/annelid-*, dark and light): earthworm, red wiggler, leech, ragworm, lugworm, fan worm in its tube and out of it, the earthworm cut along, the leech cut across, the ragworm from above, every moving prop before and after; and close views at 0.25 and 0.5 of the ragworm swimming, the lugworm irrigating and the red wiggler crawling. No difference shows. They were drawn before the last change, the eyes kept whole, which moves nothing larger than a pixel.

## 2026-12-15: Gastropod and Bivalve, snails, slugs, clams, mussels and scallops (step 5b)

Gastropod (`scene/src/gastropod.ts`) draws a snail or a slug (`form`): a land snail, a sea snail, a slug or a nudibranch. Bivalve (`scene/src/bivalve.ts`) draws a clam, a mussel or a scallop, and since a pearl oyster ("a pearl oyster, and how it makes a pearl", below). Both grow their shells from one rule (`scene/src/shell.ts`). The species are the garden snail, the common whelk, the leopard slug, the sea lemon, the hard clam, the blue mussel and the bay scallop.

**Two components, one shell rule.** A snail and a clam share almost nothing a prop, a view, a count, a mood or a part could name. A snail has a head, tentacles and a foot under one coiled shell; a clam has no head, two valves on a hinge, siphons and adductors. Making them one component would make every prop a refusal for half its forms. What the two classes do share is how a shell grows: the mantle's edge adds to the shell's lip, and the shell keeps its shape as it grows by turning as it enlarges. So the rule is shared and the bodies are not. One guide page covers both, because a lesson on molluscs teaches them together.

**The shell model.**

- _A coil_ is the generating curve of the classical growth model: an ellipse (the aperture's section) swept along a logarithmic spiral about an axis. It grows W times a whorl and moves down the axis as it grows. A species is a few measures: whorls; height over width (`shape`); the aperture's height over the shell's; the spire's angle or the growth in a whorl; a siphonal canal; ribs and cords; and handedness. The edge's offset, height and spire translation are solved from these measures by Newton's method from the best of a coarse grid, and the measures are read back off the drawn shell: height and width as projected, the aperture as the opening between the sutures, and the spire's angle over its whorls' shoulders. A measure no shell can meet is refused, naming `shell`.
- _The parts_ are read off the surface. The suture is where each whorl meets the one before. The body whorl is the last turn, and the spire is the turns before it. The aperture is the opening: the outer lip, turned out by `oblique` degrees and thickened into a rim, plus the parietal wall on the whorl before it, with its callus. The columella is the axis where the inner walls meet. Color bands run along the whorls, their edges wandering a little, and pale flecks and streaks break them along the growth lines. Growth lines run across each whorl, and cords run along it. An empty aperture is drawn as a tube going in, lit near the lip and dark where it turns out of sight; with the animal out, its body fills the opening.
- _Handedness._ A left-handed shell is the right-handed one mirrored. Facing left draws the animal from its other side, as a camera would, not as a mirror, so a right-handed shell stays right-handed whichever way the animal faces.
- _A valve_ is the same rule in its other limit: the margin is scaled toward the umbo, the beak, and turned about the hinge axis as it shrinks. So the valve's swell, its beak and its concentric growth lines all come from one spiral. Each species is its outline (an oval clam, a mussel beaked at its front, or a scallop's fan with ears), its height and its width over its length. A scallop also takes its ribs, its ears and the share of the width in its deeper right valve.
- _Ribs_ are relief on the surface, not paint. Each margin point has a crest or a groove, and the surface stands out by it in proportion to its size, so each rib is a rounded ridge from the beak and the margin is waved and lobed where the ribs reach it. The ridges are shaded by their own slopes. Whether the outside or the inside of a valve shows is read off the smooth valve, so a rib's far flank, turned from the viewer, is hidden by the crest before it rather than drawn as a glimpse of the inside.
- _The rate._ The turn's rate is held to no more than half a turn at the beak. A mussel's deep, narrow valve needs more depth than that turn gives, so its margin is bowed out of its plane by a measured stretch.
- _The shells never change shape._ A count moves a shell as one: a snail's shell settles onto the foot as the snail withdraws, and a bivalve's valves turn about the hinge.

**What it draws, and what it refuses.**

- _Gastropod._ It draws from the side and from above. A snail's shell can also be held apex up with its aperture toward the viewer (`"view": "aperture"`, the animal withdrawn and a sea snail's operculum in the opening). It is tipped back 25°, the camera a little below the periphery, as a shell is photographed for its aperture, so the base sweeps round under the opening into the outer lip. `"section": "along"` cuts the shell down its axis: each whorl's section, diminishing up the columella over the dark hollow of the far half, the shell wall and the columella, the gonad in the apex, the digestive gland in the whorls above, the stomach, the mantle cavity with its heart and kidney (and a sea snail's gill), and the head and foot drawn in on the columellar muscle, with the radula.
- _Bivalve._ It draws from the side (the right valve), from above (the hinge between the beaks) and end on. `"section": "open"` lays the animal in its left valve, seen from its right, with:
  - the inside of the valve and a quahog's violet stain;
  - the mantle and its pallial line, with the clam's pallial sinus;
  - the adductors (a scallop's one, with its catch muscle) and the gills;
  - the labial palps, the foot and the visceral mass, or the scallop's gonad and digestive gland;
  - the heart, the hinge teeth, the ligament and the byssus.
- _Refusals._ Each is in words, naming the prop:
  - a shell, bands or a withdrawal for a slug or a nudibranch (a slug's shell is a plate inside its mantle; a nudibranch loses its shell as a larva);
  - a retract for a sea snail, which draws its whole head in instead;
  - gills on a snail, which breathes through its pneumostome;
  - the aperture view or a section of a shell-less form;
  - a section from above, or a section that moves or takes a mood;
  - both `spire` and `expansion` (each follows from the other);
  - a dig for a mussel or a scallop, a swim for a clam, eyes on any bivalve but a scallop, rays on any but a scallop or a pearl oyster, a byssus on any but a mussel or a pearl oyster;
  - siphons or a foot on a scallop; a beak's place given to a mussel or a scallop; ears or a cup on a clam or a mussel.

Left out:

- _Chitons:_ eight plates in a girdle, a plan of their own.
- _Tusk shells._
- _Limpets:_ a cap, with no coil for the rule to show.
- _Conchs and cowries:_ a conch's flared lip and a cowrie's involute shell, which wraps its own spire, are beyond an edge of one ellipse.
- _Cephalopods:_ they have their own plan.

**The contract.**

- _Forms and their props._ A snail or a sea snail takes `shell`, `bands` and `flecked`. A slug takes `spots` and `stripes`. A nudibranch takes `tubercles`, `spots` and `gills`, the plumes in its ring. All take `proportions`: shell, width, height, mantle, tentacles, siphon and gills, each over the length. A bivalve takes `shell` (height, width, umbo, ribs, ears, cup), `eyes`, `byssus`, `rays`, and `proportions` for its siphons and foot. Every form takes colors.
- _Counts,_ at rest on whole numbers:
  - `glide`, any snail or slug: waves run forward along a land snail's or slug's sole, and it moves on a tenth of its length a count;
  - `withdraw`, a snail or a sea snail: fast in, a fifth of the count, then slowly out; a sea snail closes its operculum;
  - `retract`: a land snail's or slug's tentacles, or a nudibranch's rhinophores and gills;
  - `close`, any bivalve: snapped shut in an eighth, held, then slowly open;
  - `dig`, a clam: the foot probes down, its tip swells to anchor, and the shell is pulled down to it, rocking;
  - `swim`, a scallop: a clap shut in a fifth, open over the rest, moving off gape first.
- _Moods,_ made of numbers that are each also a prop (`extend`, `tentacles`, `raise`; `gape`, `siphons`, `foot`):
  - a snail or a sea snail: calm, alert or withdrawn;
  - a slug: calm, alert or contracted;
  - a nudibranch: calm or contracted;
  - a clam: calm, feeding, digging or closed;
  - a mussel: calm, feeding or closed;
  - a scallop: calm or closed.

**Reference, then drawn.** The shells are measured as drawn. A gastropod's height and width are its projected outline, and its aperture runs between the sutures. A valve's length is its longest caliper, its height is across that, and its width is both valves' depth together.

| species      | NCBI    | measure                      | reference                              | drawn        |
| ------------ | ------- | ---------------------------- | -------------------------------------- | ------------ |
| garden snail | 6535    | height over width            | 0.92, of 25–35 by 25–40 mm             | 0.92         |
|              |         | whorls; coil                 | 4–5; almost always right               | 4.5; right   |
| common whelk | 37541   | height over width            | 1.736 (72.44 by 41.74 mm)              | 1.735        |
|              |         | aperture over height         | 0.497 (35.99 of 72.44 mm)              | 0.497        |
|              |         | whorls                       | 7–8                                    | 7.5          |
| leopard slug | 146086  | shield over length           | about a third                          | 0.33         |
| sea lemon    | 1677693 | gills                        | 8–9                                    | 9            |
| hard clam    | 6596    | height, width over length    | 0.845, 0.529 (89.65 by 75.76 by 47.40) | 0.827, 0.522 |
| blue mussel  | 6550    | height, width over length    | 0.556, 0.435 (L = 1.8 H = 2.3 W)       | 0.561, 0.427 |
| bay scallop  | 31199   | height, width over length    | 0.943, 0.425 (L/H 1.06; W/H 0.21+0.24) | 0.952, 0.411 |
|              |         | right valve's share of width | 0.533 (0.24 of 0.45)                   | 0.533        |
|              |         | ribs; eyes                   | 16–20; 30–40                           | 17; 36       |

The valves are drawn within 2.5 percent of their length of the cited ratios. The margin is a smooth curve through the ratios, and its spiral sets its depth, so the ratios are its targets, not its knots. The tests hold all three to that tolerance.

The references:

- _Garden snail:_ Wikipedia ("Cornu aspersum") for its size, whorls, coiling, the oblique aperture with its whitish reflected lip, the interrupted brown bands, the brownish-gray body and its four tentacles. The height over width is the ratio of the ranges' midpoints.
- _Common whelk:_
  - Magnúsdóttir and others 2018 (Ecology and Evolution 8(9), CC BY 4.0), Table 2, site B1, for the shell's height, width and aperture;
  - MarLIN species 1560 for its whorls, its yellowish brown and the short, wide siphonal canal;
  - Wikipedia for the wavy axial folds crossed by spiral lines, the white aperture and the arched outer lip;
  - ADW for the operculum on the foot, the siphon and the two cephalic tentacles.

  MarLIN gives the whelk up to 10 cm by 6 cm, a ratio of 1.67. The measured site mean was followed: it is a population's measure, with the aperture alongside, and the maximum is not.

- _Leopard slug:_ Wikipedia ("Limax maximus") for its size, the shield a third of its length, the pneumostome behind the shield's midpoint, the short keel, the long slender tentacles, its colors and its markings, and the sole's ash color.
- _Sea lemon:_ MarLIN species 1856 for the size, the tubercles, the mottled yellow and the ring of eight or nine tripinnate gills; Wikipedia for the oval body and the short, conical rhinophores.
- _Hard clam:_ Heekenda and others 2020 (Journal of Shellfish Research 39(3)), Table 1, the 28 wild clams of Harpswell, Maine, for length, height and width. ADW for the dirty white or gray outside, the white inside with violet near the umbo, the concentric lines, the siphons and the foot.
- _Blue mussel:_ Alunno-Bruscia, Bourget and Fréchette 2001 (MEPS 219) for its proportions (length 1.8 times its height and 2.3 times its width). ADW for its purple, blue or dark brown, the pearl-white inside, the posterior adductor much larger than the anterior, the brown byssal threads and the whitish or yellow mantle.
- _Bay scallop:_
  - Marelli and others 1997 (The Nautilus 110(2)), Table 1, after Clarke 1965, for its ribs, its length over height and each valve's width;
  - Fox's Invertebrate Anatomy OnLine for the adductor and its catch muscle, the stalked eyes and the tentacles, the deeper right valve it lies on, the jet out beside the hinge that moves it gape first, the gills, the palps and the reduced foot;
  - the Chesapeake Bay Program for 30 to 40 blue eyes.

**Judged, not measured:**

- the garden snail's aperture share (0.72, from a museum photograph; checked again below) and growth per whorl (2.1, from photographs of its apex);
- how far a shell held to its aperture is tipped back (25°);
- how high a scallop's rib stands (1.8 percent of the valve's length at the margin), and how far the margin lobes with it;
- the whelk's spire angle (53°, from a museum photograph) and its canal's length;
- how far each lip leans ahead;
- the shell's height over the animal's length, and the angle each shell is carried at, from photographs;
- the bodies' widths, heights and tentacle lengths;
- the slug's stripes (two streaks a side, since Wikipedia says only "streaked or spotted");
- the bivalves' gapes and strides;
- the beak's place along a clam;
- the scallop's notch under its front ear, and its colors (no source used gives the bay scallop's);
- the organs' places in a section;
- every mood's numbers and every color's exact hex.

The whelk's body is pale with no cited color (ADW says only "marbled").

**What looking changed.** Every species was drawn through the component with resvg, labeled with Callouts, in dark and light, in each mood, through its counts, in every view and cut. Each was then drawn enlarged at the aperture, the suture, the hinge and beak, the mantle edge, the tentacles, the gills, and where the foot meets the shell, each cell in the camera's own frame.

- _The whelk would not solve:_ Newton from a fixed start found nothing. It starts from the best of a coarse grid, and the suture's crossing is found as the nearest point, not by a sign change.
- _Regions came out blocky,_ each column's longest run joined to the next. Fields are read off the sampled grid with their zero crossings interpolated, an outline breaks where it jumps, and the ends are rounded along the surface.
- _The normals pointed inward,_ so the aperture drew as if seen through the shell and the back view lost its body whorl.
- _A mussel's beak coiled,_ its margin above its hinge. The turn runs the right way, and the rate is held to half a turn at the beak, with the depth made up by bowing the margin. Its outline was redrawn so its long axis tilts 36.5° from the hinge, as a mussel's does.
- _The opened mussel's organs fell outside its valve,_ placed by fractions of a frame its tilt had turned. Each is placed in the valve as drawn, and drawn in toward the middle where a narrow beak would leave it outside.
- _The ligament stuck out from the opened valve_ as a straight line from the beak. It runs back along the dorsal margin.
- _The beak was a disc_ that reached past a mussel's pointed valve. It is the valve itself near its tip.
- _A snail's lip ran down through its foot._ The shell rests on the foot's back, so the foot's near flank, its sole and their waves are drawn over the shell's lowest whorl.
- _The pedal waves were boxes on the sole,_ and are soft ovals.
- _The flecks on a garden snail's bands were rectangles,_ breaking faster along the whorl than the grid was sampled. They break at a third of that rate, so each fleck spans several columns.
- _A sea lemon's gills' label pointed at the gap in its ring;_ it points at the nearest plume.

A second look, each against a photograph or a plate:

- _The garden snail's bands read as a checkerboard,_ every band broken at the same places by rectangles. A band is now broken by narrow pale streaks along the growth lines, at uneven intervals, their edges ragged and some crossing one band and not the next, and the band's own edges wander. Checked against the shell photographs of Horsák and others (sav.sk, the apical view) and Commons "Cornu aspersum 01.JPG".
- _The mantle collar read as a thick gray strap_ across the aperture. It is a thin rim just inside the lip, drawn in front only when the opening faces the viewer, and the body fills the opening when the snail is out. Carried as photographed, with the aperture down on the foot (below), the collar shows only where it rims the body just under the lip's edge, along the shell's outline, and the pneumostome lies on it there. The pneumostome is smaller. Checked against Commons "Helix aspersa, Richmond Park.jpg".
- _The garden snail held to its aperture showed a large oval hanging below the body whorl._ The camera was level with the shell's middle. A museum photograph, Commons "Helix aspersa Sinistra MHNT.CON.2002.767.768.jpg" (MHNT, 1 cm scale), is taken from below the periphery: turned axis upright, its height over width reads 0.79 against the species' 0.92, a view about 30° from below. Tipped back 25°, the base sweeps under the opening and the outer lip continues the body whorl's outline, as in the photograph and in "Cornu aspersum 01.JPG". The empty opening is drawn as a tube going in. The aperture share was checked on the same photograph: from the lip's upper junction to the basal lip is 0.70 of the height as photographed. The model drawn at 30° from below reads 0.665 at the judged 0.72, so the judgment stands.
- _Facing left, the snail read as a lumpy dome and the whelk as a wedge spiking to the ground._ The shells were carried with their axes too low, so from the left a snail showed its base's spiral and a whelk the far side of its aperture's lower end. Photographs of each crawling to the viewer's left set the carriage:
  - a snail's apex up 60° and back 20° from its right (Commons, the "Cornu aspersum locomotion" series), a carriage the snail now keeps from its left and from above (below);
  - a whelk's spire straight back, raised 12° (Commons "Buccinum undatum (Baltic Sea - Little Belt).jpg" and "Buccinum undatum1.jpg").

  From the left the snail is now a dome with its bands in arcs, and the whelk's canal points forward over the head where the siphon leaves it. The canal now grows in over the last sixth of a whorl, not a third, so it is a notch at the lip rather than a keel along the base. Handedness is unchanged; nothing is mirrored.

- _From its right, the snail's aperture read as an open trapdoor,_ a large flap of body color in a pale rim between the shell and the body. The carriage that set the dome from the left turned the aperture toward a viewer on the right. No one carriage of the drawn shell matches photographs from both sides: one that sets the aperture down on the foot shows the shell's base from the left. From its right, the snail now carries its shell as Commons "Cornu aspersum 2.jpg" shows it: the spiral facing out, its apex up 10° and back 15°, and the aperture down on the foot. The lip is an edge along the shell's foot where the body leaves it. Behind the shell, the body runs up into the aperture, so no gap shows between them. From its left and from above, the axis stays raised 60°. Drawn in, the snail sets its shell down on its aperture with the spiral to its right, as in Commons "Cornu aspersum - September 2023 - Sarah Stierch 02.jpg", a snail all but withdrawn and seen from the side: no aperture shows, only the lip's edge at its foot. Before, the withdrawn shell showed its empty opening as a large brown oval.
- _The scallop's ribs looked like streaks, and its margin teeth were jagged,_ painted bands over a smooth valve with a margin crenulated in its plane. The ribs are relief (above), and the margin is drawn from them. Checked against Commons "Argopecten irradians.jpg", a live bay scallop gaping, and "Argopecten irradians 01.jpg", a valve from each side and its hinge.
- _The opened clam was crowded,_ its organs overlapping at story size. They are smaller and placed where Fox's Invertebrate Anatomy OnLine (Mercenaria) puts them: the adductors at their ends, the heart just below the hinge, the visceral mass bulging in the middle, and the foot on its ventral midline ahead. The long, leaflike gill lies nearest the viewer, from the palps at its front back to the siphons, the inhalant below the exhalant.
- _The snail's cut read as stacked circles,_ each whorl a filled disc in a thick ring. The walls are thinner, and each whorl's organ sits inside a lighter rim of the mantle. The mantle cavity is a chamber under the mantle's roof, over the head-foot drawn in. Each section is its ellipse less the turn before it on the same side: a later whorl is pressed on the earlier one, and the two share its wall. Its inner side is pressed flat on the columella, which the inner walls make. Behind the cut, the far half's hollow inside is drawn dark, each turn's edge swept to the next, so the sections read as one shell diminishing up its columella. Checked against the plate of a Helix shell sectioned from apex to base in Galloway's Textbook of Zoology (1915; ClipArt ETC 48194), whose sections are D-shapes pressed together along shared walls. The model's whorls grow faster than the plate's, by the species' measured expansion, so each presses less far into the one before.
- _The suture vanished from a shell seen from below its shoulder._ It is drawn where either whorl it parts faces the viewer.
- _From above, a small pale notch showed at the aperture's end._ Where a column of the sampled surface faced the viewer in two runs, the whorl's top and its base seen past the lip, only the longer run was kept, so the base dropped out over a few columns. Each run is now kept and joined to the run it overlaps in the column before.
- _The hard clam's valve showed a hard-edged dark wedge,_ labeled the inside of the valve, in every side view, closed too. Its shade was one region of one tone. The near valve's inside was also drawn over the far valve where its margin turns from the viewer. The shade and the light now deepen in steps, four and three, each laid over the last, so the turn from light has no edge. The inside of a valve is drawn only while the valves part, under the far valve, so it shows only past the other's margin; closed, none shows. The mussel is drawn the same way.

**Labels.** Labeling every part a species lists, through `scripts/callouts-corpus.ts` with Callouts as of 1652030c, takes at most 1.8 seconds of processor time, on a computer at a load average near 40: the bay scallop at rest, its 13 parts, its ribbed valves the most for the leaders to clear. The whelk and the garden snail take 1.2; the rest take under 0.7. The leaders' warnings, two or three a figure, are where a label must cross a shell to reach a part inside its opening. Callouts is unchanged, and the shared files this touched (the catalog's sources, the species tables, the standard components) move no layout: `callouts-corpus.ts compare` finds main's 395 layouts at 1652030c drawn identically.

**Goldens.** 628 digests by `drawingDigest` match main's at 1652030c: its 103 species at rest, facing left, alert and from above, Cephalopod's moods and counts, and its 101 standard components with no props. The only new ones are the seven species' 28 and the two components'.

**Search.** These find them: "snail", "snails", "land snail", "sea snail", "whelk", "slug", "slugs", "sea slug", "nudibranch", "clam", "clams", "quahog", "mussel", "scallop", "seashells", "gastropods", "bivalves", "mollusks", their plurals, and the species' own and scientific names. NCBI names the bivalves, the land snails and the gastropods. The taxa table gains, each cited to Wikipedia:

- clams and seashells, for Bivalvia;
- sea snails and seashells, for Neogastropoda;
- whelks, slugs, nudibranchs and sea slugs, mussels, scallops and quahogs.

"Snails" is not given to the gastropods as a whole: a sea lemon would then be found as a snail. A slug is a land snail to NCBI, so it comes second, after the garden snail. Two catalog tests changed on purpose. Mollusks are now the cephalopods and these seven. "Ape" still finds the four apes first, but a garden snail's "aperture" begins with the word, so the test asks for the first four.

**The guide.** A page of its own, figures/snails ("SNAILS AND CLAMS"), naming no species. The manual did not change.

**Posed from kept shapes** (2026-12-16, #240; the shared helpers in `scene/src/kept-shapes.ts`).

**Removed (2026-12-17).** None of what follows is in the code any more. Its only reason was the frame-cost check's phone budget, and that budget was never measured on a device (notebooks/authoring.md, under the check's budget). So a pose is drawn whole again, exactly, as before 2026-12-16, and `kept-shapes.ts` is gone. The rest of this section is the record of what was built. Every drawing at rest is the same as before the removal; a posed drawing is the exact one these carried shapes stood in for.

- _Animating a snail cost a phone 37 to 39 ms a frame_ (2026-12-16, #240): by the frame-cost check's own count (`madeEachFrame`), every pose prop drew the whole animal again every frame, the shell with it, and the shell is most of a snail: the common whelk's 111,000 numbers, the garden snail's 49,000, against 4,000 to 7,000 for the soft body. The guide's example, a garden snail gliding, read 15.1 ms (47,290 numbers). `extend`, `tentacles`, `raise`, `glide` and `withdraw` read 36.8 ms from the side and 39.0 from above (the common whelk), 29.6 with the aperture toward the viewer and 20.0 cut along; `retract` read 17.1 ms (the garden snail). Facing left, and in the alert mood, read the same.
  - _The principle._ The animal in its mood's own pose, its counts at rest, is the reference drawing, and it is exactly the drawing it was. It is drawn in a part kept apart (`keptPart`, "body") that reads none of the pose props, with every other prop read by its name. A part is drawn again only when a prop it read changes. Spreading the props reads which props were given as well (memo.ts's `inputKeys`, 2026-12-16), so a prop absent when the part was drawn (a mood, a color) draws it again when a later show gives it. Every pose, still or moving, is the reference posed. What holds its shape is carried, and only what bends is drawn again, with only the points it needs. The drawing is one function of its props: a still pose and a frame of an animated one are drawn alike. The shell never changes shape, so it is one kept drawing, carried whole.
  - _What is carried, and what is drawn again._
    - _A glide_ carries the animal along the page: every element of the reference with only its placement new, the shell, the body and the nudibranch's tubercles, spots and gills alike. Only the pedal waves on a sole are drawn again, since they travel along it.
    - _A change of state_ (`extend`, `tentacles`, `raise`, `withdraw`, `retract`) draws the soft body again: the foot or body, the head, the tentacles, the siphon, the mantle and the sole. Its outlines are thinned first. Douglas-Peucker at 0.0015, a quarter of a pixel with the animal 600 pixels long, keeps the points it needs, and with each of them its neighbors. The spline through the points takes its tangent at each from its neighbors, so kept with them it bends there as it did. Without them, a long straight run beside a tight turn, as a tube's side meets its tip, swings wide: the whelk's siphon from above by 6 pixels, a snail's head by 8.
    - _The shell_ is carried by its apex's move whenever its carriage holds it turned as at rest. That covers every sea snail, and a land snail seen from its right. Only its opening is drawn again, filled by the body or left an empty throat as the animal is out or in, the fill moved back by as much as the shell moves. A land snail seen from its left or from above turns its shell as it sets it down withdrawing (its yaw 15° to 20°, its lift 10° to 60°). No transform of a kept drawing follows a turn in depth, so the shell is drawn again. Its outlines are thinned to 0.006, nine tenths of a pixel, and the bands, shading, growth lines and suture inside them to twice that, 1.8 pixels, since they move no edge of its silhouette. This is the one costly frame left: 10,900 to 11,200 numbers, 3.5 to 3.6 ms.
    - _A nudibranch's marks_, its tubercles and spots, are carried when the body keeps its shape. They are stretched with the body as it contracts with neither end lifted, since every point of its skin then moves by one stretch of the page: along by the length about the tail, across by the girth about the ground. They are kept behind the lifted head and drawn again on it, then carried, as the head lifts. Otherwise they are drawn again. Its gill plumes, each kept, are scaled about its own root by how far the gills are out, which is exact, as long as their order front to back holds.
    - _Cut along_, the drawing takes no pose. _With the aperture toward the viewer_, the animal withdrawn, the reference is the frame, its operculum left out once the foot is half out.
    - _Outlining_ (the ink and the widened silhouette) is kept per element by identity, so a carried element's outline is the kept one.
  - _Readings_, the worst species in each show, before and after: the guide's example 15.13 against 0.25 ms (790 numbers). `extend` from the side 36.8 (common whelk) against 1.9 (leopard slug), from above 39.0 (common whelk) against 3.5 (garden snail), facing left 36.4 against 3.4 (garden snail). `withdraw` from the side 36.8 against 1.2, from above 39.0 against 3.5, facing left 36.4 against 3.6 (garden snail, the worst of all). `raise` and `tentacles` in every show 36.4 to 39.0 against 1.8 to 1.9 (leopard slug or sea lemon). `glide` 36.8 and 39.0 against 0.3 and 0.0. `retract` 17.1 and 16.2 (garden snail) against 1.9 and 1.8. With the aperture toward the viewer, and cut along, 29.6 and 20.0 against 0.0. The alert, withdrawn and contracted moods read at most 1.9 ms, but for the garden snail facing left (3.4 and 3.6). Nothing is over the budget. The turned shell leaves the land snail seen from its left or from above with a tenth of the budget to spare.
  - _What the check does not see._ The kept reference is drawn once, on the first frame of a pose, and kept after. It costs what a frame of the animal cost before: 49,000 numbers for the garden snail and 111,000 for the whelk, 16 to 36 ms, once.
  - _Silhouettes._ Every species, in each of the plan's shows, facing left, and in each mood, with each pose prop at every 0.05 (every 0.25 of a count from 0 to 2), drawn black in an 800-pixel frame the figure fills, against the drawings before: 1,952 frames, 543 identical mark for mark. The worst whole silhouette is 1.41 pixels: the garden snail facing left, `extend` at 0.95 and `withdraw` at 1.75, its shell turned and drawn again. Every other prop is within a pixel, `glide` within none, and every part within 1.41 pixels (the shell, the near tentacle, the sea lemon's tubercles), against the 2-pixel tolerance. Cut along, and with the aperture toward the viewer, every frame is identical. `drawingDigest` finds all of the plan's drawings as before, every rest exact.
  - _Deliberate differences._ A posed soft body is drawn with fewer points (a quarter of a pixel). A land snail's shell, turned in depth as it withdraws seen from its left or from above, is drawn with fewer points: under a pixel at its edge, 1.8 pixels inside it. Neither shows on a contact sheet, side by side with the drawings before.
  - _Tests_ (scene/test/gastropod.test.ts): for every species, from the side, from above and facing left, each pose prop a frame apart (0.25 to 0.5, or a count 0.25 to 0.6) builds under 12,500 numbers either way, by `madeEachFrame`, and the kept body reads no pose prop. In every mood and show, a pose taken through 0.4 and back to the mood's own value draws mark for mark what the animal drawn afresh draws. A mood or a sole's color given after the kept drawing was drawn without it draws what the animal drawn afresh, keeping nothing, draws.

## 2026-12-16: Echinoderm, sea stars, sea urchins and brittle stars (step 5b)

Echinoderm (`scene/src/echinoderm.ts`) draws a sea star, a brittle star or a sea urchin (`form`). The species are the common starfish (_Asterias rubens_), the ochre star (_Pisaster ochraceus_), the purple sea urchin (_Strongylocentrotus purpuratus_) and the common brittle star (_Ophiothrix fragilis_).

**One component.** The three are one plan, five-part radial symmetry built round the water vascular system. Five ambulacra run from the mouth on the oral face toward the aboral face. Along each runs a radial canal, and its tube feet come out in rows. The system opens to the sea through one sieve plate, the madreporite. A sea star's ambulacra run out along its arms. A brittle star's arms are slender and jointed, set off from a small disc. An urchin's ambulacra are folded up over a globe of plates, the test. So the views, the madreporite, the tube feet, the moods' numbers, the crawl and the section's canals are shared, and each form draws its own body. One guide page covers all three, figures/echinoderms ("SEA STARS AND URCHINS").

**Left out: the sea cucumbers.** A sea cucumber is the same plan stretched along its oral-aboral axis and laid on its side. It would need a form of its own: a soft cylinder that lengthens and contracts, a crown of branched tentacles round the mouth, tube feet in bands along a sole, no test and no spines, and inside, a madreporite that opens into the body cavity rather than to the sea, and respiratory trees. None of the star's sheets, the urchin's test or the brittle star's arms would carry over. It is a plan for later.

**The drawings.**

- _A sea star_ is a height field over five sectors, one per arm, each drawn as two sampled sheets, its aboral face and its oral face, shaded by how each faces the light. An arm keeps its measured width where it leaves the disc, narrows slowly and then faster toward its tip (its width falls with the square of the distance along it, as photographs from above show), and ends in a rounded cap. Between two arms its margin flares square into the interradius, so the two arms' margins meet in one smooth curve. Its thickness follows its width, and the disc swells above the arms to its measured height. The spines are raised knobs placed by `pattern`: scattered, with a row down each arm (_Asterias_), or in lines that join into a net (_Pisaster_). The madreporite lies on the disc in the interradius behind the leading arm, at its measured distance from the center. From below: the oral face, an ambulacral groove down each arm lined with groove spines, the tube feet in two or four rows, the mouth in its peristome ringed by oral spines, and a red eyespot under each upturned tip.
- _A sea urchin_ is a test of revolution, its height measured above and below the ambitus, under 640 spines whose length falls toward the apex, as measured, and toward the mouth. Each spine is shaded in one of three tones by how its base faces the light, and drawn in depth bands, the far ones behind the test. The five ambulacra are lanes of tube feet. From above: the apical disc, its genital plates (one the madreporite) round the periproct and anus. From below: the peristome, with the five teeth at its middle, the gills at its edge and the buccal feet.
- _A brittle star_ is a small disc with five arms that keep their length, each a curve bent along it. The arms carry joints, arm plates, pale bands and spines along their sides. The disc has its radial shields above, and below, the jaws, the oral shields (one the madreporite) and the bursal slits.

**Sections.** `"section": "along"` cuts the animal and draws it from the side, at its true proportions:

- _A sea star_ is cut down one arm and on through the disc to the interradius opposite, where the madreporite lies, so the cut shows the whole water vascular system: madreporite, the stone canal with its rings, the axial gland beside it, the ring canal round the mouth with Tiedemann's bodies, and the radial canal along the arm with its ampullae over the ambulacral ossicles and its tube feet under them. Outside them lies the radial nerve. Round them: the body wall and its ossicles, the coelom, the cardiac stomach filling the disc, the pyloric stomach over it, the pyloric ceca along the aboral half of the arm, the gonad in its oral half, the intestine, its olive rectal ceca and the anus. An even number of arms has an arm opposite each arm, so the cut is refused.
- _An urchin_ is cut down its axis through an ambulacrum (on the right) and the interambulacrum opposite (on the left, with the madreporite). Aristotle's lantern stands over the mouth, its teeth and muscles drawn, the ring canal at its top with Tiedemann's bodies. The radial canal runs down the outside of the lantern, under the peristome and up the inner wall of the test, ampullae along it, with the radial nerve between it and the test. Also drawn: the esophagus, the stomach and intestine looping round the inside, the rectum up to the anus in the periproct, the gonad and its gonopore, the stone canal and axial gland, the gills and the buccal feet.

A star is long and low, about five and a half times as long as it is thick at its disc, so at story size its inside is fine. The guide says to label it with the camera close.

**Movement.** Each count is at rest on whole numbers, and each animal is carried on within its node and set back at each whole count:

- `crawl`, a star: the tube feet step all the same way, each in its own time, with no fixed phase between them (Heydari and others 2020, after Kerkut; Deridoux and others 2026, an arm leading). The star is carried a thirtieth of its drawn width a count. It crawls on its feet as the mood holds them, so `"mood": "alert"` creeps with its leading arm raised, feeling ahead.
- `crawl`, a brittle star: it rows (Astley 2012). The pair of arms beside the leading one sweep back together, pressed to the ground, then swing forward raised, and the trailing pair drag. A stroke starts and ends at rest. It is carried a fifteenth of its width a count, in the stroke's first half.
- `crawl`, an urchin: its tube feet step, the leading ones reaching ahead, and its oral spines walk, each its own step.
- `chew`, an urchin: its teeth close and part.

Carried motion goes along the animal's heading, so it moves the way it faces.

**The contract.**

- _Props by form._ A star takes `arms` (5 to 24), `pattern`, `rows`, and `proportions`: disc, arm, height, tip, feet, madreporite. A brittle star takes `proportions`: disc, arm, feet, spines. An urchin takes `proportions`: height, spines, peristome, feet. Colors: color, oralColor, spineColor, footColor, madreporiteColor, eyeColor (a star's), stomachColor (a star's and an urchin's), bandColor (a brittle star's).
- _Moods,_ each made of numbers that are also props (feet, lift, hump, evert, raise, erect, bite):
  - a star: calm, alert (its leading arm raised), feeding (humped, its cardiac stomach turned out through its mouth, after Mortensen p. 47 and Fox);
  - a brittle star: calm, feeding (two arms raised into the water);
  - an urchin: calm, alert (spines raised), feeding (teeth parted, tube feet out).
- _Refusals,_ each in words naming the prop:
  - arms, a pattern, rows, a lifted arm, a hump or an everted stomach on any form but a star;
  - a chew, a bite or raised spines on any but an urchin;
  - arms raised to feed on any but a brittle star;
  - an eyespot's color on any but a star, a stomach's on a brittle star, bands on any but a brittle star;
  - a proportion another form owns;
  - a section of a brittle star, a section from above or below, and a section that moves, takes a mood or a pose;
  - a section of a star with an even number of arms;
  - a misspelled mood, with a suggestion.

**Reference, then drawn.** The measures are read off the drawing (`echinodermMeasures`): a star's over its reach R, from the center to a tip; an urchin's over its test's width; a brittle star's arm over its disc's diameter.

| species             | NCBI  | measure                        | reference                                | drawn  |
| ------------------- | ----- | ------------------------------ | ---------------------------------------- | ------ |
| common starfish     | 7604  | disc r over R                  | 0.222 (R mostly 4 to 5 r)                | 0.222  |
|                     |       | arm width at its widest over R | 0.23 (W/L)                               | 0.231  |
|                     |       | thickness at the disc over R   | 0.20 (T/L)                               | 0.198  |
| ochre star          | 7612  | disc r over R                  | 0.286 (R 140, r 40 mm)                   | 0.286  |
|                     |       | arm width at its base over R   | 0.286 (40 mm)                            | 0.289  |
|                     |       | madreporite from the center    | about a third of r                       | 0.33 r |
| purple sea urchin   | 7668  | height over width              | 0.51–0.54                                | 0.525  |
|                     |       | ambitus spine over width       | 0.164–0.181 (0.92–1.03 of 5.6–5.7 cm)    | 0.165  |
|                     |       | aboral spine over lateral      | about 0.66 (0.58–0.77 over 0.87–1.24 cm) | 0.67   |
|                     |       | peristome over width           | 0.339 (1.90 of 5.6 cm)                   | 0.34   |
| common brittle star | 70180 | arm over disc diameter         | about 5                                  | 5.03   |

The tests hold each to its reference: within 0.01 of R for the stars, 0.02 of the width for the urchin, and 0.15 for the brittle star's ratio.

The references:

- _Common starfish:_
  - Mortensen 1927, _Handbook of the Echinoderms of the British Isles_ (archive.org), pp. 42–43, 47 and 139: R mostly 4 to 5 r; spines along the midline of each arm; the red eyespot under each upturned tip; the madreporite about halfway between the disc's edge and its center; tube feet in four series; over a mussel it raises its back and turns out its stomach;
  - Burgaard and others 2023 (Journal of Marine Science and Engineering 11:296, CC BY 4.0) for arm width (W/L 0.23, at the widest) and thickness at the disc (T/L 0.20);
  - MarLIN species 1194 for its colors and its arms turned up at the tip when active;
  - Deridoux and others 2026 (PNAS 123: e2509681123) for four rows of tube feet and the crawl, an arm leading;
  - Heydari and others 2020 (arXiv 1912.05700) for the tube feet's number and length, and their stepping without a fixed phase;
  - Fox, Invertebrate Anatomy OnLine, "Asterias forbesi", for the section: _A. forbesi_, the nearest dissection described.
- _Ochre star:_ Fisher 1930 (Asteroidea of the North Pacific, part 3, pp. 165–169) for R, r and the arm's breadth at its base, the reticulate spines, the madreporite a third of r from the center, and the purple phase; Hiebert and Hiebert 2015 (Oregon Estuarine Invertebrates) for the ochre oral face and four rows of tube feet; ADW and Wikipedia for its colors. Hiebert reads Fisher's R as a diameter, so Fisher was followed.
- _Purple sea urchin:_ Grupe 2006 (MS thesis, University of Oregon), Table 2, 169 urchins, for height over diameter, ambitus spines and the peristome; Sease and Lane (University of Oregon) for aboral against lateral spines; ADW for the bright purple spines; Fox, "Strongylocentrotus droebachiensis", for the section.
- _Common brittle star:_ Mortensen 1927, pp. 174–176, and MarLIN species 1198 for arms five times the disc, seven arm spines, glassy and serrated, and banded arms; Wikipedia for white or gray arms with pink bands; Astley 2012 (Journal of Experimental Biology 215:1923, on _Ophiocoma echinata_) for rowing.

**Judged, not measured:**

- the ochre star's thickness (0.26 R), from photographs;
- a star's tip (0.45 and 0.5 of the arm's width) and the cap that rounds it (1.6 times its half width);
- how an arm narrows along it (its width falling with the square of the distance), from the photographs below;
- a star's arm a little lower at its base than the disc (0.8 of it);
- the brittle star's arm width (0.055 R) and its spines' length (1.1 arm widths); it draws three spines a side at each joint, where the species has seven, which at story size read as one fringe either way;
- the urchin's tube feet's color (no source gives it), and its spine length toward the mouth;
- every stride (a star's 0.06 R, an urchin's 0.06 of its width, a brittle star's 0.12 R), and each mood's numbers;
- the places of the organs in each section, and every inside color, from dissections and plates;
- each color's exact hex.

**What looking changed.** Every species was drawn through the component with resvg, labeled with Callouts, in dark and light, in each mood, through its counts, from above, the side and below, facing either way, and cut; then each was drawn enlarged where an arm meets the disc, at a tip, at the center and at the apex.

- _A seam ran down the near arm's root,_ a gap a column wide. Where a column of a sampled sheet held a long run and a sliver, the sliver came first and took the piece the long run carried on. `regions` in `shell.ts` now takes `match`. With "most", the largest overlaps are matched first. Echinoderm passes "most". The shells keep "first": as "most" they would change 15 drawings of snails and bivalves, which the rule against changing existing drawings forbids, so whether they take it is left to their plan.
- _The interradius was a crease, and from the side a slit._ The margin there was a corner of two widths. It now flares square into the interradius, so the two arms' margins meet in one curve.
- _A star's height at its very center was a twentieth of the disc's,_ its arch test missing the point on the axis.
- _A pinhole showed the background at a star's center,_ where the five sectors' sheets meet a hair from the axis. A cap of the disc's skin lies behind them there.
- _The arms read as spidery_ beside Commons "Asterias rubens.jpg" (Hans Hillewaert): they narrowed in a straight line from the disc. They now hold their width and narrow toward the tip, as photographed.
- _The urchin's apical disc was drawn over its spines from the side, and the test had a hole at its apex._ The disc is drawn from above only, and the test is sampled through the apex.
- _The urchin's spines read as a flat purple mat._ Each is shaded by its base's facing, in three tones, drawn in depth bands, and their length falls toward the apex, as Sease and Lane measured.
- _Everything crawled to the right_ whichever way the animal faced. Carried motion goes along the heading.
- _A whole crawl was not the animal at rest:_ a crawling star stood up on its feet, and a brittle star's strokes ran either side of rest. A star crawls on its feet as its mood holds them, and a stroke starts and ends at rest.
- _The eyespots were drawn only from the side,_ inside the aboral face's drawing; they show from below, where they are.
- _The brittle star's glassy spines vanished on white._ Their color is a pale rose-gray that shows on both themes.
- _The brittle star's madreporite anchor lay on a different oral shield_ from the one drawn as the madreporite.
- _In the cuts, outlines drawn with an unscaled pen did not scale with the drawing,_ the urchin's gut sat at the center of the test, and a gap opened under its coelom. Widths scale, the gut follows the inner wall, and the coelom is closed by the peristome's membrane.
- _The urchin's radial nerve lay on its radial canal._ It runs between the canal and the test, as Fox describes.
- _The rectal ceca were brown;_ Fox describes them olive green.
- _A crawl or a chew drew the animal anew every frame_ (2026-12-16; revised 2026-12-17). For the frame budget (Serpent and Reptile, above), a star, an urchin and a brittle star were for a while drawn at rest, kept apart from `crawl` and `chew`, and carried on whole by a translation, with only what steps drawn each frame: a star's planted suckers the ones at rest, moved back; a brittle star's disc and leading arm the ones at rest, moved on. Those were carries, a kept pose moved, and are taken back: a crawl draws the animal anew where it has gone. A chew moves only an urchin's teeth, so the urchin is kept apart from it and the teeth are drawn at it, exactly the direct drawing. What stays from that work, as drawing and not as speed: a star's tube foot's sucker is four cubic arcs, an ellipse true to a part in two thousand where the ring of ten points fell inside it by one in twenty; an urchin leaves out the spines behind its test that the test covers whole, half a spine's width in from its outline, changing no pixel; and a brittle star's arms keep only the points that stand more than 0.004 off the chord. A part kept apart reads its props through the proxy it is given, never a copy: a copy left out a prop the first frame lacked, so a later frame that gave one, a view say, was drawn as the first.
  - An urchin's spine behind its test that the test covers whole, half a spine's width in from its outline, is left out. Its band is taken first, so the rest are drawn in the order they were, and leaving them out changes no pixel: 96 frames, four counts of each crawl on both grounds, compared channel by channel with the old suckers. Its tube foot's sucker is the star's four cubic arcs, and its teeth at rest are what their slot holds. The walk reads 2.1 to 3.95 ms, where it read 4.2 to 4.3; from below, where the oral spines face the viewer and none is covered, 3.95. Turning kept spines about their bases was weighed and declined: a spine moved by a transform is a mark of its own, 230 of them, where the spines are now 30 marks in bands and tones.
  - A brittle star is drawn at rest and carried on whole, as a star is. The disc and the leading arm, which holds its shape through a stroke, are the kept drawing moved; the four arms that row and drag are drawn each frame, sorted far to near as they were, each arm's outline and its light kept to the points the eye can tell apart (0.004 of the drawing's units off the chord, a third of a pixel on a star 320 px across). It reads 2.2 to 2.7 ms, where it read 6.7 to 9.2. Chains of kept ossicles for the rowing arms were declined for the arms' reason in Cnidarian: four marks to an ossicle, some 400 to the four arms, and the light down each arm, drawn at 45% opacity, would darken where two segments overlap.
  - A brittle star's parts lie within 1 pixel of the old ones at every 0.05 of the crawl, in every show, drawn black in a frame 800 pixels wide that the figure fills; its disc exactly. An urchin's lie within 2.2 pixels, and those it changes are its feet's suckers; at any coverage a single pixel at a sucker's rim falls 3 pixels out.

**Labels.** Labeling every part a species lists, through `scripts/callouts-corpus.ts`, takes at most a quarter of a second of processor time at rest, on a loaded computer, with two to four warnings a figure, where a leader to the disc crosses an arm or one into the test crosses the spines. A section is another matter. Labeled all at once, a star's cut, 23 parts in a long, low figure, draws up to 18 warnings, and the urchin's, 27 parts packed round its lantern, up to 25: leaders that run through other parts, along their edges, or cross. Each label still reaches its part. A story labels a few at a time, with the camera close, as the guide says.

**Shared files.** `shell.ts` (`regions` takes `match`, "first" by default), the catalog's sources, the species tables, the standard components, the taxa script and table. Callouts is unchanged: `callouts-corpus.ts compare` finds main's 409 layouts at 79206de5 drawn identically. 738 drawings by `drawingDigest` match main's: every species at rest, facing left, alert, from above and in its plan's shows, and every standard component with no props.

**Search.** NCBI names the four classes: echinoderms, sea stars and starfish, sea urchins, brittle stars. The taxa table adds, each cited to Wikipedia, "urchins" for Echinoidea, and "brittlestars" and "serpent stars" for Ophiuroidea. "Sea star" and "sea stars" find the two stars first; "sea" alone finds every animal of the sea.

### 2026-12-17: Sea cucumbers, a fourth form (encyclopedia)

`"form": "cucumber"` (`scene/src/sea-cucumber.ts`, reached through Echinoderm) draws a sea cucumber (Holothuroidea). Its five ambulacra are drawn out along a soft body from the mouth in front to the anus behind, and the animal lies on its side: two ambulacra along its back (the bivium), three along its underside (the trivium). The species are the Japanese sea cucumber (_Apostichopus japonicus_, Aspidochirotida) and the orange-footed sea cucumber (_Cucumaria frondosa_, Dendrochirotida). Between them they show the class's two ways of living: one crawls on a sole and shovels sediment, the other sits and filters the current.

**The form.** The body is a tube in 3D, as Salamander's is. Its outline is a superellipse along the length, square at the ends, and rounder as it draws in. The build has:

- `tentacles` (8 to 30) and `tentacleShape`. Dendritic tentacles go in five pairs and branch twice, a bush held out into the current. Peltate ones are short stalks with a shield at the tip, turned down to the sediment from a subventral mouth.
- `sole`, a flat underside where the tube feet walk in three rows. Without a sole, the feet run in ten rows down all five ambulacra.
- `papillae`, cones in a zigzag down the back and a row along each edge of the sole.
- `eviscerates`: `back` (through the anus), `front` (through the torn front, the tentacles going with the gut) or `none`.
- The proportions are width over length, height over width, and feet, papillae and tentacles over length.

**Motion.** The moods are:

- calm: tentacles half out;
- feeding: tentacles out;
- contracted: drawn in, about 0.58 of its length and 1.4 of its width, the tentacles in, as the orange-footed one goes almost to a sphere when handled (Purcell and others 2012).

`crawl` creeps the body on its feet, a wave of steps running back along it. `feed` pushes tentacle n into the mouth and draws it out over count n, then the next one, as Singh and others (1999) watched the orange-footed sea cucumber insert one tentacle at a time. `eviscerate` (0 to 1) throws out the gut and the respiratory trees, which lie in a tangle by the opening they came through. Both are named only once out. Before that, a label on either is refused, saying they are inside until it eviscerates and that a cut along shows them. From above, a sole and its feet are named nowhere, and a label on either says they show from the side or from below.

**Evisceration, by species.** Su, Yang and Sun (2022) review which sea cucumbers eviscerate and how:

- Holothuriids, synallactids and _A. japonicus_ eviscerate through the cloaca. _A. japonicus_ loses the gut from the esophagus to the cloaca, one or two respiratory trees, and sometimes the gonads; its new gut digests within 15 days.
- Most dendrochirotids that regenerate eviscerate through the front, but two cannot eviscerate at all, and one eviscerates through the cloaca.
- The review names no evisceration in _C. frondosa_. Its own sources describe its feeding and gut, not evisceration, so it is built with `"eviscerates": "none"`. `eviscerate` on it is refused in words that say why, and its asset cites the review for the reason. Drawing its order's usual habit as its own would be a guess.

**The cut.** `section: "along"` cuts the body down its middle, mouth to the right. It shows:

- the body wall, the epidermis and the coelom;
- the ventral longitudinal muscle band, radial canal and radial nerve along the middle ambulacrum;
- at the front, the calcareous ring of ten plates round the pharynx, the ring canal, one Polian vesicle and the tentacle ampullae;
- the intestine looping three times;
- the cloaca and anus, with the two respiratory trees branching from the cloaca;
- the gonad as tufts on the dorsal mesentery, its gonoduct opening at a gonopore on top near the tentacles.

The layout follows Wikipedia's account of the class and Woo and others (2017) on _A. japonicus_ (two gonad tufts, twenty tentacle ampullae, one Polian vesicle).

**The species and what was judged.**

- _Japanese sea cucumber._ Purcell and others (2012):
  - squarish in section and tapered at both ends;
  - large conical papillae in two loose rows on the back and a row at each edge of the underside;
  - the ventral podia in three irregular rows;
  - a ventral mouth with 20 tentacles;
  - about 20 cm long.

  Woo and others (2017) give peltate tentacles, the zigzag dorsal papillae and the flattened ventral side. Judged from photographs:
  - width 0.24 of the length and height 0.8 of the width;
  - papillae 0.06, feet 0.03 and tentacles 0.09.

- _Orange-footed sea cucumber._ Purcell and others (2012):
  - stout and barrel-shaped, tapering gently at both ends;
  - podia over most of the body in five wide rows;
  - a terminal mouth with five pairs of dendritic tentacles, held into currents;
  - light or dark brown, yellowish at the mouth;
  - 25 to 30 cm.

  Judged from photographs:
  - width 0.34 and height 1;
  - tentacles reaching 0.3 of the length when out;
  - feet 0.035, orange.

  "Pumpkin", its Canadian name in the FAO catalog, is left out of its names, because a search for a pumpkin would find a sea cucumber.

**Taught.** A SEA CUCUMBERS section joins the echinoderms page, and its line in the contents names the four forms.

**The contents.** Every figures page took one line in the figures contents, and the header that opens the page repeated the same text. The contents had to stay under 3,000 characters, so each new group shortened other groups' lines (bats, salamanders), and that does not scale. A part now has `holds`, a short line naming what it holds, printed in the contents. Its header keeps the full `when`, since what a page can draw is read once it is open. The contents route a model to a page by the animal it wants. The shortened lines got back their words. The contents went from 2,939 characters to about 1,800.

**Vetted.** Both species were checked:

- from the side, above and below;
- calm, feeding and contracted;
- crawling and feeding at quarters;
- the Japanese sea cucumber eviscerating at 0.6, 0.7 and 1, and the default through the front at 1;
- cut along;
- facing either way, labeled, in both themes, against photographs.

The first sheet found three problems:

- The tube feet on the lower flanks stood on the ground from halfway up the side, like legs. Only feet within reach of the ground now stand on it; the rest reach out.
- A thrown-out gut ran out straight to 1.2 body lengths. It now lies in loops within 0.7.
- A drawn-in body's square ends made points at mid-height. Its ends now round as it draws in.
- The box took in a gut thrown out at full length even at `eviscerate` 0, which left the animal off-center with empty space beside it. The box is what it draws: it takes in the gut only as far as it is thrown out, and a test holds the box at 0 to the body's and tentacles'.

**Left out.** Not drawn:

- the sea pigs' and other deep-sea sea cucumbers' sails and legs;
- the apodids' missing tube feet;
- Cuvierian tubules (sticky threads a few holothuriids shoot from the anus);
- a tentacle's papillae and a shield's fringe.

None of the species here needs them.

## 2026-12-16: Sponge and Coral, sponges and stony corals (step 5b)

Two components: Sponge (`scene/src/sponge.ts`) and Coral (`scene/src/coral.ts`), with what they share in `scene/src/sessile.ts`. The sponges are _Sycon ciliatum_, _Leucosolenia botryoides_, the giant barrel sponge (_Xestospongia muta_), the yellow tube sponge (_Aplysina fistularis_), the breadcrumb sponge (_Halichondria panicea_) and the mermaid's glove (_Haliclona oculata_). The corals are the staghorn coral (_Acropora cervicornis_), the grooved brain coral (_Diploria labyrinthiformis_), the mountainous star coral (_Orbicella faveolata_) and a table coral (_Acropora hyacinthus_).

**Coral is a plan of its own, not a form of Cnidarian.** A coral polyp is an anemone's body plan, and the section draws it as one. But what a story about corals teaches is the colony: a growth form with no single axis, a skeleton laid down under living tissue, corallites, polyps out at night and in by day, the algae that color the tissue, and bleaching. Cnidarian draws one animal round one axis, with a bell's pulse, an anemone's flinch and a hydra's buds. Its props would refuse a colony's, and a colony's would refuse a jelly's. That is the same reason Gastropod and Bivalve are two plans. What the two coral plans share is a polyp's anatomy, which the coral section draws in its own layout, with the coral's own parts (calicodermis, theca, septa, columella, dissepiments, coenosarc). Sponge and Coral share the growth of a body that stays in one place: revolved and crusted sheets, branching trees (`grow`), shaded surfaces, discs on a surface, and a labyrinth. They share it as the shells share `shell.ts`.

**A sponge is drawn from its water.** It has no tissues or organs, only cells round canals, so the lesson is the current. `flow` counts it on, at rest on whole numbers. The water comes in slowly through specks all over the skin and leaves fast through the osculum: about 6 cm a minute in, 3.6 cm an hour through the chambers and 8.5 cm a second out, in Hickman's figures for _Leuconia_ (Wikipedia, "Sponge"). The drawn speeds keep that order, not those ratios, which would leave one speck still while another crossed the frame. `"mood": "resting"` stops the current, as sponges stop pumping for minutes or hours (Elliott and Leys 2007; Pawlik 2025, in the Journal of Experimental Biology, reviews pauses of 100 to 230 minutes in _X. muta_).

- _Forms:_ a vase, a barrel and a cluster of tubes are cups revolved from measured meridians round a spongocoel, a vase's wall thickening toward its floor. An encrusting sponge is a crust over a slab of rock, its oscula on chimneys. A branching sponge is a tree of flattened fingers forking upward in every direction (`grow`), oscula in rows along them: MarLIN's "tree with digitate branches", the branches "typically numerous".
- _Surfaces:_ smooth, ridged or knobby (vertical ridges, `ridges` round), conulose (small cones), or hispid (spicules standing out, and for a vase a crown of them round the osculum, `fringe`).
- _Canal systems_ (Wikipedia, "Sponge"): asconoid, a thin tube round one cavity lined with collar cells, which seldom grows past a millimeter across; syconoid, the wall folded into radial canals lined with them; leuconoid, a thick body of incurrent canals, small chambers and excurrent canals. Only a vase or tubes may be other than leuconoid; a barrel, a crust and branches are refused anything else, in words that say why.
- _Sections._ `"section": "along"` cuts the sponge down its axis as the side view sees it: the same silhouette, the cut face at the wall's thickness, the far half of the wall and its lining behind, and nothing below the base. A cluster is cut through its tallest tube, a crust through a chimney (the rock and the crust beyond it seen past the cut), and a branching sponge down the last seven widths of one finger, so its canals read at story size. The water's ways are drawn through the canals. `"section": "wall"` magnifies a piece of the wall to its cells, at their true sizes for its canal system (a field 120 µm wide for an asconoid wall, 300 for a leuconoid's). From the outside in: the pinacocytes, the ostia (porocytes in an asconoid), the incurrent canals, the mesohyl with its amoebocytes, the chambers of choanocytes with their collars and flagella, the apopyles, and the excurrent canals widening toward the osculum. The spicules and the spongin fibers lie in tracts at the edges, oxeas cored in spongin where both are present (_Haliclona_), triactines scattered in a calcareous wall.
- _Cells_, after Riisgård and others 2023 (_Halichondria panicea_) and Ogawa and others 2024: a chamber 23 ± 6 µm across (16 to 31), drawn at 30; a choanocyte 3.5 µm, drawn at 6, with its collar 5 and its flagellum 14 (measured 8.2 and 10.5). A wall drawn at true sizes would show each choanocyte as a speck, so the cells are drawn larger and fewer to a chamber. The oxea is drawn at 240 µm, inside the measured ranges of the three siliceous species (80 to 482 µm).

**A coral is drawn as a colony first.** `form` is how the skeleton grows:

- _Branching:_ a tree of cylindrical branches (`grow`, lateral forks), the tips white for want of algae as far as the axial corallite's length (`polyps.branchlet`), radial corallites in rings round each branch.
- _Massive:_ a dome from a measured meridian, rounded through its knots, with low lobes (`lobes`) and round corallites spread evenly over it.
- _Brain:_ a dome whose valleys and ridges are a labyrinth: noise band-passed to one wavelength and saturated until it settles into stripes, as Turing patterns do. Each wave runs from a ridge's middle to a valley's. The groove along the ridge, the ridge's top and the valley are each as wide as the species' measures, with the bounds set by the labyrinth's own phase distribution, so each zone covers its share of the colony. The labyrinth is laid on the dome by distance along its surface from the crown, so the valleys keep their width down its flanks, and the zones are traced on the dome's own grid, closed round it, so no seam runs where the grid meets itself. The dome is shaded as the massive one is, and the ridges stand in relief: each is lit on the side that faces the light and shaded on the other.
- _Plate:_ a table on a central stalk, a flat top of fused branches, a lattice of branchlet tips over it, and a growing margin.

Each form's color is the tissue's: the algae. The mood "night" brings the polyps out of their cups (Lewis and Price 1975: the faviids and their kin expand only at night; the staghorn's polyps are most often out at night, Wikipedia, "Staghorn coral"). "Day" draws them in. "Bleached" is a colony that has lost its algae, its tissue clear over the white skeleton, alive (NOAA). `extend` and `bleach`, 0 to 1, drive the two.

- _Close:_ `"view": "close"` draws a patch of the surface at its true size (12 mm across for a branching colony, 16 for a massive one, 40 for a brain coral, 14 for a plate). It shows calices with their septa in cycles, the columella where the species has one, the coenosteum between, porous in an acroporid, and by night each polyp's oral disc, mouth and tentacles, their tips knobbed with stinging cells. A plate shows branchlet ends, each with an axial corallite and a rosette of radials. A brain coral shows its valleys and the grooves along its ridges as contours of the labyrinth, septa down the valleys' walls at fifteen to a centimeter, mouths along the floors and tentacles in hedgerows from the walls.
- _Section:_ `"section": true` cuts one polyp down its middle in its corallite, with its neighbors' walls to either side. Shown: the tentacles (one hollow cut each side, three behind), with nematocysts; the oral disc, mouth and pharynx; the mesenteries and their filaments in the gastrovascular cavity; the epidermis, mesoglea and gastrodermis, the zooxanthellae in the gastrodermis; the coenosarc joining it to its neighbors; and, aboral, the calicodermis over the skeleton. The skeleton is the calice, the septa, the theca, the columella, and below, dissepiments (the floors a polyp lays as it rises), or in an acroporid, a porous skeleton with no columella. Bleaching empties the gastrodermis of its algae.

**Honest scale.** At colony scale corallites are drawn no closer together than the eye can tell apart (a pitch of 3 % of the drawing for a branching colony, 5.5 % for a massive one): fewer and larger than life. A brain coral's waves are capped near eighteen across the colony. The guide says so, and points to the close view, which is true to size. Where no source gives a polyp's tentacles, they are drawn as many as its septa: 12 in the acroporids (ADW: "in multiples of three") and 24 in _Orbicella_.

**The contract.**

- _Sponge:_ `form` (vase, barrel, tubes, encrusting, branching), `size` in centimeters (height, or a crust's width), `proportions` over it (width, base, osculum, wall, depth, fringe, thickness, chimney, each form its own), `canals`, `spicules` (calcareous, siliceous, none), `spongin`, `surface`, `ridges`, `tubes`, `oscula`, `forks`, `seed`, eight colors, `mood` (pumping, resting) or `pump`, and the count `flow`.
- _Coral:_ `form` (branching, massive, brain, plate), `size`, `proportions` (branch; height; height and stalk), `polyps` (corallite, spacing, septa, tentacles, columella; a brain coral's valley, ridge and groove; an acroporid's branchlet), `forks`, `lobes`, `seed`, eight colors, `mood` (day, night, bleached) or `extend` and `bleach`, `view` (side, above, close), `section`.
- _Refusals,_ each in words naming the prop: a proportion or a polyps measure another form owns; a canal system a form cannot have; tubes, oscula, forks, ridges or a surface on a form without them; spongin with calcareous spicules; forks off a branching coral, lobes off a massive one; a section seen from above or close; a misspelled mood, with a suggestion.

**Reference, then drawn.**

| species                   | NCBI    | measure                      | reference                                                            | drawn                                  |
| ------------------------- | ------- | ---------------------------- | -------------------------------------------------------------------- | -------------------------------------- |
| _Sycon ciliatum_          | 27933   | height                       | usually 1 to 3 cm, to 9 (Naturalis)                                  | 3 cm                                   |
|                           |         | width over height            | 7.5 mm on 5 cm (MarLIN)                                              | 0.2                                    |
|                           |         | oxea crown round the osculum | 1 to 3 mm oxeas (Naturalis)                                          | fringe 0.07 of the height              |
| _Leucosolenia botryoides_ | 2204103 | height                       | to 12 mm (Naturalis), 2 cm (MarLIN)                                  | 1.2 cm                                 |
|                           |         | tube width                   | 0.5 to 3 mm (Naturalis)                                              | 1.9 mm                                 |
| giant barrel sponge       | 178552  | height                       | to 1.23 m measured, 1.5 m (McMurray 2008; Porifera ToL)              | 120 cm                                 |
|                           |         | width over height            | 0.98 m on 1.23 m (McMurray)                                          | 0.84                                   |
|                           |         | wall                         | 2 to 15 cm (Porifera ToL)                                            | 12 cm at the lip                       |
|                           |         | osculum over base            | as wide as the base or wider (McMurray)                              | 0.62 of the height, both               |
|                           |         | spongocoel                   | 0.357 of the volume at 0.81 m³, by McMurray's allometry              | 0.359                                  |
| yellow tube sponge        | 202113  | tube height                  | rarely over 30 cm (Wikipedia)                                        | 30 cm                                  |
| breadcrumb sponge         | 6063    | oscula                       | 2 to 4 mm, on chimneys to 4 or 5 cm (Naturalis)                      | 3 mm, chimneys 1.2 cm on a 20 cm crust |
| mermaid's glove           | 6058    | height; branch               | 30 cm; branches about 7 mm (MarLIN)                                  | 30 cm; 1 cm                            |
| staghorn coral            | 6130    | branch diameter              | 10 to 19.9 mm (Wallace 2012), 1 to 3 cm (NMITA)                      | 2 cm                                   |
|                           |         | radial corallites            | 0.8 to 1.0 mm, 2 to 3 mm apart (NMITA)                               | 1 mm, 2.5 mm                           |
| grooved brain coral       | 242715  | valley                       | 5 to 8 mm (Corals of the World), 5 to 10 (ADW)                       | 6 mm                                   |
|                           |         | ridge                        | wider than the valleys, to 15 mm (ADW)                               | 10 mm, its groove 4                    |
|                           |         | septa                        | 14 to 17 a centimeter (Budd and others 2012)                         | 15 a centimeter, close                 |
| mountainous star coral    | 48498   | corallite                    | 2.1 to 2.7 mm, 0.6 to 0.9 mm apart (NMITA)                           | 2.5 mm, 3.3 mm center to center        |
|                           |         | septa                        | 24 (NMITA)                                                           | 24                                     |
| table coral               | 55974   | form                         | tables on a central stalk, branchlets up to one height (SeaLifeBase) | plate, stalk 0.12 of the width         |

The sources: Naturalis' _Sponges of the North East Atlantic_ and its Caribbean guide, MarLIN, McMurray 2008 (MS thesis, UNC Wilmington), the Porifera Tree of Life guide, Riisgård and others 2023 (JEMBE 569), Wikipedia ("Sponge", the species' pages), ADW; Corals of the World (Veron), NMITA (the Neogene Marine Biota of Tropical America), Wallace, Done and Muir 2012 (Memoirs of the Queensland Museum 57, doi 10.5281/zenodo.2163512), SeaLifeBase, NOAA.

**Judged, not measured:**

- the meridians of the vase, barrel and tubes, and the dome's profile, from photographs; the colonies' heights (a massive colony 0.55 of its width, a brain coral 0.45, a table 0.28);
- the mermaid's glove's forks (four deep, for "numerous") and its oscula's spacing; the yellow tube sponge's tube width (0.2 of the height), for which no source gives a figure;
- the table coral's branchlet width (3.5 mm), within the 2.5 to 4.9 mm that a research pass read raw from Wallace 2012 on Plazi, which could not be fetched again to confirm; and the staghorn's Wallace figures, read the same way and confirmed by NMITA's;
- the brain coral's groove width (4 mm; the sources say "wide" and "conspicuous", not how wide);
- every drawn speed of the water, every color's exact hex, the places and sizes of the cells in a wall beyond those above, and the polyp's inside proportions in the section, from diagrams (NOAA's Coral Disease and Health Consortium) rather than measures.

**What looking changed.** Every species was drawn through its component with resvg, labeled with Callouts, in dark and light, from the side, above, facing left, in each mood, through `flow`, cut along and magnified, and for the corals close and cut by day, by night and bleached; then enlarged where a drawing joins itself.

- _The spongocoel had a hole at its floor_ from above, where the revolved sheet closes on the axis: a floor disc now covers it, as deep in tone as the lining's darkest.
- _The water vanished from a finger's section_ for most of each count: its canals were shorter than the spacing of the specks. The specks are spaced by each way's own length, and the oscula now jet water out off the finger's edges.
- _A finger cut along its whole height_ was a thread at story size. The cut is now the finger's last seven widths.
- _Empty parts were keyed:_ a wall with no excurrent canals, no spicules seen from above. Callouts refuses to point at a part that draws nothing, so these are no longer drawn empty.
- _Labels in a close view and a section pointed past the frame,_ at parts clipped away. The outlines are now cut to the frame, so nothing lies outside it.
- _An asconoid wall named its spongocoel "chambers" and its amoebocytes "porocytes"._ An asconoid has no chambers: its collar cells line the spongocoel. Its porocytes, the tube-shaped cells round each pore, are now keyed apart from the amoebocytes in the mesohyl. A calcareous triactine's rays reach past a wall a hundred micrometers thick, and are cut to it.
- _A brain coral's close view took eight seconds to check:_ its valleys were 10,000 cells of a marching grid, one outline each. Marching squares now joins them into loops, a few outlines a patch.
- _The massive dome was faceted:_ its meridian ran straight between knots. It is a Catmull-Rom curve through them now, and its lobes are shallower, so no back-facing fold opens a gap at its silhouette.
- _Animating `extend` redrew everything:_ a colony's skeleton, its corallites and a brain coral's zones are now made once and kept while the polyps come and go.
- _A section was not the animal cut through_ (a review): the barrel's cut was narrower than its side view, its cavity shallow, with rock under its base. Each cup is now cut in three dimensions at the side view's elevation, so the cut and the side view share a silhouette, and the barrel's proportions are its measures: the osculum as wide as the base, the spongocoel 0.359 of the volume where McMurray's allometry (V_spongocoel = 0.01946 V^1.214, in cm³) gives 0.357 at its size, the wall 12 cm at the lip. A crust's cut was a schematic slab; it is now the crust cut through a chimney.
- _The brain coral's dome showed seams and a sawtooth edge, and no shading_ (a review): the zones were traced a column at a time, and slivers and seams opened where runs met. They are traced now by marching squares on the dome's grid, closed round it, and the dome is shaded with its ridges in relief. The mountainous star coral's dome had neither fault.
- _The mermaid's glove from above was a thin blade with a blue blob_ (a review): its tree was flattened into one plane, and its water jetted from a point. Its fingers now fork in every direction, and the water leaves every sixth osculum along each finger's own heading.
- _The asconoid wall's surface cells overhung the frame_ (a review): they bulged outward from the wall's top. They lie flat on the outside now, bulging inward, and are cut to the frame; the porocytes start at the surface.
- _The table coral's "stalk" leader ended at the margin_ (a review): its anchor lay on the hidden half of the stalk. It is on the half that shows under the table now.
- _Animating `extend` on a colony cost a phone 112 ms a frame, by the check's own count_ (a review): the check charges a drawing's numbers, and a staghorn's are 350,000, every frame. Now a colony's polyps are rings round their corallites, drawn once at full reach, and `extend` only narrows and fades them. The colony is drawn in a part kept apart from `extend` (`keptPart`), and each frame the render copies the polyps' paint over it, a new width and opacity on each ring. The check first counted nothing for any form; since it counts what a frame builds by identity (notebooks/authoring.md, 2026-12-16), it counts those copies, 6 to 2,844 numbers (a staghorn's 355 rings, 0.9 ms of a phone's 4). A frame costs 3 to 12 ms on this computer, the flattening of a large drawing included. The close view and the section were not split this way at first: their polyp is what moves, its tentacles, disc and column, and they cost a phone 9 to 53 ms a frame while `extend` was animated.
- _A close view or a section made its polyp anew every frame of `extend`_ (2026-12-16; revised 2026-12-17). The polyp is drawn once all the way out, in a part kept apart from `extend`, and posed each frame. Close, every polyp is the same crown turned and scaled to its corallite: its oral disc a ring that `extend` scales, its tentacles capsules, the knobs of stinging cells rings carried to their tips. In a section the oral disc, mouth and pharynx are shapes that `extend` moves and scales, and the column, the tentacles, the cavity and the mesenteries are drawn at each extension; the coenosarc holds still. A polygon moved, turned or scaled is the same polygon drawn there, so this is the drawing made directly. For the frame budget the tentacles were at first capsules drawn once, at 0.3 of `extend` close and 0.5 on a brain coral, and stretched along and across, within 0.034 of the calice's radius of a capsule drawn afresh; that was an approximation, and each frame now draws its capsules at its own extension (2026-12-17). The last pose and its anchors, kept for each rig, went with it. Against the drawings before this work, at every 0.05 of `extend` from 0 to 1, in all four forms, the outline of each part, drawn black in a frame 800 pixels wide that the figure fills, lay within 2.2 pixels of the old one. Three things differ by design, and stay. The algae keep their places on their tissue, each run of a line its own seeded draw, where before every dot was drawn at random again each frame. A brain coral's tentacles draw their places on the valley walls in daylight too, so its septa and mouths no longer jump as `extend` passes 0.05. And the coenosarc ends on its gentle slope, the third knot from the column, so its gastrodermis no longer pokes 4 pixels out at the fold where the coenosarc meets the column.
- _Lines round parts that no outline asked for_ (canals, cells, septa) are gone, as flat.test asks of every figure; an outline given is drawn round a section's or a close view's frame.
- _Animating `flow` or `pump` drew the whole sponge anew every frame_ (2026-12-16): 0.9 to 63 ms of a phone's 4 by the frame-cost check, between frames at 0.2 and 0.8 of the count, in 44 of `flow`'s 48 shows and 22 of `pump`'s 24, and 4.5 ms for the guide's own barrel. The flow and the pump move only the water and, magnified, the flagella. The sponge is drawn once with these as slots (`slots.ts`), in a part kept apart from both, and each frame draws the water alone into its place. The drawings are unchanged, so the split stayed when the frame budget was withdrawn (2026-12-17), and its test now holds a frame drawn after another to the frame drawn alone: every show's frame at every 0.05 of `flow` from 0 to 3 hashes as before, marks, box and anchors. A part kept apart must read its props through the proxy it is given, never a copy of them: a copy leaves out a prop the first frame lacked, so a later frame that gives one, a view say, was drawn as the first.

**Labels.** Labeling every part a species lists at rest, through `scripts/callouts-corpus.ts`, draws none to two warnings a figure (a leader that crosses a branch, or one across a crust that passes a chimney). It takes 70 ms to 1.3 s of processor time on a loaded computer, the most for the staghorn, the table and the brain coral, whose colonies are many marks. Labeled all at once, a magnified wall or a polyp's section, twenty-odd parts in a small frame, draws more warnings, leaders that run through other parts. Each label still reaches its part, and a story labels a few at a time.

**Shared files.** The catalog's sources, the species tables, the standard components and names, the taxa script and table, the guides, and the tests of core's catalog and guides. Callouts and the lint are unchanged: `callouts-corpus.ts compare` finds main's 417 layouts drawn identically, and `drawingDigest` finds every existing species and component drawn as on main (775 drawings at b03d40ca). Posing the polyp (2026-12-16) left the corpus's 437 layouts identical to efa36447's, and 831 of its 843 drawings; the 12 that differ are the four corals' close views, by day and night, and their sections at night. Labeled all at once, those draw as many warnings as before, one more or two fewer.

**Search.** NCBI names the phylum "sponges" and the Scleractinia "stony corals". The taxa table adds, each cited to Wikipedia, "corals" and "hard corals" for Scleractinia, "demosponges" for Demospongiae and "calcareous sponges" for Calcarea. A coral is also a cnidarian, so "cnidarians" finds the corals with the jellies, anemones and hydras.

## 2026-12-16: plants, the design (step 6)

PLAN.md's step 6: a plant is the same kind of subject as an animal, a species drawn by a form. This section was written before the building, and says what was decided, why, and what waits.

**One component, Plant, with a growth form.** `form` is the architecture that places the organs: a herb (a soft stem with its leaves at nodes, flowering at its top or in its axils) or a tree (a woody trunk dividing into a crown). The organs are the same in every form: root, stem, leaf, flower, fruit and seed, each drawn by one piece of code whatever form carries it. A sunflower's leaf and an oak's are one drawing with other measures; a tulip's flower and a pea's are one prop with other types. That is the test the animal plans used: Gastropod and Bivalve are two components because their props refuse each other, and Echinoderm's three forms are one because they share theirs. A herb's and a tree's props are nearly all shared (every organ, every motion and every section), and where they are not (`trunk`, `crown`, a deciduous tree's `year`), the form that lacks one refuses it in words, as Echinoderm does. Shrub, grass, vine, succulent, fern and moss join as forms when a species asks for them.

**A species names its form and its organs' measures.** The body is `{"plan": "Plant", "build": {…}}`, as every species is. Its props, `BUILD_PROPS.Plant`, are `form` and `size` (the grown plant's height in centimeters), one object per organ (`stem`, `leaf`, `flower`, `fruit`, `seed`, `root`, and for a tree `trunk` and `crown`), and `deciduous` with its `autumn` colors. Each organ's object holds its shape (a leaf's outline, base, apex, margin, venation, arrangement; a flower's type, parts, colors), its measures in centimeters, and its tissue measures for a section (`anatomy`, in micrometers). An object is merged key by key under a node's props (`overBuild`), so `{"flower": {"color": "#c0392b"}}` reddens a tulip and keeps the rest of it. Measures are real units, so organs keep their sizes against one another: a tulip's flower is drawn a seventh of its height, as it is.

**What is shared with the animal plans, and what is not.**

- The contract: family `rig`, kind `species`, `presets: "asset"`, `PLAN_PARTS` with plain names, `PLAN_SHOWS` for parts drawn only in some views, cites against sources, the spec-to-asset script, pins and `withSpecies`.
- The flat drawing: fills told apart by tone (`tonesOf`), no line round a part unless `outline` is given, then a cartoon line (`silhouette`, `INTERIOR`), as `flat.test.ts` holds every figure to.
- 3D placed then projected, as the shells and echinoderms are (`shell.ts`'s `Look` and `onPage`): a herb's leaves and a tulip's tepals are surfaces in space, seen from a little above, drawn far to near. A sway, a turn to the light and a nod are rotations of kept drawings, not new outlines.
- `keptPart` (memo.ts), as the coral colony keeps its skeleton: what a count does not change is drawn once.
- Not shared: an animal's mood is what it does; a plant's is its state. `mood` is `day`, `night` (a flower that closes at night closes) or `wilted` (turgor lost, the stem's tip and the leaves hang). Body plans have a `mood` and the manual's entry says so, and a plant's is honest in that sense.
- Not shared with sessile.ts: its `grow` is a coral's or a sponge's branching, limbs of one radius bent upward, with no crown and no taper by the pipe model. A tree's crown is grown by its own rule (below), drawn flat, its foliage in masses, since at story size a 25 m oak's leaves are a fraction of a pixel.

**Views and sections.** With no `organ`, the whole plant from the side, standing on its ground; `roots` cuts the soil away to show the root system (off by default, for a herb as for a tree: a plant is seen standing on its ground first). `organ` draws one organ up close at its true proportions: `leaf` (its blade face on: outline, margin, midrib and veins, petiole, a pea's leaflets, tendrils and stipules), `flower` (from the side), `fruit` and `seed`. `section: true` cuts the organ shown: a leaf across its blade (cuticle, epidermis, palisade, spongy layer and air spaces, stomata and guard cells, a vein with its xylem above and phloem below), a flower down its middle (sepals or tepals, petals, stamens with filament and anther, the pistil's stigma, style, ovary and ovules, the receptacle), the stem across (a herb's ring of bundles round the pith, a monocot's scattered bundles, a tree's bark, cambium, sapwood, heartwood and rings), and the seed down its middle (seed coat, cotyledons, plumule, radicle, endosperm where there is one). A section is drawn from the species' own tissue measures; a section the species has no measures for is refused in words that say so, never drawn from a generic.

**Motion,** as counts at rest on whole numbers, and numbers a param drives:

- `grow`: the plant's life from seed, its stages at whole numbers: 0 a seed, 1 germinating (the radicle out), 2 a seedling (its cotyledons up, or for a pea or an oak left below in the soil, as each germinates), 3 a young plant, 4 grown, 5 in flower (a herb's default), 6 in fruit. A tree's are seed, germinating, seedling, sapling, young tree and mature (its default). A garden tulip grows from its bulb, not its seed, and its stages say so. Between two stages the plant is drawn between them: a leaf that comes in a stage grows from its bud.
- `sway`: the stem or crown swaying in the wind, upright at each whole count; `wind` is how far.
- `days`: a day and a night a count, at midday on whole numbers; a flower that closes at night closes at the half. (A young sunflower's turning from east to west waits: see the build below.)
- `open` (0 to 1): how open the flowers are, a bud at 0.
- `year`: a deciduous tree's year, at midsummer on whole numbers: autumn color, leaf fall, bare in winter, buds breaking and flowers in spring. `season` names where in the year it is.

**The catalog, taxa and search.** A plant is a species asset like any other, so the catalog, the local index and the hosted publish take plants with nothing new. NCBI files every plant under Viridiplantae, a kingdom, whose plain names are "plants" and "green plants", and the classes and families have NCBI's plain names ("flowering plants", "daisy family", "pea family", "beech family"); `scripts/taxa.ts` reads them by its rules as they stand. Above the class it skips the unranked clades, as it does for animals ("dinosaurs"), so "land plants", "vascular plants" and "seed plants" are not words a plant is found by; they are wide enough that they would find every plant in the library at once. A growth form is no taxon, so a tree's spec names "tree" in its own common names.

**Deferred:** the other growth forms; evergreen leaves through the year; a root tip's section (its zones are measured only in diagrams so far); the cell, the chloroplast and photosynthesis, which are figures and diagrams; a leaf turning to the light other than the sunflower's head; pollination and seed dispersal as motion.

## 2026-12-16: plants, as built (step 6)

The design above stands, with the differences named here. Two forms, herb and tree, and four species: the garden tulip (_Tulipa gesneriana_, a herb from a bulb, a cup flower that shuts at night), the common sunflower (_Helianthus annuus_, a herb with a head of florets), the garden pea (_Pisum sativum_, a climbing herb with compound leaves, tendrils, pea flowers and pods) and the pedunculate oak (_Quercus robur_, a deciduous tree with catkins and acorns). Each pair of species tests something the other lacks: a monocot and dicots, parallel and pinnate venation, basal, alternate and compound leaves, four flower types (cup, head, pea, catkin), four fruits (capsule, achenes, pod, acorn), three germinations (from a bulb, epigeal, hypogeal), a hollow stem, a pithy one and a trunk.

**Measured, and from where.** Every measure is a cite in its spec (`rigs/specs/<name>.json`), by source:

| Species          | Height | Sources                                                                                                                                         | What they gave                                                                                                                                                                                                                                                                 |
| ---------------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| garden tulip     | 55 cm  | Horticultural Flora of SE Australia, Go Botany, Wikipedia "Tulip", UF/IFAS geophytes, van Doorn and van Meeteren 2003                           | tepals 38–82 mm, six in two whorls; three-chambered superior ovary, no style; the tunicate bulb and basal plate; opening in warmth, closing in cold                                                                                                                            |
| common sunflower | 200 cm | Gibson and Prigge, Cornell weeds, Purdue crops, VicFlora, Wikipedia, Atamian 2016, Roig-Oliver 2020, Richardson 2020, Fambrini 2010, Ovuka 2025 | blade 50–240 mm, petiole 50–175% of it; 20–40 rays; florets in 34 and 55 spirals; leaf 193 µm (palisade 68, spongy 92, epidermis 14 and 10, 35% air); stomata 127 and 89 per mm²; 36 bundles; achene 8.4–11.3 mm, hull 144–298 µm                                              |
| garden pea       | 90 cm  | NZFlora, Michigan climbers, Go Botany, Purdue crops, Wikipedia, Zablatzka 2021, a pea anatomy study (Mandalay), Sinjushin 2023                  | leaflets 20–60 mm in 1–3 pairs, stipules larger; standard 16–30 mm; pods 50–90 mm with up to 10 seeds; leaflet 120–290 µm, 3–4 palisade layers, stomata both faces; stem 1.6–2.9 mm, hollow, 10–13 bundles, 2 layers of collenchyma; seed coat 80–90 µm, no endosperm; nodules |
| pedunculate oak  | 24 m   | Woodland Trust, Eaton 2016, NZFlora, VicFlora, Nature's Calendar, USDA seed manual, Valladares 2002, Popović 2020, wood anatomy references      | blade 4.5–18 cm, 3–7 lobes, auriculate, petiole 2–7 mm; catkins 3–9 cm; acorn 2–4 cm a quarter to a third in its cup, peduncle 3–13 cm; leaf 112–154 µm, palisade 37–52; ring-porous wood, broad rays, rings 6–11 mm; phenology in Britain                                     |

**Judged, and said so in the code.** A sapwood of 15 rings and a bark of 6% of the radius (at least 1.5 cm) where a species measures neither; the shape of the crown's leaf masses; the oak's root plate (laterals out to the measured spread, sinkers, a short taproot), drawn from the general account of oak roots rather than one measure; the colors where a source gives only a name. A section is drawn from the species' own measures or refused (the tulip's leaf and stem, the oak's catkin); the typical tissue measures in `TYPICAL` apply only to a plant of no species, and only to an organ given no measures at all, since an organ described is a particular plant's, its tissues unmeasured.

**What the drawing does that the design did not say.**

- The herb is seen from 14° above, the tree from 6°; the tree's year is at midsummer on whole counts, and `season: "spring"` is 0.88 of it, when the buds have broken.
- `roots` is off by default (see the design's correction). The soil cut away is an opaque loam (`SOIL`), so pale roots and brown ones both read on it in either theme; it is sized to hold the roots grown full, so the box holds still as they grow. A root thinner than a hairline at story size is drawn as a line that wide.
- A bud is green, its color flushing down from its tip as it opens (an RGB mix of red and green passes through brown; a hue mix through ochre, which read as dead).
- A wilted basal leaf slumps to the ground and lies on it; a climber, held to its cane by its tendrils, sways a fifth as far as a free stem and only its tip bows when it wilts.
- Up close, the tulip's bulb sends its first leaves up (a bulb has no cotyledons), and the acorn is blunt at its cup's scar and pointed at its tip, its radicle toward the tip.

**What looking changed.** Contact sheets of every species in every view and pose, light and dark, drawn with resvg, are how each of the above was found: a brown tulip bud, wilted leaves below the ground line, pale roots lost on pale soil and roots past the soil's edge, the pea vine thrown by a gust as if free, a cut tulip whose far tepals stopped short of the cut ones, acorns that read as a moth, hairs on a leaf section invisible on white, the capsule's stigma and the pod's calyx outside the box. The box test now holds every mark's points inside the box (a stroke's half width aside), for every view, not only the points the drawing reports.

**Frame cost.** Measured as the lint counts it (`phoneMs`, budget 4 ms), the worst a count moves: tulip 1.87 (grow with roots), sunflower 2.19 (grow with roots), pea 3.91 (grow with roots), oak 3.65 (grow with roots) and 3.17 (its year near spring). What brought them there: paths simplified (Douglas–Peucker at a third of a pixel at story size) and drawn as splines; veins drawn only where a leaf is large enough on the page; a sunflower head's florets in sixteen kept rings, each redrawn only when its count of open florets changes; a tree's wood, its leaves and its ground in three kept parts, so a gust moves kept drawings and a year redraws only the leaves; the crown as 60 leaf masses at its limbs' ends; twigs hidden in full leaf.

**Search.** A species is draft, and "plants" ranked leg figures first ("plantar" is a prefix of no word in the query, but "plant" is a prefix of it). A word matched only as a prefix now counts 0.9 of one matched whole (`PREFIX_MATCH`), so a figure that has the word itself outranks one that only begins with it, whatever its standing. "tree" alone still finds the bronchial tree first, by its name; "oak tree" and "oaks" find the oak.

**The guide.** One page, `figures/plants`, rather than one a form: a component is on exactly one page (`guidePageFor`), and the forms share every prop but three. The figures contents stays under 3,000 characters by tightening other entries' words.

**Known limits.**

- The pea at story size is a column of leaves on its cane, true to a 90 cm vine half a leaf wide.
- A tree's night changes nothing (a tree has no flower that shuts); a seedling's roots at a tree's scale are too small to see (the seed up close shows them).
- Not built: a young sunflower's head turning east to west by day; the leaf turning to the light; the root tip's section; the other growth forms.

## 2026-12-16: plants, after review (step 6)

The review asked for each of these against a plate or a measure; what was done, and on what principle.

- **Seeds in section.** Whether a seed stores its food in its endosperm is now in the data (`seed.endosperm`), and the drawing follows it: an exalbuminous seed (sunflower, pea, oak, each cited) is two cotyledons filling the testa, the seam between them, the embryo's axis between them at the radicle's end, the plumule at its inner end; a seed with endosperm keeps it, the embryo in it. The walls are drawn at their measured thickness: `seed.testa` and, round an achene or acorn, `seed.hull` (the pericarp), in micrometers. The sunflower's hull is 220 µm on a 10 mm achene (144–298 µm, Ovuka 2025); the pea's testa 85 µm (80–90 µm); the oak's pericarp 490 µm and testa 110 µm (418–559 and 71–157 µm over 17 genotypes, Nikolić 2010).
- **A plant too small to see.** The whole view keeps one scale, its box the grown plant's, so the frame never jumps and the seed is seen where it will stand. While the plant is under a twentieth of the box's height, a lens in the sky (or in the soil, where there is more room) shows the close view of the seed germinating, ringed at the seed with lines to the lens; each stage is shown whole or not on whole counts and eases between them (`plant-inset.ts`). Rejected: a frame following the plant (the box would jump, and the ground with it), and a seed drawn at a legible minimum (a seed 2 m wide on a 24 m oak's ground).
- **The pea whole.** Leaflets 45 × 28 mm and stipules 60 mm (Michigan climbers: leaflets 1.5–6 × 1–4 cm, stipules up to 10 cm, usually 1.5–8, larger than the leaflets), laid toward the eye as a plate lays a compound leaf. A pale petal is edged in a gray-green line and, up close, shaded in its folds and veined, so a white flower reads on white and on dark with no `outline`; with `outline` in dark the plant is not a white mass.
- **The pea's stem.** The hollow is a hole through every tissue, so the page shows through it. The outline stays round: the anatomy study measures the stem "oval-shaped in outline", Michigan calls it "round", and neither says angled or ridged.
- **The pea's flower cut.** As a legume plate draws it: the standard, the far wing, the keel's far half, the calyx, the staminal tube of nine fused stamens round the ovary, the free tenth above it, the anthers at the tube's mouth, the ovules in a row, the style bent up and bearded under the stigma.
- **The oak.** Open-grown, it is a broad, irregular crown on a short trunk, with heavy, spreading limbs: "an expanded crown with horizontal primary branches" (the European Atlas); about as wide as tall (UF/IFAS: 15–18 m tall, 12–18 m wide, a short trunk; NC State: 12–21 m tall and about as wide, a short, sturdy trunk; the spec's 24 m tall and 26 m wide). Each grown limb runs out from the trunk kinking, giving off a branch at each kink that rises to the light; every branch grows only to the crown's edge, so the wood is the crown's shape and is fitted to the measured width and height with at most a tenth of stretch, which would turn every angle. The leaf masses are round the branches they hold, edged a little past their tips, so no twig shows through a crown in leaf and the winter tree is the same wood. A mass keeps its size through the year and fills and thins with its leaves, the crown together, so a tree in early leaf is a green haze over its twigs, where shrinking masses had left the twigs poking out.
- **The oak's trunk cut.** Rings at their measured 8 mm (6–11 mm) can be told apart at story size only some 0.1 frame units apart, about twenty across the cut; a grown trunk's sixty would merge. So the cut is of a young trunk with as many rings as read, twenty at most, and the guide says so. Its rings are darker lines in both woods, the spring pores just outside each, the broad rays pale and wide, new ones beginning as the trunk grows so that they stay as close together all the way out, with fine rays between.
- **The sunflower.** Its leaves broad ovate to heart-shaped, coarsely toothed, 24 × 18 cm at most on an 18 cm petiole (Gibson and Prigge: 50–240 × 30–180 mm, the petiole 50–175% of the blade), the lower largest, smaller toward the top, as an upright herb's are (a climber's stay as large up its length); turned toward the eye. Wilted, a leaf hangs from its stalk and folds along its midrib, its tip curling under a little, where before its curl rolled it into a disc.
- **A catkin and `open`.** Refused in words: a catkin has no petals to open, so an `open` on it would change nothing the viewer sees, and the model would narrate a change that is not drawn. The guide says so.

**Frame cost after.** A herb's leaves are each drawn about their node and kept while the stem carries them up, so growing draws again only the five or six leaves still growing; the worst counts are then about 1.7 ms (pea and sunflower, grow with roots). The oak is 3.7 ms at worst (grow with roots), its crown about 45 masses; its year 3.1 ms at worst, in the fall.

## 2026-12-16: plants, the forms and motions still owed (step 6)

Four forms join, each because a species needs it, and two motions. Each species is measured and cited in its spec, `rigs/specs/<name>.json`.

| Species                                     | Form   | Size  | What its sources gave                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------- | ------ | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| maize (_Zea mays_)                          | grass  | 2.2 m | 20–21 leaves, the longest 95–103 × 11.3–11.9 cm near leaf 14 (Ritchie; Fan 2021); stalk 1.6–3.3 cm, rind 0.13–0.42 cm (Heckwolf 2015); 153 bundles in the pith under the ear (Legland 2017); veins 134 µm apart, two mesophyll cells between sheaths, bulliform strips above, stomata 90 and 119 per mm² (Miranda 1981; Pengelly 2011; Matschi 2020); tassel 21–54 cm; ear 18–19 × 5 cm, 8–16 rows, always even; kernel 10.9 × 8.2 mm, pericarp 48 µm, aleurone one layer; hypogeal; roots 152 cm deep, 2–3 whorls of brace roots; the root tip's cap 457 µm, meristem 1.5 mm, growth ending 10.5 mm from the tip, hairs 0.3 mm (Alarcón 2017; Watt 2006; Burak 2021) |
| male fern (_Dryopteris filix-mas_)          | fern   | 1 m   | fronds 50–150 cm, the stipe under a quarter of the frond, blade 15–30 cm wide, 20–35 pinna pairs, 15–30 pinnule pairs (BritFe; UWGB; NZ Flora; Mickel and Smith); sori about 1 mm, 5–6 each side of a pinnule's midrib, reniform indusia, tan; spores 43–63 µm, light brown (Gorrer 2020), 64 a sporangium (Ekrt 2015); the annulus round about 80% of the sporangium; fiddleheads in mid-spring; the prothallus heart-shaped, notched, rhizoids at one end                                                                                                                                                                                                           |
| common haircap moss (_Polytrichum commune_) | moss   | 10 cm | stems 5–10 cm, to 18; leaves 6.1–10.2 mm, 0.5–0.8 mm wide, serrate, appressed dry and squarrose moist; 34–52 lamellae, 5–10 cells high, their top cells notched (Hyvönen 2012); seta 5–9 cm, golden brown; capsule 3–6 mm, four-angled, its apophysis set off by a groove; calyptra hairy, covering it; 64 peristome teeth and an epiphragm; spores 5–11 µm, greenish (Sharp 1994); splash cups 4–5 mm (ANBG)                                                                                                                                                                                                                                                         |
| saguaro (_Carnegiea gigantea_)              | cactus | 10 m  | commonly 10 m, stems 30–60 cm across, 12–24 woody rods, one a pleat (FEIS; NPS); ribs 12–30, mature 19–25 (NRCS; LLIFLE); areoles 1.2–3 cm apart, 15–30 spines 2.5–5 cm; branching from 3.75–5 m tall, 5–6 arms, starting 2–3 m up; flowers 10–13 × 5–6 cm, white, at the tips, open from dusk to the next afternoon; fruit 5–7.5 × 2.5–4.4 cm, splitting to red pulp, 2000–2500 black seeds about 2 mm; taproot about 1 m, laterals to 30 m; epidermis and hypodermis about 1 mm (Darling 1989, via Mosco 2012); cuticles of cacti 1–10 µm (Mauseth 2006)                                                                                                            |

**Judged, and said so in the code or here.** Where no page could be read for a value: maize's sheath length (15 cm), anther (5 mm), silk length on the whole plant, the root tip's diameter (1 mm) and its cortex drawn to as many layers as read (a snippet gave 8–15); the fern's frond count (10), sporangium (250 µm), annulus cells (12, a snippet's "about a dozen"), prothallus (5 mm); the saguaro's rib depth (4 cm), chlorenchyma (3 mm, inside Mauseth's 0.5–4.8 mm for cacti), cuticle at Mauseth's upper bound (10 µm), the stoma's pit; and how far it shrinks across when dry (`SHRINK`, 15%): it can lose 23–54% of its hydrated weight (FEIS), and a column whose length holds loses its width by the square root of the volume, about 15% at 28%. The fern's spore stages and the moss's protonema are drawn from course handouts and floras, not one measure.

**Design.**

- A grass is a form of its own rather than a herb with options: its leaf is a sheath and a strap, its flowers spikelets in a tassel and an ear, so it shares the herb's view, ground and inset but not its layout. A spikelet off a grass and a grass with any other flower are refused, as an ear off a grass is.
- A fern and a moss make spores, not flowers, fruit and seeds: `organ: "spores"` draws the sori or the capsules, and with `grow` 0 to 3 a spore growing as a seed would; `open` and the seed organs are refused with the way to say it. The inset over a plant too small to see draws the organ it grows from, its seed or its spore, through each form's own height curve.
- A fern's frond unrolls along its length as `grow` counts, the rolled tip a crozier coiling tighter toward its end (circinate vernation): the season's fronds come up as fiddleheads from 3.3 and spread through 4 and 5, the inner ones last.
- The cactus's ribs are drawn as facets lit by their own normals, as many as can be told apart; its interior in section is drawn once and shrunk with the column as it dries, so a drying cut draws only its pleats again.
- `organ: "root"` cuts a root tip lengthwise: a species without its measures refuses it, as the pea does (its meristem is measured, 1.07 mm, but not its cap, elongation or hairs). The tip is broken across the elongation zone, as a plate breaks a long part, so the cap and meristem show at a scale where cells read.
- **Light.** `light` is a direction, not a lamp: the leaves turn their faces to it (new leaves orient at right angles to the light, Han 2013), and the growing top bends toward it, 25° at most, a judged amount, since the measured bending angles are in figures only. It is refused off a herb or a grass and with an organ.
- **Following the sun.** Atamian 2016 measures a young sunflower's apex angle to the horizon swinging from about 80° to 106°, read from its Fig. 3A since the text gives no range: some 13° either side of upright, east at dawn, upright at midday, west at dusk, and back east through the whole night, ready before dawn. It follows less as its stem stops lengthening and not at all once it flowers, facing east for good (the grown head's east is unchanged, so no drawing at a whole count of `grow` 5 or 6 moves). Not 180° a night: the press said so, the measured angles do not.

**Principles the work turned up.**

- **A kept part reads everything through its props.** A ground kept as `"ground"` drew its width from a variable outside the part, so with roots off it read only `roots`; another plant's ground with roots off was handed back for a sunflower, in another test's draw. Every kept part now takes all it draws as props, and each form names its parts apart (`fernGround`, `cactusGround`, ...).
- **A part's inputs are named for the prop they come from.** The frame-cost check counts a part as drawn again when a moving prop's name is among the inputs it read; a frond keyed `{unroll, ext}` read as never redrawn while `grow` moved it. The derived values now travel under the prop's name (`grow: {unroll, ext}`), and the plant tests count costs as the check does, by what a frame builds that the frame before (the count a step back) does not hold.
- **The box holds every pose.** A sunflower's head rises tallest as it opens, before it nods, and a young one leaning west at dusk taller still; the box now samples `grow` 4.5 and 4.75 and, for a tracking head, dusk. Only the sunflower's box changes (its top from 3.53 to 3.70 units); the other species' are unchanged.

**What looking changed.** Sheets of every species in every view and pose, light and dark: the fern's pinnae as five-point blades smoothed into curves cost 1,600 numbers a frond, now three points and straight-edged, as a plate draws a frond's comb; a moss's carpet too sparse to read as a turf, now denser and narrower; the saguaro's arms leaving the trunk at a fixed share of its height, so a young column's arm budded at its foot, now a few meters up whatever its height; a maize ear hidden among twenty blades, now beside the stem toward the viewer; a lens's ground painted light on the dark page, now the page's own; dark fern roots lost on the loam; a seed of a black cactus lost on the dark page, now with its shine; the capsule's peristome and hood redrawn against Hyvönen's description. A review of the sheets: the saguaro's cut named its epidermis twice, on the ring and in the magnified skin, and its chlorenchyma twice; the ring's outer band is now its skin, unnamed, the epidermis named in the magnified frame alone, and the frame's columns are its palisade chlorenchyma. The moss's sporophytes are named at the middle one's seta under its capsule, clear of the open one's teeth, and a young fern's soil from within it.

**Frame cost.** Under the new count, the worst a count moves: maize 2.5 ms (grow with roots), the fern 3.5 (wilt), the moss 3.2 (wilt), the saguaro 3.2 (grow to its arms), the young sunflower's day 0.1, a light 1.9 (sunflower and maize). The pea's wilt and its turn to the light first read 5.0 and 4.7 ms, all eighteen compound leaves drawn again. Fitting its blades to the shared tolerance (`P.fitted` at 0.004 units) was tried first and drew more numbers, not fewer: a pea's leaflets are already sampled at the fewest points that tolerance allows (twelve), and a stipule's outline simplified to the line strays past it, so fitting it within the tolerance adds points (its lamina 8,676 numbers a frame, then 9,054). What moves is the fix: a stipule sits on its node with no stalk to turn on, so it neither hangs as the leaf wilts nor turns to a light, and a compound leaf's stipules are a part kept apart from both (`stipules${i}`). The pea's wilt reads 3.9 ms and its light 3.7; no drawing at rest changes (drawingDigest), and in light the stipules now face as they do at rest.

**Known limits.**

- Saguaro flowers are 5 cm on a 10 m plant: a speck at story scale, true to it; the close view shows one.
- The moss and fern have no leaf section here (the fern's frond and the moss's stem are refused with what to cut instead); the saguaro's seed is refused cut, unmeasured.
- The tracking amplitude is read from a figure, and the light's bend is judged.

## 2026-12-16: plants, a conifer, a snap trap and a water lily (step 6)

The land plants gain a gymnosperm, a carnivore and a floating-leaved aquatic. Each is measured and cited in its spec, `rigs/specs/<name>.json`.

| Species                             | Form    | Size  | What its sources gave                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ----------------------------------- | ------- | ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Scots pine (_Pinus sylvestris_)     | tree    | 25 m  | 23–27 m on average, to 40; the upper bole thin, flaking and orange-red, the lower plated and grey-brown; old crowns flat or domed (JRC; Gymnosperm Database; Trees for Life); needles 2 a fascicle, 4–6 cm (2.5–9), 1.5–2 mm wide, blue-green, in a grey sheath 5–8 mm; pollen cones 8–12 mm, yellow, clustered at the base of the new shoot; seed cones 6–7 mm at pollination, red-purple, at the shoot's tip (Silvics); a cone grows little for a year, one-eighth to one-fifth of its length by the end of the first season (Woody Plant Seed Manual), then to full size, 3–6 cm, green ripening grey-buff, about 20 months after pollination; seed 4–5 mm, black, its wing 12–20 mm; 3–9 cotyledons, about 6 (Dyshko 2024); taproot 1.5–3 m. Needle cut: 570–726 µm thick, 1309–1587 µm wide (Bozkurt 2023); epidermis 18.6–21.6 µm and hypodermis 7.7–8.6 µm (Galdina 2019; Bozkurt reads 6.6–8.1 and 5.2–6.4); 6–12 resin canals against the hypodermis, each in its epithelium; stomatal rows about 8 on each face (Danusevičius 2012), sunken; the endodermis of 45–54 cells round transfusion tissue and two bundles (Bozkurt; Liesche 2011; Botany Online) |
| Venus flytrap (_Dionaea muscipula_) | herb    | 25 cm | a rosette of up to 8 leaves; traps median 2 cm (1.2–3.1) (Poppinga 2016), 23 mm (Durak 2022); lobes about 82° apart when set (Poppinga); marginal spikes to 8 mm (USFWS); three trigger hairs a lobe, about 1.5 mm, jointed at a constriction of sensory cells (Darwin 1875; Saikia 2021, whose profile of a hair the cut follows); two touches within about 30 s snap it (Böhm 2016; Suda 2020; memory decays with τ 39.7 s, Burri 2020), movement beginning 0.6 s after the second; the snap 0.1–0.3 s (Forterre 2005; Durak), a flip of the lobes' curvature; spikes cross into a cage (Davis 2019); sealed over about 3 h of struggle (Libiaková 2014); digestion, then reopening 5–7 days on (Durak); about 37,000 glands, 0.1 mm across, red (Böhm; Gergely 2018); lobes about 500 µm thick (Poppinga); a cyme of 2–14 flowers, on average 6, on a 20–30 cm scape, petals white, 10–12 stamens (Williams and Scholl 2021; NCSU)                                                                                                                                                                                                                                |
| white water lily (_Nymphaea alba_)  | aquatic | 1 m   | blades 18–36 cm across, deeply cleft, the gap between the lobes' tips 25–131 mm (Muntendam 1996), red beneath when young; petioles 5.8–9.8 mm with four main air canals and many small (Muntendam; NIVA), held open by star-shaped sclereids (Bercu 2003); stomata on the upper face alone (Catian 2013; Shtein 2017); air flows in through young leaves to the rhizome and out through old (Dacey 1980); the rhizome in the mud, scarred by old stalks; flowers 7–14 cm, 4 sepals green outside, 17–28 petals 27–68 mm, 75–131 stamens, closing at night (Linnaeus: open about 7 h to 17 h); after pollination the stalk draws the flower about 30 cm under, where the fruit ripens (BSBI); fruit 1.8–4 cm (VicFlora); seeds 2–3 mm, olive (NZ Flora)                                                                                                                                                                                                                                                                                                                                                                                                               |

**Judged, and said so in the code or here.** The pine's cone width (2.2 cm) and scale count (40; a snippet gave about 30 fertile), its pollen cones to a cluster (14), its limbs (5) and clear bole (18 m), the bark's change two fifths of the way up the bole, its epidermis taken from Galdina's range (the two sources disagree threefold); the flytrap's cilia (15 a lobe, 6 mm), its stalk's wing (6 mm, inside FNA's 2–10), its leaves' rise (20°), its stamens, filament and ovary (no measure found; drawn to a 2 cm flower); the lily's slit (`SLIT`, 16°, from Muntendam's gap on a 25 cm blade), its leaf's thickness (500 µm; none found) and palisade (3 layers, inside Catian's 2–5 for the genus), its stomata a square millimeter (the default 300; a figure of 358 was seen only in a search snippet and is not cited), the pond's depth (1 m; it grows to 3–5 m), and the pads spread front to back at half their spread across (`DEPTH`), so the pond reads at a low eye. The trap's bulge (`BULGE`, 0.16 of a lobe's width) is judged from photographs' shape, not a measure.

**Design.**

- **No new form for the pine or the flytrap.** A conifer is a tree: `leaf.kind: "needle"` draws its crown's masses as bristling tufts, a needle up close in its fascicle and sheath, and its cut; `flower.type: "cone"` is its seed and pollen cones, `fruit.type: "cone"` the cone they ripen to. A snap trap is a herb's leaf of `kind: "trap"`, so any herb can carry one (a tulip given one draws a trap on a short stalk, never shorter than a tenth of the trap). Each refuses the other forms, and the fields that shape only one kind (`triggers`, `cilia`, `fascicle`, `sheath`, `male`, `scales`, `spread`) are refused off it.
- **An aquatic is a form.** Its body is not a herb's: the leaves rise on long stalks from a rhizome in the mud to float flat on the water, the flowers at the surface, the fruit drawn back under. It draws a block of pond: mud with its top face, the water, its surface band, and the plant through them; an eye at 14° looks a little down on the surface. It holds the kind generally: `stem.nodes` leaves, `leaf.wing` the stalk's width, `leaf.canals` its air canals, `flower.count` blooms; `root.type: "rhizome"`. It neither sways nor wilts (the water holds it up) and refuses both; its flower and seed are not cut (unmeasured), and `organ: "petiole"` with `section` cuts its leaf stalk across its air canals. A floating leaf (`anatomy.stomata: "upper"`) is cut with its stomata on top, palisade under them, the spongy layer in columns round large air chambers, star sclereids in them.
- **`catch` is the trap's own logic, as a count.** 0 set; 1 a hair touched once, bent and remembered, nothing moving; 2 a second hair; from 2 to 3 the snap: still for the first third (the lag before movement), then each lobe flips from bulging toward the prey to cupping round it, fastest midway, the spikes crossing into a cage at 3; from 3 to 4 the prey's struggle presses the lobes flat into a sealed stomach, its shape a bump; 5 digesting, the glands red; 6 open again on the remains. The whole numbers are the plant's states, and a beat animates between them. On the whole plant the count moves the trap nearest the eye; the others stay set.
- **Cones grow over two seasons as `grow` on the fruit**, 0 to 3: the red seed cone at pollination (0), a year on hardly grown and green (1, a sixth of its length, inside the seed manual's eighth to fifth), full size and green (2), ripe, grey-buff and open, its winged seeds flying (3).
- **A seedling with more than two cotyledons** lifts a whorl of narrow ones, unveined, and its first leaves are single needles; the asset names them "first needles".
- **A cup that opens flat** (`flower.spread`, degrees) shows its sepals outside its petals, the petals in rings of up to eight, each ring inside a little more upright; the flytrap's five in one ring, the lily's twenty in three. Its stamens bound it, as they reach past its petals.
- **Names.** A part's name is one per key, so where a key means another thing in another plant the asset names it by what is beside it: `sheath` is a leaf sheath, or a fascicle sheath beside fascicles; a cup's `tepal` is a petal where it has sepals. Keys whose names would relabel the existing species are left unnamed (`twig`) or keyed apart (`waterSurface`, not a cactus's `surface`). A berry drawn as a capsule is keyed `berry`.
- **Frame cost.** A crown in tufts drew 13.7 ms while growing (a 44-point tuft three times a mass); ten points (five spikes) for the two dark tufts and a smoothed round for the lit one draws the pine growing in 3.7 ms with its roots. The rest, the worst a count moves: the flytrap's catch 2.4 ms on the whole plant, 1.2 up close, its wilt 3.1; the cone growing 1.0; the lily growing 3.2, its day 2.8, a flower opening 2.2.

**Checks.** Sheets of each species in every view and pose, light and dark, looked at: the flytrap's flower first had the herb's default stamens, 8 mm filaments on 11 mm petals, standing up like fingers; now drawn to the flower. The lily's twenty petals in rings 12° apart hid the center; 8° apart now, spread 75°. The trap's snap eased in as a square drew nothing visible until most of the way; plain smoothstep after the lag now shows it closing. `drawingDigest` against origin/main: every existing drawing identical in its marks, box and anchors; the 16 that differ (each existing plant facing left and seen from above) differ only in the warning that names Plant's props, now one more (`catch`). The callouts corpus: 453 of 453 drawn identically.

**Known limits.**

- The flytrap is drawn to scale: its traps are 2 cm under a 25 cm scape, small in the whole plant; the close view is where the trap is seen catching.
- The flower cut of a cup that opens flat still draws the goblet section.
- A root, stem or wood section refused for want of measures suggested cutting the seed, which the pine and the lily also refuse. Fixed in the next section.

## 2026-12-16: plants, a part named only while it is drawn (step 6)

The pine's sheet labeled "limbs", "upper bark", "trunk", "crown" and "roots" at grow 0.5, 1.5 and 2.5, at the foot of a plant still a seed or a seedling in the lens. The oak and every herb did the same (a flytrap's "stem" and "roots" at grow 0.5), from before this step: the grown form draws its parts at every stage, a few hundredths of a unit tall under the lens, and its anchors were there whatever their size. A story labeling the crown at grow 1 got a leader to nothing.

**The mechanism.** A component may now say which parts it draws at other moments but not now, each with why and when it shows (`absent`, beside `anchors` and `shown`). The evaluator puts them on the node's info. A name that reaches one is refused before any part, anchor or keyed element of that name counts: as a label's or a placement's target ("`n.trunk` is not drawn now: at grow 0.5 the plant draws it too small to read, while a lens shows its first stages; it reads from grow 3"), as a focus, and as a point read. Each refusal then lists what the node does have, without the absent names. The elements stay drawn and keyed, so the trunk grows on from where it was and keeps its identity.

**What a plant counts as drawn.**

- **While the lens shows**, a part of the grown plant is not drawn to read when none of its ink spans the share of the frame the lens itself takes as legible (`LEGIBLE`, 5% of the box's height); a point on no drawing of its own, "leaf" or "flower", goes while the whole plant is too small to read. Its anchor goes. What reads by its own ink stays: a moss's carpet of shoots, wide but low; a pea's cane.
- **A name both the lens and the plant draw is the lens's.** The anchor is the lens's: the seedling's roots, not the plant's at the foot. So is the box, declared as a part: a label to "soil" pointed between the lens's soil and the ground strip before, and now points into the lens.
- **What the lens's frame clips away is not drawn.** The lens's points outside its frame go, and its parts' ink is measured inside it. The pine's seed leaves and first needles rose out of the top of the frame at grow 2 to 2.5, and the two labels that collided at grow 2.5, "seed leaves (cotyledons)" and "first true leaves", both pointed at the empty space above the lens. The frame now holds them (below, "the lens fitted to the stages it shows").
- **Stages.** What a name shows at is found by drawing the plant at each whole stage, 0 to 6, with its other props as given and its motions at rest, kept per build. A flower at grow 3 says it shows from grow 4; the pine's seed at grow 4 says grow 0 to 2.

**Cut refusals.** Each refusal's alternatives are found the same way: by cutting each organ of the species, kept per build. "or cut its leaf, stem or seed" was written once for every species, and the pine and the lily refuse the seed. Each refusal now gives its reason, then the organs its species is cut through: "this tree's wood has no measured section (its rings); cut a needle ("organ": "leaf") instead". A stem, root tip or leaf stalk has no whole to draw in its place, so "leave "section" out" no longer ends its refusal; a leaf, flower, fruit or seed keeps it, followed by the cuts. The explicit alternatives in the form-wide refusals (a fern's "cut a sorus", a cactus's "cut its stem") became computed too, so a species of those forms with fewer measures is told the truth.

**Checks.** A test labels the pine's and oak's trunk, limbs and crown through the lens stages and expects the refusal and the stage, the pea's stem refused while its radicle and cane are named, the lens's roots above the ground, a flower and a seed of other stages, the anchor gone and a focus refused. Another cuts every species through every organ and expects each refusal to name exactly the organs that drew. Sheets of every species in every view, light and dark, and a labeled sheet of every lens species at grow 0.5, 1.5 and 2.5, looked at.

**Known limits.**

- Both limits this section first left open are fixed in the next.

## 2026-12-16: the lens fitted to the stages it shows; a leader ends on ink that shows (step 6)

The two limits the section before left open, both decided: a lens exists to show a plant's first stages, so one that loses the pine's whorl of seed leaves off its top fails its purpose; and a leader must end on ink that is actually drawn, wherever a clip cuts a part, so the fix is in Callouts and holds for every component, not plants alone.

**The lens fitted to the stages it shows.** The lens's reach was the close view's extent through the shoot breaking the ground (`SHOOT`, 1.25), so a seedling the lens still showed rose out of its top: the pine's seed leaves at grow 2, its first needles at 2.5, the oak's and the pea's shoot from 1.5, the saguaro's seed leaves cut across, and the maize's lens, fitted low and wide, lay over the ground strip. The reach now runs on through every stage the lens shows whole, up to the close view's first leaves at 3, and stops at the first it fades from (`insetShown` under 1); through `SHOOT` it still takes every stage it shows at all, as before. The frame holds still, so the seed keeps one size as it grows; the shoot leaves the top only as the lens fades.

What changed, measured against 14f357ae on the whole view at every quarter stage from 0 to 3.5, roots and not (`lens-sil.ts`, silhouettes 800 pixels wide, symmetric Hausdorff distance):

- **Outside the lens identical** (its frame, ring and lines in place, the plant unchanged), the plant in the lens drawn smaller to fit its later stages: the oak (5 to 44 pixels, 214 at 2.75, where the old frame showed only sky), the sunflower (6 to 53), the pea (3 to 36, 118 and 171 at 2.75), the pine (6 to 65), the flytrap (4 to 43). At 2.75 the pine, the sunflower and the flytrap drew nothing in the old lens, all of it clipped away, and draw their seedling now.
- **The lens's frame moved too**: the maize (108 and 141 pixels; its lens now stands above the ground strip, which it lay over), the saguaro (6 to 9; its seed leaves whole in the frame), the tulip (3; 25 to 90 in the lens, its leaf tip in it at 2.5).
- **A pixel or so**: the moss (1 to 2). The fern and the water lily are unchanged.
- **Every plan's shows** (`drawingDigest`, 1121 drawings): identical. The lens shows only at the early stages, which no plan show draws.

Sheets of every lens species at grow 0, 0.5, 1, 1.5, 2, 2.5 and 2.75, roots and not, before and after, in light and dark, looked at. The `absent` stages read as before: the plant test passes unchanged (the pine's and oak's trunk, limbs and crown refused through grow 2.5 and named from 3), and the pine's seed leaves at grow 2 and first needles at 2.5, refused before because the frame cut them away, are named now, their two labels apart.

**A leader ends on ink that shows.** Callouts chose where a leader ends on a part's lines as they are written, before their clip: the points an inside label stands beside (`partPoints`) and the nearest point of an outline (`nearestOutline`, for "at": "edge" and for a part whose middle lies off it). A lens's soil, a band wider than its frame, gave points out in the sky, so "soil" floated beside the lens (oak 1.5, saguaro 0.5, moss). The same held wherever a part's mark is clipped: a bird's far wing and flight feathers, drawn inside the body's outline, had floating labels with arrows (the white stork at rest and in flight, the heron in flight), and the peregrine's "cheek" pointed at empty space. Each line is now cut to the stretches that show through its mark's clips (outline.ts's `shownRuns`, by the clip outlines' crossings), and only those are walked. Where a leader meets a part's edge (`edgeHit`), the crossings were clip-aware already.

The callouts corpus before (14f357ae) and after: 26 of 459 layouts changed, all with clipped parts (birds' wings and markings, snakes', worms' and fish bands, two primates' bodies and a rodent's haunch); warnings 861 to 858, leader length 5756.7 to 5756.0, crossing leaders 512 to 514. Seventeen are longer or cross more by some measure, as a leader that ended on a hidden line now reaches what shows: the great blue heron at rest gains a warning, its far wing showing only behind the near one, where its old leader ended on the hidden part. Five more draw differently with the same leaders (bald eagle in flight, barn owl, earthworm, emperor penguin), by under a pixel but for the owl's "breast", which stands a little lower. Before-and-after sheets of every changed layout looked at. The plant layouts in the corpus are drawn identically, at stages past the lens. A test labels a band seen through a window, at its edge, inside and beside, and expects each leader to end within the window; it fails before the change.

**Through the hosted engine.** The engine's isolate holds each body plan as a stand-in until a story draws one (scene's lazy.ts), answering its keys and its data without its code. `absent` and `parts` are Plant's code, among its keys, so a stand-in asked for either before its plan has loaded loads it, as it does for `render`; the evaluator asks for them only after the render, so the plan is there. The hosted catalog test now labels a pine's crown at grow 1.5 through the stack's engine, after the catalog is published, and expects the refusal with the stage it reads from; at grow 4 the label commits.

## 2026-12-17: an organ up close or cut, kept through the drives that move none of it (step 6)

The frame-cost check that plays a beat's frames in order (29e20e50) found 44 Plant cases over the 4 ms budget, all through `wilt`, `wind` or `open`, and every one an organ view: leaf sections (21), stem sections (11), the maize's root section (3), the sunflower's fruit (3), the male fern's frond and sorus up close (4), and its spores cut (2). Each read the same on all three drives, from 29 to 32 ms for the oak's and maize's stems and the pea's leaf down to 4.2. Nothing in those views moves: a section is a section in a wind, and a frond up close does not wilt. The render drew the whole view again only because the props had changed.

Kept parts, `keepWarm` and the cycle's kept points are the toolkit. The first is enough here, because none of these views moves with the drive. An organ view is now a kept part, `organ`, when it reads none of the plant's state. Its state reaches the drawing field by field, with getters for a close view and as a function for a cut's wilt, which only the cactus stem asks for. So the reads of the first drawing say whether a view moves. That drawing is made once per view (keyed by its props, with only whether each motion is given, as a given `grow` germinates a seed) with nothing kept. From then on a view is drawn one way. A still view is a kept part from its first frame. A view that reads the state is drawn with the render as before, keeping its own parts: a flower opening keeps its florets, a cactus stem cut in a wilt keeps its interior and skin, and a trap closing, a cone or a seed growing are unchanged. Deciding inside the kept part was tried first and failed: a part nested in another only draws, and the evaluator's memo brought back a frame drawn the other way.

Survey on every species, view and drive, frames played in order with warming credited (2090 cases):

- **Over 4 ms:** 0, from 44.
- **The views' drive frames:** 0 ms, from 7.7 to 31.7. Their first drawing costs what it did.
- **Faster:** 155 cases. None slower, and no refusal changes.
- **The heaviest now:** whole plants, under budget. The pea's wilt reads 3.9 ms and its light 3.7.

What is drawn is unchanged:

- `drawingDigest` on every plan's shows: 1121 of 1121 identical.
- Every plant in every show, through `wilt`, `wind`, `open`, `sway`, `days` and `light` in steps, played in one process so kept parts are taken as a viewer takes them: 4557 drawings identical, anchors, parts and absences included.

The budget test now covers every organ close and cut that a drive accepts, under `wind`, `wilt` and `open`. It fails before the change (the sunflower's leaf section in a wind, 10.9 ms).

## 2026-12-17: plants, a shrub form, a rose and a blueberry; wheat and rice (step 6)

Two shrubs on a new form, and the two staple small-grain cereals on the grass form. Each is measured and cited in its spec, `rigs/specs/<name>.json`.

| Species                                     | Form  | Size  | What its sources gave                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------------- | ----- | ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| dog rose (_Rosa canina_)                    | shrub | 2 m   | 1–3 m, arching canes 3–5 m; prickles to 10 mm, flattened and curved; leaves pinnate, 5–7 leaflets 15–40 mm, sharply serrate, petiole 15–35 mm; flowers 1–4, 30–55 mm across, pale pink with a yellowish base; sepals falling; the hip 12–23 mm, globose to ellipsoid, scarlet; achenes 4.5–6 mm, hairy (NZ Flora; NSW Flora; Weeds Australia) |
| highbush blueberry (_Vaccinium corymbosum_) | shrub | 2.3 m | 230 ± 60 cm, several stems from a crown; leaves 3.8–8.2 cm, elliptic, entire; flowers 8–10 a raceme, urn-shaped, 6–12 mm, white; berries 8 ± 1 mm, blue-black under a waxy bloom, crowned by the calyx, many-seeded (NRCS; USDA seed manual; Virginia Tech dendrology)                                                                        |
| common wheat (_Triticum aestivum_)          | grass | 90 cm | 30–100 cm; eight or nine leaves on the main culm; culm 5.5 mm across with a 0.84 mm wall, 45 bundles in two rings (Bisht 2022; FAO); veins 0.15 mm apart; 4 mesophyll cells between; stomata 76 and 73 per mm²; spike of 19 spikelets, 12–17 mm, 3–6 florets; grain 7.3 × 3.6 mm, creased, 45 a head (Gegas 2010; Guo 2018; NZ Flora)         |
| rice (_Oryza sativa_)                       | grass | 90 cm | culm 5.6–5.8 mm, its wall 232–251 µm fresh (Liu 2022); leaf to 12 mm wide, 5 veins a mm, 7–8 mesophyll cells (Chatterjee 2016); panicle 22 cm, 143 spikelets (Bai 2021; Rebolledo 2016); single-flowered spikelets with two sterile lemmas and vestigial glumes, six stamens; paddy grain 7.7 mm (Bhat 2016); water 3–5 cm deep (Zhang 2012)  |

**Judged, and said so in each cite.** The rose's leaf 6 cm (its petiole and rachis together, which the floras give apart), its canes olive green, its 60 stamens for "numerous", its 20 achenes a hip; the blueberry's 9 flowers a raceme, its canes gray-brown, 18 canes; wheat's height, blade and sheath lengths, its colors, its awn (bread wheat is grown awned and awnless; drawn awned), 4 florets, 3 tillers, the aleurone (40 µm) and pericarp (30 µm) derived from their shares of the grain's weight; rice's 60 bundles at the culm's base, its 40 cm leaf, 20 cm sheath, awnless (as most grown rice is), its pericarp (7 µm) and aleurone (20 µm) from FAO's weight shares. Rice's vein spacing (152 µm) and its 4.8 veins a millimeter do not quite agree in Smillie; the cite says so.

**Design.**

- **A shrub is a form.** Many woody canes rise from a crown at the ground, no trunk: `crown.limbs` is their number, `crown.width` the spread, `crown.shape` arching (a rose's, rising and bowing over, longer than the shrub is tall), upright (a blueberry's vase) or round. Each cane carries alternate side shoots up its upper part. The leaves are drawn as a tree's are, in masses, but each mass the size of a few leaves round its shoot, so the canes show between them. Prickles (`stem.prickles` to 10 cm of cane, `prickle` length, `hooked`, `prickleColor`) are drawn along the canes where they stand out against the sky, not end on. Flowers stand at the shoots' tips in a cup, or hang in racemes as urns (`flower.type: "urn"`); the fruit is a rose's hip (`fruit.type: "hip"`) or a berry, crowned by its calyx (`fruit.calyx`). A deciduous shrub takes `year` and `season` as a deciduous tree does, tinting, bare in winter with its hips kept, its flowers shown only in leaf. Wilting leans its canes out from the middle; a gust turns each cane about its foot in its own time.
- **A small-grain cereal is a grass** with `flower.inflorescence` spike or panicle in place of maize's tassel and ear (`fruit.type: "grain"`, not `"ear"`); each is refused the other's fruit. One head at the top of each culm: a spike of spikelets in two ranks along a zigzag rachis, awned by `flower.awn` (wheat), or a panicle of branches that nods as its grains fill (rice). `stem.tillers` draws tillers behind the main culm, mirrored in pairs; `root.water` a paddy's water over the ground.
- **What differs from maize, cut and close.** A C3 leaf (`leaf.anatomy.kranz: false`, `mesophyll` cells between veins, `mestome`) draws each vein in a thick-walled mestome sheath inside a pale outer sheath, with lobed mesophyll cells and their chloroplasts filling the blade round air spaces, where maize's veins sit in a wreath of mesophyll (Kranz). A hollow culm (`anatomy.bundles: "ring"`, `hollow`) cuts to two rings of bundles round the hollow, chlorenchyma under the rind, where maize's solid stem scatters them. The grain cuts round in section without maize's dent of floury endosperm. Up close, wheat's spikelet opens its glumes and lemmas, awns cut at the plate's edge, anthers hanging out; rice's shows its sterile lemmas, lemma and palea; wheat's grain shows its crease and brush, rice's its hull beside the brown grain.
- **Names.** Keys that existing species already name another way are kept apart: `headSpikelets`, not maize's `spikelets`; `paddyHull`, not `hull`; a berry's `skin` up close but the whole shrub's `berries`. The garden pea's leaflets take its leaf's margin now that a compound leaf may be serrate (the rose's); its spec now says "entire", as its floras do, and every drawing of it is the same.
- **Named as their own anatomy, not maize's.** A maize kernel's pericarp is its hull in the milling trade, but a wheat or rice grain's hull is its lemma and palea, round the pericarp, which is part of the bran: the small grains name the layer "pericarp". The tip cap is a maize kernel's pedicel end, where it was borne on the cob; a wheat or rice grain has none, and its cut draws none. A hollow culm's outer band of fibers is its sclerenchyma, where maize's solid stalk has a rind.
- **Drawn at the props it is given.** The shrub draws directly at its state: no steps, nothing drawn before a beat plays. Its parts are kept apart by the props that shape them, as a tree's are: the canes and the leaves' shapes by the build and the growth, which changes them no more after grow 4; the blooms by the build, the growth to the fruit's full size and the opening. The year only colors and fades the leaves' shapes in lots, ripening only recolors the fruit, and a gust or a wilt turns whole canes, so none of those draws the shrub again. A first version drew growth and opening at kept steps warmed before a beat played, to meet a frame budget of 4 ms; the budget was never measured on a phone and is suspended, and the steps, their warming and the test that held plants to it are gone.
- **What the frame budget left in Plant, audited.** Each part Plant keeps apart was held to one test: does it draw exactly what drawing directly would, with no cache of poses and no approximation? Kept, because each is an exact memo keyed by every prop its drawing reads, a still part split from a moving one: the sunflower's florets in rings, each drawn from its own props whichever path draws it; a tree's ground, wood and leaves, the wood by the build and growth only; a herb's ground and leaves, and a compound leaf's stipules apart from the rest of it (the stipules come first in the leaf either way); an organ up close or cut kept apart when its view reads none of the state (db811b59); the forms' grounds, fronds, blades, carpets, pads and the cactus's interior, each keyed by the build and the state it is drawn from; the herb's box drawing each leaf once and a swayed state's stem alone, since its other points are taken unbent in every state. Removed: the cactus's magnified skin, kept by props its drawing never read, so a node given another build kept the old skin; it is drawn with the section, as it was built every frame anyway. The test that held every plant to 4 ms is gone with the shrub's steps. The conifer's tufts keep their ten points, so no drawing changes, but their comment no longer cites a frame's cost.

**Checks.** Sheets of each new species in every view and pose, light and dark, looked at (`plant-sheets/r8`). On the way: a rose's leaves first drawn one by one, then as sprays, read as noise at a shrub's scale, and became masses; hips drawn as slivers seen end on became page-facing ovals; flowers on bare winter canes are hidden out of leaf; a cane-thick stalk under the close views is the shoot's width now; wheat's awns, 4 cm on a 1.4 cm spikelet, dominated its close view and are cut at the plate's edge; the grains first cut with maize's dent. A kept part that read none of its props kept the rose's blooms for the blueberry; each reads the build it is drawn from. `drawingDigest` against origin/main: the 1121 existing drawings identical; every plant through its drives in one process (`posed`, steps of 0.1 to 2): the 4557 existing drawings identical, anchors, parts and absences included.

**Known limits.**

- Flowers and berries are drawn to scale: a blueberry's 9 mm urns are a dot or two on a 2.3 m shrub; the close views show them.
- No shrub's cane or flower is cut: no source measured them. The root tip is cut for neither cereal.
- A rose's and a blueberry's seed up close are the generic seed.

## 2026-12-17: Bat, the wing as a hand (encyclopedia)

Bat (`scene/src/bat.ts`) draws a bat. The species are the little brown bat (_Myotis lucifugus_), a vesper bat that calls from its larynx, and the Egyptian fruit bat (_Rousettus aegyptiacus_), a fruit bat that echolocates by tongue clicks.

**The plan.** A bat's wing is its arm and hand. The humerus and the forearm (the radius) carry a short thumb, clawed and free of the wing, and four long fingers, digits II to V, each a metacarpal and two or three phalanges. Skin stretches between them: before the arm from the shoulder to the wrist (the propatagium), between the fingers (the dactylopatagium), from the fifth finger to the flank and the ankle (the plagiopatagium), and between the legs and the tail (the uropatagium), held out by a spur from the ankle, the calcar. Every length is over the forearm, the measure bat workers take in the field, so a species is its bones' lengths in forearms.

**The drawing.** The animal is placed in 3D and drawn orthographically: from below (the default, the wing as a field guide shows it), above, the side and the front, the side and front from 20 degrees above. Each wing lies in a plane through the body's long axis, turned up or down about it (`stroke`). Its bones lie in that plane, each at an angle from straight out that opens from folded to spread (`spread`). The angles are judged from photographs of the spread wing and of folded bats, and set so the spread wing spans what was measured. Folding turns each finger's first phalanx back on its metacarpal by 150 degrees, so a folded finger lies doubled along the forearm instead of reaching past the elbow (judged from photographs of roosting bats). The membranes are polygons through the joints, their free edges bowed in between the fingertips as a taut membrane's are. The face of the membrane that shows (its underside from below) is a shade lighter. The trunk, head and muzzle are ellipsoids, their outlines the hull of sampled points. The bones are drawn over the membranes in a pale mix of the membrane and the belly, so they read through it, as they do in a photograph against the light.

**Motion.**

- `flap` counts wingbeats, at rest on whole numbers. The wings swing down from the mood's stroke by up to 45 degrees, then up past it, and fold a third of the way on the upstroke, from its bottom to its top, as films of flight show the wing flexed on the way up (judged; the numbers are not from a measured kinematics study).
- The moods: flying (spread, the wings 21 degrees up), gliding (spread, nearly level) and roosting. Roosting turns the bat head down about its feet, its wings folded against its flanks, and draws a perch above it. It is drawn from the side or the front; from below or above it is refused, naming `view`.
- `call` counts echolocation calls. Each is a pulse spreading from the mouth over the first half of a count, drawn as wavefronts; with `prey`, an insect that many forearms ahead, its echo comes back from the prey over the second half. A call from the larynx is a train of three wavefronts; `clicks` draws a fruit bat's pair of tongue clicks as two close together. The speeds are not to scale: a count is one call and its echo, however far the prey.

**Named only while drawn.** As a plant's parts are, a bat's call, echo, prey and perch are named only while they are drawn. Each is refused with when it shows (`absent`): a call over the first half of each count of `call`, an echo over the second half and only with prey, prey only when `prey` gives it, the perch only while roosting. Their anchors go with them.

**The species and what was judged.**

- _Little brown bat._ The fingers are Belinne and others' (2024) means for seven females, in mm: forearm 35.91, thumb 5.95, second metacarpal 30.76, third digit 32.67 + 11.57 + 9.90 + 5.79, fourth 31.62 + 9.48 + 10.24, fifth 30.86 + 8.98 + 8.14. So digit III is 1.669 forearms, IV 1.43 and V 1.336, and the phalanges' shares of each finger are the plan's for every species. Fenton and Barclay (1980): ear 11.0 to 15.5 mm (0.37), tragus 7 to 9 (0.22), hind foot 8 to 10 (0.25), the foot about 55% of the tibia (so the leg 0.45), the calcar about 17 mm (0.47), the skull 14.0 to 15.9 (the head 0.42), a short rostrum (the muzzle 0.3 of the head, judged). The tail 1.05 is the middle of ADW's 28 to 65 mm near the commoner values; the head and body 1.3 is judged from Wikipedia's total length, 80 to 95 mm, less the tail; the humerus 0.62 is judged from photographs of the skeleton. The drawn wingspan is 6.74 forearms, 242 mm on a 35.91 mm forearm, inside ADW's 222 to 269.
- _Egyptian fruit bat._ Soliman and Taha (2023) measured adults by caliper, the third digit 139 to 148 mm from wrist to tip and the fifth 100 to 115 against forearms of 80 to 90: digit III 1.64 forearms, V 1.27. Digit IV (1.38) and II (0.8) are judged between, from photographs; the thumb, 22 to 31 mm (Wikipedia), is 0.3. ADW: a claw on the first and second digits (`indexClaw`), ears about the muzzle's length and blunt (0.22, rounded), large eyes, a pale yellow collar, membranes dark brown, tongue clicks of 12 to 70 kHz. The head and body, 1.52, is judged from a total length of 15 cm less a short tail; there is no tragus. The drawn wingspan is 6.75 forearms, about 595 mm on 88, against ADW's and Wikipedia's "about 60 cm".

**Left out.** A horseshoe bat's noseleaf, and calls sent through the nose, would be a build of their own (a leaf round the nostrils, the call's source moved to it); no species here needs it. The bones are drawn as a skeleton laid on the membrane, not cut; no section is offered, since what a section would show of a wing is skin and bone.

**Taught.** Bat is taught beside the birds, the other animal that flies, on the page that was figures/birds, now titled for both: figures/birds-and-bats ("BIRDS", "BATS"). A page named for birds alone would misname what it teaches. The old name, figures/birds, was published: an older manual, a cached tool schema or a shared story's guide link may still ask for it. A part keeps the names it had (`formerly`), and scene_guide answers one as the page, though neither the tool's schema nor any contents lists it. The figures guide's contents were 2,999 characters of their 3,000, and the animals page, 25,574 of 25,000 with Bat on it, could not take it. A page of its own would have put the contents over. To make room, three lines of the contents say less where their page says it: the crustaceans' "whose claws and bodies" is "whose bodies", the echinoderms' "cut to the water vascular system" is "cut to their canals", and the primates' "on all fours, upright" is "walking". The contents are 2,986 characters.

**Vetted.** Both species from below, above, the side and the front, flying, gliding and roosting, through a wingbeat at eighths, calling and clicking with prey ahead and the echo back, facing either way, with the bones, the membranes and the head labeled in groups, in light and dark. Existing drawings are unchanged: 1,219 digests match 93831b28's.

## 2026-12-17: Salamander, the tetrapod's first plan (encyclopedia)

Salamander (`scene/src/salamander.ts`) draws a salamander or a newt (Caudata). The species are the fire salamander (_Salamandra salamandra_), the smooth newt (_Lissotriton vulgaris_), a breeding male in his crest, and the axolotl (_Ambystoma mexicanum_), which breeds with the larva's gills and fin.

**The plan.** A salamander keeps the first tetrapod body: a long trunk slung between four short legs sprawled to the sides, the upper arm and thigh held out level, a long tail, a broad flat head. Four fingers on the hand and five toes on the foot, none clawed. The body is a tube in 3D, as Reptile's is (tube.ts): 90 stations from the snout to the tail's tip, each an ellipse, the head broad and flat, the tail flattened side to side under a fin. Lengths are over the snout-vent length, the field measure. The build adds a fin (none; tail, a sheet above and below the tail; or back, from behind the head down the back and round the tail), `wavy` (a breeding male newt's notched crest; a back fin is `crest` high over the trunk and `fin` high over the tail), `gills` (three stalks either side of the head, fringed all round with filaments, so they read as plumes from the side and from above), `parotoids` (a gland behind each eye), costal `grooves` down the flanks, and markings: spots, blotches (two uneven rows down the back, a fire salamander's) or speckles.

**Motion.** The two gaits are the two waves of the trunk that electromyography of walking and swimming salamanders shows (Deban and Schilling 2009, _Ambystoma maculatum_; Frolich and Biewener 1992):

- `stride` counts steps. The trunk bends as a standing wave, its nodes at the girdles: the shoulders and hips swing to the side of the stepping legs, the middle of the trunk the other way, by up to 14 degrees, judged from films; the tail follows a quarter step behind, a wave running down it. The feet step in diagonal pairs, the near fore with the far hind, each swinging forward lifted and sliding back planted.
- With mood `swimming`, the legs fold back along the flanks and `swim` counts tail beats: a wave travels from the head to the tail's tip, a wavelength about the body's length, its sideways reach growing from 3 degrees at the snout to 37 at the tip.
- The moods are calm, alert (the belly raised, the head up) and swimming (off the bottom, the legs folded). `stride` while swimming and `swim` on land are refused, each naming the other.

**Metamorphosis.** An axolotl never metamorphoses in the wild; it breeds as a larva (neoteny, paedomorphosis), and Djorović and Kalezić measured paedomorphic smooth newts beside metamorphic ones in one pond. `metamorphose`, 0 to 1, takes a gilled animal through the change it can be brought to: the gills and the fin shrink away together. Once they are gone they are named nowhere: a label on `gills` or `fin` at 1 is refused with how they shrank (`absent`), as a plant's parts are. A fin from above stands edge on and is not drawn, and is refused naming the side view; the costal grooves likewise.

**The species and what was judged.**

- _Fire salamander._ Kalezić and others (2000), Table 3, females from Despotovac (n 14), mean mm: snout-vent length 116.86; head to the gular fold 25.84 (0.221); head width 21.56 (0.184); axilla to groin 63.62 (0.544); tail 73.10 (0.626); forelimb 35.02 (0.300); hindlimb 37.17 (0.318); eye 5.99 (0.051); parotoid 13.53 (0.116). The trunk's width was not measured: judged equal to the head's, 0.18, from photographs. No costal grooves: a fire salamander's are faint. Black with six yellow blotches a row, a dark belly and a black eye.
- _Smooth newt._ Djorović and Kalezić (1996), Appendix Tab. 1, metamorphic males of population V2 (n 25): snout-vent length 39.15; tail 41.92 (1.071); head width 5.92 (0.151); axilla to groin 20.46 (0.523); forelimb 14.08 (0.360); hindlimb 14.66 (0.374). Their head length runs to the jaws' angle, 5.20 (0.133); the head to the gular fold is judged 0.16. The tail's height, 9.73 against the females' 5.46, is the male's crest: the fin's height is judged 0.094 so the tail's whole depth comes to 0.25 of the snout-vent length, as measured, and the crest over the trunk 0.06, from photographs of breeding males. Trunk width (0.13) and eye (0.05) judged. Olive brown with dark spots, the belly orange.
- _Axolotl._ Veith and Figiel (2022) measured adult snout-vent lengths of 145.7 mm (five males) and 138.0 (eight females); the San Diego Zoo's fact sheet gives a head of 40 to 46 mm and a tail of 97 to 120. Over about 142 mm: head 0.30, tail 0.78. Head width (0.25), trunk (0.20), the limbs (0.26 and 0.28, underdeveloped), the eye (0.03), the gills' reach (0.20), the fin (0.08 over the tail, 0.02 over the trunk: it rises low behind the head and deepens down the tail) and twelve costal grooves are judged from photographs. The wild type: dark olive brown with gold speckles, the gills dark red.
- "Mexican walking fish" is left out of the axolotl's names: it put an axolotl among the fish when one searched for fish.

**Taught.** Salamander is taught beside the frogs. A page named for frogs would misname it, so figures/frogs is now figures/amphibians ("FROGS AND TOADS", "SALAMANDERS AND NEWTS"), the old name still answering as the birds page's does. The contents had 61 characters to spare after the bat: the amphibians line, the sponges' and the corals' say less where their page says it ("vase to crust", "branching to plate", "larva to adult"). The contents are 2,939 characters, keeping room for the sea cucumbers and the myriapods.

**Vetted.** The three species from the side and above, calm, alert and swimming, walking and swimming at quarters, the axolotl through metamorphosis at 0, 0.5, 0.6 and 1, facing either way, labeled, in both themes, against photographs. A first sheet looked from 26 degrees up, the side view the other tube plans share: there the far elbows and knees crested the back as dark spikes, read as fins, and the far feet hid behind the body. A salamander is photographed nearly level, so its side view looks from 10 degrees up: the far feet show under the belly beside the near ones, darker, and nothing of a far leg stands over the back. A step's reach was cut too, the forefoot planting at most 0.4 of the leg ahead of the shoulder, where it had reached under the chin. The drawing measures its species: the tail and head width over the snout-vent length within 3 and 5 percent of the cited means (`salamander.test.ts`). Existing drawings are unchanged: 1,219 digests match 93831b28's.

**Left out.** Lungless salamanders' nasolabial grooves, a hellbender's skin folds, the sirens' missing hind legs and an olm's reduced eyes would each be a build of their own; no species here needs them. Tongue projection is not drawn.

## 2026-12-17: Myriapod, centipedes and millipedes (encyclopedia)

Myriapod (`scene/src/myriapod.ts`) draws a centipede (Chilopoda) or a millipede (Diplopoda). The species are the brown centipede (_Lithobius forficatus_) and the white-legged snake millipede (_Tachypodoiulus niger_), a round-bodied julid.

**The plan.** The body is a chain of rings, drawn as a tube in 3D, as Salamander's is. Each ring is a little narrower at its joint with the one before, and its rear margin is banded darker. Its parts:

- **The centipede** is flat (depth 0.35 of the width). Its head carries long antennae of many articles and a cluster of ocelli. A short forcipular ring follows, whose legs are the venom claws, the forcipules, curved forward under the head to meet in front; `open` spreads them. Then come the leg-bearing rings.
  - One pair of legs a ring, each pair a little longer than the one before, so they do not tread on each other (Wikipedia, "Centipede"). From above they fan forward at the front and back at the rear.
  - The last pair trails long behind, off the ground, never walked on.
  - On a stone centipede the tergites are long and short by turns, with the seventh and eighth both long (Wikipedia, "Lithobiomorpha"). `"tergites": "even"` makes them alike.
- **The millipede** is a cylinder. A round head carries short, slightly clubbed antennae of seven articles. Then:
  - the collum, wider, with no legs;
  - three rings with one pair each;
  - the rest with two pairs each, the diplosegments (Wikipedia, "Millipede");
  - the last two rings without legs, and a pointed telson (judged from photographs; BMIG notes the projecting telson).
- `segments` counts a centipede's leg pairs, always odd, drawn from 15 to 61, or a millipede's rings, from 20 to 90.

**Motion.** `crawl` counts steps. Each leg's foot slides back planted for a share of the step, its duty factor, then swings forward lifted. The pairs keep time in a wave:

- A centipede's wave runs back along the body, each pair after the one in front, with the left and right legs half a step apart. This is the retrograde wave with sides in antiphase of Yasui and others (2017) and Ambe and others (2021). Its duty factor is 0.5, and a pair steps 0.17 of a step after the one in front.
- A millipede's wave runs forward from the tail, each pair before the one behind it, with left and right together. This is the direct wave with sides in phase. Each foot is down 0.8 of the step, and a pair steps 0.07 ahead of the one behind.

The directions are cited; the shares (duty factors, lags and how far a foot reaches) are judged from films. The body moves on by what a planted foot slides back, carried within a step as the other plans carry theirs, so a scene moves the node by the stride. The figures guide gives it: 0.14 a count for the millipede at width 6.

The moods are:

- a centipede's calm, alert (the front raised, the claws a little open) and striking (raised, the claws spread);
- a millipede's calm, alert and coiled.

Coiling winds the body into an Archimedean spiral, head in the middle, each turn against the last, the legs folded in and the antennae laid back, as Wikipedia describes _T. niger_ coiling with its legs inside and head in the center. The legs are then named nowhere, and a label on them says they show as `coil` goes below 1. `crawl` while coiling is refused.

**Names of parts.** From the side, the far legs, far last legs and far antenna are `legsFar`, `ultimateLegsFar` and `antennaeFar`, drawn before the body; the near ones are `legs`, `ultimateLegs` and `antennae`, drawn after it. From above there is no near or far: both sides' legs are `legs`, drawn under the body, and a label on a `…Far` part says so and how to tell them apart.

**The species and what was judged.**

- _Brown centipede._
  - 18 to 30 mm long and up to 4 mm broad: width 0.13 of the length (Wikipedia).
  - Chestnut brown; 15 pairs of legs (BMIG, Wikipedia).
  - Judged from photographs: the head (0.07), the antennae (0.38), the legs (1.6 of the width) and the last legs (0.3).
- _White-legged snake millipede._
  - Shiny black, with contrasting white legs and a pointed projecting telson (BMIG, the Wildlife Trusts).
  - Up to 6 cm long (the Wildlife Trusts).
  - 41 to 56 rings and around 100 pairs of legs (Wikipedia). It is drawn with 50 rings, which gives 91 pairs.
  - Judged from photographs: the width (0.075 of the length) and the legs (0.9 of the width).
- Its name holds "snake", so a search for snakes finds it after the four snakes. Unlike "Mexican walking fish", it is the species' own name, and it stays.

**Pale legs.** White legs vanished on a light page. An outline is the author's to ask for, so a pale leg instead gets a darker line down its shaded side, as a round leg shows. It reads on both themes.

**Taught.** The insects page now teaches centipedes and millipedes too: "CENTIPEDES AND MILLIPEDES", beside "SIX LEGS AND EIGHT". Its contents line holds "insects, spiders, scorpions, centipedes and millipedes".

**Vetted.** Both species, labeled, in both themes, against photographs:

- from above and the side;
- striking and coiled;
- walking at 0.3 to 0.5 of a step.

The tests also check every mood in both views, the box holding still through a step and every mood, and facing left. The sheets found two problems:

- From above, both sides' legs were named as far legs. They are now `legs`.
- The white legs vanished on a light page; see "Pale legs" above.

**Left out.** Not drawn:

- a house centipede's long legs and compound eyes;
- a giant centipede's (Scolopendromorpha) 21 or 23 pairs, though `segments` gives them;
- the flat-backed millipedes' paranota;
- a pill millipede's ball;
- a centipede's body waving from side to side at speed;
- the ozopores' secretions.

## 2026-12-17: plants, a floating aquatic, the common duckweed (step 6)

The aquatic form takes a second kind of plant: one that floats free, rooted in nothing. Common duckweed (_Lemna minor_) is measured and cited in its spec, `rigs/specs/common_duckweed.json`.

| Species                         | Form    | Size | What its sources gave                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------- | ------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| common duckweed (_Lemna minor_) | aquatic | 4 cm | fronds 1–8 mm, usually 2–4, 1.3–2 times as long as wide, 3 veins (Go Botany; VicFlora; Flora of the Burren; Florida atlas); one unbranched, hairless root a frond, to 15 cm, sheathed at its base, its cap obtuse (Go Botany; Acosta 2021; NZ Flora); two budding pouches, a stipe holding mother and daughters (Acosta 2021); flower of two stamens and a pistil in a spathe, one ovule; fruit a utricle 0.8–1 mm; seed with 8–15 ribs and an operculum (USFS; KS Wildflowers; NZ Flora); frond about 0.3 mm thick, 13–15 air chambers across, one layer (de Lange 1973; Sánchez Anta 1984); stomata above only, raphides, no tracheids (Sánchez Anta 1984; Acosta 2021); no turions (Ziegler 2023) |

**Judged, and said so in each cite.** The frond 3.0 × 2.0 mm, the middle of its usual size at a proportion of 1.5; widest at 0.55 of its length, its node at 0.22 and its pouches at 0.1 (drawn, unmeasured); 3 veins, the modal count; a colony of 4 fronds for "2 to several"; the root 4 cm, the size of the whole drawing, for "usually much shorter than 15 cm"; the upper face #4f9a2e for "bright green", the lower #8db86a, paler; the root #e9ebdd and its cap #c9c2a0; 15 chambers, inside de Lange's range; 12 ribs, inside 8–15; one seed a fruit, for its one ovule; the fruit 0.9 × 0.65 mm. No flower is measured anywhere: the spathe 0.7 × 0.45 mm, the stamens out to about 1 mm and the ovary 0.25 mm are judged so the flower sits in its pouch under the fruit's size. A Kansas page gives the root as "3/5 inch", read as a slip for 15 cm and not used; Wikipedia's turions belong to _L. turionifera_ and are not followed.

**Design.**

- **Floating is told by the root, not by a name.** `root.type: "free"` says the roots hang in the water, against a rhizome in the mud; it is allowed only on the aquatic form, and the build's defaults are the floating plant's when it is given. The frond is a stem and leaf in one, a thallus: `leaf.kind: "frond"`, a leaf kind because it is drawn, cut and measured as a blade is. `leaf.colony` counts the fronds held together, `leaf.anatomy.chambers` the air chambers across its width in the one layer, `leaf.anatomy.raphides` its crystal cells; `flower.type: "spathe"`, `fruit.type: "utricle"`, `seed.ribs` and `seed.operculum` are its own. A rooted aquatic is refused all of these, and a floating plant the rooted lily's stem, pads' stalks, canals and wing, roots to uncover, a year or season (it buds new fronds while warm and rests the winter as fronds at the surface: drive `grow`), wilting and a seed or root grown from. The refusals name the prop and say what to give instead.
- **Its growth is a colony budding.** Grow 0 is one frond with its root; each later daughter buds from a side pouch of its parent, alternately left and right, grows to full size over two stages, then buds its own; its root grows in a stage behind it. By grow 6 the colony holds mother, daughters and granddaughters, each a little smaller by generation. No seedling story: duckweed spreads by budding, and its flower is rare. The flower is drawn whole only when a story opens it (`open`), at its true size, a speck; the close view shows it.
- **Drawn from above.** The camera stands at 60° over the water, higher than a rooted plant's, so the colony reads over its roots, which hang a dozen frond lengths under it. Wind ripples the water and drifts and turns the fronds, their roots trailing; there is no stem to sway.
- **Up close.** A frond from above with a daughter on its stipe from one pouch and a young bud in the other, its veins from the node, its root broken off under it; the root alone from its sheath to its cap, two parts at its two ends; the flower, a spathe round two stamens and a pistil, no petals, the spathe's far wall behind them and its edge before, the stigma and then each stamen out of it as it opens; the utricle round its seed, and the ribbed seed under its lid.
- **Cut.** The frond cuts to its upper epidermis with stomata (none in the lower), a few rows of chlorenchyma with its chloroplasts, one layer of air chambers, raphide cells, a strand of pale phloem-like cells without tracheids, named "vascular strand (no tracheids)" and never xylem, and the lower epidermis. Its stem, flower, seed, fruit and root are refused, each saying why (no stem apart from the frond; tissues unmeasured).
- **Names.** New keys keep every existing label: `daughters`/`daughter` (daughter frond), `pouch` (budding pouch), `freeRoot` (root), `rootSheath`, `spathe`, `utricle` (fruit (utricle)), `ribs`, `airChambers` (air chambers (aerenchyma)), `raphides` (raphides (calcium oxalate)), `strand`. The whole plant's anchors name the frond, the water and the roots, never a base of a stem or a leaf.

**Checks.** Sheets of every view and pose, light and dark, looked at (`plant-sheets/r11`). On the way: at 40° the colony was a dot on a tall water column, and the camera rose to 60°; the frond's daughter first hung below the water's edge and the water's patch sat off center; the root's sheath was hidden under the frond up close and is shown in the root's own view; the spathe drawn over the flower hid its pistil, and now its far wall is behind and only its edge in front. Every existing drawing identical (`drawingDigest`).

**Known limits.**

- The flower and the fruit are drawn to scale: a speck on a 3 mm frond.
- Labels of the frond cut crowd its few rows: vet reports the chloroplasts' leader crossing the chlorenchyma, and up close the ovary's crossing the stamens.
- The root tip is not cut: its section is unmeasured.

## 2026-12-17: plants, a rosette form, the aloe (step 6)

A ninth form, the rosette: stemless, its thick leaves storing water in a spiral at the ground, offsets (pups) round its base, a flowering stalk from its middle. It holds the aloes, agaves, houseleeks and echeverias; its first species, _Aloe vera_, is measured and cited in its spec, `rigs/specs/aloe_vera.json`. Nothing in code is the aloe's by name: its numbers are the form's defaults and its spec's build.

| Species                 | Form    | Size  | What its sources gave                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ----------------------- | ------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| aloe vera (_Aloe vera_) | rosette | 50 cm | stemless, suckering, a dense rosette of more than 10 leaves, about 16, erect to slightly spreading (Hortflora; ICRAF); plant 0.4–0.7 m (KPU); leaves 25–50 × 4.5–7 cm, grey-green and waxy, spotted when young, lighter below, grooved above (Hortflora; ICRAF; LLIFLE); teeth firm, pale, 1.5–3 mm, 10–20 mm apart (Hortflora; ICRAF); 3–4 suckers a season, cut at 15–20 cm (Cristiano 2016; ICRAF); inflorescence 60–100 cm, racemes 30–40 cm, dense; perianth 28–30 mm, yellow, of six tepals joined in a tube, pendulous; pedicels 4–5 mm; 6 exserted stamens; ovary 3-locular (Hortflora; ICRAF); a loculicidal capsule, triangular (ICRAF; Cristiano 2016; Flora of Southern Africa); seed 5.7 × 4.3 mm (Plant Atlas); leaf 21.7 mm thick at its middle watered, 15.2 mm in drought; cuticle 11.8–16 µm, epidermis 43 µm, stomata on both faces 21.1 and 23.4 a mm², guard cells 55 µm, pore 4–6 µm wide; rind 1.83 and 1.74 mm, its cells 140 × 71 µm; bundles at the rind's inner edge 8–9 cells apart; water store 84% of the thickness (Silva 2014); storage cells to 300 µm (Ahl 2019); latex in the bundles' pericyclic cells (NTP 577; Hamman 2008); titratable acidity 8.5 mmol H⁺/kg at dusk, 48.1 at dawn (Winter and Smith 2022); all four CAM phases, the night 78–85% of the day's uptake, midday uptake negative (Patishtán 2010) |

**Judged, and said so in each cite.** 16 leaves, each 45 × 7 cm and 2 cm thick at its middle, 1.52 cm in a drought (the measured drought minimum); rising about 62° off level, the outer lower and the inner nearly upright, each arching out a little to its tip; the upper face hollowed by 0.15 of the thickness; 12 spots on a young leaf, each about 5 × 2 mm, fewer as a leaf ages and none on the outermost; the bloom at 0.35 over the leaf; the colors from the sources' words (upper #8a9f86, lower #a4b59e, bloom #d6ddd2, spots #e4eadf, teeth #ede6cf, flower #f0c12e, latex #d9a21c, rind #4e7a3c, gel #eef2e8, seed #2b2826); teeth 2 mm, 1.5 cm apart; 3 offsets of 7 leaves, 18 cm across, their leaves 0.8 as wide for their size; the scape 80 cm and the raceme 35 cm, its flowers a flower's width apart, densely, their count not claimed; the flower 2.9 cm long and 0.7 cm across, the stamens out 3 mm and the style 4 mm; the floral bract as long as the pedicel; the capsule 2 × 1 cm (no source measured one), green ripening to brown; roots fibrous and adventitious, 20 cm deep at most and spreading 50 cm (a monocot's: "taproot" in one source is not followed); one cotyledon raised above the soil and the seed barely covered, as no source describes the seedling; the cuticle 14 µm, between its faces; the rind 1.8 mm a face; the bundles 600 µm apart (8.5 cells of 71 µm); the storage cells 300 µm, several times the rind's; the bundle 5 rind cells across, its pericyclic cap toward the rind and its xylem toward the gel; the stomata barely sunk; the vacuoles' tint #c2569b, a drawing's convention for the acid, not its color; the stomata's hours and the acid's curve between its measured ends (below).

**Design.**

- **A form, not a species.** `form: "rosette"` carries what all of its kind share; every measure of the aloe is species data: `leaf.count`, `thickness` (cm, at its middle), `dry` (its thickness short of water), `channel` (its upper face's hollow), `tooth`, `toothSpacing`, `toothColor`, `spots`, `spotColor`, `bloom`, `bloomColor`; `stem.offsets` and `offset`; `flower.type: "tube"`, `scape`, `raceme`; in `leaf.anatomy` the rind's thickness (`chlorenchyma`, mm a face), its cells (`rindCell`, `rindCellWidth`), the store's (`storageCell`), the latex's color (`latex`) and a CAM leaf's acidity at dusk and dawn (`acidDusk`, `acidDawn`). A rosette refuses a stem's measures (it is stemless), any leaf kind but simple, any flower but a tube, any fruit but a capsule, `sway` (its leaves are stiff with water) and `year`/`season` (evergreen: drive `grow`, or `days` on its leaf's cut); every other form refuses the rosette's own. The refusals name the prop and say what to give.
- **Each leaf a solid.** Its cross-section, flat or hollowed above and convex below, is swept along its arching midline, tapering to its tip, thickest at its foot; only the faces turned to the eye are drawn, each by its light, so the leaves read as thick. Teeth stand out of both margins at their spacing, spots lie on the faces that show.
- **Growth.** Grow 0 to 3 in the lens: the seed on the soil, its root, its one seed leaf, its first two leaves; 3 to 4 the rosette fills from three leaves to its count, the youngest in its middle; its offsets come up round it from 3.6; the scape rises from 4.2, its flowers open from the raceme's foot up from 4.5, buds standing out and the open flowers hanging; capsules set from 5.2, erect, green, brown and ripe by 6.
- **Its hours.** `days` turns only the leaf's cut, the one view that shows them: its vacuoles fill with malic acid overnight and spend it by day, drawn as a tint as strong as the acidity is of its dawn value, least at dusk and most at dawn, eased between the two measured ends; its stomata open through the night, closing over the early morning and opening again late in the afternoon, shut through the middle of the day. Shut by day holds strictly only at midday: watered plants take up 15–22% of their day's CO₂ in the early morning and late afternoon (phases II and IV, Patishtán 2010), so the stomata are drawn opening and closing through those hours; the phases are measured, their hours here are judged. Open guard cells swell and bow apart over a pore at its true 4–6 µm; shut, they lie slack. On every other view of a rosette `days` is refused, saying to cut its leaf.
- **Drought.** `wilt` takes the water store's water: the leaf thins from 2 to 1.52 cm and its upper face's hollow deepens by 0.3 of its thickness (judged), so its margins rise. The cut shows it; whole, the leaves thin.
- **Up close.** A leaf laid flat, its sheathing foot pale, a few spots, its bloom, its margin magnified to its teeth at one scale; the flower on its stretch of the raceme's axis, its floral bract under the pedicel, the tube hanging, six tepals joined, the outer three free at the tips, the stamens and style out of its mouth as it opens, hidden in it before; a bud stands out from the axis, shorter and greener, and turns down as it opens. The capsule whole, three-angled, and one split down each locule to three valves, its flat seeds stacked edgewise in it. The seed angular and black, drawn with neither wing nor aril: the genus is given winged seeds (Flora of Southern Africa) and this species an aril and no wing (ICRAF), so neither is drawn.
- **Cut.** The leaf across at its middle: its skin, a thin green rind round a colorless water store (84% of its thickness), one ring of bundles at the rind's inner edge with their latex caps, stomata in both faces, a tooth at each margin. One frame magnifies the upper skin to its cuticle, epidermis and a stoma barely sunk, its guard cells, pore and substomatal chamber, over the rind's cells with their chloroplasts and tinted vacuoles; another the rind's inner edge to a bundle, its pericyclic cells holding the latex toward the rind, phloem, xylem toward the gel, and the store's large cells under it. The gel and the air are drawn as the page with the gel's faint tint over it, so in both themes they read as clear, not as white. No raphides: none were confirmed. The stem (stemless), flower, seed and root are refused, each naming the leaf as what is cut.
- **Names.** None of the cactus's words: no areoles, spines, ribs or stem cortex. New keys keep every existing label: `offsets` (offsets (pups)), `spots`, `marginalTeeth`, `scape` (flowering stalk (scape)), `buds`, `floralBracts`/`floralBract`, `axis` (raceme axis), `perianthTube`, `valves`, `rindCells`, `vacuoles` (keyed only on a CAM leaf), `pore`, `substomatal`, `pericyclic` (pericyclic cells (latex)), `hydrenchyma` (water-storage parenchyma (the gel)), `storageCells`. The latex is named as the fluid, never as aloin, its main compound.

**Checks.** Sheets of the whole plant through its growth, its close views and its cut at dusk, midnight, dawn, midday and in drought, light and dark, looked at (`plant-sheets/r11`). On the way: the leaf's flat base and the tube's mouth were rounded off by the path's smoothing, and now keep their corners; the open stamens stood at the mouth of a closed bud; the drought first turned each half of the cut about the middle, pinching it, and now deepens the hollow; the gel and the substomatal air were white on the dark page; the split capsule's valves spread like petals over overlapping seeds. Every existing drawing identical (`drawingDigest`).

**Known limits.**

- Whole, the teeth are 2 mm on a 45 cm leaf and do not read; the close view and the cut show them.
- The stoma's pore is drawn at its true width, a hair at this magnification: open and shut read by the guard cells more than by the pore.
- The two cut frames are at two magnifications, the skin's about three times the bundle's.
- Labels on the cut and the flower crowd: vet reports leaders crossing parts on the frames and the tube.
- The rosette has no stem cut: its short stem, hidden in the leaves' bases, is unmeasured.

## 2026-12-17: plants, a pseudostem form, the banana (step 6)

A tenth form, the pseudostem herb: a giant herb with no wood, its "trunk" a pseudostem of its leaf sheaths rolled round one another over a corm, its true stem (botanically a rhizome). It holds the bananas, plantains and enset; its first species, the Cavendish banana (_Musa acuminata_, AAA, 'Grand Nain'), is measured and cited in its spec, `rigs/specs/banana.json`. Nothing in code is the banana's by name: its measures, its leaf's shape, its bracts' colors, its bunch's hands and fingers and whether it sets seed are its spec's build over the form's defaults.

| Species                                  | Form       | Size   | What its sources gave                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ---------------------------------------- | ---------- | ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| banana (_Musa acuminata_, Cavendish AAA) | pseudostem | 400 cm | Grand Naine's pseudostem 298 cm from base to peduncle, 70.5 cm round at 1 m, 12.3 hands (Elingold 2022); 7.0–13.3 functional leaves, 11.4 hands, 17.8 fingers on the 2nd hand, a finger 17.6 cm long and 10.8 cm round (Tak 2015); Giant Cavendish 2.7–4.9 m, leaves to 2.75 m × 60 cm, bracts purple outside and deep red within, aborted ovules as brown specks, no seed (Morton 1987); leaf descriptor classes, the female flower about 60% longer than the male, 200–300 ovules in three locules, five fused tepals and one free, five stamens, staminodes in the female, parthenocarpy, the follower (ProMusa); 200–500 fibrous roots to 1.5 m deep and 4.9 m sideways, sword and water suckers 12–48 in., peepers 1–12 in. (Crane and Balerdi, EDIS); a wild malaccensis's male bud 9–16 × 5–8 cm, female flower 7.5–8.0 cm, compound tepal 3.2–3.3 cm, free tepal 1.5–1.6 cm, stamens 3.2–3.5 cm (ProMusa, after Nasution 1991); the lamina 151–155 µm thick, epidermis 6.7 and 6.3 µm, hypodermis 26 µm a face, palisade 29.3 µm, spongy 20.9 µm, stomata 73.3 below and 15.9 above a mm² (Madail 2022); stomata on both faces, laticifers, star-shaped cells across the air spaces (Sumardi 2010; Ennos 2000); the pulp grown from the locule's lining (Simmonds 1953); sheaths green outside, pale yellow-brown, paler inside, a white core (Pereira 2014); peel hue 119.9°, 106.2°, 93.5° unripe to ripe (Khandaker 2018; Ringer and Blanke 2021); a finger measured along its outer curve (Codex 205) |

**Judged, and said so in each cite and where the value lives in code.** The plant 4 m (a judged 3.5–4 m, the geometry tuned so its top is about 406 cm); the pseudostem 25 cm across at its foot (its 22.4 at 1 m, flaring), tapering to 0.62 of that at its top, green #87a04e with 14 dark blotches #4a3426; the corm 30 cm across, its top at the ground (unmeasured); 18 sheaths across the pseudostem (15–20 judged to hold its living and unexpanded leaves); 10 leaves, each a lamina 210 × 75 cm on a 50 cm petiole, rising 55° (the youngest) and bending down along its length, 48 veins drawn, 6 tears on a grown leaf and more on an old one; the cigar leaf #c9d6a2, from "whitish", 0.4 of a lamina long; three suckers: the follower (a sword sucker) 90 cm, growing to 1.6 times that after its parent fruits, a water sucker 0.55 of it, broad-leaved, and a peeper 0.18; the female flower 7.8 cm and the male 4.9 (from "60% longer"), its compound tepal 0.42 of the female's length and its free tepal 0.47 of the compound, the male's compound tepal 0.65 of it, the stamens 3.3 cm with anthers 1.6, the style 3 cm and the stigma 0.5; the male bud 16 × 8 cm (the wild range's top, no Cavendish figure found); the peduncle 60 cm and the male rachis 70 cm (neither measured); the flower #efe6cc, the bracts #6d3354 outside and #952c3d inside; two nodes of neutral flowers; 12 hands of 18 fingers at most (on the second hand, the trade's reference, and the first), 0.65 as many and 0.85 as long on the last, each hand's two rows spread over 180° and 160° round its side of the axis, the hands 2.1 finger widths apart; the finger 3.44 cm across (its 10.8 cm round), the peel 3 mm; the peel's colors #64802c unripe, #979b32 turning, #e1c648 ripe, from the measured hue and chroma at judged lightness, the turning color lying on the line between the other two, so the peel is drawn mixing unripe to ripe; the pulp #e6d3a5 and the specks #7a5634; the roots 150 cm deep and their spread 490 cm across, the reach of the longest, most of them level under the surface, #d8ccad; the hypodermis two rows above and one below (counts unverified, fitting its thickness); the palisade one row, 0.33 of the mesophyll between the hypodermises (its 29.3 µm of the 89 left), the spongy mesophyll the rest, 59 µm against the measured 20.9, as the measured layers add to 115 of 153 µm; the seed, for a seeded species, 6.5 × 5 mm, #423126, one cotyledon (the wild species').

**Design.**

- **A form, not a species.** `form: "pseudostem"` carries what its kind shares. New schema fields, each a real anatomical or measured quantity: `stem.height` (the pseudostem's), `corm` (cm across), `sheaths` (across it), `suckers`, `sucker` (the tallest, cm), `blotches`, `blotchColor`; `leaf.tears`; in `leaf.anatomy`, `upperHypodermis` and `lowerHypodermis` (rows, `hypodermis` deep); `flower.type: "bracted"`, `maleLength`, `bud`, `budWidth`, `peduncle`, `rachis`, `bractInnerColor`; `fruit.hands`, `fingers`, `peel`, and `seeds: 0` for a fruit set without pollination. `flower.ovules` now reaches 400 (a banana's 200–300). A pseudostem herb refuses any other stem measure (no wood, nodes or branches), any leaf kind but simple, a divided or toothed lamina, any flower but bracted, any fruit but a berry, any root but fibrous, `year`/`season` (an evergreen tropical herb), a seed up close where it sets none (saying its specks are aborted ovules, and to cut the fruit to see them) and a seed's `grow` (it is planted as a sucker); every other form refuses its own measures, `"bracted"` and `seeds: 0`. The refusals name the prop and say what to give.
- **Growth.** 0 is the planting material, a sword sucker on its corm piece, a few narrow leaves and the cigar leaf: no seedling, as the species sets no seed and no lens is drawn. 1 to 3 its pseudostem rises and thickens and its leaves come out larger and broader, the cigar leaf unrolling at the middle, suckers up round its foot from 2. At 4 the inflorescence comes out of the top center and bends over to hang (4 to 4.45); the bracts lift and fall one node at a time over the female hands nearest the plant, each in two rows, then the neutral flowers (4.45 to 4.85); the bare rachis lengthens to the male bud, which is the whole inflorescence's size while it holds the hands and shrinks to the bell. The fingers fill, turning up away from the ground (4.45 to 5.05); at 5 a green bunch hangs, its fingers full size; to 6 the peel turns yellow while the parent declines, its oldest leaves (about two in five) yellowing and dying, each falling once it is two-fifths gone to hang folded down its pseudostem, a skirt, and the follower grows on. The timings are judged.
- **Drives.** `sway` flutters the leaves, each by its own phase, their torn strips most, and bends the pseudostem only 2% of its height at its top; `wilt` folds each lamina's halves down along its midrib, toward 78°.
- **Up close.** A leaf laid flat: the stub of its sheath, cut where it left the pseudostem, its petiole, its lamina with its parallel veins running out from the midrib in a long S, its tears along them from the margin, drawn as the page. A female and a male flower upright, each before its bract (red inside, its purple outside at its rim), `open` lifting the bracts back: the female's inferior ovary, compound and free tepal, style, stigma and staminodes; the male's aborted ovary, tepals and five stamens out of them. A hand of ripe fingers in two rows on its cushion, and one finger, its stalk and its floral relic. The seed (refused for this species).
- **Cut.** The pseudostem across: 18 sheaths one inside the next, green outside to pale within, each with a row of air chambers drawn as the page, the peduncle at the middle with its scattered bundles; a frame magnifies an outer sheath to its epidermis, bundles under its outer face, chambers, the diaphragms of star-shaped cells across some, and laticifers in the walls between. A finger across: its peel (exocarp and mesocarp, bundles in it), its pulp, three locules meeting in a Y at the axis and the aborted ovules as specks along it (or seeds for a species that sets them); a frame magnifies the peel. The leaf: the generic leaf section, now with a hypodermis of large clear cells under each epidermis where `upperHypodermis`/`lowerHypodermis` give rows, parted where a stoma's chamber opens; with no rows given nothing changes. The flower and seed are refused, each naming the leaf, the pseudostem and a finger as what is cut; the leaf stalk is refused as an aquatic's cut.
- **Names.** New keys keep every existing label: `pseudostem` (pseudostem (rolled leaf sheaths), never trunk), `corm` (corm (rhizome)), `lamina`, `cigarLeaf`, `tears`, `suckers`, `follower` (follower (ratoon)), `bunch`, `hand`, `finger`, `neutralFlowers`, `maleBud` (male bud (bell)), `maleFlower`, `compoundTepal`, `freeTepal`, `staminodes`, `inferiorOvary`, `floralRelic`, `peel`, `exocarp`, `mesocarp`, `locules`, `abortedOvules`, `diaphragms`, `laticifers`, `upperHypodermis`, `lowerHypodermis`. Beside entries on `pseudostem` rename three shared keys for this form only: `bracts` to "bracts" (not an involucre), `pedicel` to "finger stalk (pedicel)", `peduncle` to "peduncle (true stem)". A fruit section is a new show of `PLAN_SHOWS.Plant`; every other species refuses it.

**Checks.** Sheets of the whole plant through its growth (0 to 6), its roots, wilt, sway, night and ink outline, the bunch close through 4 to 6, the close views and the three cuts, light and dark, looked at (`plant-sheets/r11/banana-*`). On the way: the bunch hung behind the pseudostem and moved to its side, its stalk arching further out; at rest it was barely begun and its timings came earlier, so a green bunch hangs at 5; dying leaves first curled into hooks and now hang folded against the pseudostem; the hands hugged the axis and now stand out from it; the pseudostem's cut first drew too many small chambers. Then the bunch read too small for the plant, a finger a third of the pseudostem's width. Measured at the drawing's scale (cm along the page, from the drawn paths' curves), the bunch was at its measures; the pseudostem was not. Its outline was 17 points a side, which the path's simplification cut to a few, and the smoothing then bowed the long straight sides out: 32.7 cm wide at 200 cm and 24.2 at 280, against the 18.6 and 15.9 its taper gives (22.4 measured at 1 m, drawn 22.0). It is now drawn with its corners kept. The bunch also filled late (0.74 of its size at grow 5) and each hand spread its fingers over 150° and 120°. At grow 5 now: a finger 19.4 cm along its midline (17.4 of fruit and its 2 cm stalk; it was 16.3), 3.4 cm across (was 2.8), 18 fingers in two rows on the second hand and 12 on the last; the second hand 29.5 cm across on the page (was 22.8), the last 40.8 (was 32.9); hands 7.2 cm apart, 83 cm from the top hand to the last, the bunch with its stalk and bell 130 cm long and 62 cm across from the pseudostem's axis, beside a pseudostem 16–19 cm wide there. The dying leaves first jutted sideways as they fell and now hang straight down. A flat, rounded, grey-green panel sat at the top of the crown in every whole frame: a leaf whose azimuth pointed straight at the eye, its rising foot seen from below, foreshortened to a box over its own hidden blade. No leaf now points within 30° of the eye (judged), as none hangs over the bunch: it turns aside to three-quarters and reads as a leaf. Every existing drawing identical (`drawingDigest`, all 1121 base drawings).

**Known limits.**

- The bunch's hands are a fixed spiral with judged spacing; a real bunch packs them tighter and its lowest hands smaller still.
- The bracts on the whole plant are flat ovals lifting about their nodes; the close view shows their two faces.
- The magnified frames are schematic: four air chambers and two diaphragms, one bundle and one laticifer in the peel.
- Labels on the whole plant crowd round the crown, where the petioles, peduncle and bunch meet: vet reports leaders crossing leaves when every part is labeled at once.
- The plant guide (figures/plants) is at its 25,000-character budget: it names the form and six parts; the component's own description carries the rest.

## 2026-12-17: a kelp form, the giant kelp, a brown alga drawn by Plant (step 6)

An eleventh form, `"kelp"`, and the first thing Plant draws that is not a plant. Giant kelp (_Macrocystis pyrifera_) is a brown alga (Phaeophyceae), a stramenopile, as far from plants as from animals (Drobnitch 2015); it is drawn by Plant because a model asking for a kelp forest thinks of it beside the sea grasses and water lilies, and because its parts (a holdfast, stipes, blades) are drawn as a plant's are. Everywhere it appears it says so: the spec's title ("Giant kelp (a brown alga)"), the guide, every refusal and the component's description. Its first species is measured and cited in `rigs/specs/giant_kelp.json`; nothing in code is the giant kelp's by name, its measures and colors being its spec's `thallus` over the form's defaults.

| Species                             | Form | Size                        | What its sources gave                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ----------------------------------- | ---- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| giant kelp (_Macrocystis pyrifera_) | kelp | 1500 cm (its water's depth) | holdfasts 30–122 cm across, haptera budding in whorls about 1.3 cm apart, the primary stipe 13 cm or less, its first arms 5–10 cm, 15–20 fronds a clump, blades 46–76 × 10–15 cm, pneumatocysts 5.1 × 1.6 cm, sporophylls 30–61 × 2.5–5 cm with longer teeth further apart, up to 20 laterals torn from the terminal blade's inner margin (Brandt 1923); a conical holdfast of branched haptera to 1 m, one pyriform pneumatocyst joining each blade to its stipe, sporophylls near the base bearing sori, 32 zoospores a sporangium 6–8 µm long, sieve tubes and trumpet hyphae (Graham 2007); fronds split from the basal meristematic blades, the apical scimitar blade the frond's meristem, 100–200 blades a frond, the lowest 2–3 without a bladder, fronds lying 5–10 m along the surface (North, FAO); beds 8–20 m deep, sieve tubes between cortex and medulla (North 1978); fronds growing 12.8–20.8 cm a day (Hernández-Carmona 1996), at most 14.3 (Zimmerman and Kremer 1986); stipes 4 or 5 times dichotomous near the base (SIMoN); blades 30–150 × 5–15 cm with teeth 2–6 mm, pneumatocysts 4–12 × 1–4 cm, stipes 3–8 mm (Flora of South Australia); a stipe 7.2 mm across (Strong-Wright and Taylor 2024, after Utter and Denny 1996); corrugated blades (Hurd 2011); 3–13 sporophylls (Buschmann 2006); male gametophytes 17 × 2.5 µm, female 10.5 × 7.5 µm, a sporophyte 133 µm at 24 days (Celis Plá and Alveal 2012); fucoxanthin's golden brown (UCMP; Delwiche); one species in the genus (Demes 2009); the lineage (NCBI Taxonomy 35122) |

**Judged, and said so in each cite and where the value lives in code.** The kelp standing in 1500 cm of water, holdfast to surface (inside the beds' 8–20 m); the holdfast 60 cm across and 40 cm tall, the haptera 7 mm thick where they leave it, small at the first frond and full by 6; the primary stipe 13 cm, each later fork's arms 0.85 of the last, 4 dichotomies; 16 fronds, each 7 mm across, fanning out from the dichotomies to reach the surface across 0.45 of the depth either side of the holdfast (unmeasured; in 15 m of water 84 cm apart there, and at least a blade's 60 cm apart across the view from a third of the way up), each then lying along the surface outward from the fan's middle, turned up to 35° toward or away from the eye, for up to 700 cm (45 to 100% of that, the fronds differing), its blades trailing from the floating stipe and hanging a little into the water; each frond swinging in the surge in its own phase; the blade 60 × 10 cm, its teeth 4 mm and 15 mm apart, 15 cm between blades along a frond, the lowest two without a bladder; the pneumatocyst 5 × 1.6 cm; the apical scimitar blade 40 cm with 10 laterals splitting from its inner margin; 8 sporophylls 45 × 4 cm, their teeth 1.8 times a floating blade's and twice as far apart; the surge swinging the fronds 0.1 of the depth at the surface, less with depth, none at the rock; the zoospore 7 µm; the egg 12 µm and the antherozoids 4 µm (unmeasured); four zoospores settling into two male and two female gametophytes; the young sporophyte 133 µm at 3, its blade a fifth as wide; the stipe's meristoderm 2.5% of the radius and its medulla 35%, the trumpet hyphae a ring where cortex meets medulla (schematic); the blade some 1 mm thick (Strong-Wright and Taylor's assumption), its meristoderm 8% a face and its medulla 22%; the colors: stipes #bfa361 sampled from a sunlit canopy, the blade #7a6a32 between the sampled olive and the stipes' gold, its shadowed face #4b423c sampled, the holdfast #3e3222 and the sori #5a4526 darker, the rock #5e564d and its top #6e655a. The growth's timings are judged: the first frond starts at 3 and reaches the surface at 4 (a frond lengthens a depth a stage, from the measured 13–21 cm a day), the last starts by 4.6; the sporophylls grow from 4.4 and their sori ripen 4.7 to 5.

**Design.**

- **A form, not a species.** `form: "kelp"` and one new schema object, `thallus`, carrying the alga's own quantities: `holdfast`, `holdfastHeight`, `haptera` (cm thick), `primary`, `dichotomies`, `fronds`, `stipe`, `canopy`, `blade`, `bladeWidth`, `tooth`, `spacing`, `bladder` (`"each"`, or `"terminal"` for a kelp with one float at a frond's end), `blades` (how many lack one), `bladderLength`, `bladderWidth`, `apex`, `laterals`, `sporophylls`, `sporophyll`, `sporophyllWidth`, its five colors, `zoospore` (µm) and `anatomy` (`meristoderm`, `medulla`, shares of the stipe's radius). Every other form refuses `thallus`; the kelp refuses every plant's measures (`stem`, `leaf`, `flower`, `fruit`, `seed`, `root`), each naming the kelp part to give instead.
- **The whole view.** The water from the rock to the surface, the kelp's size its depth: the holdfast's haptera on the rock, the primary stipe forking in its basal dichotomies, the fronds rising buoyed by a pneumatocyst under each blade and trailing as a canopy at the surface, an apical scimitar blade at each growing tip, sporophylls with their sori near the base.
- **Growth, 0 to 6.** While it is too small to see, the lens shows its life cycle on the rock: zoospores swimming (0), settled into creeping male and female gametophytes (1), an oogonium's egg and antherozoids swimming to it (2), the young sporophyte rising from the female with its holdfast and blade (3). The first frond starts at 3, fronds reach the surface from 4 and form the canopy by 5, the sporophylls grow from 4.4 and bear ripe sori by 5; to 6 the canopy spreads and the holdfast fills.
- **Drives.** `sway` is the surge, the fronds swinging most at the surface and not at the rock, each in its own phase. For that the plant's state gains `swing`, the sway a quarter cycle on less its value at rest ((cos 2π sway − 1) × wind): with `bend` it moves a frond by its phase and leaves every frond where it grew at rest; no other form reads it. `wilt` (an alga in water never wilts), `year` and `season` (a kelp grows and sheds fronds all year, each living 6–8 months), `day` and `light` (its blades do not turn) are refused, each saying why in terms of an alga.
- **Organs.** Four alga organs: `blade`, `holdfast`, `stipe` (cut only) and `apex`, refused on every plant ("a kelp's blade is drawn here, and this plant has none"). The plant organs are refused on a kelp, each naming the part to ask for instead: a leaf is a blade, a root a holdfast, a stem a stipe, a flower, fruit or seed the sporophyll's spores. **Spores:** on a kelp `organ: "spores"` draws a sporophyll with its sori, a frame magnifying a sorus to its club-shaped sporangia and the zoospores leaving them, and with `grow` the life cycle from the zoospore. This is what "spores" means on the fern and the moss (where they are made, and with `grow` what they become), so a model that knows one knows the others, and a kelp's reproduction, its sori and zoospores, needs no organ name of its own.
- **Up close.** The blade on its pneumatocyst and a piece of stipe, corrugated, a frame magnifying its marginal teeth; the holdfast on its rock, its haptera arched round the cone, the primary stipe and its dichotomies; a sporophyll cluster with its sori; the apex, the scimitar blade with young blades splitting from its inner margin.
- **Cut.** The stipe across: meristoderm, cortex paling inward, the trumpet hyphae (sieve elements) in a ring, the medulla's filaments, and a frame magnifying them along their length with their flared ends. Never "phloem": the guide says "phloem-like" once, in prose. A blade across: a corrugated sheet, meristoderm on both faces, cortex, medulla. No mucilage ducts are drawn: they turned up only in an excerpt of a book not opened, so are left off. The holdfast, the apex and the spores are refused as cuts, naming the two that are cut.
- **Names.** New keys, each labeled with its alga word, never a plant's: `holdfast`, `haptera`, `primaryStipe`, `dichotomies` ("basal dichotomies (forks)"), `stipes` ("fronds' stipes"), `blades` ("blades (laminae)"), `pneumatocysts` ("pneumatocysts (gas bladders)"), `apicalBlade` ("apical scimitar blade"), `splitting` ("young blades (splitting off)"), `sporophylls`, `canopy`, `rock`, `corrugations`, `meristoderm`, `medulla`, `trumpetHyphae` ("trumpet hyphae (sieve elements)"), `maleGametophyte`, `femaleGametophyte`, `oogonium`, `egg`, `antherozoids` ("antherozoids (sperm)"), `youngSporophyte`. A whole kelp's fronds are keyed `stipes`, since the fern already draws `fronds`. Beside entries on `haptera` rename the shared `blade`, `stipe` and `spores` keys for a kelp only ("blade (lamina)", "stipe", "zoospores"); no existing species' label changes. Two sections (`stipe`, `blade`) and the spores' lens stages are new shows of `PLAN_SHOWS.Plant`.
- **Search.** The PLAIN table of `scripts/taxa.ts` gains Laminariales ("kelps") and Phaeophyceae ("seaweeds", "brown seaweeds"), so "kelp", "seaweed" and "brown algae" find it; "plants" does not.

**The plants guide, split by habit.** The figures/plants page had reached its 25,000-character budget with ten forms, and the banana's text had been cut to fit. Rather than tighten every form's wording to make room for an eleventh, the page is split into parts grouped by habit, the way a model asking for a plant thinks of it: figures/herbs (herbs, grasses, ferns and mosses), figures/trees (trees, shrubs and giant herbs, saying the banana is a giant herb, not a tree or palm, without naming a species), and figures/succulents-water (succulents, water plants and algae: the cactus, the rosette, the aquatic and the kelp, flagged as an alga). What every form shares (the props, growth, the organs close and cut, the lens) stays once on figures/plants, which points to the three parts; each part has its own `when` line and contents line and names Plant as its component. No page is near its limit (plants 18,313 characters, herbs 4,622, trees 4,320, succulents-water 7,405), and each group has room to grow. The pseudostem's full text is restored: its parts, the bunch with its hands and fingers, and its misconceptions (not a tree, fingers curve up, no seeds). The figures contents fit their 3,000 characters (2,975) with the new parts' short `when` lines and the same shortenings main made to the primates', crustaceans', echinoderms', sponges' and corals' lines. The figures/plants topic keeps its name, so no `formerly` alias is needed; the three parts are new names. No guide test's limit was raised.

**Checks.** Sheets of the whole kelp through its growth (0 to 6), sway and ink outline, and of the close views, the spores' lens stages and both cuts, light and dark, looked at (`plant-sheets/r11/giant_kelp-*`). On the way: the male gametophytes first rose upright over one another and now creep along the rock from fixed settling places; the canopy read as a small starburst and then as a hairline at the surface, its blades lying flat and seen edge on, and now each frond lies along the surface as a ribbon of blades hanging a little from it; the grown kelp read as one thin rope from the holdfast to the surface, all 16 fronds bunched within 3 to 12% of the depth, and now fans out from its dichotomies, each frond on its own path (the fronds nearest the fan's middle bend over into the surface least, so neighbors trailing opposite ways never cross); the magnified teeth aliased until the margin was sampled by its tooth spacing; the apex's splitting blades were hidden under the scimitar until drawn after it; the sporophylls overlapped until spread at fixed angles; the magnifiers' contents, unclipped, lay outside their frames' boxes and are now clipped to them; the rock was too pale under light water and is darker. Every existing drawing is the same (`drawingDigest`, against the 1271 base drawings of main at 4bb0b264): the only 30 keys that differ, 15 existing species facing left or seen from above, differ in the warning text listing Plant's props ("Plant has no prop \"facing\" … its props are …"), which now names `thallus`; their marks, boxes and anchors equal the species' default drawings.

**Known limits.**

- A whole kelp evaluated in about 0.6 s on this computer, nearly all of it the contrast lint's point tests walking every edge of its blades' and bladders' marks. With a region's rings indexed by their boxes (notebooks/scene.md, 2026-12-17) it takes about 22 ms. Its outlines are cut to five and four points a blade and a bladder.
- The canopy's fronds trail as lines of blades; a real canopy is a mat several fronds deep.
- The magnified frames are schematic: the trumpet hyphae drawn as a few flared filaments, the sorus as a row of sporangia.
- The bull kelp, one terminal float, followed as data on the form (below); a Laminaria (a single stipe and blade) would be its next.
## 2026-12-17: the bull kelp, a kelp with one stipe and one bulb (step 6)

The kelp form's second species, the bull kelp (_Nereocystis luetkeana_), a brown alga of the same order as the giant kelp (Laminariales), drawn as data on the kelp form: nothing in code is the bull kelp's by name, and every giant kelp drawing is the same. It is measured and cited in `rigs/specs/bull_kelp.json`.

| Species                             | Form | Size                        | What its sources gave                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ----------------------------------- | ---- | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| bull kelp (_Nereocystis luetkeana_) | kelp | 1200 cm (its water's depth) | a small hapterous holdfast; one stipe for life, which cannot regrow, about 8.5 mm across, the upper third of it hollow and the rest solid; one gas-filled pneumatocyst at its top; 30–60 blades to 4 m, sori on them over 30 cm long, made near the blade's base and ripening toward its tip, abscising whole and spent within 1–4 hours; bedrock 3–20 m deep; annual (Springer 2010); one float a thallus, gas at 79 kPa, 60% O₂, 1.2% CO (Liggan and Martone 2020); bulbs 3 cm³ at depth to 1,200 near the surface (Liggan 2016); one blade at first that splits lengthwise, blades 58–188 cm by 2.4–15.8 cm (means 92 and 7.5), ruffle index 1.00–1.37 (Breitkreutz 2022); a young blade 0.6 mm thick, calm-water blades wavy-edged and exposed ones flat straps (Coleman 2020); holdfast to 40 cm, usually much smaller, stipe usually 10 m, 1 cm at its base, wider above, two bunches of blades (E-Flora BC; SIMoN); a hollow apophysis to an ovoid to spherical bulb 9–15 cm, blades from short (0.5 cm) dichotomous branches (California eFlora, excerpts only); the hollow stipe 8 cm across with a 1.7 cm wall on a large specimen (measured on the FMIB plate, the ruler taken as 6 inches); colors sampled from two Commons photographs; the lineage (NCBI Taxonomy 117523) |

**Judged, and said so in each cite and where the value lives in code.** The kelp in 1200 cm of water, its stipe grown to reach the surface (E-Flora's usual 10 m; the research's "12 m stipe in 15 m of water" would leave the bulb under water, so the depth is the stipe's); the holdfast 20 cm across and 10 cm tall (between SIMoN's 10 cm and the 40 cm maximum, its height half its width from the FMIB holdfast plates); the haptera 6 mm thick; the stipe 0.9 cm at its base, hollow over its top 0.33, widening there to 5 cm under the bulb (the end width unmeasured; 8 cm on the plate's large specimen); the bulb 10.5 cm across and 11.5 along the stipe, growing from 0.14 of its width at depth ((3/1200)^⅓, from the measured volumes) to full at the surface; 40 blades in two clusters (inside the cited 30–60), each 200 × 7 cm (between the measured means and the 4 m maximum; the width the Stanley Park mean), narrow at its foot and full width 15 cm out, parallel-sided to a tapering tip, its outer part sinking 15–40% of its length under the surface, each cluster streaming from its own side of the bulb and fanning half a radian either way; the ruffle index 1.1, drawn up close as margin waves 4 cm long whose amplitude gives that length (unmeasured wavelength); the sori 20 cm (within "more than 30 cm"), two on 40% of the blades at 0.55 and 0.75 of their length, from 4.4 and ripe by 5; the colors: the blade #71602b and its shade #4e371c and the stipe and bulb #8a601a sampled, the lower stipe drawn 15% toward the holdfast's #2e2014 (darker, unsampled, kept light enough to read in deep water), the sori #3e2a14; the zoospore 6.5 µm and the gametophytes at the giant kelp's sizes, no source having measured the bull kelp's (the same order, as a proxy); the stipe cut's meristoderm 0.03 and medulla 0.42 of its radius (schematic), the hollow stipe's wall 0.45 of its radius (the plate), its medulla a lining 0.15 of the wall.

**Design.**

- **Data on the form.** New `thallus` fields, each a real measure or part, all defaulting to the giant kelp's: `clusters` (a terminal bulb's blade clusters), `hollow` (the share of the stipe from its top that is hollow) and `apophysis` (its width under the bulb, cm), `surface` (`"corrugated"` or `"smooth"`), `ruffle` (the ruffle index), `sorus` (a sorus's length on a floating blade, cm; 0 where the sori are on sporophylls only), and `anatomy.wall` (a hollow stipe's wall, a share of its radius). The bull kelp gives `dichotomies: 0`, `primary: 0`, `fronds: 1`, `canopy: 0`, `bladder: "terminal"`, `sporophylls: 0`. The old placeholder for a terminal bulb, every blade drawn from one point standing up out of the water, is replaced by `bulbFrond`.
- **Refusals.** A terminal bulb refuses `apex`, `laterals` and `spacing` (it has no apical blade and no blades spaced along it) and `"organ": "apex"`, naming `"organ": "blade"`; a kelp with blades on bladders refuses `clusters`; a solid stipe refuses `apophysis` and `anatomy.wall`, naming `hollow`; a kelp with neither sporophylls nor a sorus is refused. The refusals for plant parts and motions now say where its sori are ("on its blades"), that its blades stream from its bulb, that its bulb holds its stipe up, that it has no stalks but forks on the bulb, and that it grows one stipe in its life; the giant kelp's words are unchanged.
- **The whole view.** One stipe from the holdfast, solid and slim, the upper third a tapering outline widening into the bulb (keyed `apophysis` inside `stipe`); the bulb with its top at the surface; two clusters of long straps streaming from either side of it, their sori dark patches on them. The surge moves stipe, bulb and blades together, more near the surface.
- **Up close.** `"organ": "blade"` draws the bulb on its hollow upper stipe, the blades' short forked bases on its top and four blades of each cluster streaming out of the picture, smooth, their margins ruffled; `"spores"` a stretch of blade with a sorus on it and, nearer the tip, a hole where one has dropped, the dropped sorus sinking below it releasing zoospores, and a frame magnifying the sporangia; the holdfast draws one stipe rising from it, with no primary stipe or forks.
- **Cut.** The stipe cut under the bulb: meristoderm, cortex, the trumpet hyphae ring and a thin medulla round the gas-filled cavity (drawn as the page, as the aloe's gel is), the frame of the trumpet hyphae as for the giant kelp, and beside it at the same scale the solid lower stipe, slim, its medulla whole. The disc is one function for both (`stipeDisc`); the giant kelp's cut is the same. The blade cut is flat where the surface is smooth, without corrugations.
- **Names.** New keys: `apophysis` ("apophysis (hollow upper stipe)"), `bladeBases` ("blade bases (short forks)"), `fallingSorus` ("sorus dropping off (abscised)"), `lumen` ("gas-filled cavity"), `lowerStipe` ("lower stipe (solid)"). The one float is `pneumatocyst`, named "pneumatocyst (bulb)" beside `apophysis`, so the giant kelp's "pneumatocyst (gas bladder)" stands; never "air bladder". The whole stipe is `stipe` ("stipe", beside haptera), not the giant kelp's "fronds' stipes".
- **Search.** "kelp", "brown algae", "Phaeophyceae" and "seaweed" find both kelps; the catalog test asks for both.

**Checks.** Sheets of the whole kelp through its growth, sway and ink, zoomed on its top and foot, and of the close views and both cuts, light and dark, looked at (`plant-sheets/r11/bull_kelp-*`). On the way: both clusters first trailed one way and read as one tuft, and now stream from opposite sides of the bulb; up close, eight 7 cm blades a cluster at 45 cm across made two solid masses cut by the picture's edge, and four a cluster at 80 cm read as ribbons; the lower stipe in the holdfast's dark was lost on the dark page in deep water. `drawingDigest` against origin/main: the 1609 existing drawings identical.

**Known limits.**

- At 12 m the bulb (10.5 cm) and holdfast (20 cm) are specks on the whole kelp, as they are; the close views show them.
- The microscopic stages are the giant kelp's sizes: no source measured the bull kelp's zoospores or gametophytes.
- The blades' sori are patches on the whole view; the holes left by dropped sori are drawn only up close.
- No lengthwise cut of the bulb: its wall varies with the specimen (0.14 to 0.26 of its radius between Liggan's bulbs and the plate), and the stipe cut shows the cavity.

## 2026-12-17: the moth orchid, an epiphyte form (step 6)

A twelfth form, `"epiphyte"`: a plant that grows on a tree's branch, not in the ground. The moth orchid (_Phalaenopsis amabilis_, subsp. _amabilis_) is its first species, measured and cited in `rigs/specs/moth_orchid.json`.

| Species                               | Form     | Size                      | What its sources gave                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------------------- | -------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| moth orchid (_Phalaenopsis amabilis_) | epiphyte | 60 cm (judged, its frame) | an epiphyte, roots many, flattened, over 1 m long, 0.3–0.4 cm across; stem hidden by leaf sheaths, to 1.5 cm wide; leaves 2–8, fleshy, two-ranked, usually 20 × 6 cm, oblong to obovate; arching panicles to 75 cm of 1–3 branches; flowers 5–7 cm, white; pedicel with ovary 2–3.5 cm; dorsal sepal 2.7 × 2.1, lateral sepals 3.1 × 2.0, petals 2.7 × 3.1 (wider than long), lip 2.2 × 3.5 with side lobes, a cross-shaped midlobe with two cirri, a large two-lobed yellow callus spotted and streaked red; column 0.8 cm, hooded; anther white or pinkish (Flora Malesiana); resupinate, two cleft pollinia on a stipe to a viscidium, the rostellum bifid (Flora Malesiana genus; Flora of Taiwan; CPBR); it often grows pendulous (NParks); leaf tips 1.0–1.7 mm thick, roots 3.1–6.0 mm across, a CAM leaf (Motomura 2008); a Phalaenopsis velamen 69–136 µm in 2–4 layers (Rodríguez Quiel 2023), its cells banded (Idris 2021), the cortex green (Brunello 2024), the tips green without velamen (Martin 2010); the seed 0.433 × 0.072 mm, its embryo 0.187 × 0.072 mm (Hariyanto 2019); no endosperm, the seed ripe 150 days after pollination (Lee 2008, a close relative); protocorm and pelotons (Yeung 2017); colors sampled from a Commons photograph; the lineage (NCBI Taxonomy 148545) |

**Judged, and said so in each cite and where the value lives in code.** The frame 60 cm; the plant hanging from the side of a branch 12 cm across, its leaves down (from "often pendulous"); 4 leaves 22 × 6.5 cm, widest at 0.65 of their length, 1.5 mm thick at their middle (Motomura measured tips); the stem 3 cm; 10 aerial roots, the hanging ones to 40 cm and the clinging ones to 25 cm along the bark (the real ones over 1 m), their last 1.5 cm green; the spike 60 cm of 2 branches and 13 flowers, opening from the foot of each branch, the last one or two in bud and the first spent at grow 5, all fallen by 5.8; 2 of the 13 set fruit (a relative's 11–13% natural fruit set), the capsule 6 × 1.2 cm, ripe by 6; the pollinia 0.1 cm each (the middle of hybrids'); the cirri 1 cm; the shapes between the flora's measures (the tepals' outlines, the cross-shaped midlobe, the side lobes' streaks and yellow rim) from its words and the photograph; the pedicel and ovary twisted half a turn; the leaf section's cuticle 12 µm, epidermis 30 µm and a colorless hypodermis of 2 rows, 180 µm, under the upper face, its mesophyll all of one kind, stomata only below; the root cut 4 mm across, flattened to 0.82, its velamen 100 µm in 3 layers, the exodermis's cells 50 µm with a passage cell, 12 cortex layers, the stele 0.38 of the radius with 12 xylem arches; the germination's sizes (a protocorm 1.7 mm by 2, a first leaf 3.5 mm and root 3 mm by 3), none measured for the species; the colors the research judged (column, anther cap, pollinia, pedicel, spike, leaves, roots, capsule, seed).

**Design.**

- **The form.** `drawEpiphyte` draws the host branch across the picture (`host`), the aerial roots clinging along it and hanging below (`aerialRoots`, their green `rootTips`), the short stem in its sheaths, the leaves alternate either side and drooping, the older more, and the spike arching up and over from below them (`flowerSpike`, `spikeBranch`), its flowers face on (`flowers`, `buds`, `spentFlowers`), then `capsules`. Every flower, whole or up close, is drawn by one function, `orchidFace`, from the flower's measures.
- **Data.** New fields, each a measure: `stem.length`; the `orchid` flower's `sepal`, `sepalWidth`, `lateral`, `lateralWidth`, `lip`, `lipWidth`, `cirri`, `callus`, `column`, `pollinia`, `pollinium`, `spike`, `branches` and the colors `lipColor`, `callusColor`, `streakColor`, `columnColor` (its petals are `length` and `width`, `count` its flowers, `antherColor` its anther cap, `pollenColor` its pollinia, `pistilColor` its pedicel and ovary); the `aerial` root's `count`, `tip`, `tipColor` (`depth` how far it hangs, `spread` how far it runs along the bark, as a free root's `depth` is its length); and an aerial root cut across, `velamen`, `velamenLayers`, `exodermis`, `stele`, `arches`, `flat`. The rosette's leaf `count` and `thickness` and the pseudostem's `upperHypodermis` now take the epiphyte too; their messages to other forms are unchanged.
- **Refusals.** Off the form, each orchid flower measure, the orchid type, `stem.length`, an aerial root and its tissues are refused naming `"form": "epiphyte"`. On it, any stem measure but width, length and color; a flower not an orchid, a fruit not a capsule, a root not aerial; `roots` (always drawn: it names the root's cut instead), `sway`, `year` and `season`. The stem, the flower and the seed are not cut, each saying why.
- **Up close.** The flower face on, its parts keyed, its pedicel and ovary behind it with a twist down it; `open` takes it from a bud. A frame magnifies the column from its side: the anther cap (drawn see-through, so the two cleft pollinia show under it), the stipe widening up from the viscidium on the rostellum, the stigma's cavity behind. The fruit: a green capsule ribbed, its withered flower at its tip, and a ripe one split, its dust seed drifting out. The seed: a spindle of testa round an embryo with no endosperm. The lens, on bark: the seed, a fungus's hyphae reaching it, the protocorm with pelotons in its lower cells and rhizoids under it, greening, then its first leaf and root.
- **Cut.** `aerialRootSection`: the whole root at its true proportions (velamen, exodermis, green cortex of cells, endodermis, pericycle, xylem arches and phloem strands, pith), and a frame on its outer tissues: the velamen's dead cells with their banded walls, the exodermis's large cells with one thin-walled passage cell, the cortex's cells and chloroplasts. The leaf is cut by the shared leaf section, now with its upper hypodermis.
- **Names.** New keys, beside no other form's: `host`, `aerialRoots`, `rootTips`, `flowerSpike`, `spikeBranch`, `spentFlowers`, `pedicelOvary`, `dorsalSepal`, `lateralSepals`, `petals`, `lip` ("lip (labellum)"), `sideLobes`, `midlobe`, `callus`, `streaks`, `cirri`, `column` ("column (gynostemium)"), `antherCap`, `pollinia` ("pollinia (2, cleft)"), `pollinariumStipe`, `viscidium`, `rostellum`, `bud`, `dustSeeds`, `hyphae`, `pelotons`, `protocorm`, `velamen`, `exodermis`, `passageCells`, `pericycle`, `velamenCells`, `exodermisCells`, `cortexCells`. `valves` reads "valves, split apart" beside `dustSeeds`, so the rosette's "split down each locule" stands (an orchid's ovary has one locule).
- **The lens** backs its window with bark for an epiphyte (`plant-inset.ts`), as it backs a kelp's with rock.

**Checks.** Sheets of the whole through grow 3 to 6 and wilt, the lens's stages, and every close view and cut, light and dark, looked at (`plant-sheets/r11/orchid-*`). On the way: a fissure ran past the branch's end; the seedling's root drew as a thick sausage and the hyphae ran across the whole frame, so the lens could not close in on the seed (now they reach as far again as the seed or protocorm is wide); the column's foot and tip ran out of their frame, which the box test caught. `drawingDigest` against origin/main: the 1609 existing drawings, and the bull kelp's, identical.

**Known limits.**

- The flowers face the eye whatever their place on the spike; no flower is seen from its side or back on the whole plant.
- The leaf's unequally two-lobed tip and the spike's zigzag are not drawn; nor the peduncle's scales or floral bracts.
- The leaf's CAM hours (`days`) are not drawn on its cut: the rosette's CAM section draws an aloe's rind and gel, not this leaf's tissues.
- The velamen's change from silvery when dry to green when wet is not drawn; the roots are drawn dry.
- The root cut's stele, arches and the germination's sizes are judged; the pollinator is not drawn (none is observed for this species).

## 2026-12-17: Raffles' pitcher plant, a vine form (step 6)

A thirteenth form, `"vine"`: a tropical pitcher plant, a rosette at the ground and a stem climbing a support, each leaf's midrib running on as a tendril that ends in a pitcher. Raffles' pitcher plant (_Nepenthes rafflesiana_, the typical form) is its first species, measured and cited in `rigs/specs/raffles_pitcher_plant.json`. No existing form fits: a herb's tendrils are a compound leaf's, the snap trap is a leaf on a winged stalk, and none of them climbs or is of one sex.

| Species                                        | Form | Size                       | What its sources gave |
| ---------------------------------------------- | ---- | -------------------------- | --------------------- |
| Raffles' pitcher plant (_Nepenthes rafflesiana_) | vine | 250 cm (judged, its frame) | a terrestrial climber 2–6 m; a rosette's stem 7–9 mm, a climbing stem's 5–9 mm with internodes 6–12 cm; a rosette's blades 17–37 × 4–7 cm, a climbing stem's 10–20 × 3.5–5.5 cm, petioles 4–17 cm, 3–4 longitudinal nerves a side; lower pitchers 8.5–25 × 5.5–9 cm, two fringed wings 1–3 cm wide, the fringe's elements 5–10 mm, 2–3 mm apart, a column 3–5 cm under the lid, the peristome 4–8 mm wide, its ribs 0.7–1 mm apart, its inner teeth 2 mm, the lid 4–9.5 × 3.2–7.5 cm with nectar glands 0.3–0.5 mm, the spur 13–25 mm; upper pitchers funnels 9–34 × 3–8 cm with ridges, no fringed wings, the column 1–3 cm; a male raceme 18.5–49 cm of 60–80 flowers, its peduncle 6–12 cm, pedicels 12–15 mm, tepals 6–7 × 5 mm, the androphore 4.5–6 mm, the anther head 1.2–1.5 × 2–2.5 mm; an infructescence 23–35 cm of 30–50 fruits, the valves 32–50 × 6–10 mm; the seed filiform, 17–18 × 0.2–0.4 mm; lower pitchers mottled purplish red, upper ones pale green, the peristome striped (Flora Malesiana); the genus dioecious, lower pitchers facing the stem on straight tendrils, upper ones facing away on coiled ones, the inside waxy above and glandular below, glands at the ends of the bundles in pits under an extension of the epidermis, nectar glands under the lid and on the peristome, the spur the leaf's apex, flowers of four tepals with nectar glands, a male's androphore, a female's superior ovary with four sessile stigmas, a capsule of four valves, seeds with long appendages (Flora Malesiana, the family); upper pitchers to 30 × 9 cm, the tendril at the hind wall, the seeds wind-dispersed (NParks); in lower pitchers glands 0.105–0.160 mm across, lunate cells in the waxy zone (Moran 2010); the wall's layers as shares (outer cuticle 0.5%, outer epidermis 2.8%, mesophyll 92.4%, inner epidermis 3.3%, inner cuticle 1.3%), its mesophyll 0.58 mm in the digestive zone and 0.41 mm in the waxy, glands of three layers (19.1, 13.0 and 9.0 µm), 0.044–0.082 mm deep, 13.89 a square millimeter (Osunkoya 2017); the fluid at 47.8% of the pitcher's height (Andrew 2025); upper pitchers usually without wax, their fluid viscoelastic (Bauer 2011); lower pitchers mature with wax over their lunate cells (Schwallier 2020); the wax in two layers, about 3 and 2 µm, in _N. alata_ (Scholz 2010); the hoods directed toward the pitcher's foot, in _N. × ventrata_ (Gorb 2004); a seedling's first true leaf a pitcher 2 mm tall, in _N. gracilis_ (Bauer lab 2021); colors sampled from three Commons photographs; the lineage (NCBI Taxonomy 150990) |

**Judged, and said so in each cite and where the value lives in code.** The frame 250 cm, the stem climbing to 0.86 of it beside a sapling 2.5 cm across, leaning on it a few centimeters in front and wavering, not twining (the flora says "climber", its tendrils holding it); 8 rosette leaves 27 × 5.5 cm and 14 up the stem 15 × 4.5 cm; the lower pitcher 14 × 7 cm on a 15 cm tendril, its wings 2 cm with a fringe 7.5 mm, 2.5 mm apart, the column 4 cm, the lid 6.8 × 5.4 cm, the spur 1.9 cm; the upper pitcher 15 × 5 cm on a 25 cm tendril with a coil 2 cm across, its column 2 cm; the waxy zone the upper third of the inside (the flora's "upper part"); the fluid at 0.48 of the height of the mouth's front, in the lower pitcher too; the wall 630 µm in the digestive zone and 440 µm in the waxy, the gland 160 µm in a pit 63 µm deep, the mesophyll's cells 35 µm, a lunate cell 40 µm, the wax 5 µm; the female raceme 40 flowers (the male's 70, the flora's 60–80), the capsule 4.1 cm; the first pitchers 2 mm on stalks 2.5 mm, the seed leaves 3 × 1.2 mm; the fluid's pale yellow, the female's ovary and stigmas, the upper pitcher's colors (from the flora's words), the stem, root and seed.

**Design.**

- **The form.** `drawVine` (`plant-vine.ts`) draws the ground, the support, the rosette's leaves with their lower pitchers on the ground facing the stem (`lowerPitchers`), and the climbing stem's alternate leaves, each tendril coiling once and a half and hanging an upper pitcher from its hind wall, facing away (`upperPitchers`, `tendrils`, the newest still small). The raceme rises from the stem's top (`peduncle`, `axis`, `pedicel`, `buds`, `flowers`); a male's flowers fall after 5.4 (`spentFlowers`), a female's set capsules from 5.2 that split into four valves after 5.9 (`capsules`). Every pitcher, on the whole plant or up close, is drawn by one function, `pitcherShape`, from its measures. `grow` 0 to 3 is the lens; 4 the rosette with its lower pitchers and the stem's start; 5 climbing and in flower; 6 in fruit.
- **Data.** A new `pitcher` object of measures, colors and `anatomy` (the wall and its shares, the gland and its pit, density, the three layers, the lunate cell, the wax); the leaf kind `"pitcher"` with `climbing` and `climbingWidth` (not `upper`, which the color keys claim); the flower type `"apetalous"` with `androphore`, `antherHead` and `antherHeadWidth`; and `sex`, male or female, through the species' `sexes` (the male's raceme of 70 flowers on a shorter peduncle). The rosette's leaf `count`, its `raceme` and the pseudostem's `peduncle` now take the vine too; their messages to other forms are unchanged.
- **Refusals.** Off the form, a pitcher leaf, `climbing`, the apetalous flower and its measures, `sex` and `"organ": "pitcher"` are refused naming `"form": "vine"`. On it, any stem measure but width, color and nodes; a leaf not a pitcher, a flower not apetalous, a fruit not a capsule, a root not fibrous; `sway` (its tendrils bind it to its support); a male's fruit. The leaf, the stem, the flower, the seed and the root tip are not cut, each saying why and naming the pitcher's cut.
- **Up close.** `"organ": "pitcher"` draws a lower pitcher whole beside the same pitcher cut down its middle: the far wing, the glossy digestive zone, the waxy zone above it, the fluid, the cut wall, the T-shaped peristome rolled inward with its teeth, the column, the lid with its nectar glands and the spur; two frames magnify the waxy surface (cells, lunate cells, a film of wax) and the gland surface (glands in pits under their hoods). `"leaf"` a climbing leaf, its tendril coiling down to an upper pitcher hanging beside the blade's tip. `"flower"` seen from above at 30°, its four tepals stippled with nectar glands, a female's ovary and four stigmas or a male's androphore and anther head (`sex`); in the bud the middle is hidden. `"fruit"` a capsule and one split into four valves, threads of seed in it; `"seed"` a thread, its body in the middle and its long appendages. The lens: the seed sown on the surface, the radicle, the seed leaves, and two first leaves each ending in a pitcher.
- **Cut.** `pitcherWallSection` (`plant-vine-close.ts`) cuts the wall through the digestive zone at its true proportions: the fluid over the inner cuticle and epidermis, three glands sunk in their pits, each under a hood of the epidermis directed toward the foot, bundles reaching them through the mesophyll, spirally thickened cells, the outer epidermis with its cuticle and stomata; a frame magnifies a gland to its head cells, second and third layers and the bundle's end.
- **Names.** New keys: `support`, `upperPitchers`, `lowerPitchers`, `pitcher`, `lid`, `spur`, `fringe`, `mouth`, `tendril`, `waxyZone`, `digestiveZone`, `fluid`, `cutWall`, `nectarGlands`, `lunateCells`, `wax`, `hoods`, `hood`, `tepals`, `androphore`, `antherHead`, `stigmas`, `seedBody`, `appendages`, `firstPitchers`, `spiralCells`, `headCells`, `secondLayer`, `thirdLayer`, `bundleEnd`. Beside a `lid`, `peristome` reads "peristome (ribbed rim)" and `column` "column (the rim's rise under the lid)", so the moss's peristome teeth and the orchid's column stand; beside a `tendril`, `coil` reads "coil of the tendril", so the water lily's coiled peduncle stands. The rosette's lower pitchers in front carry the `lowerPitchers` name, those behind only when none stand in front, so no two siblings share a key.
- **Search.** Its names are Raffles' pitcher plant, pitcher plant, tropical pitcher plant and _Nepenthes_; "monkey cup", a common name too, is left out, since "monkey" would then find a plant among the primates.
- **Taxa.** `src/taxa.ts` regenerated from the local NCBI dump: Nepenthaceae and _Nepenthes_ join it, the rest renumbered.

**Checks.** Sheets of the whole through grow 0 to 6, female and male, wilted, its roots and its outline, and every close view and cut, light and dark, looked at (`plant-sheets/pitcher-grow-*`, `plant-sheets/pitcher-close-*`). On the way: two groups of lower pitchers, behind and in front, shared one key and the plant drew nothing (now only the front group is named); the wall section's cells ran past the slab's ends, outside its box; the upper pitcher in the leaf close hung against the blade (now its tendril drops a pitcher's length and more); a bud showed its stigmas through its tepals; the stem twined round its support in a spiral that read as a corkscrew (now it leans on it). `drawingDigest` against origin/main: the 1703 existing drawings identical, but the 42 that ask a species for `facing` or `view`, whose warning lists Plant's props, now with `pitcher` and `sex`.

**Known limits.**

- On the whole plant the pitchers are small at the plant's true size (15 cm on 250); the close views carry their parts.
- The support is a bare trunk; no tendril is drawn round a twig, and the stem does not twine.
- The leaf's longitudinal nerves, the white indumentum, the peristome's marginal nectar glands and the lid's underside face are not drawn; nor prey, nor the pitcher's growth from a closed bud on its tendril.
- The female raceme's count and the seed leaves' and hypocotyl's sizes are judged; the glands' density, falling from the upper zone down, is drawn uniform.
- The upper pitcher's inside is drawn only on the leaf close's rim; its lack of wax is said, not cut.

## 2026-12-17: Syngnathid, seahorses and seadragons (encyclopedia)

Syngnathid (`scene/src/syngnathid.ts`) draws a seahorse or a seadragon, from the side. The fish plan rejected the seahorse on 2026-12-14: an upright body, a curled tail and no tail fin are not that plan's outline. The two species are the lined seahorse (_Hippocampus erectus_) and the leafy seadragon (_Phycodurus eques_).

**The plan.** The body is a tube in 3D, as Salamander's and Myriapod's are, along a midline laid in the plane of the picture by its heading at each point. From the back of the skull, the midline runs both ways, so the head can turn on the neck while the body holds still.

- **Rings, not scales.** The body is bony rings, each a line across it at its rear: 11 trunk rings and 36 tail rings on the lined seahorse (11 and 34 to 39, Wikipedia), and 18 and 43 on the leafy seadragon (18 and 41 to 44, Fishes of Australia). The tail's rings shorten toward its tip.
- **The snout.** A thin tube with a tiny mouth at its end. The lined seahorse's snout is half its head's length (Wikipedia: "approximately half"); a test holds it.
- **The seahorse** stands upright. Its head is at an angle to the trunk on a flexible neck, with a coronet of spines on top (Fishes of Australia, genus _Hippocampus_). Its tail curls forward under it; `curl` tightens it.
- **The seadragon** lies along the water, its head bent down on an arched neck and its tail trailing. Fishes of Australia says the head is "at right angle to body"; the head is drawn 45 degrees down from the trunk (judged from photographs, where the trunk's axis is not one line).
- **The fins.** No tail fin. The dorsal fin is a fan of rays with a membrane: over the trunk's last three rings and the tail's first two on a seahorse ("much closer to the head than to the tip of the tail"), and over a dozen rings at the tail's start on a seadragon (12 subdorsal rings). It has 18 rays on the seahorse (16 to 20) and 36 on the seadragon (34 to 38). Small pectoral fins sit behind the eyes, and a tiny anal fin of four rays under the trunk's end.
- **The leafy seadragon's leaves** are lobes of skin on its spines: on the head, along the back and belly of the trunk and down the tail, paired left and right (placed from photographs). The far ones are drawn behind the body, darker. `proportions.leaves` sizes them, so a seadragon with fewer, smaller lobes is the same plan.

**Motion.**

- **Swimming.** `swim` counts beats of the dorsal fin. A seahorse's dorsal fin beats at 30 to 42 Hz, a sinusoidal wave travelling down it from front to back (Ashley-Ross 2002). Each ray swings to the side in that wave, foreshortened and lit or shaded as it turns, 50 degrees each way with 1.4 waves along the fin (judged). It is drawn slowed, as every plan draws its strokes. It does not carry the node: seahorses hover and "swim extremely poorly" (Wikipedia), so a scene moves the node.
- **Feeding.** `strike` counts pivot-feeding strikes. The head flicks up about the back of the skull and the snout takes in a small crustacean, drawn until the top of the flick (Van Wassenbergh and others 2009: a rapid upward rotation of head and snout, then suction; an adult's head turns about 25 degrees, which is what is drawn).
- **Holding.** Mood "holding" winds the tail round a stem of seagrass standing upright: from a fifth of the way down the tail, it runs down a little straighter, then winds round the stem in a helix. In front of the stem, the tail is drawn over it; behind, under it. The stem is drawn only while the tail holds it.
- **Courting.** Mood "courting" points the head up 32 degrees (judged; Wikipedia: "an oblique angle with her body") and brightens the colors.

**Brooding.** `brood` runs from 0 through 1 to 2, and is the male's.

- **The seahorse.** As it goes from 0 to 1, a string of eggs passes into the pouch's opening from in front and the pouch swells. The female's ovipositor delivers them; she is not drawn. Between 1 and 2, the pouch empties and young seahorses come out of the opening and drift off. Nine eggs and nine young are drawn for the hundreds there are (97 to 1,552 in a lined seahorse's pouch).
- **The seadragon** has no pouch. Its eggs are placed, front to back, in two rows on the underside of the tail just behind the anal fin (Fishes of Australia), pink (Wikipedia). Between 1 and 2 they hatch, front to back, the young drifting off.

The pouch is named only on a male seahorse, and the eggs only while they are seen: a label on them inside the pouch says they show going in. The box takes in the young only once born, and the stem only while held. It holds still through a fin beat, a strike and every mood.

**Judged values.**

- The head flick's timing: up in 0.3 of a strike, back in 0.7.
- The young's spread.
- The pouch's swell: 0.35 to 1.5 of the tail's depth.
- The body's depth profile, from photographs: the trunk 0.15 of the length deep on the seahorse, 0.11 on the seadragon.
- The lined seahorse's colors. The species ranges "from dark shades to bright oranges, reds, and yellows"; it is drawn a warm brown, the front paler.
- The leafy seadragon's colors: greenish to yellowish or brownish-yellow (Fishes of Australia), with thin dark-edged pale lines crossing the trunk.

**Disagreements between the sources.**

- Wikipedia says the leafy seadragon's tail cannot "coil or grasp"; the Fishes of Australia genus account calls it prehensile. It is drawn trailing, and "holding" and `grip` are refused for a seadragon in words.
- No source found describes a seadragon's courtship, so "courting" is the seahorse's alone.

**The catalog.** "hippocampus" is the seahorses' genus and a part of the brain. A test holds the brain figures first in a search for it, the lined seahorse after.

**Taught.** The figures guide has a page of its own, "seahorses", and the contents a line for it. On the animals page, the component's description alone took the page to 24,832 characters, too near the 25,000 a page may hold.

**Vetted.** Both species, labeled, in both themes, against photographs:

- calm, holding and courting;
- swimming and striking;
- brooding at 0.5, 1, 1.4 and 1.6;
- facing left.

The sheets found:

- A pouch too slight to read at full term. It now swells to 1.5 of the tail's depth.
- Pale lines broken into dashes. Each line kept one id along the body, so the seams carry it.
- A pouch outlined across the body where it joins it. Only its outer edge is drawn now.
- A seadragon tilted on a diagonal. Its trunk now lies along the water and its head bends down.
- An outline on the coronet and the eggs when none was asked for. A part is outlined only when the author gives an outline.

**Left out.** Not drawn:

- pipefishes;
- a pygmy seahorse's form;
- the weedy seadragon, though a seadragon with smaller leaves is one prop away;
- the male's pumping and the pair's dance in courtship;
- the eyes moving independently;
- color change beyond brightening.


## 2026-12-17: Marsupial, kangaroos and koalas (encyclopedia)

Marsupial (`scene/src/marsupial.ts`) draws a kangaroo or a koala, from the side. Its two species are the red kangaroo (_Osphranter rufus_) and the koala (_Phascolarctos cinereus_). Neither fits Quadruped, which draws a mammal on four legs of one kind: a kangaroo sits and moves on long hind legs and its tail, and a koala grips a tree with hands of two digits against three. Neither fits Primate, whose figure stands on a pelvis over two legs.

**The plan.** The body is a tube in 3D, as Salamander's and Syngnathid's are: head, neck, trunk and, on a kangaroo, a tail of 26 stations. Its midline lies in the picture's plane, turned at four knots (head, neck, trunk, tail base) by each stance. The legs are two-bone limbs solved to goals for each foot and hand (`twoBone3`), rooted at the shoulder and the hip. The side camera looks from 10 degrees up, as Salamander's does, so the far legs show under the belly beside the near ones, darker, and none stands above the back.

- **The kangaroo**: a long thick tail, long hind feet, small forepaws, long ears. The red kangaroo's tail is 0.82 of the head and body (Wikipedia: males 1.3 to 1.6 m with a tail of 1.2 m; ADW: females 850 to 1,050 mm, tails 650 to 850 mm, so 0.62 to 1.0; a test holds 0.7 to 0.92). Cheek markings (`cheeks`) draw the black and white patches and the white stripe from the corner of the mouth to the ear (Australian Museum). Males are red-brown and females blue-grey (ADW, Australian Museum, Wikipedia); the species asset carries the female's color under `sexes.female`, so `"sex": "female"` alone makes her grey.
- **The koala**: a round head, round ears fringed with long white hairs (ADW), a broad dark nose, long arms, and on each forepaw two digits against three (ADW, Wikipedia), drawn as `thumbs` against `claws`. Its tail is a stub in the fur of the rump, 0.03 of the head and body, and is named nowhere (`absent`). Its first hind toe is drawn apart from the others; the grooming claw on the joined second and third toes is too small to draw, and is named nowhere on a koala.

**Motion.**

- **The hop.** `hop` counts hops in mood "hopping". Both hind feet push off together and land together, in the air from 0.36 of a hop on, the tail swinging down and up against the body's pitch to balance (duty 0.36, height 0.16 of the body, judged from film). A test holds the feet higher mid-hop.
- **The slow walk on five.** `walk` in mood "grazing" counts steps of the pentapedal walk. The forefeet and tail are planted together and carry the body while both hind feet swing forward past them, then the hind feet are planted while the forefeet and tail move on (O'Connor, Dawson, Kram and Donelan 2014: the tail planted in sequence with the legs, giving as much propulsive force as the front and hind legs together). Phases, judged from their figure: forefeet planted 0 to 0.55 of a step, hind feet swinging 0.18 to 0.42, the tail planted 0.2 to 0.7. A test holds the tail near the ground through the step.
- **The koala's walk.** `walk` in mood "walking" is a lateral-sequence walk on the ground, each foot planted 0.65 of a step (judged).
- **Moods.** A kangaroo: calm (sitting back on its heels and tail), alert (up on its toes, the tail a prop), grazing, hopping. A koala: calm (in a fork of a tree, its hands round the trunk), sleeping (curled, eyes shut; Wikipedia: 20 hours a day), clinging (on a bare trunk), walking. The tree is drawn only in the three moods that hold one, and named only then.

**The pouch.** A female has one. `opening` sets which way it opens: forward toward her head on a kangaroo (ADW: "a forward facing pouch"), backward toward her rear on a koala (ADW: "opens to the rear"); each form takes its own by default and either can take the other. The pouch is a swelling of the belly between the flank and the belly lines, its lip at the open end, swelling with the joey it holds. `section` cuts its near wall away: the lining, pink, and the teats on the body wall, two drawn on a kangaroo (ADW: four mammae; Wikipedia: the newborn fastens onto one of two teats) and one on a koala.

**The joey.** `joey` runs from 0 (none) through 1 (a newborn on a teat), 2 (furred, inside), 3 (its head out of the lip) to 4 (out of the pouch: a kangaroo's young at her foot, a koala's on her back, ADW and Wikipedia). It is her own form drawn small and young, its keys stripped so a label on "head" names hers alone, its fur mixing from pink to a shade paler than hers.

- **Its length** over hers, judged from the cited stages: a kangaroo's 0.026 at birth (ADW: about 2.5 cm on a mother about 95 cm), 0.3, 0.38 and 0.46 at 2, 3 and 4; a koala's 0.028, 0.24, 0.3 and 0.36. A test holds the newborn and that it only grows.
- **Shown only when drawn.** Inside the pouch it is not drawn, and a label on it says to cut the pouch open or to give its head out. Its nose reaches the lip at 2.6, from which it shows; until then nothing of it is drawn. From 3.5 it is out. A kangaroo's young out of the pouch cannot keep up with her hops, so a hop with `joey` from 3.5 is refused in words.
- **Its box** is taken in only while it is drawn: the young at her foot widens it.

**Judged values.** The proportions of head, neck, girth, limbs, feet and ears, from photographs; the joey's lengths at 2 to 4; the hop's duty and height; the walk's phases read from O'Connor's figure; the pouch's swell (0.02 of the body empty, plus 0.45 of the joey's length); the tree's girth and branch; the colors, judged from photographs (the female kangaroo `#8c8a94`, a blue-grey with brown; the male `#a4603c`).

**Disagreements between the sources.** The red kangaroo is _Osphranter rufus_ in NCBI and Wikipedia, _Macropus rufus_ in ADW, which NCBI keeps as a synonym; a species holds one scientific name, so only the first is searched. Its total length differs: ADW gives a male's "total body length" as 1,300 to 1,600 mm, the figure Wikipedia gives for head and body; the head-and-body reading agrees with the tail lengths both give. "Koala bear" was left out of the koala's names: a search for "bears" found it beside the polar bear, and the koala is no bear.

**Beside Monotreme.** Monotreme landed first, and both plans cite the Australian Museum. It is one source, `australian_museum`, whose note now covers both: "the monotremes' and the red kangaroo's sizes, markings, spurs, eggs and young". An asset carries its sources' notes, so the platypus and the short-beaked echidna are written again for that note alone, each following main's version (`e3c29494d0cf3c67` after `b359155cc4518a1d`, `5cb07683ebb4c24f` after `ae21dbb9f8b762e1`); their drawings are unchanged. taxa.ts was written again by `scripts/taxa.ts` over both plans' species.

**Taught.** The figures guide has a page of its own, "marsupials", and the contents a line for it. The example grows a red kangaroo's joey from 1 to 3 with her pouch cut open, then shuts it on the joey's head looking out. Search finds the species by "marsupials", "kangaroos", "koalas" and their names.

**Vetted.** Both species, labeled, in both themes, against photographs on Wikimedia Commons (two red kangaroos, one at Madrid's zoo, and the koala climbing a tree that leads Wikipedia's article):

- the kangaroo calm, alert, walking on five and through a hop;
- the female with a joey at 1, 2, 2.4, 2.5, 3 and 4, the pouch cut and whole;
- the koala calm, asleep, clinging and walking;
- the female koala with a joey at 2 cut, 3 and 4;
- facing left.

The sheets found:

- A pouch drawn as a flat pale sheet over the thigh with a jagged edge. It is drawn now between the belly and flank lines, smoothed, after the near thigh, swelling less.
- A joey's head hidden at 3, its clip set wrong, and a joey half outside the lining when cut. It lies now along the pouch from its bottom to its nose, clipped to the pouch and what is past its lip.
- A joey lost against its mother's fur. A dark rim round it was tried and dropped, since no part is outlined unless the author asks; its fur is a shade paler than hers.
- A koala's ear whose dark center read as an eye. Its center is now a darker fur, toward the head, inside a tufted white fringe.
- Teats drawn as rings, outlined. They are filled shapes now.
- A joey drawn, clipped away, while hidden in the pouch, so its marks were in the drawing. It is now not drawn until it shows.
- After review: a hind foot's claws past the bottom of the box at a fifth of a hop. As the feet left the ground the toes turned 40 degrees down at once, so the claws dug into the ground, between the eighths the box is measured at. The toes now leave the ground flat and hang down only as the foot rises, `sin(pi tau)` of the way. Every mark, its stroke included, lies in the box at every hundredth of a hop and a step, in each walking mood, both sexes, with a joey, facing either way; a test holds it at every twentieth.
- After review: the foot anchor midway along the foot, near the heel in a hop. It is now at the ball, where the toes start (0.7 of the foot on a kangaroo, 0.55 on a koala, the same point the toes are drawn from and the ball a foot is planted on); a test holds it on the near hind foot in every mood and through each motion. A Callouts label on "foot" names both hind feet, near and far, as "claws" names all the claws.

**Left out.** Not drawn:

- the koala's chest gland and the male's broader face;
- other kangaroos and wallabies, though `proportions` and `color` reach some;
- a kangaroo's boxing and a joey diving head first into the pouch;
- the elongated teat a young-at-foot suckles from;
- a view from above or the front.

**What changed of what was there.** Nothing drawn. Every drawing on main, 1,692 (each species plain, facing left, alert, from above and in its plan's shows, and every standard component with no props), is identical, marks, box, issues and anchors, digested with `drawingDigest` by main's scene package at e702351a and by this branch. The new ones are the two species' 12 and the component's. The platypus's and the echidna's assets are written again for their source's note (above).

## 2026-12-17: cartilaginous fish: a ray's disc and a shark cut open (#240)

**What the encyclopedia lacked.** The catalog holds 139 species on 21 plans. Besides the bats, salamanders, sea cucumbers and myriapods another session is building, the groups a lesson asks for that no species draws are the rays and skates (the batoids: Fish draws only a profile), the marsupials (a kangaroo's hop, the pouch), the seahorses (an upright body with no tail fin, left for a plan of its own on 2026-12-14), the monotremes and the jawless fish. And of the vertebrates, none is drawn inside: Fish, Reptile and Quadruped have no cut. Crocodilians are not missing: the Nile crocodile and the American alligator are drawn and vetted, though their heart, palate and high walk are not.

The cartilaginous fish come first: the shark is among the most asked-for animals, a ray is drawn by nothing, and the spiny dogfish is the vertebrate a high school or a university dissects, so its insides are a lesson in their own right.

**What grew in Fish.**

- _A ray's disc_ (`"body": "disc"`, `fish-disc.ts`). A batoid's pectoral fins are joined to its head in one flat disc, so it is seen as a field guide shows it: from above (the eyes raised on the head, a spiracle behind each, the pelvic fins behind the disc, a whip tail, a sting near its root) or, with `"view": "below"`, its underside (two nostrils, the mouth across, five pairs of gill slits, the cloaca between the pelvic fins, the pores of the ampullae over the snout), its margin the back's color. `swim` counts waves running back along the wings: from above, a band of light and shade travelling to the tail, and the margin drawn in where the wing tips; flat on whole numbers. Alert, the tail rises over the back, shortened as it is seen from above; feeding, the mouth opens. A disc is refused gill covers, long or notched dorsal fins, and bars or stripes, each in words.
- _A shark cut down its middle_ (`section`, `fish-cut.ts`), for any build with gill slits; a bony fish's insides are not drawn, and are refused in words. Inside the outline, the skin a rim round it: the muscle and its myomeres; the chondrocranium round the brain, the olfactory sac, the jaws' cartilage; the column of centra under the spinal cord, the dorsal aorta beneath it, running on into the tail fin's upper lobe whatever the tail's outside; the pharynx crossed by the five gill arches, each with its filaments; the heart in its cavity in the blood's order, sinus venosus, atrium, ventricle and conus arteriosus, and the ventral aorta forward with a branch to each arch; then the body cavity, the kidneys along its roof, the liver's two lobes along its floor, the J of the stomach over them, the spleen, the duodenum into the spiral valve (its corkscrew fold seen through its wall as slanting turns), the rectal gland, the colon and the cloaca; and the ampullae's jelly canals running in from the snout's pores to their bulbs. The near paired fins are cut away with the near side, their far fellows behind the body. Everything is placed by the body's own outline, a share along it and a share of its depth, so it fits any shark; the box and anchors are the whole fish's.
- _Options of every fish:_ `spines` (one before each dorsal fin), `ampullae` (the pores on the snout), `"dorsal": "none"`, `"anal": "none"` and the proportion `dorsal2`, the second dorsal fin's size. Each is drawn only when given, so every fish on main draws as it did.

**The species.** Each cites its Animal Diversity Web account and its Wikipedia article, fetched 2026-12-17; the dogfish's insides cite Wikipedia's "Shark anatomy", "Ampullae of Lorenzini" and "Spiral valve".

| species                        | build                                                                                                                                                  |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| spiny dogfish (NCBITaxon:7797) | slender, heterocercal tail, two dorsal fins each with a spine (the second smaller), no anal fin, white spots on a slate gray-brown back, a white belly |
| southern stingray (2484686)    | a diamond disc 1.2 times as broad as long, a whip tail with a serrated sting near its root, eyes and spiracles on top, olive brown above, white below  |

_Judged, and said so here._ The dogfish's depth (0.62 of the fusiform build's, a depth of about a seventh of its length), its second dorsal fin (2.4 times the plan's tiny one, about two thirds of the first's height), 16 spots and its eye color (the plan's) are judged from photographs; no source measures them. The stingray's tail is 1.45 disc lengths (ADW: "up to twice as long as the body"), its sting from a fifth to a third of the way along it (Wikipedia: "at the base"), its wingtips 0.45 of the disc back from the snout. The organs' places are a dissection's layout, not measured: the liver lobes 0.7 and 0.8 of the body cavity's length, the spiral valve its last third.

**What read wrong, and the fix.** Every species was drawn through the component with resvg, in dark and light, with Callouts on its parts, plain, swimming, feeding, fleeing, facing left, the ray from above and below, the cut whole and up close, and looked at.

- _The cut's organs were specks._ Placed at fixed shares of the whole body, the heart and gut crowded the front of a slender dogfish. Each organ is now placed by a share of its own cavity, and the heart fills its pericardium.
- _The pharynx dominated the head,_ a dark band half the body deep. It is a pale mucosa, the arches and their red filaments showing on it.
- _The column read as loose bars._ Centra sampled off a coarse line came out uneven. It is one band of cartilage parted into centra by lines across it.
- _The brain hid behind the eye._ The chondrocranium and the brain run back to the otic region behind the orbit, so the forebrain and the hindbrain show either side of the eye.
- _The snout's pores were a black blot,_ heaped at the tip. They are strewn evenly, smaller and a little lighter.
- _The ray's wings could not be labeled:_ a region drawn transparent is refused a label. The wings are drawn over the disc in its own color, so they show as the disc and a label may name them.
- _Its waves were blocks,_ and its back margins bulged like a kite's. The waves are narrow strips across each wing, each as light or dark as the slope there; the back margins are flatter, a southern stingray's diamond.
- _A pair's key named one side from above and the other from below._ The unnumbered eye, spiracle, pelvic fin and pectoral fin were the twin at the top of the drawing in both views, but a ray turned over shows its other side at the top, so `pelvicFin` was its left fin from above and its right from below. A key names one part however the ray is turned: of each pair, the unnumbered key is now the ray's right one (`eye`, `spiracle`, `nostril`, `gillSlits`, `pelvicFin`, `pectoralFin`) and the one keyed 2 its left, and the anchors `eye`, `spiracle`, `gills` and `pectoral` are the right side's. Facing right, that side lies below the middle from above and above it from below. A test turns the ray over and expects each pair across the middle. With every part labeled from above, the spiracle's label had stood between the two spiracles, nearer the one it did not name, its leader too short to see; its leader now ends on the right spiracle's opening. Callouts still sets that label inside the disc: from above or below the figure, its leader would cross the pectoral fin's. Labeled with fewer parts, as a story labels, it stands outside.
- _Labels up close through the camera grew huge and ran off the frame._ A scene camera zoomed in on the dogfish's cut (`center` on the head, `zoom` 3) magnifies everything it shows, labels included, so fourteen labels overflowed the right edge and the lint said so. That is the camera's design: it is "to look closer at something already on screen". A labeled close-up is a Magnifier's work, with Callouts around its rim naming `m.<part>` (the guide's way). Drawn that way, the head and the gut keep their labels at their size and in frame, in both themes. Two leaders ended on the wrong part through the lens. The olfactory sac lay under the ampullae's canals that pass it, so it is now drawn after them. The kidneys lay under the stomach that reaches up to them, so they are now drawn after the gut. The lens's own ring is the one warning left, its gray on the pale muscle.

**Search.** taxa.ts is regenerated by its generator: 154 taxa. NCBI names "stingrays" (Dasyatidae), "dogfish sharks" (Squalidae), "sharks", "elasmobranchs" and "cartilaginous fishes"; PLAIN gives the Batoidea "rays", "batoids" and "skates and rays", which NCBI names only in Latin (Wikipedia, "Batoidea"). "Batoids" and "skates and rays" find the stingray; "rays" alone ranks first the parts named rays (a sunflower's ray florets, an oak's medullary rays) and the ray-finned fishes, a ranking question left for search. "Spiral valve" finds the dogfish and the great white, and "ampullae of Lorenzini" all three.

**What changed of what was there.** Nothing drawn. Every Fish drawing on main, 1,288 (each species plain, facing left, feeding and fleeing, and each of those at six values of every drive and five of every count), is identical, marks, box, refusals and anchors, digested with `drawingDigest` by main's scene package at 1ab3d7f8 and by this branch. The great white shark can be cut open, having gill slits, so its asset is written again (`2f8d18bbfb3870c4`, following main's `3ca6ccb715493fb1`): it lists the cut's parts and the section view, and search finds it by them. Its spec's `checked` says it was drawn cut open, whole and through a lens, every part labeled, in both themes. The two new species' assets follow no version.

- _A part is named only while it is drawn._ The cut's gill filaments were first keyed `gills`, the name of the plan's anchor over the slits that every fish lists. So on a shark not cut open the asset's "gill filaments" reached that anchor, and the callouts corpus labeled, on the great white at rest and fleeing, filaments the drawing does not show, under the slits. The cut now keys them `gillFilaments`, and Fish's `absent` (as Plant's and Bat's) refuses that name outside a cut with when it shows: "the gill filaments lie inside, behind the gill slits, so they are drawn only in the cut: give "section": true". `gills` stays the gills' place on every fish, whole or cut, as on main. A test labels both, whole and cut.
- So the callouts corpus labels nothing new on a fish: main's two great white layouts, and every other Fish layout, are drawn identically.

A species' views are now its build's (`scripts/species.ts`): a ray's disc is seen from the top, a fish with gill slits from the side and in section.

**Left out.**

- A ray's insides, and a bony fish's. A ray cut open is the shark's organs under a disc, and a bony fish's are a swim bladder, ribs and a gill cover's chamber; each is a drawing of its own.
- Claspers, a male's: Fish has no sexes.
- A skate's or a manta's own shapes (a skate's rounded disc and thick tail, a manta's cephalic fins): `"dorsal": "double"` puts a skate's two small fins near its tail's tip, but no species of either is drawn yet.

## 2026-12-17: crocodilians: the high walk, the heart and the palate (#240)

**Why crocodilians second.** The Nile crocodile and the American alligator are drawn, but what a lesson asks of a crocodilian is not: the heart that is four-chambered like a bird's yet can send blood past the lungs, the palate that lets it hold its jaws open under water and still breathe, and the high walk that sets it apart from every lizard. The marsupials are the next group asked for that nothing draws (the cartilaginous fish's entry above); they want a body plan, so they wait for their own step.

**What grew in Reptile.**

- _Gaits_ (`gait`, reserved since Reptile began with `"sprawl"` alone). `high`, the high walk, the usual walk on land: the legs held all but upright under the body, each foot just outside the body's edge under its shoulder or hip, the elbow back and the knee forward, the belly and the tail's base lifted clear and the trunk hardly bending. `belly`, the belly run: the belly on the ground, the legs rowing wide at its sides, the hind feet trailing, the body swinging from side to side as it does swimming. Both are a crocodilian's, refused in words to a lizard's head; `raise`, which lifts a sprawl, is refused beside them. `stride` counts their steps as it does the sprawl's, at rest on whole counts.
- _The heart up close_ (`"organ": "heart"`, `reptile-close.ts`), drawn as a diagram draws it: from below and cut open, the animal's right on the left. The right atrium takes the vena cava, the left the pulmonary veins; a complete septum parts the ventricles. The right ventricle sends out the pulmonary artery, its mouth ringed by the cog-tooth valve's nodules, and the left aorta, which crosses to the animal's left and runs back as the celiac artery to the gut, joined to the dorsal aorta by a narrow branch; the left ventricle sends out the right aorta, which crosses to the right, gives off the carotid, and runs back as the dorsal aorta. Where the aortas cross, the foramen of Panizza. `shunt` drives the dive, 0 breathing to 1 shunted: the valve's nodules close across the artery's mouth, the flow to the lungs stops, and the left aorta's blood turns from the lungs' (filled through the foramen) to the right ventricle's, sent to the gut. Chevrons in each vessel show which way the blood goes.
- _The head cut through the palate_ (`"organ": "palate"`): facing right, cut down its midline, the skin a rim round the cut face. The nostrils on top at the snout's tip; the nasal passage running back over the secondary palate, a shelf of bone the snout's length, to the internal nostril behind the palatal valve; the valve as two folds, the velum palati hanging from the palate's end and the gular valve rising from the tongue's root to meet it; behind it the pharynx, the glottis into the windpipe, its rings, and the esophagus above; the skull, the brain, the eye on top, the dentary, the teeth, the tongue, the neck's vertebrae and the spinal cord. `gape`, or a mood's, opens the jaws about the hinge, and the gular valve stretches with the jaw's floor so the valve stays shut: the air's way, chevrons from the nostrils to the windpipe, never meets the mouth.

Both close-ups are refused to a lizard's head, and refuse the props that pose a whole animal (`stride`, `gait`, `view`), each in words; their boxes hold whatever `shunt` or `gape` does, so a drive never moves them.

**The species.** The saltwater crocodile (NCBITaxon:8502), cited to its Animal Diversity Web account and its Wikipedia article, and its insides to Wikipedia's "Crocodilia", "Crocodile" and "Foramen of Panizza", fetched 2026-12-17. The largest living reptile, it is a crocodile a lesson names, and a third crocodilian whose asset lists the heart's and the palate's parts (below, on the other two). Dark greenish drab, a white to yellow belly, dark bands on a gray tail, a broad snout (snout 0.92), heavy (girth 1.2).

_Judged, and said so here._ The heart's layout is a diagram's, not a dissection's: the aortas cross just past their roots and arch out to either side, the dorsal aorta below the apex, so the foramen and the three outflows can be seen at once; the real arches lie dorsal to the heart. The shunted left aorta is drawn wholly the right ventricle's blood and the dorsal aorta a third mixed; the proportions vary with the dive and are not measured. The head's shape is a crocodile's of no one species, and its gape opens 26 degrees. The high walk's shoulder stands one leg length off the ground, the legs not quite straight. Crocodilian heads only; the alligator's close-ups are the crocodile's.

**What read wrong, and the fix.** Drawn through the component with resvg in dark and light, with Callouts on the parts, and looked at.

- _On its belly, the far elbows stood above the back,_ the sprawl's pole raised them over a body lying on the ground. The belly run lifts the elbow and knee less.
- _The neck's vertebrae were pillows,_ smoothed squares. They are drawn as blocks with their corners.
- _The cog-tooth valve was specks._ The artery and the nodules are larger, so they read interlocked when shut.

**Search.** "Crocodilian" finds all three. "Foramen of Panizza" and "secondary palate" find all three too. "Estuarine crocodile" and "Crocodylus porosus" find the saltwater crocodile. taxa.ts is regenerated by its generator: 155 taxa.

**What changed of what was there.** Nothing drawn. Every Reptile drawing on main, 875 (each species plain, facing left, alert, threatening and from above, and each of those at six values of every drive and five of every count), draws the same marks, box and refusals, digested with `drawingDigest` by main's scene package at 1ab3d7f8 and by this branch. 611 of them have fewer anchors, the two below now absent where nothing of their part is drawn; no anchor moved or was added.

- _A part is named only while it is drawn._ Every crocodilian's asset lists the palate's "tongue" and "mouth". On a crocodilian not cut open those names reached the plan's anchors, and with no tongue out the `tongue` anchor is the snout's tip: a label "tongue" ended on the nose. Main's Komodo dragon was labeled so in the corpus at rest and threatening. A gaping mouth draws its lining, not a tongue. Reptile's `absent` (as Plant's and Bat's) refuses the name with when it shows, and the anchor goes with it. The tongue is named only while it is out (a monitor's, alert or between whole flicks). Otherwise the refusal says where it shows: a crocodilian's in the head cut open (`"organ": "palate"`), a monitor's with `flick` or alert, and a lizard's or a gecko's nowhere, as only a monitor's head draws one. The mouth from the side is the lips' line, drawn shut or open with its anchor on it, so it stays. From above the lips lie under the head and nothing of the mouth is drawn, shut or gaping, so the mouth is refused there: "give "view": "side"". Of the 611, 480 lose the tongue's anchor, 126 from above the tongue's and the mouth's, and 5 from above, a monitor's tongue out, the mouth's. A test labels each case.
- Every Reptile asset listed the anchor `tongue`, so all six are written again without it. The green iguana, the Komodo dragon and the tokay gecko change only that. The Nile crocodile (`0fef842ad5b8b1d0`) and the American alligator (`635c1a6f687777ee`), each following main's version, also list the heart's and the palate's parts and the section view, so search finds them by those parts; their specs' `checked` say each was drawn in both gaits, its heart breathing and shunted and its head cut, shut and gaping, labeled, in both themes. The saltwater crocodile, new, follows no version.
- The callouts corpus labels every part a species lists. Of main's 485 layouts at 1ab3d7f8, 479 are drawn identically, the great white's two among them (above); main's Fish and Reptile layouts at e2f241f6, after the plants that followed, are the same. Six change, each looked at in both themes:
  - _komodo_dragon:rest_ and _komodo_dragon:threatening_ drop "tongue", which main labeled at the snout's tip. The rest's leaders are shorter (12.3 to 10.2 in all), the threatening's run a little further inside other parts (1.01 to 1.11).
  - _nile_crocodile:rest_, _nile_crocodile:threatening_ and _american_alligator:threatening_ gain "mouth", stacked with the head's labels on the right, its leader to the lips' anchor at the jaws' corner. The crocodile's threatening has a warning fewer (4 to 3), and so has the alligator's (3 to 2, its crossing 1 to 0). Their longest leaders grow, from 2.7 to 2.9 to between 3.1 and 3.5.
  - _american_alligator:rest_ gains "mouth" too, but Callouts sets it on the left beside the tail, its leader running the body's length to the head, 5.4 of it inside the body: the corpus's one crossing more (0 to 1), with no warning. Callouts counts every mark of a node as the own part of a label that ends at an anchor naming no element (`owns` in callouts.ts), so it sees nothing crossed. The remedy is Callouts', with the leader-end work of #242.
- _A leader ending on another part._ Before the tongue was put right, the threatening crocodile's "body" stood inside the figure, and its leader ended where a dorsal scute (`scutesR6`) is drawn over the body. That is not draw order: the scutes are armor on the back, rightly drawn after the body, and main draws them so, its own layout ending that leader on bare body. It is where Callouts chose to end the leader within the body's region, a class the leader-end work of #242 is for. With "tongue" gone, "body" stands above the back and its leader ends on the body: no leader of the six ends on another part but the far legs' at rest, as on main.

Looked at in both themes, before and after; each label reaches its part. Fish's cut shares its shape helpers with the close-ups (`fish-cut.ts`).

**Left out.**

- A crocodilian cut whole, its lungs, liver and the stomach's gizzard: the heart and the head are the anatomy a lesson asks of it, and a whole cut is Fish's work over again on a tube body.
- The gallop, which only some small crocodiles use (Wikipedia, "Crocodile"), and swimming, the tail sculling with the legs folded back.
- The alligator's own close-ups: its head cut open is drawn as a crocodile's, the snout's shape aside.


## 2026-12-17: a part is named only while it is drawn, in six more plans (#240)

Plant, Bat, Myriapod, Salamander and Echinoderm said which parts they draw at other moments (`absent`, 2026-12-16); Fish and Reptile do on their branch (the gill filaments, a reptile's tongue). Six more plans listed an anchor for a part they did not draw, so a label naming it ended on whatever point stood in for it. Each now has the hook, its absent parts' anchors go with them, and a name reaching for one is refused with when it shows.

- _Serpent_: the tongue while it is in (calm, striking, whole counts of `flick`), whose anchor was the snout's tip; the fangs, a keyed part, while folded back (the mouth open a quarter or less) or on a snake drawn without them.
- _Anuran_: a spawn of eggs had all nine anchors on its middle egg; it has none now. A tadpole has no `foot` until its hind legs are drawn (stage 1.38, derived from `growthOf`) and no `hand` until its forelegs break out (2.5); before, they sat on the vent and the belly. An adult's `tail` stays at the vent, as its asset says.
- _Chelonian_: the head's four anchors while the head is wholly behind the shell, withdrawn or with `neckOut` low, and the tail's from above when withdrawn: the drawing's own test (`coverOf`, `hiddenBy`, now shared by both).
- _Cephalopod_: a nautilus with its hood closed (`withdraw` 0.9 or more, by mood, `curl` or a jet's pulse) names no eye, funnel or tentacles, nor its head unless cut open, where the head drawn in shows in the body chamber.
- _Insect_: a wingless insect (`"wings": "none"`, the red wood ant) has no `wing`, which was the thorax.
- _Annelid_: a fan worm down in its tube has no `head` once its collar is below the rim, and from the side no `crown` once wholly inside.

**What changed of what was there.** 1,225 drawings of every species of the six plans, plain, facing left, in each mood and view, each plan's shows, and at fractions of the drives and counts that move these parts, drawn by origin/main's scene package (e2f241f6) and by this branch: every mark, box and refusal is the same, and no anchor moved or was added. 338 have fewer anchors, each exactly the absent parts: Serpent 92 of 120 (the tongue), Anuran 170 of 355 (35 spawns all nine, 65 the hand and foot, 70 the hand), Chelonian 17 of 120, Cephalopod 12 of 205, Insect 26 of 216, Annelid 21 of 209. The four snakes' assets are written again without `tongue`, and the red wood ant's without `wing`.

The callouts corpus's 26 layouts of these species: 18 are drawn identically, and the eight snakes' (rest and striking) drop "tongue", which main labeled at the snout's tip. Warnings 25 to 24, leaders 260.5 to 247.8 in all. Three read worse by the measure: the garter snake at rest sets "body" right of the head, its leader running back along the body (max 1.06 to 2.48); the ball python's rest runs a little more inside other parts (0.41 to 0.61); the rattlesnake striking's longest leader grows (1.46 to 1.69). That is Callouts' choice of where a label stands, the leader-end work of #242.

**Left, and why.**

- A part hidden by the view, not the moment: the mouth from above (Serpent, Anuran, Chelonian, Salamander; Reptile's is on its branch), the belly from above (Serpent, Reptile), a whale's eye, mouth and belly from above, the sperm whale's blowhole from its right, a nautilus's funnel from above. One rule for every plan's views, not a part at a time. Done in the next section.
- A beetle's elytra shut: `wing` is the thorax's point though the elytra, its forewings, are drawn. It should move onto them, which moves an anchor. Done in the next section.
- A coral's `polyp` is its corallite by day, the polyp drawn in: Coral's own choice. A frog's `tail` and a primate's are the vent and the rump without one, as their assets name them.

## 2026-12-17: a part the view hides is not named (#240)

The plans above said which parts they draw at other moments. A part the camera cannot see from this view had an anchor all the same: a snake's mouth from above, a whale's belly, a crab's mouth from above or below. A label on it ended on a point of the back. The rule is now one for every plan: a part not drawn in the current view has no anchor, and a name reaching for it is refused with the views that draw it. The message reads `seen from above, as it is posed here, nothing of it is drawn; it shows from the side: give "view": "side"`. A part no view draws in that pose says so, `nothing of it is drawn from the side or from above`.

**How a plan knows.** Each plan already decides, as it draws, whether a part shows. That test is now a function the drawing and the anchors both call, so they cannot disagree, and no list of parts and views is kept beside it:

- the tube's pieces (`tube.ts`'s `drawsPart`, the very test `drawSegments` makes) for a belly drawn as a band of the body's segments (Serpent, Reptile, Monotreme, Cetacean through `bandsOn`);
- each plan's own line or facing test for the rest: the lips' line (Serpent, Reptile, Salamander, Cetacean), the throat's quad and the mouth's camera test (Anuran), the head hidden by the shell (Chelonian), the eye's facing (Cetacean, Monotreme), the blowhole's facing, a coleoid's funnel past the body and a nautilus's funnel and umbilicus from the side (Cephalopod), the worm's mouth range (Annelid), the mouthparts' view and facing (Crustacean), the foot's view (Cnidarian), the eyes not behind the head (Bat), a salamander's fin and grooves;
- for a plan whose anchors already come from its kept drawing, the keys that drawing holds: Echinoderm (a star's tube feet and mouth underneath; a sea cucumber's mouth, anus, sole and tube feet, replacing its one view rule), Gastropod (a sea snail's operculum, which withdrawn stood on the aperture though only the view facing its aperture draws it), and a ray's disc (Fish: the eyes, spiracles and sting on top, the mouth, gill slits and underside below).

`unseen.ts`'s `unseenIn` writes the reasons. `absent` is asked for every name that reaches a node, every frame, so it asks only the view drawn now. The other views are asked when a reason is read, which is when a name is refused. A platypus's mouth, a keyed part, said "out of sight from above" by hand; it is now the drawing's test (`platypusMouthShows`). Reptile's and Salamander's special cases (the mouth, the fin and grooves from above) are gone the same way.

**A beetle's wing.** With its elytra shut, `wing` was the thorax's point. It is now on the elytra, the top of the abdomen's middle plate, inside the drawn elytra from the side and from above (`onElytra`; a test checks it lies in the elytra's box).

**What changed of what was there.** The comparison drew every species of every plan with species, 27 plans, against origin/main (f29951d6). Each was drawn in every mood, view and facing, at 0.37 of each count, and cut where it can be. Of 6,808 builds, 2,771 are refused alike and 4,037 draw. Every mark, box and refusal is the same. No anchor was added. One anchor moved, the seven-spot ladybird's `wing` in its 40 drawings with the elytra shut. 1,144 drawings have fewer anchors, each exactly a part the drawing leaves out:

| Plan | Drawings that lose anchors | Of | Which |
| --- | ---: | ---: | --- |
| Crustacean | 336 | 549 | mouth, from above and (a crab) below |
| Cephalopod | 123 | 277 | siphon from above (103), umbilicus (11: from above, or cut), both (9) |
| Anuran | 102 | 154 | mouth from above (36), mouth and throat from above (41), throat (25, from the side: swimming, and the African clawed frog, which has no vocal sac drawn) |
| Cetacean | 96 | 160 | eye and belly from above (24), mouth too (56), the sperm whale's blowhole from the side (16) |
| Echinoderm | 78 | 216 | a star's tube feet from above (12); a sea cucumber's mouth, anus and tube feet where its drawing leaves them out (66) |
| Reptile | 76 | 152 | belly from above |
| Serpent | 75 | 192 | belly and mouth from above (60), belly (15) |
| Chelonian | 56 | 136 | mouth from above |
| Cnidarian | 45 | 180 | a polyp's foot from above |
| Annelid | 42 | 120 | mouth from above |
| Fish | 40 | 208 | the southern stingray: belly, gills and mouth from above (20), eye, head, spiracle and sting from below (20) |
| Salamander | 27 | 54 | mouth from above |
| Monotreme | 20 | 40 | belly from above (17), the echidna's eye rolled into a ball, from above (3) |
| Bat | 16 | 76 | eye from below, the Egyptian fruit bat and the little brown bat flying and gliding |
| Gastropod | 12 | 98 | the common whelk's operculum, withdrawn (by mood, or partway through a count of `withdraw`), from the side and from above |

Nine species assets lose an anchor, as their default views leave the part out: the African clawed frog's `throat`, the common starfish's and ochre star's `tubeFeet` (they also gain the `body` part the sea cucumbers' commit keyed and never wrote to them), the Japanese sea cucumber's `mouth`, the orange-footed sea cucumber's `anus`, both bats' `eye`, the southern stingray's `belly`, `gills` and `mouth`, and the sperm whale's `blowhole`. Ten other assets the species script writes differently on main (the common brittle star's and purple sea urchin's `body`, eight plants', a sponge's) are left to their own plans.

**Left, and why.**

- Kept as drawn: a starfish's `arm`, `disc` and `tip` from below, where the drawing keys the oral face's parts, not `arms` and `disc`. A peacock worm's `tube` from above, where its top is drawn (`tubeTop`). A coral's `colony` up close, the magnified patch of it. A massive coral's `crown`, the colony's top, not a polyp's. A stingray's `nose`, the disc's front, drawn from both sides. Each is the part seen another way, not a part missing.
- A fan worm's crown inside its tube from the side keeps its own reason, which names the mood that brings it up.

## 2026-12-17: a crab's mouthparts from below (#240)

From below, a crab drew its breastplate and abdomen but nothing in front of them, so its mouth, which the view rule above now names only where drawn, had no anchor there. Yet the third maxillipeds are the plainest thing on a crab's underside. They close over the mouth field like a pair of doors in front of the sternum and hide the other mouthparts (R. S. Fox, Invertebrate Anatomy OnLine, the blue crab: "a pair of doors protecting the mouth field"; its Fig. 2, the ventral view, and Fig. 4, the third maxilliped). A shore crab photographed from below (BioImages, _Carcinus maenas_, a female on dry land, ventral view) shows the same: two pale rectangular plates meeting down the middle, framed by a dark rim, a narrow exopod beside each.

`drawDoors` draws them from below on the breastplate, after the sternum and before the abdomen, under `mouthparts`. They sit in the buccal frame (`buccalFrame`, the mouth field's rim in shadow), and each door (`maxilliped`, `maxillipedFar`, as from the side) has an `ischium`, the `merus` ahead of it, the `palp` folded in at the merus's inner front corner, and the `exopod` outside. The field runs from over the breastplate's front (0.21 of the length) to the front's edge, where the shell turns in (0.925 of the front). Each door is 0.13 of the length wide, so the pair is a little longer than wide. In the photograph the pair is about as long as wide. The drawn breastplate is long, and the field is bounded by it and the turned-in shell. `mouthpartsShow`, the test the drawing and the anchors share, is true for a crab from below, so `mouth` is named there. Its anchor is where it was, at the front of the doors, where they meet over the mouth.

Against the branch before, over Crustacean's 1,080 builds (549 drawn), only the 123 crab drawings from below change. Each is the drawing before plus the `mouthparts` group, the rest identical (digested with the group taken out), and each gains the `mouth` anchor. No box, refusal or other anchor changed, and no species asset (each species' default view is from the side). Looked at in light and dark, for the blue crab (male, female, feeding), the Dungeness crab and the fiddler: the claw brought to the mouth passes beside the doors, and a female's broad abdomen just meets their bases.


## 2026-12-17: Monotreme, the platypus and the echidna (encyclopedia)

Monotreme (`scene/src/monotreme.ts`) draws a platypus or an echidna, the mammals that lay eggs, from the side or from above. The two species are the platypus (_Ornithorhynchus anatinus_) and the short-beaked echidna (_Tachyglossus aculeatus_).

**Why a plan of its own.** A species belongs to a plan when that plan's drawing makes its body honestly. Quadruped is a mammal in profile with its legs under it, ears, and a mane or horns; it has no sprawled legs, no bill, no web that folds and no spines. Reptile sprawls, but its body is a reptile's: scales, scutes, a crest. What the two monotremes share is a plan of its own: a low body on short legs held out to the sides, electroreceptors in the skin of the snout, a male's spur on each hind ankle, and eggs. The platypus's bill and webs and the echidna's spines and tongue are form-level parts on that one plan, as a seadragon's leaves are on Syngnathid. So the echidna is held honestly, and both are drawn.

**The plan.** The body is a tube in 3D, as Salamander's is, along a midline from the tip of the snout to the tip of the tail, bent by the head's raise, a platypus's bill sweeping, and the curl: an echidna's down, in the body's own plane, a platypus's sideways, in the ground's.

- **The platypus's bill** is soft skin over the snout and lower jaw, broad and flat as a duck's, with a shield at its base. About 40,000 electroreceptors lie in the skin of the upper and lower bill (a review of monotreme sensory receptors, Philosophical Transactions B, 1998), in rows from front to back (Wikipedia). They are drawn as eight rows, five on top and three below. The nostrils are near the tip, on top. The eyes and ears lie in a groove behind the bill that closes underwater (Australian Museum).
- **The echidna's snout** is a narrow tube, the mouth and nostrils at its tip. Its electroreceptors are at the tip (the same review: receptive fields restricted to the tip of the snout), drawn as a ring of pale pores. Spines cover its back and sides, cream with dark tips (sampled), up to 50 mm (Wikipedia), with fur between them. They sweep back at rest and rise as it curls.
- **Sprawled legs.** Each leg runs from the shoulder or hip out to the side and down to a foot planted beside the body, the elbow out and back and the knee out and forward. A treadmill study (Journal of Experimental Biology, 2001) found walking gaits in a sprawled posture. From the side the legs read as short legs beside the body; from above, the sprawl shows plainly. `stride` steps the near fore with the far hind.
- **The feet.** Five digits with claws. A platypus's forefoot is webbed, the web reaching past the claws (Wikipedia, and the same study: "extensive webbing"). Swimming, the digits reach out and down and the web spreads across the stroke. On land the web folds back under the knuckles and the claws stand out: it walks on its knuckles so the web does not interfere (the 2001 study; Wikipedia: "knuckle-walking ... to protect the webbing"). The hind feet are partly webbed, to the claws' bases (Australian Museum, ADW). An echidna's claws are heavy, for digging, the hind ones turned back (Wikipedia).
- **The spur.** A male has one on the inside of each hind ankle, pointing back. A platypus's is about 12 mm and venomous (Australian Museum); an echidna's is small and not (Wikipedia). A female has none, and a label on hers says so.
- **The tail.** A platypus's is broad and flat, lying on the ground behind it (Wikipedia: like a beaver's); an echidna's is a short stub.

**Motion.**

- **Swimming.** Mood "swimming" lifts the platypus off the ground and shuts its eyes, as it dives with eyes, ears and nostrils shut (Australian Museum). `swim` counts strokes of the forefeet, which are the main propulsion, rowing by turns (Australian Museum; Wikipedia: alternating strokes), while the hind feet trail as rudders. `sweep` counts the side-to-side sweeps of its bill as it hunts (Wikipedia). `swim` and `sweep` are refused on land, and for an echidna, in words.
- **Feeding.** `feed` counts an echidna's licks, its tongue reaching 180 mm out (Wikipedia) and back. The platypus's tongue stays in its bill, and `feed` is refused for it.
- **Curling.** Mood "defensive" rolls an echidna into a ball, its spines raised and its legs tucked in (Wikipedia). Mood "incubating" lays a female platypus on the nest floor, curled sideways round her eggs, holding them between her belly and her tail (Australian Museum: "pressed against her belly with her tail while curled up"). Her head and tail both turn to her right, so the ring's opening faces the viewer: from above she is a ring round the eggs, from the side a low body on the ground with the eggs at its foot, seen between her bill and her tail. The legs fold in first, as the body begins to curl, under the platypus and against the echidna's belly.

**Laying.** `lay` runs from 0 to 1 and is a female's.

- **The platypus** lays two eggs (Australian Museum: 1 to 3, usually 2), out of the cloaca onto the ground behind her. Mood "incubating" curls her round them, and with it, they show even when `lay` is not given.
- **The echidna** lays one egg (Wikipedia; Australian Museum) into a pouch on her belly. As `lay` runs, she curls a little so it passes from the cloaca to the pouch, and the pouch swells. Once it is in, it is out of sight, and a label on it says so.

The box is the pose's: it holds still through a step, a stroke, a sweep and a lick, and takes in the eggs and the tongue only while they are drawn. A mood is a pose, so a curled platypus's box is its ring's: from the side lower and shorter than standing, from above about as deep as it is long.

**Judged values.**

- The sweep, 28 degrees to each side, and an alert head's raise, 22 degrees.
- The curl: 340 degrees end to end for a platypus round her eggs, 310 for an echidna's ball.
- The echidna's curl while laying, 0.35 of a full one.
- How far a swimming forefoot's web reaches: 1.45 times its digits, past the claws.
- An echidna's spur, half a platypus's.
- The platypus's proportions, from a photograph: a bill 0.14 of its length and a tail 0.25. Its width is 0.17 of its length.
- The echidna's proportions: a snout 0.17, a width 0.3, and spines 0.12 of its length (50 mm on 300 to 450).
- The colors, sampled from one photograph of each. The platypus's fur is #7c5f52 and its bill #8b767b; the photograph is of a wet animal, darker than ADW's "medium to dark brown". The echidna's fur is #5e3328, its snout #979da8, and its spines cream with dark tips.

**Disagreements between the sources.**

- The echidna's length: 30 to 45 cm (Wikipedia), 40 to 55 (Australian Museum). Nothing drawn depends on it; the spines' share uses the first.
- A platypus's clutch: 1 to 3, usually 2 (Australian Museum); 2 or 3 (ADW). Two are drawn.

**The catalog.** "Ducks" now finds the duck-billed platypus between the mallard and duckweed, and a test holds that order. "monotremes" finds both species.

**Taught.** The figures guide has a page of its own, "monotremes", and the contents a line for it. The animals page holds 21,174 characters, and the section with the component's description would have taken it past 24,500.

**Vetted.** Both species, labeled, in both themes, against the photographs:

- calm, alert, walking and swimming, from the side and above;
- incubating, from the side and above;
- feeding, defensive and laying;
- facing left.

Zoomed views covered the platypus's forefoot on land and swimming, its spur and its head. The sheets found:

- A platypus too flat to read as one. Its trunk is now 0.85 as deep as it is wide.
- A head that drooped when alert. The raise had the wrong sign.
- An incubating platypus curled in the body's plane, as the echidna does: from the side an arch, its eggs in the air under it and its legs gone; from above a straight oval. She now lies on the nest floor curled sideways, a ring round her eggs from above and a low body with the eggs at its foot from the side.
- Legs left in the air midway through a curl. They now fold in first.
- An eye's groove that read as a dark stripe. It is now narrower, and closer to the fur's tone.
- Pale eggs that hardly read on the light theme's ground, in the ring's hollow from above. Each shell is now toned down at its edge, its lit face within: fills, as no part is outlined unless the author asks.

**Left out.** Not drawn:

- the long-beaked echidnas;
- a platypus's cheek pouches, and the horny pads that replace its teeth;
- the young: a puggle in the pouch, or a nursing platypus, which has no teats;
- digging in, the echidna's other defense, and the platypus's burrow.

## 2026-12-17: the flamingo's leg, folded and its bones (#240)

The species fleet left the American flamingo out until Avian grew for it, and Avian grew its waders the same day: the long neck in an S, the bent bill fed upside down, the long legs bending back at the ankle, pink, red wings and black flight feathers (penguins and waders, above). Asked again for the five things a flamingo is, the sheets showed two still missing.

- _The tucked leg folded like a knee._ Resting on one leg, the near leg's foot was drawn to a point ahead of the hips, so the ankle hung forward and down: the bend people mistake for a knee, drawn as a knee. A flamingo stands "on one leg with the other tucked beneath the body" (Wikipedia, "Flamingo"), and the joint folds the one way it can, at the ankle, back.
- _Nothing showed where the knee is._ The flamingo's "middle joint on their legs being their ankle, not their knee" (the same article) was its `ankle`, labeled; the knee it is mistaken for was nowhere, so a lesson could not point at it.

**What grew** (`scene/src/avian.ts`), as data and parameters of every bird:

- _The fold._ A long leg tucked up turns about its knee, which `legsOf` now keeps for every leg: the tibiotarsus swings back and down and the shank forward and up under the belly, each bone keeping its length as it turns. Folded into the feathers, the tucked leg is drawn behind the body. Judged from photographs of resting flamingos, herons and storks (`TUCK`): the shin turned to 128° below +x (52° below level, back), the shank to 34° above level, forward, and the knee drawn up a fifth of the body's half-depth.
- _`bones: true`._ The near leg's bones above what shows, drawn through the feathers as an X-ray shows them: the hip joint, the femur running forward and down to the knee, inside the body, and the tibiotarsus from the knee down to where the leg leaves the feathers. On a long leg the bone runs on, bare, to the ankle, so the knee lies up the shin's own line; on a short leg the ankle is where the leg leaves the feathers, and the bone rises forward from it to the knee. `knee` is an anchor while the bones are drawn. Judged from bird skeletons, as shares of the body's half-depth (`BONES`): the knee 0.62 up from where the leg shows (a short leg's at 20° over the body's axis), the femur 0.5 long, rising back from the knee 55° off the axis. The femur is measured against the body's depth, not its length, so the hip joint stays inside the body: Avian sets a wader's legs where its tilted body is lowest, toward the rear, where the body is thin, and a femur of a flamingo's true share (about a third of the tibiotarsus) would stand out of its back.
- _A part named only while it is drawn._ Avian gains the `absent` hook: without `bones`, `knee` and `femur` are refused with why and how, "a bird's knee and femur are inside its body, under the feathers; the joint that shows partway down the leg, bending back, is its ankle ("ankle" on a long leg): give "bones": true".

The assets list the parts a bird draws at rest, so they do not list the knee; Avian has no `PLAN_SHOWS`, and adding `{ "bones": true }` would rewrite all thirteen birds' assets for a part drawn on request.

**Pink.** The flamingo is drawn in the colors its sources give (#f08a9c, red coverts, black primaries). Its color "comes from carotenoids in their diet", and "they may turn a pale pink if they are not fed carotene" (Wikipedia, "Flamingo"); a lesson fades it by setting `color` and `plumage` from one beat to the next, so nothing grew for it.

**The species.** The American flamingo's spec cites Wikipedia's "Flamingo" besides its own article (the ankle, the stance, the carotenoids, the bill used upside down) and records the check below. Its asset is written again: `b9b29cac2abf0ae1`, following `31689ce9c7f4a398`.

**What changed of what was there.** 560 drawings of Avian, plain and every bird species, facing left, in each mood, in each pose whole, half in and in alert, through a step at four points, in flight at two points of a flap, perched, with wings raised, beak open and neck stretched, drawn by origin/main's scene package (89e50267) and by this branch, digested with `drawingDigest`:

- the twelve resting drawings of the three long-legged birds (the American flamingo, the great blue heron and the white stork; plain, half in, alert, facing left), each on purpose: the tucked leg folds back;
- the American flamingo's box in all its 36 drawings: the box of a grown build is the union of its standing poses, rest among them, and the folded ankle reaches 0.17 further behind (x0 −1.98 to −2.15). The heron's and the stork's boxes hold their fold already.

Every other mark, box, anchor and refusal is the same; no anchor moved. The Callouts corpus's four wader layouts (the flamingo at rest and in flight, the heron and the stork at rest) measure the same, warnings, lengths and crossings; the flamingo's two are drawn a little smaller, by its wider box.

**Looked at.** The flamingo calm, feeding, on one leg, with its bones standing and on one leg, and mid-step facing left, every listed part labeled, in both themes, with the leg and the bones zoomed; the heron and the stork on one leg; a robin, a mallard and a falcon with their bones. The sheets found:

- the folded ankle at first stood out above the back, the shin drawn up by a share of its own length, longer than the body is deep: it is now drawn up by a share of the body's depth;
- the hip joint stood out of the body behind, and then above it, the femur measured against the body's length: it is now measured against its depth;
- the tibiotarsus drawn down to the ankle lay over the bare shin and hid its pink: it now stops where the leg leaves the feathers.

**Left.** A grown bird's box does not hold its flight: the flamingo's spread wings and outstretched neck reach past it either side, as on main, since the box is the union of the poses that stand. Holding flight would move every drawing of the six grown birds; it is left for a change of its own.

## 2026-12-17: the veiled chameleon (#240)

**Why.** The species fleet left the chameleon out until Reptile grew for it (above, "_Chameleon._"): Reptile drew a lizard's sprawl, and a chameleon is what a lesson shows for six things Reptile lacked: the casque, turret eyes that move apart, feet gripping a branch, a tail that coils, the tongue shot out, and its color changing.

**What grew in Reptile.** Each is a prop or a value of one, open to any build; none names a species.

- _A chameleon's head_ (`"head": "chameleon"`): narrow (0.62 of a lizard's width) and deep (1.6), no neck to speak of, no ear opening (refused in words to a label: a chameleon has none), its eyes larger (0.8 of the head's half width).
- _The casque_ (`casque: true`, `proportions.casque`): a blade on the midline, rigid with the skull, sweeping up from over the snout to its peak above the jaw's joint and falling in a hollow curve to the nape, half a head length behind the jaw, its edge lit and a bony ridge up its side from behind the eye. It stands 0.85 head lengths above the skull under it at `proportions.casque` 1. Anchor `casque` at its tip, part `casque`. Refused in words to any other head.
- _Turret eyes._ Each a cone of scaly lid, two rings and a small opening, its iris and pupil in it. `gaze` and `gazeFar` turn the near and far eye forward or back, -90 to 90 degrees, each on its own; `scan` counts looks round, the near eye sweeping forward and back once a count and up and down twice, the far eye the other way, both at rest on whole counts. Refused to any other head.
- _Grasping feet_ (`"feet": "grasping"`): zygodactyl, two bundles a foot, a forefoot's three toes inside and two outside, a hind foot's two inside and three outside, the wider bundle the one with more toes. On a branch each bundle closes round it from its side, 80 degrees from the top; the one on the far side is drawn behind the branch. On the ground they part forward and back.
- _A branch_ (`branch: true`): bark along the feet's line, its top at the ground's height, its radius 0.62 of the trunk's half width; the legs stand under the body, the elbows out and back and the knees out and forward, each foot on the branch's line. A foot is set 0.2 leg lengths ahead or behind its pair, near fore and far hind forward, so from the side the far legs show between the near ones. Its span is the animal's length lying straight, plus a margin, so it never changes as the animal walks or coils. Refused with a crocodilian's gaits.
- _A prehensile tail_ (`prehensile: true`): each tail segment turned down about the body's side axis by coil × 720° × u^2.2 (u from the hips to the tip), so the tail curls back, down, forward and up into a spiral tightening to the tip, each segment keeping its length. `coil` (0 to 1) drives it, and a mood does otherwise: calm 1, alert 0.6, basking 0.5, threatening 1. `coil` is refused without `prehensile`.
- _The tongue shot_ (`shoot` counts shots; `reach`, in snout-vent lengths): out over the first 0.3 of a count with an eased start, held to 0.4, drawn back over the rest, slower than it went; the mouth opens to 0.45 while it flies, and the eyes turn forward together. A shaft and a sticky club, the tongue named only while it is out (the refusal says to count `shoot`). Refused to any other head.
- _Color change_ (`displayColor`, `displayAccent`, `displayBelly`): `display` (or a mood's) mixes the skin, the marks and the belly toward them, so threatening (display 1) shows them whole and alert (0.25) a little. `display` was refused unless a dewlap or frill showed it; display colors now show it too.
- _A deeper, arched trunk_ (`proportions.depth`, default 1; `proportions.arch`, default 0, the back raised over the trunk by that many of its half widths at the middle). A deepened trunk swells out of the head's depth to its own by 0.4 of the way from the shoulders to the hips and draws in to the tail's, so the back is one line from the nape to the tail and leaves the casque standing clear.
- _A chameleon's crest_ (`crest` on its head): 44 cone scales edge to edge from the nape to the middle of the tail, each cone's foot on the back's own line at both corners and its tip square to it. Another head's spines stand as they did.

**The box.** A chameleon's box holds the tail at coil 0, 0.25, 0.5, 0.75 and 1 in every mood the box already took, so it stays put as the tail coils; the casque's peak; the branch whole when there is one; and, whenever `shoot` is not 0, the tongue at its full reach, as Monotreme's holds the echidna's tongue while it feeds. The tail at coil 0.25 to 0.5 hangs below the branch, so a calm chameleon's box has room below it.

**The species.** The veiled chameleon (NCBITaxon:179908), cited to its Animal Diversity Web account, its Wikipedia article, Anderson 2016, Leavey et al. 2025 and Bauerová et al. 2020 (`anderson_2016`, `leavey_2025` and `bauerova_2020`, new in sources.ts), fetched 2026-12-17:

- ADW: males 43 to 61 cm head to tail tip, females 25 to 36; a casque that "grows to two inches in height"; males banded bright gold, green and blue; startled or threatened they "darken in color".
- Wikipedia: a casque in both sexes, "reaching about 5 cm" in the largest adults; zygodactylous feet, the toes in two opposing groups; turret eyes that move independently; a prehensile tail that grips branches; "much darker color when stressed".
- Anderson, C. V. (2016), "Off like a shot: scaling of ballistic tongue projection reveals extremely high performance in small chameleons", _Scientific Reports_ 6:18625: in Table 1, five veiled chameleons of 125 to 140 mm snout to vent projected the tongue 101.0 to 195.8 mm at most. 195.8 on 140 is 1.4 times the snout-vent length, the spec's `reach`. Across chameleons the mean is 1.5 times and the most 2.5, the larger species reaching less in proportion.
- Leavey, A., Gálvez-López, E., Herrel, A. and Porro, L. B. (2025), "3D anatomical atlas of the heads of male and female adult _Chamaeleo calyptratus_", _The Anatomical Record_, doi 10.1002/ar.70077: in Table 2, an adult male's skull (mandible 43.93 mm) stands 1.46 mandible lengths in all, the casque 0.599 of that, and its orbit is 0.315 across; a female's (33.77 mm) 1.128 and 0.484. Its text leaves the landmarks to its supplement, not read here; on its Figure 1, 1.46 mandible lengths is the span from the mandible's lower edge to the casque's tip, and the tip stands over the jaw's joint.
- Bauerová, A., Kratochvíl, L. and Kubička, L. (2020), _Scientific Reports_ 10:2673: "head-casque height" is "measured from the lowest part of the mandibula to the top of the casque", head length from the snout's tip to the mandibular joint. It prints no heights.

_The casque's height_ is its own, from the top of the skull under it, not from the mouth. A male's is 0.599 × 1.46 = 0.87 mandible lengths, 38 mm on that skull, and the rest of the head under it 0.59. ADW's and Wikipedia's 5 cm, whose landmarks neither gives, agrees with that measure: 0.87 of a mandible of 57 mm, on a male of about 26 cm snout to vent (61 cm in all, the tail about as long), whose head here is 0.24 of that.

| an adult male, in head lengths (snout to jaw joint) | Leavey et al. | drawn |
| --------------------------------------------------- | ------------- | ----- |
| jaw's lower edge to the casque's tip                | 1.46          | 1.47  |
| the casque's own height                             | 0.87          | 0.85  |
| eye to the casque's tip                             | about 1.03    | 0.97  |
| eye to the jaw's lower edge                         | about 0.43    | 0.50  |

The atlas does not give the eye's height: its two rows take the orbit's top as level with the casque's foot. The side view looks down 26 degrees, so on the page every height is 0.90 of these. The tip stands 0.13 above the top of the back, on a length of 4.

_Judged, and said so here._

- Green, #5e9a3c, with six gold bands, #d8b83a, a pale green belly, a gold iris; displaying, blackish green, #24361f, its bands kept bright. Neither source gives a color by value; these are judged against the photographs the articles show, a male's.
- The proportions: girth 0.8, depth 2.7, arch 0.55, head 1.4, legs 1.7, tail 0.9 (the tail about as long as the body), a low crest (0.45) for the cone scales along the back.
- A male only: no female's paler mottling, no tarsal spur. A female's casque, by the same table, is 0.62 of a male's (`proportions.casque`).

**What read wrong, and the fix.** Drawn through the component with resvg in dark and light, with Callouts on the parts, and looked at.

- _The feet went through the branch._ The bundles closed 120 degrees round it, and from the side the near one ran to its underside. They close 80 now and read as a grip on its face.
- _The casque was a fin set on the head._ It started behind the eye and was toned darker than the head. It starts over the snout, in the head's own skin, its ridge lit, and reads as the head rising into a helmet.
- _The coil reached past the hind legs and hid them._ It is tighter now (720 degrees, power 2.2).
- _The tongue's club was a speck._ It is 0.4 of the head's half depth.
- _An ear on a chameleon._ It has none.

Sheets: on a branch, labeled; threatening, darker; walking on the ground; the tongue at full reach; from above, each eye turned its own way; facing left, walking, half coiled; zoomed views of the head, the gripping feet and the eyes scanning from above.

**Search.** "chameleon", "veiled chameleon", "Yemen chameleon" and "Chamaeleo calyptratus" find it, and "lizards" and "reptile" now count it. NCBI names the chameleons only as a family (Chamaeleonidae), so taxa.ts gives them the plain "chameleons" (scripts/taxa.ts's PLAIN). taxa.ts is regenerated by its generator: 164 taxa.

**What changed of what was there.** Nothing drawn. Every Reptile drawing on main, 186 compared (each species and the plain build, at rest, facing left, from above, in each mood from the side and above, at four strides from the side and above, flicking, in each gait, displaying, gaping, raised, and each close-up), draws the same marks, box and anchors, digested with `drawingDigest` by main's scene package at 815ae204 and by this branch. Six refusals read differently: `display` on a build with no dewlap or frill (the plain build, the alligator, Komodo dragon, Nile and saltwater crocodiles and tokay gecko) now names the display colors as a third way to show it. No asset but the new one is written again.

The callouts corpus gains the chameleon's two layouts, rest and threatening, every listed part labeled; the others are untouched, as no other asset or drawing changed. Each has four warnings, all Callouts' layout, not the drawing's: the "nostrils" label's text set over the tiny nostril; the leaders of "eye" and "head" crossing the casque's front edge on their way out, as the casque rises over both; and the far hind leg's leader running across the tail, which Callouts reports, offering numbered labels (the leader-end work of #242). No leader counts as crossing a body; they run 8.9 and 9.6 in all. Under a casque the `head` anchor is on the face before the eye: the top of the head, where the others' is, is the casque's foot, and a "head" label there named the casque.

The guide's figures/animals page stands at 24,994 characters of its 25,000 after the chameleon's lines in Reptile's description and the guide: the next growth there will have to cut.

**Left out.**

- A female's colors and a gravid female's spots; the young.
- The crest of cones under the chin and the lobes of skin at the casque's foot.
- The tongue's accelerator muscle and its sheath inside, and prey caught on it.
- Climbing up or down a branch, or a branch at a slope: the branch is level.
- Darkening in patches or in bands a lesson might want, rather than the whole skin.

## 2026-12-17: hoofed and heavy mammals, the ostrich, and Pinniped (encyclopedia)

**Why.** Ten plain gaps in the animals. Six are Quadruped's (the pig, the sheep, the goat, the dromedary, the common hippopotamus and the white rhinoceros), one is Avian's (the common ostrich), and three had no plan (the harbor seal, the California sea lion and the walrus). Where a plan couldn't draw one honestly, it grew a feature, named for what it is and open to any build.

### Quadruped: a modeled body

**The decision.** The plain Quadruped draws a trunk, a neck and a head as separate shapes on legs of one width. That suits a dog or a horse in a cartoon's shorthand, and reads wrong on an animal known by its bulk: a hippopotamus came out as a dog with a big head. `modeled: true` draws the trunk and neck as one smooth outline, the legs tapering from shoulder and haunch to the foot, and a long head whose jaw opens (`quadruped-modeled.ts`). The skeleton, poses, moods and gaits are the plain one's. A choice only the modeled body can draw is refused in words without it, and the plain body draws as it did.

- _The outline_: proportions `withers`, `croup`, `sway`, `belly`, `arch` (the neck's bow), `rise` and `tilt` (the neck's and the face's degrees), `profile` (the nose line, dished below 0) and `taper`.
- _How a muzzle ends_ (`muzzleEnd`): soft, disc (a pig's), square (a grazer's lip), split (a camel's), or broad (swollen, the eyes set high). `mouth` opens the jaw to `gape` degrees, over the tongue and the jaw's own tusks.
- _Feet_: `cloven` (two hooves, dewclaws behind), `pads` (two toes on a soft sole) and `toes`, counted by `toes`.
- _Horns_: `spiral` (back from the crown, down and round beside the cheek), `scimitar` (up and swept back), `nasal` and `nasals` (one or two on the nose). These also go on a plain round head.
- _Coat and skin_: `fleece`, a color of wool over the trunk; `faceColor`; `beard`; `folds`; `lashes`; a `throat` mane; a `dorsal` stripe; `iris`, and a `bar` pupil. `humps` is 1 or 2.
- _Tails_: `curl` and `flag` (short, held up).
- _Gaits_ (`gait`): walk, as before; trot, the legs across from each other together; pace, a side's two together. A camel paces, and a hippopotamus trots at every speed (Hutchinson and Pringle 2024).
- _Pose_ `graze` brings the mouth to the ground. A build on pads sits as it lies, on its folded legs.

| Species | Shoulder to nose-to-rump length, drawn | From the sources |
| --- | --- | --- |
| Pig | 0.51 | no height read for a domestic pig; judged |
| Sheep | 0.63 | 0.54 to 0.71 (65 to 127 cm, 120 to 180 cm, ADW) |
| Goat | 0.61 | 0.50 to 0.74 (a billy's 85 cm, 115 to 170 cm) |
| Dromedary | 0.58 | no body length read; judged |
| Hippopotamus | 0.47 | 0.33 at its longest (165 cm, 505 cm, ADW) |
| White rhinoceros | 0.49 | 0.43 to 0.50 (170 to 186 cm, 3.7 to 4 m, Wikipedia) |

The hippopotamus is drawn more compact than the longest on record. Its gape is 105 degrees: Wikipedia gives 100 to 110, and ADW gives 150.

### Avian: legs that run

An ostrich is a bird on this plan's skeleton, so Avian grew. `"legs": "running"` are long, with a bare `thigh` of its own color, and never fly, swim or perch (refused in words). `"feet": "twotoed"` has the larger inner toe's nail like a hoof. `"tail": "plumes"`, `loose` feathers with a soft edge, and `lashes` finish it. Pose `run` lifts both feet off the ground between steps, as the ostrich does at its faster speeds (Rubenson et al. 2004), the wings held out. Pose `lie` folds the legs and lays the neck along the ground (ADW).

### Pinniped: a plan of its own

**The decision.** Seals, sea lions and walruses share one body: a spindle whose four limbs are flippers. Two plans came near, and neither fits.

- Quadruped stands an animal on legs with feet, each a bone chain reaching the ground. A seal bears its weight on its belly, and a sea lion on the blades of its flippers.
- Cetacean has no hind limbs, and beats its flukes up and down. A pinniped keeps its hind limbs, and sweeps them side to side or not at all.

They are one plan and not two, because what tells them apart is two choices on the same body. `hind` is `trailing` (a true seal's, which never turn under it) or `turned` (a sea lion's and a walrus's). `stroke` is `hind` or `fore`. A walrus needs both choices kept apart: it walks as a sea lion does and swims more as a seal does (Wikipedia).

- _On land_, `stride` counts. Trailing, the back arches in a wave from the hips to the chest, the foreflippers planted as the chest lifts over them and the hips staying down (Garrett and Fish 2015). Turned, it walks on all four.
- _In the water_, `swim` counts strokes: the hips and hind flippers sweeping side to side, seen from above, or the foreflippers beating, then held to the sides through the glide.
- _Parts_: `ears` (small outer ones; without them, an opening), `tusks`, `whiskers` few or a mat, `crest`, `claws`, `folds`, `spots`.
- _Poses and moods_: haul, lie and swim; calm, alert, calling and resting.

Every count comes back exactly to rest at a whole number, tested for both strides and both strokes.

### The species and their sources

All fetched 2026-12-17 and cited in each spec: the Animal Diversity Web and Wikipedia accounts, with ADW's family accounts for the true seals' claws (Phocidae) and for the walrus's wrinkled skin and moustache (Odobenidae). `garrett_2015`, `rubenson_2004` and `hutchinson_2024` are new in sources.ts. The sheep is a Scottish Blackface ram, the goat a Chamois Colored billy, the pig a Large White, and the ostrich and sea lion are males.

Colors are judged from the sources' words, which give none by value.

**What read wrong, and the fix.** Drawn in dark and light, plain and labeled, in every pose and mood, through a stride, at story size and beside relatives.

- _The goat's horns stood straight up_, an antelope's. They sweep back over the neck now.
- _The rhinoceros's lip touched the ground as it stood._ It holds its head lower than its back and clear of the ground, and only `graze` brings it down.
- _The seal's neck was pinched_ and its back humped behind it: one smooth table of girths now runs from tail to skull.
- _The far flippers were hidden_ behind the near ones. They are set a little forward.
- _The foreflipper swung up over the back_ as it stroked, and from above the two were not alike.
- _The seal's head sank into the ground as it lay._
- _The ostrich's toe dug 0.17 below the ground_ as it left it. The foot rolls up onto its toes.
- _The camel's tail tuft sank as it lay_, and the sheep's tail label pointed at empty space beside its wool.

**Labels.** The callouts corpus gains these ten in two layouts each, every listed part labeled. Nine of the twenty layouts have no warning, and the rest have 19. Eighteen are a leader that crosses another part on its way out: round a ram's horn to the head, ear and neck inside it (six of them), across a seal's spots to its foreflipper, over a hippopotamus's brow to its eye, past a rhinoceros's front horn to its muzzle. The other is two leaders crossing under a walrus's chin.

**Search.** Each is found by its plain names ("hog", "swine", "ram", "ewe", "camel", "hippo", "rhino", "seal", "harbour seal", "sea lion") and its scientific one, and the groups by theirs ("pigs", "goats", "ostriches", "pinnipeds", "walruses"). taxa.ts names six more groups plainly, 175 taxa. Where a plural also starts another animal's name, the right one comes first: "camels" over the ostrich's _camelus_, "hippos" over the seahorse's _Hippocampus_, "rhinos" over a sea lemon's rhinophores. "bears" found the goat after the polar bear, for its beard, until a plural met only its own word (the next entry).

**What changed of what was there.** Nothing drawn. 1,917 drawings and refusals (every species on main in its plan's moods, poses, views and strides, Quadruped builds no species has, and every component bare) give the same `drawingDigest` at 1f092a81 and here; 286 of them are refusals, alike in both.

Running `scripts/species.ts` also rewrites twelve species assets no one here touched (breadcrumb_sponge, common_brittle_star, common_duckweed, common_sunflower, dog_rose, english_oak, garden_pea, garden_tulip, highbush_blueberry, purple_sea_urchin, scots_pine, venus_flytrap). They differed from their specs on main already; the next entry says why, and brings them together.

**Guides.** Two new pages, figures/hoofed and figures/pinnipeds. The manual did not change.

**Left out.**

- Females, young and other breeds: a polled sheep, a nanny goat, a sow with piglets, a female sea lion without a crest, a gray-brown hen ostrich.
- A Bactrian camel and a black rhinoceros, though `humps: 2` and a soft muzzle on `nasals` come near them.
- A hippopotamus swimming or walking on a riverbed; a pig wallowing.
- A source for the pig's curled tail: none read says it, and it is drawn because a pig is known by it.
- A true seal resting upright in the water, and porpoising.
- The horse, the cow and the elephant kept the plain body beside the modeled ones, until the next entry.

## 2026-12-17: the older animals raised, and the waders' necks (encyclopedia)

**Why.** Beside the ten mammals and birds of the last entry, the older animals showed faults. The flamingo's, heron's and stork's necks ended in the air above the body. The sixteen older quadrupeds were the plain body: torn spikes at the throat of the horse, cow and elephant, a gap under the horse's crest, feet sinking below the hooves, and heads like balls on blocks.

### Avian: a long neck's root

The neck started at 0.78 of the body's half depth, which on a deep, tilted body lies outside its outline, and it was drawn over the body, so its open end showed. It now starts inside the breast, no wider there than the body has room for, and is drawn before the body, whose feathers cover its root, as the ostrich's already were. A test holds the root of every long-necked species inside the body's outline through each pose and mood.

### Quadruped: sixteen species on the modeled body

The horse, cow, dog, cat, lion, African bush elephant, giraffe, plains zebra, tiger, cheetah, gray wolf, red fox, polar bear, rabbit, brown rat and house mouse are now modeled builds, each a new version of its asset. The modeled body grew what they need, each named for the feature and open to any build:

- _A pad muzzle_ (`muzzleEnd: "pad"`): a nose pad of `noseColor`, whiskers in rows, and `teeth` in the open mouth: a hunter's `canines`, or a gnawer's `incisors`. Rodents have no canines (Wikipedia, "Rodent"), and rodents and lagomorphs both have a gap behind the incisors ("Lagomorpha"). `pupil` takes `slit`.
- _Markings that follow the body_ (`quadruped-coat.ts`): stripes and bands bend with the ribs, fan over the haunch and ring the legs, spots lie across the trunk and its muscles together, and a giraffe's patches keep one width of gap.
- _Manes_: a crest of locks lying on the neck with a forelock, an upright mane banded as the neck is, and a ruff of locks all round the head and down the chest.
- _Trunk, tusks beside it, and fan or long ears_; horns short, curved and ossicones; a cheetah's tears.
- _Short legs_: the modeled body stands low on folded hind legs, sits up on its haunches and holds its forepaws, its far legs one part, `legsFar`.
- _Tails_: `carriage` holds a tail up by degrees, as a dog carries its own. Every tail grows from inside the rump, however steeply the trunk is held.
- _Poses_: on hooves and heavy feet `sit` is lying on folded legs, as a hoofed animal rests; on paws `lie` and `bow` stretch the forelegs ahead.

A modeled head is still never `pointed`, and says so.

**Drawn against the sources.** Height is the back's above the ground; length is nose to rump; both are measured on the drawing at rest. The measurements are from each species' Wikipedia page, read 2026-12-17, with the horse's length, the lion's height and the giraffe's from the sources its spec already cites.

| Species | Length to height, drawn | From the sources |
| --- | --- | --- |
| Cat | 1.95 | 1.8 to 2.0 (46 cm, 23 to 25 cm) |
| Lion | 1.67 | 1.5 to 1.7 for a male (184 to 208 cm, and an average height of 1.2 m, which the source does not say is the shoulder's) |
| Cheetah | 1.47 | about 1.6 (1.1 to 1.5 m, 67 to 94 cm) |
| Tiger | 1.82 | 1.3 to 3.5 (1.4 to 2.8 m, 0.8 to 1.1 m) |
| Horse | 1.54 | 1.3 to 2.0 (220 to 280 cm, 142 to 163 cm) |
| Polar bear | 1.68 | 1.3 to 1.9 for a male (200 to 250 cm, 130 to 160 cm) |
| Red fox | 2.08, and 1.80 since the next entry | 0.9 to 2.6 (45 to 90 cm, 35 to 50 cm) |
| Giraffe, its top to its shoulder | 1.59 | 1.7 (5.7 m, 3.3 m) |

Every figure in the right column was read again in its page's own words, not a summary of it, on 2026-12-17. The ratios are worked from them, and which end of a range an animal is drawn at is judged.

**What read wrong, and the fix.**

- _Stripes slid off the body as bars._ They are drawn along the trunk's own ribs and clipped to one outline of trunk and muscles.
- _The hippopotamus's toenails ran up its foreleg_ in `lie` and `bow`: nails were placed along a foot that had folded under. A folded foot shows its sole.
- _A sheep sat like a dog._ It lies now, on folded legs.
- _The tail came off the rump in `sit`_: its root was turned about the hip while the trunk was not.
- _The sitting fox's brush sank 0.07 below the ground_: a bush is laid by its own width now.
- _The mouse and the rat showed canine teeth_, which rodents do not have, and the rabbit did too. They show incisors.

**Old versions hold.** Each replaced version is kept in `rigs/kept/<name>/<version>.json`, its plain build drawn by the plain body. 681 drawings (Quadruped's 22 species as main had them and 20 builds by hand, in 16 looks each, and the three retired names in three moods) were drawn by main's code and by this, their shapes, anchors and bounds compared to a millionth: every plain one is the same, and the only modeled ones that differ are the `sit` of the hoofed and heavy and the `bow` of the hippopotamus and rhinoceros, both meant. Tests hold that each kept version draws, that it still has every part it listed, that the version after it has them too, and that a story that pinned the old dog, mouse or rat draws what the retired Dog and Rodent do.

**The plain body stays, and is no longer what is taught.** Every species is modeled, so the plain body now draws only the versions stories pinned, the retired names, and a Quadruped composed by hand without `modeled`. By hand it is the worse animal: the same torn throat and gapped crest. But a component's default has no version here. Assets are pinned by a beat, a session's own components are versioned, and the standard library's defaults are neither, so making `modeled` the default would redraw committed stories that never said. The default therefore stays, and what a new story is given changed: the guide's examples and Quadruped's own description give `"modeled": true`, and say what it is for. One plain use is kept in the guide, the small prey a bird swallows, whose pointed wedge slides down the gullet better than a modeled body does. Changing the default honestly needs a mark of the library's era on each beat, in the session's format, and is a change of its own.

### Specs and assets agree

The twelve assets `scripts/species.ts` rewrote had not drifted by hand. An asset's list of parts is made from what its plan draws, and their plans had since learned parts that were never written into the species already there. They are written again, each following the version it replaces, and the replaced one is kept. The script now keeps what it replaces by itself, reading the version on the main branch. A test makes every species from its spec and compares it with its asset to the byte.

### Search: a plural meets its own word

A query word was cut to its singular and then matched as the start of a word, so "bears" met "beard". A word still being typed may be the start of another; a plural is finished, and now meets only its own word. "bear" still finds both.

**Left out.**

- A walking lion's shoulder blades. Gallops and hops came in the next entry.
- Other breeds and sexes: a lioness, a polled cow, a dog that is not this tan one with hanging ears.
- A peer of the plain body's `boxy` and `hock` is not needed: the modeled trunk and hind leg have their shapes already, and leave those two without effect.

## 2026-12-17: gaits that leave the ground, and labels that are true (encyclopedia)

**Why.** `run` was a long trot for every animal: no horse gathered its legs in the air, no cheetah bent its back, and a rabbit walked. Labels also missed. "Far legs" ended on a mouse's near haunch, and an elephant's neck and foreleg were pointed at through the ear that covers them.

### Five fast gaits

`quadruped-gaits.ts` holds them, each open to any modeled build: when each foot comes down and for how long, and how the body heaves, pitches, bends and stretches over the feet. `gait` takes one to leap out of any pose and back, a count at a time. `runs` names the one that pose `run` holds and strides in, while standing the animal still walks. `flex`, a proportion, is how far the back bends. A plain build refuses all three in words.

| Gait | Feet in order, as each comes down in a stride | Down for | Flights | Who runs in it |
| --- | --- | --- | --- | --- |
| `gallop` | near hind 0, far hind 0.13, near fore 0.34, far fore 0.50 | 0.29 | one, gathered | horse, zebra, polar bear |
| `rotary` | near fore 0, far fore 0.135, far hind 0.50, near hind 0.63 | 0.19 to 0.22 | two, gathered and stretched | cheetah, cat, lion, tiger, dog, wolf, fox, giraffe |
| `bound` | both hind 0, both fore 0.66 | 0.34 | one, stretched | house mouse |
| `hop` | near fore 0, far fore 0.09, both hind 0.48 | 0.20 fore, 0.27 hind | two, gathered and stretched | rabbit |
| `singlefoot` | near hind 0, near fore 0.25, far hind 0.50, far fore 0.75 | 0.52 fore, 0.44 hind | none | African bush elephant |

**Measured, and by whom.**

- _Rotary._ The times of all four feet are those measured of cheetahs galloping straight: the fore feet down 18.8 and 20.2% of the stride and the hind 22.2 and 21.0%, the second fore foot 13.3% after the first and the second hind foot 12.8% after the first (Ichikawa and others 2018). Greyhounds are within 2% of each. The two flights are there and in Bertram and Gutmann 2009.
- _The cheetah's back._ Its bend ranges over 0.47 ± 0.029 radians in a stride (Kamimura and others 2022), arched in the gathered flight and hollowed in the stretched one. Drawn, with `flex` 1.3, it ranges over 0.47.
- _Gallop._ The order of the feet and the one gathered flight are Bertram and Gutmann's, and the 29% of a stride a foot is down is the mean of every transverse galloper Biancardi and Minetti 2012 studied.
- _Who gallops which way_ is Biancardi and Minetti's: cats and the giraffe rotary; horses, zebras and the polar bear transverse; the dog, wolf and fox transverse when slow and rotary at speed, which is what a run draws.
- _Bound._ Both feet of a pair together, down 34% of the stride, with one flight after the hind feet push off (Bellardita and Kiehn 2015). They put a fore foot 0.57 ± 0.1 of a stride after the hind foot of its side. Drawn it is 0.66, the far end of that, which leaves the one flight and no second.
- _Hop._ The half bound's order, the hind feet landing nearly together under an arched back, is Bertram and Gutmann's.
- _Singlefoot._ An elephant keeps one order of feet at every speed and nears an even quarter of a stride between them; its forefeet stay down longer than its hind, and its whole body is never in the air (Hutchinson and others 2006). It keeps at least one foot down at every speed (Ren and Hutchinson 2007).

**Judged by looking,** no source read giving them: when the horse's feet fall between the first and the last; every time in the hop; how long the elephant's feet are down, beyond the fore being the longer; how high a foot swings; how far a stride carries the body; how the body heaves, pitches and stretches; and `flex` for every animal but the cheetah.

A test draws a stride in 48 steps and counts: each foot is down in its turn and for its time, no part sinks under the ground, the flights are as many as the table says, and an elephant always has a foot on the ground. Another draws whole counts of each gait, standing, sitting and running, and finds them the same to the digit as none.

A run draws in place, as a walk does, so a story moves the node: two to three times the height of the legs a stride.

**What read wrong, and the fix.**

- _A long hind foot dug into the ground_ as its heel rose: it rolls off its toes now, turned no farther than its height leaves room for. The polar bear's and the elephant's ankles sank the same way, and are held as high as they stand.
- _The rabbit's and the mouse's knees went through the ground_, their legs being folded at rest. In the air the legs of a low body unfold.
- _The far hind foot swung as high as the fore_ and ran into the near one. A hind foot skims.
- _The dog galloped with its tail upright._ Every carried tail now streams level.
- _The giraffe's tail left its rump_ as the trunk stretched and thinned. Its root moves in with it.

### A label is true

An anchor is where a label ends, so a name whose shape is covered is given an anchor where it shows: `legsFar` on the far forefoot, the skin folds on the fold, and the neck of a fan-eared build on the throat below the ear. A foreleg ends on the foot.

A part kept only so that older stories' names resolve stays in the asset, marked `"offered": false`, and search and the lists of parts pass over it, so labeling every part does not name one thing twice. `legsFar` is not offered beside the far foreleg and far hind leg that replaced it, nor a neck under a fan ear, nor the finger bones `hand_muscles`' frame cuts to slivers. Both still draw, resolve and point at what they name. The index keeps the unoffered keys beside the offered ones (`kept`), so publishing still refuses a version that drops one, and the test of kept versions holds every new version to all the keys of the one before.

### Smaller

- A giraffe splays its forelegs to graze, one forward and one back, which lowers its shoulders (`forelegs: "splayed"`), and a hippopotamus bows with its forefeet laid out before it (`"ahead"`), where its chest hid them.
- The zebra's tail tuft is a lighter charcoal, which reads on the dark background.
- The red fox stands taller on a shorter back, 1.80 long to high, near the middle of its recorded 0.9 to 2.6.

**What changed of what was there.** 720 drawings (Quadruped's 22 species and 16 kept versions as they were, and seven builds by hand, in 16 looks each) were drawn by the code before and by this: every shape, bound and message is the same to a millionth. Only anchors differ, the three above.

**Left out.**

- Cow, sheep, goat, pig, rhinoceros, hippopotamus, camel and rat run as they did, in a long trot or a pace: the studies read do not say how each gallops. Any of them takes `runs`.
- Changing from a trot to a gallop, or from one lead to the other, and the slower transverse gallop of the dog, wolf and fox.
- The older `walk` brings the feet down near hind, far fore, far hind, near fore, where an elephant, at least, walks near hind, near fore, far hind, far fore (Hutchinson and others 2006). Putting it right would redraw stories that have a walk in them. Done since, as a walk each species names: "A true walk", below.

## 2026-12-18: measured by what people ask, and a true walk (#240)

### Measured by what people ask

**Why.** The species were chosen family by family. `core/test/species-questions.ts` measures them the other way, as the anatomy's questions do: 766 things a child (255), a school student (303), a biology student (152), a farmer (35) and a pet or plant owner (21) ask to see, in their own words, over every group of animals, the plants, the fungi, the microbes, the viruses, a cell's membrane, genes, how DNA is packed, a cell in salt water and in fresh, the body's defenses and the extinct. Each has the species that would answer it, or the kind, and the parts and the motions the explanation must point at. `core/test/species-coverage.ts` asks the library each one, as `scene_library` would, and reads the answer; `node packages/core/test/species-coverage.ts --all` prints every one.

| what the library answers | before | after |
| --- | ---: | ---: |
| found first, with every part and motion | 106 | 692 |
| found, but not first | 31 | 38 |
| drawn, but not found | 23 | 16 |
| drawn, but without a part or a motion asked of it | 67 | 15 |
| not drawn | 539 | 5 |

Both columns ask the same questions: the catalog before this is asked the list as it stands now, in which a few species and parts have the names they were given. For each subject drawn since, a few questions were added before it was drawn, but for two of Euglena's; its section below says how many. One of those found first came first later the same day, by a change to the search for the body's figures (notebooks/anatomy.md): "how a seahorse dad has babies", when the placenta's face "on the baby's side" stopped counting as a baby. Two more came by the rules the fungi asked for ("A root is no tree", below), and one by what "eat" asks for ("How a thing eats").

**How far to trust the 692.** The search was tuned on most of these questions and the drawings chosen from them, so they flatter it. 141 of them were first held out and not worked on. They were read ten times, once or twice for each subject drawn, and each reading said less: an answer looked at often enough is worked on in the end. 95 of the first 137 were found first at the tenth reading, 69%. They are with the open ones now, and their misses may be worked on like any others.

**The blind set.** In their place are 60 in a file of their own, `core/test/species-held-out.ts`, as the anatomy has: five for each of twelve groups, by a writer who saw the assets' names, their part keys and the props that move them, and neither the open questions nor what the search answers. Six ask for something not drawn, and four for a part not drawn, on purpose. Only the counts are read, and whoever draws or tunes doesn't open the file.

| what the library answers | before | after, at the fifteenth reading |
| --- | ---: | ---: |
| found first, with every part and motion | 13 | 33 |
| found, but not first | 6 | 8 |
| drawn, but not found | 3 | 6 |
| drawn, but without a part or a motion asked of it | 10 | 7 |
| not drawn | 28 | 6 |

That is 58% found first, against 90% of the open ones: a new question is answered a little more than half the time, as the anatomy's blind set says of the body (52%).

Two things it can't claim. It was written when the five fish were drawn, though before they were measured with it or the search was run on it, and it doesn't say which of its questions are about them. And its writer had read the words each motion is searched by, so some of its verbs may be theirs.

**Search.** Most of what was drawn and not found was said in words no entry held.

- _Where it lives and how it feeds._ "What eats what in a pond" names no species. `scene/scripts/ways.ts` reads the keywords of each species' account in the Animal Diversity Web, its habitats, its food and how it behaves, and writes the plain words people ask by into `src/ways.ts`: 179 species, 51 words. As with the kinds of an animal (`taxa.ts`), they go in when the index is built and are never in the asset. The table is in the local index's key, whose format goes to 8.
- _What a question says of any animal_ ("live", "eat", "difference between", "life cycle", "food chain") no longer counts as a word to find. ("How … eat" asks for the feeding motion: "How a thing eats", below.) "Fly" after a plural, a "to" or a "can" is what a thing does, not the insect.
- _An animal named is what is asked about._ "Why flamingos stand on one leg" was answered with the human leg. A species its question names, by its name or its kind, now counts for as much as a figure most of whose drawing is the part asked for. By that, one of the anatomy's questions moved up as well (101 found, from 100).
- Plurals: geese, mice, lice, leaves, wolves, hooves.

### A true walk

The old `walk` put the feet down near hind, far fore, far hind, near fore, stepping on diagonals. A walking mammal puts down a hind foot, then the fore of the same side, then the other side's two. `walks` gives a build that order with two measures: `lag`, the share of a stride by which a forefoot lands after the hind foot of its side, and `down`, the share each foot stays on the ground. It is a property of the build, as `runs` is, so a species takes it in a new version, and no older version or build by hand is redrawn. The smaller the lag, the nearer the walk is to a pace.

| Walks as | lag | down | From |
| --- | ---: | ---: | --- |
| dog | 0.16 | 0.58 | measured: lag, Bishop and others 2008; down, Catavitello and others 2015 |
| gray wolf, red fox | 0.16 | 0.58 | judged, after the dog |
| cat | 0.25 | 0.65 | measured: Bishop and others 2008 |
| lion, tiger, cheetah, leopard, jaguar, Smilodon | 0.25 | 0.65 | judged, after the cat |
| horse | 0.25 | 0.62 | measured: Robilliard and others 2007 |
| plains zebra, donkey | 0.25 | 0.62 | judged, after the horse |
| cow | 0.26 | 0.66 | measured: Tijssen and others 2021 |
| sheep, goat, pig | 0.26 | 0.66 | judged, after the cow |
| giraffe | 0.14 | 0.70 | measured: Basu and others 2019 |
| African bush elephant, woolly mammoth | 0.19 | 0.70 | measured of the elephant, Hutchinson and others 2006; the mammoth inferred from it |
| house mouse | 0.25 | 0.70 | measured: Bellardita and Kiehn 2015, the order and the time down |
| brown rat, the other small rodents, striped skunk | 0.25 | 0.70 | judged, after the mouse |
| dromedary | 0.10 | 0.65 | judged. Dagg, who filmed camels, says only that their walk is more like a pace than other mammals' is |
| white rhinoceros, polar bear, and the bears after it | 0.25 | 0.65 | judged: no source read gives them |

The hippopotamus trots and the rabbit hops, as before. How high a foot swings, the ground it covers, and how the shoulders, hips and head ride over the feet are judged by looking.

- _Pose `walk`_ holds mid-stride, and each whole count there is the same to the digit as none.
- _Standing,_ `stride` eases out of the stance into the walk over its first quarter. The whole counts from one on are the same as each other, but not the same as standing: a walk never has all four feet down and square, and to end each count square would slide the feet that are on the ground. No stride is at rest.

A test draws each walk in 40 steps and counts: each foot comes down within 0.07 of a stride of its time and stays for its share to within 0.12 (a drawn foot rolls onto and off its toes), at least two feet are always down, and none sinks under the ground.

### What grew

**Motions and looks**, each named for what it is, and open to any build that has what it needs:

- Insect: `stage`, egg to adult, for a build whose `young` are given (monarch, ladybird, fruit fly, house fly, honey bee). A caterpillar, a crawler, a maggot and a grub; a chrysalis, a pupa and a puparium. `bandRings` bands only some rings, and `tip` colors the end of the abdomen. An abdomen can be `plump`, short and deep behind as deep a thorax, and a `pile` grows over the thorax or the whole body (below).
- Avian: `stage`, egg, hatching, chick and adult, for a build whose `young` are given (chicken, mallard), the chick with its egg tooth. `fan` opens a tail in a wheel (turkey, peafowl), and `peck` strikes with the beak. Beaks that are conical or pouched, a knob, wattles without a comb, bars on the wing, a patch at the shoulder, and colors of the nape and the vent.
- Anuran: `shoot`, the tongue out to a fly and back.
- Serpent: `swallow`, prey taken in head first and carried down as a bulge; `glands`, the venom glands and their ducts.
- Arachnid: `web` and `spin`, the orb web spun in its order, frame, radii, spiral, with the spider waiting at the hub.
- Cetacean: `call`, `prey` and `melon`, a toothed whale's clicks out through the fat of its forehead and the echo back to its jaw. The bat and the whale share one way of drawing sound (`echo.ts`).
- Quadruped: `howl`; `cheeks`, pouches that fill; teeth that are `sabers`; rosettes, with a dot in them or without; no tail; an eye patch, a band over the shoulders, ears and legs of their own color; a shaggy flank; tusks that curl; a tail in a `plume`; a larger `haunch`; an `underside` that tapers; and pose `upright`, on paws: sat up on its haunches, its back upright and its forepaws together at its mouth, what it eats placed on its anchor `held`.

**Species**, 26, all on forms already here: donkey, leopard, jaguar, brown bear, giant panda, guinea pig, golden hamster, eastern gray squirrel, striped skunk; scarlet macaw, American crow, rock pigeon, mute swan, toco toucan, great spotted woodpecker, wild turkey, American white pelican, medium ground finch, Indian peafowl; buff-tailed bumblebee, common wasp; giant squid; and four that are extinct, the woolly mammoth, Smilodon, the dodo and megalodon. An extinct one says in its cites what is known, and from what, and what is inferred. NCBI Taxonomy has no megalodon, so it is filed under its order, Lamniformes, and says so. The new mammals walk and run as the nearest relative here does, which is judged.

A perching bird's closed wing was one color with its long feathers hidden in it; the robin, the bald eagle, the mallard and the peregrine have their primaries in their own color, so the part can be pointed at. The mallard's feet were drawn unwebbed, and are webbed.

**What read wrong, and the fix.**

- _The web's spiral ran past its frame_ where the frame's sides cut in. It stops at them.
- _A leopard's rosettes clumped,_ leaving bare patches. They lie in offset rows.
- _The bumblebee was a stout honey bee,_ then a long bald one with a few bristles, its tail end flat and its collar two patches behind the head. A bumblebee is short, round and furry all over. A pile is drawn as bands of hair, each running across the body from one side's outline to the other, fraying both that outline and the band behind it, so a collar wraps the thorax and the bands run into the edge of the body. It follows the body's curl and is the same from above, and any insect can have it: the honey bee takes one on its thorax. One over the whole body hides spots, a stripe or elytra, and is refused with them.
- _The squirrel read as a rat with a brush._ Its tail is a plume, as long as the body and as wide: up from the rump, forward along the back and curled away at the end, with a fringe of long pale hairs; it leans with the back as the animal sits, and streams behind a run. The body is shorter, the haunch larger, the forelegs shorter than the hind, the muzzle shorter.
- _A pale belly was a slab with square ends_ hung between the legs, plainest on the leopard, the jaguar and the squirrel. It was an ellipse as deep at the legs as in the middle, and it was the same fault on every modeled species that has one, 18 of them. Tapered, it follows the belly's own line, deepest under the middle and narrowing to nothing as it goes in behind the legs. All 18 take it, in new versions where they were here before.
- _The crow's and the ground finch's eyes had a wide pale ring,_ which a dark head gives a bead of an eye so that it shows. Both have dark brown eyes, and are given them.
- _The mammoth's trunk was labeled at its tip,_ behind the tusks. A trunk has an anchor of its own, partway down, on the elephant too.
- _A rising tail lay along the ground when its animal sat._ A tail was kept off the ground by laying it flat, even one held up from a low rump. A rising one is left alone.
- _The guinea pig's feet did not reach the ground in a walk,_ and it stood no higher than it lay. Its legs are longer.

**What changed of what was there.** 1,030 drawings (every species and kept version of eleven plans as they were on main, and plain builds and three by hand, in up to eleven looks each) were drawn by the code before and by this: every shape and box is the same to a millionth. Three anchors are new: `melon` on a toothed whale, `trunk` on a trunk, and `held` between a modeled body's forepaws. Pose `walk`, which was refused, now draws. 48 species have new versions, the ones they replace are kept, and every key of each is still in it.

### What is not drawn, and what it would need

Nothing was forced onto a body that is wrong for it. A stag beetle, a cockroach and a firefly were tried on Insect and left out: their pronotum and wing covers lie over a broad, flat body that it did not have. (It has one now, and all three are drawn: "Beetles" and "Five insects", below.)

| Needs | Would draw | Asked of it |
| --- | --- | --- |
| A bird's wing on a body with a long bony tail, teeth and clawed hands | Archaeopteryx | 1 |
| One virus more on Virus's forms (below) | Ebola | 1 |
| A small round body, all one piece (drawn since: "A tick", below) | tick | 1 |
| A mammal afloat on its back, a stone on its chest (drawn since: "A sea otter", below) | sea otter | 1 |
| A flat worm's form (drawn since: "Flatworms", below) | tapeworm, planarian | 2 |
| Jointed plates that roll up (drawn since: "A pill bug", below); a soft body in a borrowed shell (drawn since: "A hermit crab", below); a jointed body under three lobes; a coiled shell with arms; a winged reptile | pill bug, hermit crab, trilobite, ammonite, Pteranodon | 5 |
| A pearl in an oyster's mantle (drawn since: "A pearl oyster", below); a lizard whose tail comes off (drawn since: "A lizard's tail", below) | pearl oyster; a gecko | 2 |

**Drawn, and still without what is asked:** a hen laying; a pigeon's head held still as it walks; a young sea turtle and a young salmon; an axolotl's leg growing again; the insides of a frog, a bony fish and a squid; a jellyfish's stinging cells and its polyp; DNA copied by PCR and cut by CRISPR; a chromosome's telomeres, and its heterochromatin.

**Drawn, and not found:** each with its cause under "Drawn, and not found" below.

**Found, and not first:** twelve, mostly a neighbor of the same kind ahead of the one meant ("how birds fly" gives the pigeon first, which flies).

## 2026-12-17: a cell form (#240 step 7)

The library drew animals, plants and human anatomy, and no cell. Cell (`scene/src/cell.ts`) draws one cell cut open, every organelle a part with a key and a lay name. Six cells are data on it: the animal cell, the plant (leaf) cell, _E. coli_, budding yeast, _Paramecium caudatum_ and _Amoeba proteus_.

**What already touched cells.** The guides built a cell by hand from Blob and Scatter. The Human Reference Atlas's six tissue figures name cell types by Cell Ontology ids. A leaf's section draws chloroplasts as dots, and Sponge and Coral magnify a wall to its cells. None draws an organelle. What Cell reuses is the species contract and its pipeline, Plant's seeded scatter, and the outline and silhouette every figure shares. The tissue figures keep the cells they hold: a tissue's cell is a region of a traced drawing, with nothing inside it to draw.

**One form, by architecture.** `form` is what an envelope and its inside are built like, not a kind of creature: round (a membrane), walled (a wall with plasmodesmata, a large vacuole), rod (layers of envelope, no organelle with a membrane), budding (walled, a daughter from its side), ciliate and amoeboid. What a form may hold is one table (`cell-types.ts`), so `organelles` refuses a rod's mitochondria in words, and a cell never needs code of its own.

**A kind of its own, `cell`.** An asset of the `rig` family was a species, with one scientific name and one taxon. An animal cell has neither. Giving it a false taxon, or letting a species go without one, would have weakened the contract for 160 species. So a plan may say the kind of its assets (`PLAN_KINDS` in species.ts), and everything else about the contract is unchanged. All six are filed alike, and the four organisms carry their taxon as a species does.

**Terms, each read at its source.**

- Organelles carry Gene Ontology cellular-component ids, from QuickGO. A part's term follows what it is made of: a plant's wall, a bacterium's and a yeast's are three terms. There is no GO term for a plasmid, or for the Z ring alone, so those parts have none. `go-classes.ts` holds which are organelles, by GO's own is_a, so "organelles" finds them. The nuclear envelope, the centrosome and the spindle pole body are not organelles to GO.
- "Animal cell" in the Cell Ontology (CL:0000548) is obsolete, so the animal cell is CL:0000255, eukaryotic cell. The Cell Ontology has no plant cell: the Plant Ontology's PO:0009002 and PO:0004006 (mesophyll cell) name the leaf cell.
- _E. coli_ is CL:0000520 and NCBITaxon:562; yeast NCBITaxon:4932; _Paramecium caudatum_ 5885; _Amoeba proteus_ 5775.

**Drawn as a textbook draws them.** The rough ER is one folded sheet, its first end in the nuclear envelope, its lumen the envelope's own; the smooth ER is a net of tubes meeting three by three, joined to the rough. The Golgi is stacked cisternae with vesicles at their rims. A mitochondrion's inner membrane is one line folded into cristae. A chloroplast holds grana and starch. The centrosome is two centrioles at right angles, one seen end on. A bacterium's envelope is drawn in its layers.

**Layout.** Places are found, not given: each organelle goes where most room is left, clear of everything before it (`cell-layout.ts`), from a seed. Where a count does not fit at its size, all of that kind are drawn smaller, never fewer, so a count is always true.

**A grown leaf cell is mostly vacuole.** A plant cell's vacuole takes up typically more than 30% of it and up to 80% (Wikipedia, "Vacuole"). The first drawing gave it about a quarter, and read as a young cell. Now everything else is pressed to the wall: chloroplasts round the edge, the nucleus and its rough ER in a corner, the smooth ER and the Golgi along the floor. The vacuole is what room is left in the middle, 48% of the space inside the wall. To reach 80% the nucleus and chloroplasts would have to be drawn at about half their width, and their thylakoids and nucleolus could not be read, so the guide states the true share beside the drawn one.

**Motion,** counts at rest on whole numbers.

- `divide` on a round cell is mitosis: 0 interphase, 1 prophase, 2 prometaphase, 3 metaphase, 4 anaphase, 5 telophase, 6 two cells. Every chromatid is followed from the condensing chromosome to a daughter, and each small organelle from its place, out of the spindle's way, to one in a daughter. The envelope is drawn whole through prophase, though OpenStax has it begin to break then.
- On a rod it is binary fission, 0 to 4: the chromosome copied, two nucleoids, a septum growing in from the edge, two cells. On a yeast it is budding, 0 to 4, its mitosis closed: the nucleus stretches through the neck and never opens.
- A plant cell refuses `divide`, saying why: it builds a cell plate from its middle out, which is not drawn.
- `swim`, `crawl`, `pump` and `feed` are cycles, the same drawing at every whole number. An amoeba's pseudopods are put out in front, passed, and drawn in behind, each taking the next one's place.

**Not to scale,** and the guide says so: membranes, the envelope and its pores, ribosomes, filaments, pili and cilia are far larger than they are. Numbers are fewer: 4 chromosomes of a human cell's 46, 150 ribosomes of up to 72,000 in _E. coli_, 7 chloroplasts of about 100.

**Sources.** OpenStax, _Biology 2e_ (sections 4.2 to 4.6, 10.2, 10.5, 23.3), _Cell Biology by the Numbers_, Microworld's account of _Amoeba proteus_, and Wikipedia, each cited in the asset beside the facts taken from it. _Cell Biology by the Numbers_ is credited to Ron Milo and Rob Phillips, Garland Science, 2015, as Routledge's page for the book gives them; the book's own site gives none of the three. Before landing, every cite was read again against the text fetched from its page. Two addresses had never been read and four facts were not on the page cited; each now cites a page that says it, or is gone. A draft's citations are claims like any other.

_Judged, with no source found:_ the macronucleus's bean shape and place, where the contractile vacuoles lie and how many canals each has, the number and length of cilia, the number and length of flagella, the capsule's thickness, how much of a rod its nucleoid fills, the amoeba's clear caps, and every color. An animal cell of 15 micrometers is within the 5 to 50 of most eukaryotic cells.

**What read wrong, and the fix.**

- Outlines as polygons showed their corners at full size. They are smooth curves.
- Layers made by insetting a pinched rod crossed themselves at the septum. Each layer is worked out from the rod's own shape.
- Organelles with no room were silently left out, so a count lied. They shrink instead.
- The smooth ER as a random mesh looked like broken glass. A net of three-way junctions reads as tubes.
- The amoeba's clear caps had corners where they met the granules, and popped in and out as it crawled. Each cap's front now leaves the sides along them, and deepens as its pseudopod is put out.
- Chloroplasts touched one another along the wall. They may touch the wall, never each other.
- Part names as long as "ribosomes bound to the rough ER" wrapped beside a full set of labels. They are short.
- The two rods at the end of fission were still joined by a neck of capsule, as a layer outside the surface kept its own thickness at the waist however wide the gap. Its waist now closes as the gap opens, and the gap leaves room for both capsules.
- Left as it is: a food vacuole of _Paramecium_ on its way back passes partly behind the macronucleus, as there is no room for it between the nucleus and the gullet. At every whole number all of them are clear.

**Cost.** Laying out a cell took 76 ms (round) and 179 ms (walled), and each frame of mitosis 18 ms, more than a whole frame, as each matched organelles to places again. The layout now stops looking at a place once it is too tight (15 and 47 ms, once a cell), and where everything goes is worked out once for a division. A frame of mitosis takes 1.4 ms (6.2 at the 95th percentile), the other motions 0.8 to 1.8 (2.2 to 4.4), in Node on a shared M1 Max with other work running.

**Search.** Two rules joined the scorer, neither naming a cell:

- An asset named by its own kind ("plant cell", of the kind `cell`) is one of that kind, and the rest of its name says whose. Without it "plants" answered with a plant cell before every plant.
- The word for an asset's kind is one of its names, so "cells" finds the amoeba, and before the tissues whose parts are cells.

Then what a drawing can do joined what it is. Each body plan says its motions once (`plan-motions.ts`): the prop that sets each, and the words people use for it. `scripts/motions.ts` sets each on every species and keeps those that change the drawing, so a penguin does not fly and a plant cell does not divide. An act any build of a plan can be set to and few of its species do is left out: a cow can be drawn howling, and no one should find it by that. The catalog searches those words below a name and above a clause, and only as whole words. A frog is found by "hopping", an eagle by "flying", a cell by "mitosis". A motion names the act, never what it is done with: "wings" and "tail" are parts already.

| asked | found first |
|---|---|
| mitosis | animal cell, budding yeast |
| cell division | _E. coli_, animal cell, budding yeast |
| binary fission | _E. coli_ |
| microbe, microbes | _E. coli_, yeast, _Paramecium_, _Amoeba_ |
| germs | the same four, and the liver lobule, whose Kupffer cells "eat old blood cells and germs" |
| protozoa | _Amoeba_, _Paramecium_ |
| virus | nothing then, as nothing drew one; six now ("viruses", below) |

"Microbes", "microorganisms" and "germs" are plain names of the taxa the four single cells belong to (`taxa.ts`), from Wikipedia's "Microorganism" and "Germ theory of disease", so any bacterium added later has them.

**Labels.** Callouts on every part of the animal, yeast and plant cells at story size (24 to 30 labels) warn of leaders crossing organelles (7 warnings each), as any inside this dense would, and none runs through another label's words; the six to eleven a story names read clean but for the odd one, such as the nucleolus's, which must cross the nucleus. The guide says to label what the line is about.

**What was there before draws as it did.** 1,437 drawings (every anatomy figure, every species at rest and in the motions its plan shows, every component with no props) were digested on the parent commit and on this one: every digest is the same. No asset that existed changed, and no species changed its groups. Callouts changed afterward, so labels on existing drawings do move: notebooks/callouts.md has which, and the digests are of drawings with no labels.

**Left out.** A virus, which is not a cell (Virus draws one now). A plant cell's division. Meiosis (it is drawn now). An animal cell's kinds (a neuron, blood cells and a muscle fiber have come since), gram-positive and round bacteria, and archaea: each would be data on these forms, or a form where its architecture needs one. Intermediate filaments. A ciliate's and an amoeba's division, refused in words.

## 2026-12-18: Dinosaur, a theropod, a sauropod, a ceratopsian and a stegosaur (#240)

Dinosaur (`scene/src/dinosaur.ts`) draws five species in profile: _Tyrannosaurus rex_, _Velociraptor_ with its feathers, _Triceratops_, _Stegosaurus_ and _Brachiosaurus_.

### One form, with kinds

**Why one.** Their skeletons share a frame. The hind legs stand straight down from the hips, the backbone is balanced over them, and the tail is held off the ground behind as the counterweight. The kinds differ by the lengths of the same bones, and by what grows on them. So `form` is `theropod`, `sauropod`, `ceratopsian` or `stegosaur`, on one drawing. What looks like four bodies follows from the bones:

- The hips stand as high as the hind leg's bones hold them.
- On four legs, the trunk's slope is solved from the two pairs of legs. _Brachiosaurus_'s humerus is as long as its femur, so its back slopes down from the shoulders. _Stegosaurus_'s is half as long as its femur, so its back slopes down to them.
- On two legs the trunk's slope is given, near level.

**Why not a plan that was here.** Reptile sprawls. Quadruped's limbs, feet and skin are a mammal's. Avian is nearest to a theropod, but has a beak, a short tail and no hands.

**The plan.** The backbone is one line, the tail, the trunk and the neck, each a share of the whole length as skeletons are measured. The flesh is a depth above and below it. The neck has a thickness of its own, and the chest runs out into it. Around it are six skulls (deep, slender, arched, low, beaked, horned), a frill and horns, two staggered rows of plates, tail spikes, and a theropod's sickle claw, wing feathers and tail fan. `bones` draws the skeleton inside the flesh, which turns dark: skull, backbone, ribs, shoulder blade, the three hip bones and the limbs, each a part. `stride`, `mouth` and `eyes` count and open as on other plans. The moods are calm, alert, walking, feeding and defensive.

### The species and their sources

| | From a source read | Judged |
| --- | --- | --- |
| Tyrannosaurus rex | The specimen Sue: 12.29 m long, femur 1.312 m, leg 3.300 m, shoulder to hip 0.225 of the length (Hutchinson and others 2011) | Arm segments, within an arm of 1 m |
| Velociraptor | 2 m long, 0.5 m at the hips, a skull up to 23 cm, a claw over 6.5 cm, the second toe held up (Wikipedia) | Leg and arm segments |
| Triceratops | 8 to 9 m long, a skull up to 2.5 m, brow horns near 1 m, about 45 tail vertebrae (Wikipedia); pebbled scales (Natural History Museum); elbows a little out, as in _Chasmosaurus_ (Thompson and Holmes 2007) | Limb segments |
| Stegosaurus | One skeleton, 5.8 m long as mounted: the length of 12 neck and 13 back vertebrae, the femur 868 mm, tibia 498, longest foot bone 100, humerus 450, radius 312, and the height of 15 of a likely 19 plates, the thirteenth 785 mm (Maidment and others 2015); the head held low, probably no higher than 1 m (Wikipedia) | The skull's length, 0.07 of the whole, which the paper leaves to another; the plates lost or broken, set between their neighbors; the hand |
| Brachiosaurus | Humerus 204 cm, femur 203 cm (Wikipedia); the neck from its kin _Giraffatitan_, 8.5 m and 13 vertebrae; a longer, deeper trunk (Taylor 2009) | The lower limbs, the neck's carriage |

The Wikipedia articles, not the papers behind them, are the source for the sizes of _Velociraptor_ and _Triceratops_, and for _Brachiosaurus_'s humerus and femur. The vertebrae drawn that no source counts are judged.

**What is said to be inferred.** An asset's head can carry `notes`, what a reader must be told of it, each a sentence. `scene_library` prints them under the species as "to say", and no search finds a species by them. Each dinosaur's say that it is extinct, what is known and from what, and what is inferred: its colors always, its flesh, and the order its feet fell in where no track gives it. Its cites say the same. The dodo, megalodon, Smilodon and the woolly mammoth carry notes too; until now only their cites did.

_Velociraptor_'s feathers are the subtle case. The 14 quill knobs so often quoted were on an ulna since given a genus of its own, _Pterolestes_, so the evidence is from a near relative, and the notes say so.

**Birds.** Every dinosaur's notes say that birds are its living relatives. A theropod's say that birds descend from feathered theropods; the others', that birds are the living dinosaurs though not from its branch. The taxa say it as well: `scripts/taxa.ts` names Aves "avian dinosaurs", Theropoda "theropods" and Dinosauria "reptiles". "Dinosaurs" finds the five and then birds; "avian dinosaurs" finds birds.

**Their ids.** NCBI Taxonomy has _Tyrannosaurus rex_ and none of the other four. Each takes the id of the nearest group above it that NCBI has (Coelurosauria, Ornithischia, Saurischia), as megalodon does, and its cites give its Paleobiology Database number and say so.

### Their walk

| Walks as | lag | down | From |
| --- | ---: | ---: | --- |
| Tyrannosaurus rex | 0 | 0.64 | Its long, narrow steps from three tyrannosaurid trackways, a stride near 350 cm with one foot almost in line before the other (McCrea and others 2014); the time down is judged |
| Velociraptor | 0 | 0.60 | judged |
| Brachiosaurus | 0.27 | 0.79 | Lallensack and Falkingham 2022, from three sauropod trackways: a lateral sequence in diagonal couplets, the diagonal limbs holding the body up through each step. The two numbers are the ones chosen to keep both |
| Triceratops | 0.30 | 0.68 | judged |
| Stegosaurus | 0.30 | 0.70 | judged |

### What read wrong, and was put right

- _A neck lowered to feed folded through its own throat._ The underside is no deeper than the bend is round.
- _Stegosaurus carried its head too high,_ 0.28 of its length up, where its source puts it near 1 m on 5.8 m. It is just under 0.20. Its neck's posture, the curve up to the skull included, is judged: the source gives the vertebrae's lengths and how high the head was held.
- _Stegosaurus had no head to speak of,_ only the end of a cone running from its shoulders to its snout. The flesh was eased in one slope from chest to skull, on all five, and most of it showed here, where the skull is smallest. The neck now has a thickness of its own, less than the skull's, over its vertebrae's measured lengths, and curves up a little to the skull. T. rex's nape and jaw stand out by the same change.
- _Its plates were graded evenly from the neck._ On the skeleton the first six are small, under 130 mm, and the thirteenth is far the tallest. They follow the measured heights and widths.
- _The skeleton washed out on the light page._ The flesh was half clear, so it took the page's color and the ivory bones hardly parted from it. It has a dark color of its own now, and the skull, horns, plates and spikes lie inside their skin or sheath. Every bone is at least 3 to 1 against the flesh on either page.
- _Brachiosaurus feeding looked like Brachiosaurus standing._ It reaches its neck out before it now, its mouth from 0.58 of its length up to 0.40, near 9 m on 22 m. It is thought to have fed mostly above 5 m.
- _A far limb's parts had the near one's keys,_ so "shin" and "humerus" could end on the far leg. A far limb's pieces now end in "Far".
- _"Sickle claw" ended on the toe's root._ The claw alone has the key.
- _"Ribs" ended on the shoulder blade,_ which lies over the first of them, so the reader was told the shoulder was a rib. Callouts read only a part's fills as its ink, and the ribs are strokes; it reads both now (notebooks/callouts.md, "a leader's dot stands on its own part"). A test labels 13 bones of all five, standing and walking, facing both ways, 1,420 labels in all, and asks what is drawn on top where each ends. With Callouts as it was it names 31 that end on another bone, the Tyrannosaurus's ribs among them, and now none. Half a dot may lie on what covers its bone only where no more than a sliver of that bone shows, as of a walking Brachiosaurus's pubis behind its thigh.
- _An outline ringed every piece of a leg._ It is drawn under the leg, so only its edge shows. With `bones` it goes round the skeleton.
- _The theropods' claws were lost on the dark ground,_ and are paler.
- The first drawings had kinks at the shoulders and hips, a frill standing straight up, horns with flat bases, a blunt tail, and arms that came away from a tipped trunk.

### Left out

- _Archaeopteryx_, which is between a theropod and a bird: a wing that flies on a body with a long bony tail. The school question that asks for it is still unanswered.
- _Diplodocus_, whose neck is held low and whose tail is a whip. _Brachiosaurus_ was chosen because its arms and shoulders show a sauropod's build best.
- Running, whose speed and gait are argued; a voice; young and eggs; a view from above or the front.
- A label on _Velociraptor_'s belly crosses its arm, which hangs before it. Callouts says so and offers numbers.

### Smaller

- **The bumblebee's labels.** "Markings" ends high on its collar, "abdomen" on a dark ring of the abdomen, and "hairs" on the coat of the thorax. All three were at the rings' own places, under the coat. This goes for any insect with a `pile`, so for the honey bee too; the others' anchors are as they were.
- **`held`** was at the face. Food was drawn on it for five sitting animals, the squirrel facing both ways, and it is now on the toes of the near forepaw.
- **The crow's and the ground finch's eyes** are cited to the labels of two museum specimens, read in GBIF: "iris brown" and "iris dark".

**What changed of what was there.** 1,621 drawings (every species and kept version of eleven plans as they were on main, plain builds and two by hand, in up to eleven looks each) were drawn by the code before and by this: every shape and box is the same to a millionth. Only anchors differ, `held` and the two furred bees'. Eight species have new versions, for their notes, cites or anchors' names, and the ones they replace are kept.

## 2026-12-18: Fungus, from a spore to a mushroom, a bracket, a puffball, a mold and a lichen (#240)

Fungus (`scene/src/fungus.ts`, its close views in `fungus-close.ts`) draws seven species: the field mushroom, the fly agaric, the penny bun, turkey tail, the common puffball, black bread mold and the common orange lichen.

**What chose them.** The questions came first: twelve people ask about fungi were added to the six that were there, and six more to the questions held out, before anything was drawn. They ask what a mushroom is, whether it is a plant, how fungi eat, how spores spread, why puffballs puff, what grows in shelves on a dead tree, why bread goes moldy, what lives in a lichen and how fungi help trees. The seven are the fewest that answer them.

### One form, with kinds

**Why one.** A fungus is threads, hyphae, and their mass, the mycelium, spreads through what it feeds on. What people call the fungus is only what it puts up to make its spores. So every drawing has the same frame: soil, wood or bread cut open to show the mycelium, and the fruiting body on its surface. `form` says which: `mushroom` (gills or pores under a cap), `bracket`, `puffball`, `mold` or `lichen`. A lichen is seen from above on its rock, and its threads show when it is cut across.

**Growth is one number.** `grow` means the same for all five: 0 a spore and 1 its first threads, both in a lens, 2 the mycelium spread, 3 a young fruiting body, 4 ripe. A mushroom's lens has two spores, whose threads meet, as two compatible mycelia must before most mushrooms can form; a mold's spore grows alone; a lichen's reaches its alga. The cap opens from a button, and its veil tears to a ring. Warts keep their size as the cap spreads, as the fly agaric's do. The frame holds still throughout.

**Where the spores form.** `section` cuts the body open and puts a lens on the place: basidia on a gill or in a tube, each with four spores on prongs; a mold's sporangium round its columella; a lichen's layers with the sacs in its cup. A ripe puffball's lens shows loose spores among threads, because the basidia are gone by then; a young one's shows the basidia.

**Counts.** `release` lets spores go, a puffball's when a raindrop strikes. `feed` shows a thread's tip in a lens: enzymes go out, the food is cut up, and the small pieces come in. `exchange` shows a root's tip sheathed by the fungus, sugar going out to it and water and minerals coming in, or a lichen's alga feeding its fungus. Each is the same at rest on every whole number. `organ` draws one close view alone. The lens opens beside the drawing, which does not change.

**What was reused.** Plant's strokes, curves, seeded scatter and soil color. Its lens, its ground and its sections are tied to a plant's build and were not.

**Yeast is left to the cells' form,** which draws it budding. It is a fungus filed as a cell, so "fungi" finds it after these seven.

### Safety

Edible and deadly mushrooms look alike. Every mushroom's `notes`, the bracket's and the puffball's among them, say that no drawing can tell whether one is safe to eat, and name what it is mistaken for where a source does: the field mushroom for the deadly destroying angel, a young puffball for a young amanita. `scene_library` prints them as "to say", so the model is told each time it looks one up. The component's description and the guide page (figures/fungi) say it too. A test holds every one of them to it.

### The species and their sources

| | From a source read | Judged |
| --- | --- | --- |
| Field mushroom | Cap 3 to 10 cm (First Nature); stalk 3 to 10 by 1 to 2 cm, one thin ring, gills pink, then brown, spores 5.5–8 by 4–5 µm (Wikipedia) | The cap's height, how many gills, how deep |
| Fly agaric | Cap 5 to 30 cm, red with white warts; stalk 5 to 20 by 1 to 2 cm, two to four rings of veil at its bulb; white gills; spores 9–13 by 6.5–9 µm; joined with birch, pine and other trees (Wikipedia) | The same, and the number of warts |
| Penny bun | Cap 8 to 30 cm; stalk 8 to 25 by 2 to 7 cm with a pale network; tubes 1 to 2 cm deep; spores 12–17 by 5–7 µm (Wikipedia) | The cap's height; its pores are drawn larger than the two or three a millimeter they are |
| Turkey tail | Caps 2 to 8 by 1 to 4 cm, 1 to 2 mm thick, zoned, in overlapping clusters; tubes to 1.5 mm; spores 4.5–5.5 by 1.5–2 µm (MushroomExpert); the margin the lightest (Wikipedia) | How many shelves; the order of the zones but for the margin |
| Common puffball | 1.5 to 6 cm wide, 3 to 10 cm tall, spines, a sterile base, a hole at the top; a raindrop puffs out over a million spores (Wikipedia, the puff measured on a near relative) | The puff's shape |
| Black bread mold | Stolons, rhizoids, unbranched stalks to 2.5 mm, black sporangia (Wikipedia); no cross-walls in its threads (OpenStax) | Three stalks at a node; sporangia drawn far larger than their stalks' length makes them |
| Common orange lichen | A rosette under 8 cm, lobes 1 to 4 mm, cups 1.5 to 2.6 mm (Wikipedia) | How many lobes and cups |

How fungi feed, grow and join with roots is from OpenStax's _Biology 2e_, chapter 24, and Wikipedia's articles on the parts. That trees feed or warn one another through a shared mycelium is disputed, and the guide says so. No close view is to scale with the body.

### Found under their own kingdom

NCBI's lineage files them under the fungi, with "gill mushrooms", "bracket fungi", "pin molds" and "common lichens" among the names it gives, so no plain name had to be added. "Fungi" finds the seven, the yeast and no plant, and "plants" finds none of them. A test says both.

**What each can do** is in the index of motions: growing, releasing spores, feeding and, for the three joined with a tree or an alga, trading with it.

**Measured.** Of the 228 questions, 164 are found first, against 150 without these seven, and 35 of the 51 held out, against 30. Sixteen of the eighteen about fungi are found first, the two about yeast by the yeast cell. "How do fungi eat" gave the lichen first: "eat" is said of any living thing and counted for nothing, so all seven tied. It has since been put right ("How a thing eats", below). "What are the shelves growing on a dead tree" gives an oak first and the turkey tail second. None of the other questions lost its first answer to them.

### A root is no tree

"How monkeys swing through trees" had a monkey fourth, and two mushrooms whose part is a "tree root" came to stand before it. Two things were wrong, and each is a rule over any query now:

1. _What only qualifies a part's noun is not the part._ In a species, a word before the noun of a part's name counts as a word only begun does, less than one met whole, unless the query asks for the noun too. "Tree" is little of a mushroom with a tree root, and "tree roots" is all of it.
2. _Through many is among them, and through one is inside it._ "Through" asks for a figure cut open, as "how blood flows through the heart" does, so every species with a cut view gained by "through trees", the mushrooms and the oak alike. Before a plural with no "the" it asks for none now.

| first answer shows it | before | rule 1 | rule 2 | both |
| --- | ---: | ---: | ---: | ---: |
| of the animals, plants and fungi, of 228 | 162 | 163 | 163 | 164 |
| of the body's figures, of 161 | 131 | 131 | 131 | 131 |

The second puts the spider monkey first. The first finds "how a starfish moves with its water vascular system", where a water lily and other plants had stood before any starfish. No other first answer of the 389 changed. The questions held out were read once, after both were settled: 35 of 51 and 29 of the body's 45, as they were before the rules, so the gain is in the questions they were made for.

**Tried and left.** The first rule over the body's figures as well: three of theirs lost, "where to feel the radial pulse" among them, since the word before the noun there is a place in the body, which is what is asked about. And that only the thing gone through gains by its cut view: no better than the second rule, alone or with it.

**Still wrong.** The held-out questions have one whose first answer the fungi take from a plant: "how do trees drink water" gives the penny bun a hair before the oak, for its "tree root" and its "water and minerals". The oak does not answer it either, having no part that carries water up, so no count moves. Nothing was changed for it, since a question held out stops being one when the search is fitted to it.

The part keeps its plain name: without the word, "how do fungi help trees" and "how mycorrhizal fungi connect trees" both lose their answer.

### What read wrong, and was put right

- _Four spores on a basidium ran into one bar._ They are smaller, and stand apart.
- _A ripe puffball's lens showed basidia._ They are gone by the time it is powder.
- _Dark spores were lost on the dark page and white ones on the light._ Grains in the air are drawn in their own color brought toward the middle, at least 2.4 to 1 on either page.
- _The puff was a neat disk of dots floating over the hole._ It leaves as a cloud on a stalk.
- _Warts ran together into a white cap._ They are smaller, and cover a young cap almost whole, as the veil does.
- _Soil spread to fill the frame when a lens opened._ The soil stays as it is, and the frame alone widens.
- _Shapes with corners were rounded,_ so a lichen cut across had the keel of a boat. They are drawn straight.
- _A fly agaric's pale gills vanished against its pale flesh,_ cut open. They are a step darker.
- _Labels ended beside what they name._ The same test as the dinosaurs' bones asks what is drawn on top where the label of each part ends, whole, cut, half grown and up close, over 700 labels. "Basidia" ended between two basidia, "sterigmata" on a spore, "rhizoids" on bare bread, "food" on the sugars cut from it, "spores" where they had been before they flew, and a puffball had a "cap". Most of these anchors are gone, and Callouts finds where the part shows; the rest lie on their part. A mold's broken wall is no longer named.

### Left out

- Penicillium, morels, stinkhorns, cup fungi, rusts and the fungi that infect people.
- A fairy ring, which is seen from above and over years.
- Where two nuclei meet and fuse in a basidium, which the cells' form is nearer to.

## 2026-12-18: Beetles, whose wing cases open, and a stag beetle (#240)

A ladybird in flight had two flat blades for wing cases, smaller than the dome they had been, which appeared at a quarter of the way open. A beetle is asked about for just this: what is under a ladybird's shell, how it flies, where its wings go. Four such questions were added, and two to those held out, before any of this was drawn.

### Two halves of one dome

**What a wing case is.** An elytron is a forewing grown hard: a rigid, curved shell that covers the hind wing and the soft top of the abdomen, and is held up out of the way to fly. So it is drawn as one (`scene/src/insect-cases.ts`). The dome over the abdomen is a surface in the body's frame, and each case is half of it, found at any place along it and round it. To open, each half turns whole on a hinge at its front corner, out, up and over. Its outline, its hollow inner side, its spots and its inner edge are all read off the one surface, so it shows its inside where it is turned away and keeps its size and shape. A test measures the distances between its places at every step, and they do not change. It opens from shut without a jump, because shut is the same drawing at nought.

**What is under it.** The abdomen beneath is a body of its own, darker and flatter than the dome, and no longer changes shape as it is bared. The hind wings lie folded across on top of it, seen from the moment the cases part. They swing out after the cases, and the outer half unfolds. `fly` from 0 to 1 is the whole opening, `flap` beats the hind wings, and mood "flying" is all of it.

**Asked for by name.** A build says `domed: true`. Without it, elytra are drawn as they were, so stories pinned to the older ladybird, plain builds and builds written by hand keep their drawing. 1,863 drawings, of every species and kept version of eleven plans in their moods, views and stages, are the same to six places before and after.

**Cited and judged.** That the hind wings fold across under the elytra, and unfold in under a tenth of a second at takeoff, is from Saito and others (2017). They fold across twice, and are drawn folded once. A ladybird's hind wing is 11.4 mm long (Yang and others 2024) on a beetle of 6.5 to 7.8 mm, and is drawn three quarters of that, since one fold leaves it twice as long as it lies. The angles the cases are held at, 55 degrees out, 40 up and 20 of roll, are judged: no source read measures them.

### The stag beetle

The options it needed are Insect's, for any beetle: `abdomen` "oblong", long, flat and broad, with as broad a head and thorax before it; `antennae` "comb", elbowed and ending in plates that cannot close; `mouth` "antlers", the male's mandibles, level and bowed, with a tooth inside and a forked tip. Its young are a `burrower`, a grub curled in the rotting wood it eats, and a pupa in a cocoon of soil, from a `round` egg.

| | From a source read | Judged |
| --- | --- | --- |
| Lengths | One male of 71.5 mm: mandibles 20.1, head 11.5, prothorax 9.8 and the rest 30.1 mm (Raś and others 2024) | The breadth and depth of each |
| Colors | Head and thorax shiny black, the male's wing cases chestnut (PTES); mandibles red (Wikipedia) | The shades |
| Antennae | Ten segments, elbowed or straight, the last three to seven a club that cannot close (the University of Nebraska's guide to the family) | Four plates in it |
| Mandibles | Like a stag's antlers (Wikipedia, PTES) | Where the tooth stands, and how deep the fork is |
| Young | Small round eggs in rotting wood; a cream, C-shaped grub with an orange head, six orange legs and brown jaws; a cocoon in the soil (PTES, Wikipedia) | The egg's and the pupa's colors. The pupa is the one drawn for the bee, and does not show a male's long jaws |

The lengths in mm were read in a search engine's extract of the paper, whose page gave no text. They add up to its 71.5.

It is a male, and its `notes` say so, with what differs in a female.

### How a thing eats

"Eat" counted for nothing in a search, because "what eats what in a pond" asks for the pond, and any animal eats. So "how do fungi eat" had only "fungi" to go by and all seven tied, the lichen first, which has no feeding to show.

_After "how", it is the eating that is asked to be seen._ "Eat", "eats" and "eating" with "how" before them ask for the feeding motion now, as "fly" and "walk" ask for theirs. After "what" it still counts for nothing: what a thing eats is a fact about it and no motion.

| first answer shows it | before | "eat" always | "how … eat" |
| --- | ---: | ---: | ---: |
| of the animals, plants and fungi, of 228 | 164 | 165 | 165 |
| of the body's figures, of 161 | 131 | 131 | 131 |

"Always" also reordered "what eats what in the savanna", for which a feeding animal is no better an answer than another. "How … eat" changed one first answer of the 389, the fungi's. A test holds both sides of it.

### Measured

Of the 232 questions, 170 are found first: the one above, the five asked of these two beetles and those that were. None of the body's 161 changed its answer: 135 are found first, with the finger's tendons drawn. The questions held out were read once, at the end: 36 of 53, and 29 of the body's 45. Both of the beetles' are found first. One that was found first no longer is: "beetle life cycle" was written when the ladybird was the only beetle, and finds the stag beetle before it, whose egg, larva and pupa answer it as well. The question is left as it was written.

### What read wrong, and was put right

- _The folded hind wings had a hole in them._ One outline that doubles back on itself cancels where it overlaps. Folded, a wing is two layers, as it is in life.
- _Veins ran past the fold._ They bend where the wing does.
- _Folded wings stuck out beside shut cases._ They lie lower and narrower until they swing out, and a test holds them inside the cases' box while those are just ajar.
- _The dome came to a point behind._ It closes in one round curve from its widest place.
- _The stag beetle's near antenna ended behind its mandible,_ so its label named the mandible. The antennae stand outside the mandibles, and the near one is drawn over.
- _A head like a fly's._ It had the insects' large eyes. A stag beetle's are small, on a broad flat head.

### Left out

- The second fold of the hind wing, and the abdomen drawing the wings in.
- Two males wrestling: each can be set to mood "defensive", facing the other, but neither lifts the other off its feet.
- The female, whose mandibles are short: the same build with `mouth` "mandibles".

## 2026-12-18: Jumpers and singers: a locust, a field grasshopper and a flea (#240)

"How a grasshopper jumps" and "how fleas bite a dog" found nothing drawn. Four questions were added before these were drawn, and two to those held out.

### A jump is a spring let go

**What is asked to be seen.** No muscle shortens fast enough to throw an insect as far as these go. The legs fold, are held shut while muscle slowly strains a spring, and are let go. So a jump is drawn as that (`scene/src/insect-jump.ts`). `hop` counts jumps and stands on whole counts:

| of one count | what happens |
| --- | --- |
| to 0.14 | the hind legs fold, the feet drawn in |
| to 0.5 | they are held, and the spring is strained; nothing else moves |
| to 0.56 | let go: they straighten at once, the feet planted until the last |
| to 0.88 | in the air, rising and falling in a parabola, the legs trailing and then brought forward |
| to 1 | it lands, sinks and stands |

It is drawn in place, as a walk is, and an author moves the node forward.

**Two ways to do it.** `jumps` says where the spring is.

| | `knee`, a grasshopper's | `hip`, a flea's |
| --- | --- | --- |
| The leg | A thigh like a club, and a shin as long that folds under it | Four long segments, the coxa broad |
| The spring | Two bows at the knee, the semilunar processes | A pad of resilin over the hip |
| What strains it | The great muscle of the thigh, against a small one that holds the knee shut | A muscle down the coxa |
| What pushes | The shin, as the knee opens | The shin and the foot |

`spring: true` opens the near leg, or the flea's side, on these, each a part with a name. The spring changes shape and color as it is strained.

**Cited and judged.**

| | From a source read | Judged |
| --- | --- | --- |
| A locust's leg | Femur and tibia 26 mm each on a body of 48; takeoff near 55 degrees, about 30 ms after it starts (Cofer and others 2010) | The thigh's outline, the length of the foot |
| The order of its jump | Fold, strain for up to half a second, let go (Heitler) | The shares of a count. The push takes 30 ms after up to half a second of strain; it is drawn a sixth as long as the strain, so that it is seen |
| How far | A locust about 1 m, for which it leaves the ground at just over 3 m/s (Heitler); a flea to 33 cm along and 18 cm up (Wikipedia), as fast as 1.9 m/s (University of Cambridge) | The height drawn, which is far less: at true scale a flea would be a speck |
| A flea's push | The tibia and tarsus, not the knee (Sutton and Burrows 2011, in hedgehog fleas) | The lengths of the four segments, the body's depth, and where the muscle lies |

The catch that holds a flea's leg is said in Wikipedia's account and not drawn. A locust's is drawn as the lump in the knee that its flexor's tendon pulls over.

### A leg on a wing

`chirp` counts chirps of a grasshopper that `sings`. Its hind legs are raised, folded, and rock four times on the edge of its forewings, with the row of pegs drawn on the thigh and rings of sound above. The pegs are on the thigh's inner side, which would not show; they are drawn on the near leg as if through it.

The common field grasshopper sings and the desert locust does not: a locust's legs tremble without a sound, and its sounds are its wings' (Golov and others 2018). So the locust refuses `chirp`, and the notes of both say which rubs on which. A cricket rubs one forewing on the other. "Why crickets chirp" must not be answered by a leg, and is still not drawn.

### A box that holds the jump

A component's box places it, so a box that grew with a jump would slide whatever stood beside it, and the insect too. A jumper's box holds its whole jump, and a singer's its song, whether it is doing either or not. A test asks for the same box at every moment and that each of 75 drawings lies inside it.

**What was here is as it was.** 1,885 drawings, with their boxes, are the same to six places before and after, but for the words in which a wingless insect refuses to fly, which list one kind of wing more.

### Measured

Of the 236 questions, 175 are found first: five more, the four new ones and "how fleas bite a dog". "How a grasshopper jumps" names the locust, and the field grasshopper, which jumps as well, comes before it. The question is left as it was written. None of the body's 161 changed its answer. The questions held out were read once, at the end: 38 of 55, both new ones among them, and 29 of the body's 45, as before. No rule of the search was changed.

### What read wrong, and was put right

- _It leaped nose down._ The body pitched the wrong way.
- _The wings lay apart over the back,_ and fell behind the body as it tipped up. They meet like a roof now, and lie outside it however it pitches.
- _The folded thigh looked short,_ its knee held out toward the viewer. The knees are held in while the legs are folded.
- _The planted feet slid_ as the legs straightened, and stood just off the ground. A test holds them.
- _The flea had a fly's round head on a neck._ It is one wedge, from its brow to its deepest ring.

### Left out

- The young: a grasshopper's nymphs, which are small adults without wings, and a flea's larva and cocoon. `stage` is refused, as for any insect whose young are not drawn.
- The cricket: its wings lie flat on its back, and it needs the file and scraper on them.
- A locust's ear, on the first ring of its abdomen.

## 2026-12-18: A cow's four stomachs (#240)

"How a cow digests grass" found a cow with nothing inside. Four questions were added before this was drawn, and two to those held out.

**Which side is seen.** A side view puts the near side in front, and only one side shows all four. The rumen fills the left of the body, so from the left it hides the rest. From the right, the omasum and the abomasum are in front of it and the reticulum ahead of it. So `section` opens the right flank, and the cow faces right. Facing left is refused, since a mirrored cow would have its stomachs on the wrong sides. The species' notes say which side it is, and that the liver and most of the gut, which also lie there, are left out.

**Drawn by volume** (`scene/src/quadruped-stomachs.ts`). An ox's four were measured to hold 62.4, 10.0, 15.0 and 12.6 percent of the whole. Each is drawn as an ellipsoid of its share, so the round omasum looks large beside the rumen: with a quarter of its volume, a ball is still more than six tenths as wide. A test holds the omasum and the reticulum to each other by their cube roots.

| | From a source read | Judged |
| --- | --- | --- |
| Sizes | The four shares (U.S. Department of Agriculture, 1923). Extension pages give others: 84 percent for the first two together, 12 and 4 (Mississippi State) | How deep each is for its length, and that the rumen is 0.6 as wide as deep |
| Where they lie | Rumen and reticulum fill the left; omasum and abomasum to the right of their front part, the abomasum below, near the midline (University of Minnesota, veterinary anatomy). The reticulum against the diaphragm (Mississippi State), near the heart (Minnesota Extension) and just over the end of the breastbone (USDA) | How far forward and back each reaches. No source read gives it by the ribs |
| Linings | Papillae like fingers; six-sided cells; leaves like a book's pages; glands, in the abomasum alone (Minnesota, both) | How many, how long, and how large beside each other. The four close-ups are at no one scale |
| The way | Down to the rumen, up as cud, down to the reticulum, on to the omasum, the abomasum and by the pylorus to the gut (Mississippi State, Alaska Fairbanks) | The turns it makes in the rumen, and the step of `digest` each stage takes: solid feed is up to 48 hours in the rumen, and no step is in proportion |

**The way feed takes.** `digest` is one mouthful's whole way, and rests on whole numbers: 0 nothing eaten, 1 in the rumen, 2 the cud in the mouth being chewed, 3 down again into the reticulum, 4 among the omasum's leaves, 5 in the abomasum, 6 into the gut. The jaw chews from 1.6 to 2.4, so it works on the way to 2 and on the way from it, and at 2 itself it is down, so a still shows it chewing. Each stage leaves a line behind it with an arrow, so a still shows the way as well: three lines lie side by side in the esophagus, down, up and down. The mouthful is `feed`, and `cud` while it comes up and is chewed. Its blades are long at first and short once chewed. In the rumen it passes behind the stomachs in front of it.

**The linings.** `organ` draws one alone and up close, as a plant's does, for a node beside the cow.

**What was here is as it was.** The cow standing, its box, opened or not, and 1,918 drawings are the same to six places: every species and kept version of eleven body plans, the quadrupeds among them, in up to eleven looks each. The published cow is kept.

**Measured.** Of the 265 questions, 200 are found first: five more, the four new ones and "how a cow digests grass". None of the body's 161 changed its answer. The questions held out were read once, at the end: 46 of 64, both new ones among them, and 29 of the body's 45, as before. They were counted again, with nothing changed for them, when `digest` was given its whole-numbered stops and this was set on the viruses. Three of the questions, one held out, had named their motion by `digest` alone, which is refused without `section`, and were given both. No rule of the search was changed.

**What read wrong, and was put right.**

- _A mouthful in the rumen was drawn over the abomasum,_ as if it were in it.
- _The close-ups changed color with the theme._ They keep their own, as the body's tissues do.
- _The second way down cut across the neck,_ its side lane taken backward.

**Left out.** Other animals that chew the cud, which need only `ruminates` and their own sources; a calf, whose milk goes past the first stomachs; the groove that takes it there; gas belched up.

## 2026-12-18: A feather, and how it zips (#240)

"Parts of a feather" found a bird. Four questions were added before this was drawn, and two to those held out.

**A thing of its own.** `Feather` (`scene/src/feather.ts`) draws one feather apart from its bird, its quill down. It is no species' own, so it is an asset of kind `feather`, as a cell and a virus have theirs, and each names its Uberon term. Uberon has none for a semiplume or a bristle, so those two name its "feather". The six forms are data: `flight_feather`, `contour_feather`, `down_feather`, `semiplume`, `filoplume`, `bristle_feather`.

**What holds a vane together.** `closeup` magnifies two barbs beside the feather. One's barbules carry hooks, the next one's have a grooved edge, and the hooks hold the edges they cross. Every crossing is worked out from the lines drawn, so each hook lies on an edge. Down and a semiplume have no hooks, and the same close-up shows a tangle.

**`zip` rests on whole numbers:** 0 whole, 1 split, its hooks let go, 2 drawn together by the bird's bill, half zipped, 3 whole again. The vane and the close-up are one state. As the barbs part, the hooks slide along the grooved edges, and only along them, and let go where the edges end. At 2 some hold and some do not. The box makes room for the bird's head whenever `zip` is given, and is the same at every value.

| | From a source read | Judged |
| --- | --- | --- |
| Parts | Shaft, barbs, barbules and hooks; a hollow quill with no vane (Wikipedia) | Four hooks to a barbule: a search's extract says four or five, and its page was not read |
| Forms | A flight feather lopsided, its leading vane the narrower (The Science of Birds); a contour feather even, downy at its foot; down and semiplumes loose; bristles with no vane; filoplumes like hairs (University of Connecticut) | How long, wide and bowed each is, and how much of a contour feather is downy |
| Close up | Hooks hold the next barbule nearer the tip; barbules 8 to 16 micrometers apart in every bird (University of California San Diego) | The angles and lengths. The two barbs lie nearer together than they would, and there are far more barbs than are drawn |
| Zipping | It unzips under strain, and a bird's bill zips it as it preens (The Science of Birds) | That hooks slide along the edge before they let go, from a search's extract |

**One question's answer changed.** "Parts of a feather" expected the robin, the peregrine or the mallard, when a feather could only be had on a bird. It now expects a feather.

**Measured.** Of the 328 questions, 251 are found first: five more, the four new ones and "parts of a feather". None of the body's 161 changed its answer. The questions held out were read once, at the end, and counted again when this joined what is drawn below it here, with the same answers: 58 of 83, both new ones among them, and 29 of the body's 45, as before. No rule of the search was changed. The loose forms do not file "feather" as a name of their own, so that a plain "feather" finds one with every part first.

**What read wrong, and was put right.**

- _Down listed a vane,_ for its topmost barb was drawn as a held one.
- _A bristle's bare barbs were called downy._
- _Down and the semiplume looked like twigs,_ and the tip of every vane was forked.
- _The vane split through a contour feather's downy foot,_ where nothing is hooked together.

**Left out.** How a feather grows, molts and gets its color; the afterfeather; a wing's feathers in their places, which the birds have.

## 2026-12-18: A fish's gill, and blood that runs against the water (#240)

"How fish breathe underwater" found a fish whose gill cover lifts on a patch of red. Four questions were added before this was drawn, and two to those held out.

**Four sizes, one way of flow.** `Gill` (`scene/src/gill.ts`) is an asset of its own kind, as a feather is: `gill`, named by Uberon's "gill". `view` is the `head`, cut level and seen from above; an `arch` with its two rows of filaments; a length of one `filament` with its lamellae; or the wall of one `lamella`. Water runs from left to right in all four, so what is learned in one holds in the next.

**`breathe` rests on whole numbers:** 0 the mouth open and the covers shut, water drawn in, 1 the mouth shut and the covers open, water out over the gills, 2 as 0. The head is cut from above because a side view can't show the covers swing, nor the water pass between the arches.

**`exchange` is counted, not painted.** Water and blood run past the wall in equal parcels, each with room for ten oxygens, and every oxygen is drawn. It rests on whole numbers: 0 one marked parcel of each about to come to the wall, 1 side by side, halfway, 2 both past it. `flow` runs the blood `opposite` ways, or the `same` way, which is in no fish, to compare.

Both come from one rule, that of two equal flows on either side of a wall. With N for how much the wall lets through, opposite ways pass N / (1 + N) of what the water brings, and the same way (1 - exp(-2N)) / 2. N is 4, chosen so that opposite ways pass 80 percent, what the gill is said to take. The other follows from it: 49.98 percent, the half that the sources give. An oxygen goes over where the water comes to hold one less. So:

| | Water leaves with | Blood leaves with | Where they cross |
| --- | ---: | ---: | --- |
| opposite | 2 | 8 | eight places, evenly along the whole wall |
| same | 5 | 5 | five places, all in its first third |

**A model, and the guide says so.** In a fish the blood comes back with some oxygen still in it, and water and blood don't carry equal shares, so 8 of 10 against 5 of 10 shows the principle and is not a fish's figure. How much of the water's oxygen fish were measured to take is left out: the pages that measured it refused to be read, and those read say only "over 80 percent" or "up to".

Opposite ways, the eight places are evenly spaced, and the parcels are spaced so that each oxygen goes over just as a parcel of water meets one of blood. A test follows every crossing, and at each the blood has no more than the water.

| | From a source read | Judged |
| --- | --- | --- |
| The gill | Four arches a side with two rows of filaments each, many lamellae to a filament (Wikipedia); rakers on an arch's concave margin, filaments on its convex, lamellae on both faces of a filament, pillar cells in them (a stereology of trout gills, PLOS ONE 2020) | How many of each are drawn, their angles, and where in the arch the two arteries run |
| Breathing | In by the mouth, out by the operculum (Earthguide, Scripps), which helps to pump it (Wikipedia) | That the covers are shut while the mouth is open: the two pumps out of step are in a search's extract, whose page refused to be read |
| Exchange | Over 80 percent taken (Wikipedia), or 90 (FISHBIO); half at most with both flowing one way (both) | That water and blood carry equal shares, and that the blood arrives with none. It comes back with some |
| Size | Lamellae 20 to 100 micrometers apart whatever the fish's size, about 1 mm long and 0.4 tall (Park and others, 2014) | None of it is drawn to scale, and the notes say so |

**One question's answer was widened.** "How fish breathe underwater" expected a whole fish that gulps and flares its gill covers. It now takes the gill as well, whose `breathe` does both, so a question's motions may be written as either of two, `gulp|breathe`, as its parts could be.

**Measured.** Of the 332 questions, 256 are found first: five more, the four new ones and "how fish breathe underwater". None of the body's 161 changed its answer; "where a breathing tube goes" had, while the gill was filed under "breathing", and it is now filed under "breathe" alone. The questions held out gave 60 of 85, both new ones among them, and 29 of the body's 45, as before. They were counted again after the two changes below, with nothing changed for them, and gave the same answers. No rule of the search was changed.

**A gill is no fish.** The asset was first named `fish_gill`, and a search for "fish" listed it and left the dogfish out, which a test caught. It is named `gill`, with "fish gill" among its other names, so that a question of a fish's gill finds it and a search for "fish" lists fish. Two other ways were tried and not kept. Calling the mouth the "fish's mouth" listed the gill again. Counting a word for less wherever it only qualifies a part, as is done in a species, put that right, but an amoeba's "food vacuole" then counted for less too, and "how does food get into a cell" found a gut before the amoeba.

**What read wrong, and was put right.**

- _The oxygen crossed at a slant and missed the wall._ Halfway over, each is now in it, at every whole count.
- _Water left through the fish's shoulder,_ where the last gap was drawn.
- _"Take up" among the motion's words brought the gill to roots taking up water,_ and "diffusion" put it before the cell membrane, which shows diffusion by itself. The words say only what the act is called.

**Left out.** Sharks' and rays' gills, whose flow one source says differs; carbon dioxide going the other way, and salt; why a gill fails in air; gills inside a whole fish.

## 2026-12-18: Five garden plants (#240)

Five questions asked for a potato, a tomato, an apple tree, a dandelion and a strawberry, and none was drawn. Each has a part that people commonly name wrong: a potato is no root, a strawberry's seeds are no seeds, and a dandelion's flower is no one flower. Five more questions were added before they were drawn, and two to those held out.

**What each is, and how the drawing says it.**

- **Potato.** A tuber is the swollen tip of a stolon, and a stolon is a stem. So `tubers` and `stolons` leave the buried stem and are never inside `roots`, which a test holds to, and their names say "stem". The plant grows from a `seedTuber`, its sprouts from the tuber's eyes.
- **Tomato.** The fruit is the ovary grown. Cut across it shows the ovary's wall (`pericarp`), five `locules`, and seeds in their gel.
- **Apple.** The flesh is the flower's cup, the `hypanthium`, round the ovary, which is the `core`.
- **Dandelion.** Each strap of the head is a whole flower, and one is drawn beside the head, taken out. Each makes one fruit, an achene hung by its beak under a pappus.
- **Strawberry.** The berry is the flower's `receptacle`, and the specks on it, the `achenes`, are the fruits. Cut, a bundle runs in from every one.

**One form joins, and the rest are organs.** The dandelion and the strawberry have no stem above the soil and carry their flowers on bare stalks, so they share a form, the fourteenth, `scapose`. The potato and the tomato are herbs, and the apple is a tree. What they needed besides joins Plant for any species: a compound leaf that ends in a leaflet, a wheel-shaped flower with its anthers in a cone, a head of straps, a pome, an accessory fruit, a berry's section and a tuber.

**Three motions, at rest on whole numbers.**

- `scatter` lets the wind empty a ripe head: 0 whole, 1 the first fruits away, 2 half gone, 3 a few left, 4 bare. It draws on the whole plant and on the head up close.
- `runner` is how a strawberry makes another: 0 none, 1 out over the ground, 2 a new plant in leaf at its second node, 3 that plant rooted, 4 the runner withered and the plant on its own.
- `grow` on the cut fruit of an apple or a strawberry follows it from its flower: 0 the flower cut open, 1 its petals fallen, 2 swollen, 3 ripe. The same parts keep their names all the way, so what becomes the flesh can be pointed at in the flower.

An apple tree also keeps its year: blossom in spring, with the middle flower of each cluster first, fruit through the summer, ripe by autumn, some of it on the ground.

| | From a source read | Judged |
| --- | --- | --- |
| Potato | Size, leaf and leaflets, flower, berry, 10 to 15 eyes on a small tuber, lenticels, roots to 40 to 50 cm (PROSEA); when it sprouts, sets tubers and yellows (EOS Data Analytics); height (Go Botany) | Eight tubers of 9 by 6.4 cm, a stolon's length of 13 cm, the planted tuber's depth, every color but the flower's |
| Tomato | Leaf, leaflets, flower, fruit (Kwantlen Polytechnic University); leaflets irregularly toothed and lobed (Flora of New Zealand); anthers in a cone, flowers to a truss (Wikipedia); pericarp, locules, columella, gel (University of California, Davis) | Where the trusses sit on the stem, five seeds to a locule, how deep its teeth are cut, the roots' reach |
| Apple | Size, leaf, flowers to a cluster, stamens, styles, five carpels with two seeds each, the calyx still on, when it flowers and ripens, main roots in the top 50 cm (Canadian Food Inspection Agency); petals, stalks, fruit (Flora of New Zealand) | The crown's shape, how many fruits show, how many fall |
| Dandelion | Leaf, stalk, bracts, straps, achene, beak, pappus (Go Botany); 120 to 200 flowers a head, all alike (Vijverberg and others, 2021); taproot, head shut after a day (University of Missouri); heads shut at night, bracts bent back (Wikipedia) | The order the fruits leave in, and how they spread on the wind |
| Strawberry | Size, leaflets, flower (North Carolina State Extension); stamens, pistils, the first flower the largest, roots in the top 15 cm (Manitoba Agriculture); the receptacle and its bundles (Cal Poly Strawberry Center); the new plant at the second node (Li and others, 2025); runners rooting (University of Minnesota) | A runner's length of 25 cm, when it withers, how deep its teeth are cut |

**Where the sources differ.** How much of an apple's flesh is the flower's cup is argued. The University of Illinois gives the flesh outside the core to the hypanthium and what is inside it to the carpels, and a lecture of Southern Illinois University's gives the hypanthium a small part. The drawing takes the first, with the ovary's edge as the line round the core, where the Canadian agency puts a capsule of five fused carpels.

**No figure was made up to fill a section.** The seeds' coats, the leaves' tissues and the stems' bundles of the five were measured in none of the sources read, so those cuts are refused with what can be cut instead.

**One question's notation was put right.** "Apple tree through the seasons", written before the apple was drawn, asked for `season` without a value. The measure tries a bare name with stand-in values, and a season is none of them, so no tree could have passed. It asks for `season=autumn` now, as the other question of the seasons does. Without that it would be counted as drawn without a motion, and the count would be 282.

**Measured.** Of the 353 questions, 283 are found first: ten more, the five that had waited and the five new ones. No other answer changed, nor any of the body's 161. The questions held out gave 70 of 95, both new ones among them, and 29 of the body's 45, as before. No rule of the search was changed. A test had "daisy family" find the sunflower first. It finds two now, the dandelion and the sunflower, and the test asks for both.

**What was here is as it was.** The parts new to Plant took names no other plant draws with, after a test caught an aloe, a sunflower and a rose each listing a part it had not been given. No plant that was here has a new version.

**What read wrong, and was put right.**

- _The potato's and the tomato's leaves turned upward and closed on themselves,_ because a compound leaf was a pea's, which climbs. One that ends in a leaflet arches out and down, and less near the soil.
- _A dandelion leaf's veins ran out over the gaps between its teeth._ The midrib alone is drawn.
- _The strawberry's petals were one gray disk._ Pale petals keep their own color, and an edge tells each from the next and from the page.
- _An unripe strawberry went through orange._ It goes from green to white, then red.
- _A fruit turning over on its stalk was still tilted at 2._ It is settled at every whole number.
- _A strawberry's achene had a dandelion's ribs, teeth and parachute._
- _Each leaf of the strawberry plant read as one round blade._ Its three leaflets were each turned to the eye alone, and two folded over the third. They lie in one plane now, and the plane is turned: a plane foreshortens and can't fold. A test holds that no leaflet covers another of its leaf, and that all three show on at least seven leaves in ten, the daughter plant's too. Each leaf is a little lighter than the one behind it.
- _The tomato wore a potato's leaves,_ because its teeth were too shallow to see on the whole plant. A leaf may give its teeth a depth (`toothDepth`). Each tooth is then a point of the outline rather than a wave sampled along it, so none is lost however small the leaflet, and the outline runs straight between them, since the curve drawn through other outlines rounds a tooth. Plants that give no depth are drawn as before.
- _The teeth of a strawberry's leaflet stopped short of its tip._ They are set along the edge now, ten a side and one at the tip. One variety's end leaflets have 19 to 25, 21 on average (U.S. Plant Patent 30,492). The tooth at the tip is smaller than its neighbors, which reach past it, as on the wild strawberry that is one of its parents (Go Botany).
- _The fruits blown from the dandelion's head piled into a thicket beside it._ About nine are in view together, the longest gone the farthest, each at a height far from the last one's. A test holds every two farther apart than a parachute is wide.

**Left out.** A potato's tissues and its starch. How the bracts and the pappus open and close with the damp.

## 2026-12-18: From pollen to seed (#240)

"How does a flower make a seed" had no drawing. Plant cut flowers open and grew seedlings, and the apple's cut fruit began at its flower, but pollen never landed and nothing joined an egg. Five questions were written first, and two held out.

**Two steps, kept apart.** Pollination is pollen landing on a stigma. Fertilization is a sperm cell joining an egg, days later and at the other end of the style. `pollen` counts from one to the other, at rest on whole numbers:

| `pollen` | What has happened |
| ---: | --- |
| 0 | The flower is open |
| 1 | Pollen is on the stigmas: pollination |
| 2 | Its tubes have grown down the styles |
| 3 | A tube is in at each ovule and has let out its two sperm cells |
| 4 | One has joined the egg, the other the central cell: fertilization |

**It joins `grow`.** The apple's cut flower is the first stage of its cut fruit, so `pollen` is followed there (`"organ": "fruit"`, `"section": true`), and from 4 the fruit's `grow` goes on. The egg becomes the embryo, a ball of cells (1), then a heart (2), then two seed leaves (3). The central cell becomes the endosperm, which the embryo uses up. The ovule becomes the seed and its integuments the seed coat, while the ovary becomes the core. `grow` above 0 is refused before `pollen` is 4.

**One ovule is drawn twice.** An egg is far too small to see in a flower drawn whole. A ring marks one ovule and two lines lead to it drawn again in a lens, `ovuleClose`, which turns over with the fruit as it comes to hang. The box is the same at every stage. Without `pollen` the cut is drawn as it was, with no lens, to the last digit at eight stages from flower to ripe.

**Any pome can have it.** `pollen` is refused, with the reason, of a plant whose ovary does not lie in its flower's cup. The pea's and the strawberry's flowers, cut open, are the next that could take it.

| | From a source read | Judged |
| --- | --- | --- |
| The steps | Pollination and fertilization as two processes; an apple's tubes past the styles' base by 72 hours and at the ovules in 5.5 to 7 days (Roeder and others, 2021); down the style into an ovule, and the egg and the polar nuclei fertilized (Canadian Food Inspection Agency) | How many grains land and how many of their tubes arrive |
| The ovule | Its stalk, coats, opening and nucellus, and a sac of seven cells with eight nuclei, the egg between two synergids at the opening and three antipodals opposite (Wikipedia); the tube in at the opening, what each sperm cell joins, and what each part becomes (LibreTexts) | That an apple's sac is laid out as flowering plants' generally are; every color; every size, since pollen, tubes and cells are all drawn much larger than life |
| The embryo | A heart, in plants with two seed leaves (Lumen Learning) | The ball before it and how the two seed leaves fill the pip, and which of the fruit's stages each falls in |

**Search.** One rule is new. "How does a flower make a seed" tied ten plants that have flowers and seeds, and the apple was the last of them. "Make" was no word to find, since every organ makes something. Now, of answers that score alike, one that shows a thing forming comes before one that only has it. It breaks ties and changes no score. Of all the questions, the body's too, it moved this one alone. It stands beside the rule for what is asked to move ("how the diaphragm moves"): each was turned off in turn, and each moved only its own question.

**Room in the guide.** figures/plants was at 24,988 of 25,000 characters, most of it Plant's own description. What belongs to one form went to that form's page, word for word: the measures only a kelp, a vine, an epiphyte, a rosette or a pseudostem herb takes, and the keys only it draws, which replace a shorter list each page had. The page is at 19,693 and points to them. figures/trees has the pollen, at 7,404.

**Measured.** Of the 369 questions, 301 are found first, the five new ones among them. The questions held out give 76 of 103, with both new ones, and were read once, after the rule was settled. The body's are as they were, 146 of 168 and 29 of 45.

**Left out.** What carries the pollen, and the other tree it must come from: most apples can't use their own pollen, which the guide says. Why a grain of the wrong variety fails. Pollen forming in the anther, and the egg in the ovule.

## 2026-12-18: Water up a plant, and why it wilts (#240)

A plant could droop (`wilt`), and nothing showed why. Nor did anything show water climbing it, or a stoma opening. Six questions were written first, and four held out.

**Three lenses on one line.** `water` follows one path up the whole plant, from a root's tip to a leaf, as a blue line, and draws three places on it again far larger, since none could be seen in a plant drawn whole:

| Lens | What it shows |
| --- | --- |
| `rootClose` | A root hair among grains of soil and the water that clings to them, and the way in to the xylem |
| `stemClose` | The xylem: dead, hollow cells, and the water in them one unbroken column |
| `leafClose` | A stoma and the leaf above it: water leaving the wet walls of the cells as vapor, and carbon dioxide coming in |

`water` is a count. The column moves one molecule on from one whole number to the next, so the picture at each is the same and a story may rest on any. Every broad-leaved plant takes it: herbs, trees, shrubs, those whose leaves rise from a crown, and the pitcher plant up its support. Grasses, cacti, needles, traps and plants in water refuse it and say why. The path keeps to one leaf as the plant grows or droops.

**Why it wilts, in order.** `wilt` drives all of it, so a story can't show a limp plant with its stomata open. The soil dries first, then the stomata shut and the column stops, then the cells lose the water that held them firm and the plant droops. Back to 0 waters it. The lenses' cells keep their places and only shrink, and the column never breaks, which it can in life. A tree or a shrub hardly droops, as before, and its lens alone shows it dry.

**The stomata's trade.** `stomata` shuts them by hand, and night shuts them too. Vapor then gathers inside and carbon dioxide waits outside: saving water also stops the leaf's supply for making sugar. `"organ": "stoma"` draws one face on, potassium going into its guard cells and water after it.

**What people miss** is in the guide: the plant spends no energy lifting the water, since what evaporates at the top pulls the rest up. The guide sends a story from here to a plant cell's `osmosis`, and that page sends one back.

| | From a source read | Judged |
| --- | --- | --- |
| The climb | From root hairs through the xylem, pulled by what leaves the leaf, no energy spent by the plant (OpenStax); molecules holding to one another in cells that are dead, and evaporation into the leaf's air spaces (LibreTexts) | Which root, stem and leaf are followed; how many columns, molecules and cells are drawn, and every size in a lens |
| The stomata | Potassium in, water after it, and the cells bowing apart (Wikipedia, "Stoma"); shut at night (LibreTexts); water traded for carbon dioxide (OpenStax) | How wide they open, how many ions, the colors |
| Wilting | A loss of the pressure in the cells (OpenStax); the stomata shut when the roots can't keep up (Wikipedia, "Transpiration") | Where along `wilt` each step falls and how far the cells shrink |

**Search: one rule for ties.** "What do stomata do" tied many plants that have stomata, and one whose stomata only lie there came first. Two rules for ties stood already: a drawing that shows a thing forming comes first for how it is made (the pollen's), and a still figure comes before one that moves unless the question is about its motion (the eye's). A third, for a drawing that moves what is asked about, pulled the other way from the eye's. They are one rule now (`suits`). Of answers that score alike, one whose motion is what the question asks about comes first, then one that doesn't move, then one that moves something else.

Each was turned off in turn. Without the pollen's, "how does a flower make a seed" is lost, and without the stomata's, "what do stomata do". The eye's moved no question in either measure, and its own, "what is a cataract", still finds the still eye under the one rule. The one rule answers every question of both as the three did. The eye's took half a point from a figure's score, and now nothing does. Asking how a thing moves ("how the diaphragm moves") stays a rule of its own that adds to the score: as a tie it lost that question and "how do muscles move bones".

A first attempt at the stomata added to the score: it lost "structure of the cell membrane" and was dropped. So did "climb" among the words for `water`, which put an oak before the squirrel for "how squirrels climb trees".

**One question was changed.** "Why do plants wilt" was written when only a plant cell could answer it, and asked for that cell's wall and `osmosis`. It is asked of a plant, so it now asks for a plant that wilts and shows its stomata and the water in its soil and cells. It was not answered first under the old wording either.

**Measured.** Of the 387 questions, 323 are found first, from 316 of 381: the six new ones and the one changed. The held-out questions give 84 of 116, with three of the four new ones, and nothing was tuned on them. The fourth, "why do leaves lose water", finds the plant cell first. The body's are as they were, 156 of 178 and 29 of 45.

**Left out.** The pressure roots push with at night, the waterproof band around the root's core, the phloem's sugar going down, an air bubble breaking a column, and the point past which watering does not save a plant, which the guide says in words.

## 2026-12-18: How a leaf makes sugar (#240)

Photosynthesis had no drawing: a cut leaf showed its chloroplasts, and a plant cell the grana in them, and nothing happened in either. Six questions were written first, and four held out.

**A component of its own.** `Photosynthesis` draws two sizes. `leaf` is a leaf cut across, with the light over it, the vein that brings water and takes sugar, and the stoma its gases pass through. `chloroplast` is one cut open. It is an asset of the `cell` kind, with the Gene Ontology's term for a chloroplast, as the other places inside cells are. A plant cell, which is drawn already, goes between the two, and the guide says so.

**One count, the same atoms.** `make` runs from 0 to 4 in both, so a story can change from the leaf to the chloroplast at any count:

| `make` | What has happened |
| ---: | --- |
| 0 | Water is in the vein and carbon dioxide under the leaf |
| 1 | Both are in, the water in the thylakoids |
| 2 | Light has split the water: its oxygen is paired, its hydrogen is on NADPH, and ATP is charged |
| 3 | The oxygen has gone, and the carriers and the carbon dioxide are at the Calvin cycle |
| 4 | A sugar is made and on its way out, with three new waters left behind |

**The oxygen comes from the water, and the picture shows it.** Every atom is drawn, and an oxygen atom keeps the color of where it came from: blue from water, red from carbon dioxide. All the oxygen that leaves is blue, and the sugar's is red. The numbers are the smallest that come out whole: 3 carbon dioxide and 6 water give one sugar of three carbons, 3 oxygen and 3 water, by way of 6 NADPH and 9 ATP. A test follows all 27 atoms, so that none is lost, none jumps and no red one leaves as oxygen.

**Why leaves are green** is in the leaf's view: white light comes in, its red and blue are taken and its green given back.

| | From a source read | Judged |
| --- | --- | --- |
| The steps | Water used and oxygen let go at the thylakoids, sugar built in the stroma, two waters to an oxygen, 9 ATP and 6 NADPH to a sugar of three carbons, red and blue light taken and green not (OpenStax, 8.1 to 8.3); three waters given back (Wikipedia, "Calvin cycle"); the oxygen traced to water with oxygen-18 (Wikipedia, "Sam Ruben") | Five stops, when in reality all of it runs at once; which of the sugar's atoms comes from where, by the net count and not each step's chemistry |
| The chloroplast | Two membranes, the stroma, thylakoids stacked in grana (OpenStax); a lens 3 to 10 micrometers across and 1 to 3 thick, with starch grains (Wikipedia) | Few grana, the one followed drawn several times too large; five thylakoids in it where 10 to 20 is usual; every molecule's size and every color |
| The leaf | Palisade cells above spongy ones, xylem above phloem, stomata mostly underneath (Wikipedia, "Leaf") | How many cells, and that the molecules go to one of them |

**Search.** Five of the six are found first. "How a leaf makes food" is too, which found a plant cell before; its question now takes either this or a cut leaf. "Why are leaves green" still finds plants that have leaves, which are "green plants" by their taxon, a quarter of a point or more ahead. No rule was added for it. "How plants make food" is one of the asset's plain names. "Chloroplasts" alone found the plant cell, and finds this now: one cut open, before a cell that holds some. The test that said otherwise was changed with it.

**Measured.** Of the 396 questions, 333 are found first, from 327 of 390. Of the four held out, only "what do plants do with sunlight" is. "Photolysis of water in photosystem II" finds it fifth, and "do trees make oxygen" and "why do plants need carbon dioxide" find plants and not this. Nothing was changed for them. The held-out questions have been measured five times over this section and the one before, once when each subject was drawn and once after each of three rebases. The test of these totals reads them at every gate too. The body's are as they were, 194 of 232 and 25 of 48.

**The old catalog's column was wrong by eight.** Five questions about a cell in salt water, and three held out, were counted as drawn without a motion before this measure began. There was no plant cell or red blood cell in the library then, so they were not drawn. The tables above now count them so, from a run of every question on the catalog of that day.

**Left out.** The two photosystems and the chain between them, ATP synthase, RuBisCO and the cycle's own molecules, a leaf in the dark (the guide says the cycle stops), the plants that take carbon dioxide in by night or fix it first in other cells, and the sugar's phosphate.

## 2026-12-18: an entry's conditions (#240)

A part of an entry in the search index can carry `conditions`, the names of what commonly goes wrong with it ("carpal tunnel syndrome"). The asset does not change. As with `classes`, they are looked up by the part's FMA terms when the index is built, in a generated table (`scene/src/conditions.ts`), and not for the bones another system is drawn on, nor, in a figure of the nerves alone, for what the nerves run among. Their words join the full-text index's terms column, and the ranking counts one only when a query has its whole name. The rule for what is in the table, and its sources, are in notebooks/anatomy.md, "Conditions".

`INDEX_FORMAT` goes to 6, and the table is in the local index's key. Hosted, the entries that gain conditions differ, so the next deploy writes them again.

## 2026-12-18: a neuron and its synapse (#240 step 7)

The first of the body's own cells. "How nerves carry signals" was a question with no answer, and it takes two pictures: a neuron whole, and the place where one hands its signal on.

**Two forms on Cell.** A neuron's architecture is none of the six: a cell body with processes growing from it, and other cells wrapped round the longest. So `neuron` is a form. `synapse` is another, which is no whole cell but a view of two where they meet. Both keep Cell's contract: organelles as counts (`dendrites`, `myelin`, `terminals`, `receptors`), one palette by part, places found from the seed, and motion counted at rest on whole numbers. The synapse is known by a Gene Ontology component, GO:0045202, where a whole cell has a Cell Ontology type.

**The signal is a state.** `signal` counts the places an action potential is made anew: rest, the start of the axon, each node, the terminals, and rest. The count follows the sheaths, so a neuron drawn with three has two nodes to stop at. Between two stops only the current moves, inside the axon, and the membrane under the sheath stays dark. That is what "jumps" means, and what a light sliding along the axon gets wrong. With `myelin` 0 the membrane fires all the way. Before the first stop the dendrites carry theirs to the cell body, which is passive, so it is drawn as current and not as a spike.

**The release is a state.** `release` steps 0 rest, 1 calcium in, 2 vesicles open into the cleft, 3 the transmitter bound and sodium entering, and 4 is rest again. The membrane a vesicle brings is drawn in again at the terminal's side as a new vesicle, so the count holds and the cycle closes.

**Cited.**

| what | source |
|---|---|
| the hillock and initial segment; one Schwann cell to one stretch of one axon, its nucleus a bulge on the sheath's edge; a stretch of myelin 1 to 2 mm long, 100 to 1000 times its axon's breadth | OpenStax, _Anatomy and Physiology 2e_, 12.2 |
| the spike made at the start of the axon and anew at each node; with no myelin, on without a jump, and slower | the same, 12.4 |
| graded potentials in the dendrites, added at the start of the axon | the same, 12.5 |
| a node about 1 micrometer long, with the sodium and potassium channels; the order of a release, and how the cleft is cleared | OpenStax, _Biology 2e_, 35.2 |
| a cell body 4 to 100 micrometers across, its nucleus 3 to 18; a motor neuron's axon over a meter | Wikipedia, "Neuron" |
| Nissl bodies in the cell body and dendrites, none in the axon or its hillock | Wikipedia, "Nissl body" |
| about 200 vesicles in a terminal, about 10 docked | Schikorski and Stevens, 1997 (its abstract) |
| a vesicle 39.5 nm across; a cleft of 20 to 40 | Wikipedia, "Synaptic vesicle" and "Chemical synapse" |

**Out of scale,** and the guide says so:

- The axon is about three cell bodies long, where a motor neuron's is thousands. A sheath is 3 times as long as its axon is wide, not 100 to 1000, and a node is a fifth of a sheath. In life nodes lie far apart.
- The dendrites reach less than a cell body out, where they reach a few hundred micrometers.
- The signal is at one node at a time. In life several fire at once.
- 16 vesicles of about 200, 3 docked of about 10. The cleft is to the vesicles' scale, 33 nm to their 39.5. Membranes, channels, receptors and ions are far too large.

_Judged, with no source found:_ the dendrites' number and forking, how thick the sheath is to its axon, the shape of the terminal, how many channels and receptors, the time between one step and the next, and every color.

**Labels cost no more than the animal cell's.** Drawn with the organelles as the animal cell has them, a neuron had 24 parts to name and took 12.1 s of processor time to label. Its nucleus is a tenth of the drawing across and can't show its pores, nor a mitochondrion its cristae, so in a neuron each organelle is one part. That leaves 16. A dendrite's outline then lost every other point, with no change to the eye.

| every part labeled | labels | marks | processor time |
|---|---:|---:|---:|
| animal cell | 24 | 522 | 4.6 s |
| neuron, at rest | 16 | 318 | 3.6 s |
| neuron, at its second node | 17 | 346 | 4.5 s |
| synapse, at rest | 18 | 389 | 1.3 s |
| synapse, its receptors open | 20 | 415 | 1.3 s |

**What read wrong, and the fix.**

- Where the signal's light lay over a membrane, the membrane's label ended on the light. A synapse's light now runs along the inner face of the membrane, and a neuron's terminals light within theirs.
- The empty vesicles stood clear of the side they came from. They bulge in from the membrane and nip off.
- New vesicles were larger than the stored ones, which had been drawn smaller to fit. All are one size now.

**Search.** One rule joined the scorer. A word for one of the body's systems ("nerves") was met only by a figure of that system, so no cell could answer it. It is now also met by one of the body's cells whose drawing does that work, by the words its motion is found by. An animal's motions don't count, as its breathing is its own: without that, "where a breathing tube goes" found a whale. "How nerves carry signals", "action potential", "myelin" and "nodes of Ranvier" find the neuron first, "synapse" and "neurotransmitters" the synapse, and "nerves" still the nerves' figures.

**Left out.** Other shapes of neuron (bipolar, pseudounipolar). An oligodendrocyte, which wraps several axons. Potassium leaving, which ends the spike. A synapse that inhibits, and one on a muscle.

## 2026-12-18: blood, muscle and an epithelium (#240 step 7)

The rest of the body's own cells that people ask for: six assets, two new components, and two counted states.

**Which are Cell's, and which are not.** Cell draws an outline with organelles placed in it. A drawing is a form of Cell when that still says what it is.

| drawing | drawn by | why |
|---|---|---|
| red blood cell | Cell, a new form `disk` | one cell in its outline; its architecture, a dimpled disk with nothing in it but hemoglobin, is none of the others' |
| lymphocyte | Cell, `round` | an animal cell whose nucleus nearly fills it: data only |
| neutrophil | Cell, `amoeboid` | it crawls and feeds as an amoeba does; its lobed nucleus and its granules are counts |
| muscle fiber, sarcomere | `MuscleFiber`, its own | its form is a lattice repeated along its length, and the lengths of filaments and how far they overlap; an outline and its organelles are the least of it |
| epithelium | `Epithelium`, its own | it is several cells, and what it shows lies between them: the junctions in their order, and the membrane all stand on |

The fiber and the sarcomere are one component because one lattice draws both: the fiber's bands are the sarcomere's, at another scale, and one `contract` moves both alike. All three components' assets are of the kind `cell`, so "cells" finds them. The sarcomere is a part of a cell, as the synapse is, and is known by its Gene Ontology component, GO:0030017.

**Engulfing is one state.** `engulf` steps any amoeboid cell: 1 its prey against it, 2 its pseudopods round it, 3 closed in a vacuole, 4 its lysosomes emptied into that vacuole, 5 at rest again. The cup is the cell's own outline drawn on round the prey, so when it closes, the vacuole's wall is what was the cell's surface. An amoeba's prey is a ciliate and a neutrophil's a bacterium, each at the cell's own scale: a ciliate is longer than a neutrophil, and is refused in words. The box grows to hold the prey, smoothly, and shrinks back.

**Contraction is one state.** `contract` is 0 relaxed, 1 the calcium out, 2 shortened, 3 relaxed again. In the fiber the signal runs along the membrane and down the T tubules before 1. In the sarcomere the calcium binds, the tropomyosin moves aside, the heads take hold, and from 1 to 2 each swings and takes hold again three times at its own moments. A test holds the length of every filament drawn, thick and thin, at 61 places through it, and the A band's width with them; the I bands and the H zone narrow by exactly what the sarcomere shortens.

**Cited.**

| what | source |
|---|---|
| a red blood cell 7 to 8 micrometers across, with no nucleus and few organelles; about 300 million molecules of hemoglobin | OpenStax, _Anatomy and Physiology 2e_, 18.3 |
| 6.2 to 8.2 across, 2 to 2.5 thick at the thickest and 0.8 to 1 in the middle; a net of proteins under its membrane | Wikipedia, "Red blood cell" |
| a neutrophil's two to five lobes; a small lymphocyte 6 to 9 micrometers across, mostly nucleus | OpenStax, 18.4 |
| a neutrophil 12 to 15 across in a smear; about 200 granules, a third of them azurophil | Wikipedia, "Neutrophil" |
| its granules empty into the phagosome | Yin and Heit, 2017 |
| an amoeba fed on the ciliate _Tetrahymena_ | Pushkareva and others, 2019 |
| the cup, the phagosome, and the lysosomes that join it | Wikipedia, "Phagocytosis" and "Phagosome" |
| thick filaments 1.66 micrometers and thin ones 1.30, and sarcomeres of 2.44 to 3.33 at work, in a human forearm | Lieber, Loren and Friden, 1994 |
| the bands and what each is made of; triads; the order from the signal to the pull, and back | OpenStax, 10.2 and 10.3 |
| T tubules where the A and the I bands meet | Wikipedia, "T-tubule" |
| the epithelium's layers, its junctions and what each does | OpenStax, 4.2 |
| about 200 million microvilli to a square millimeter | OpenStax, 23.5 |
| a microvillus 1 micrometer by 0.1; the junctions' order; 2 nanometers between cells at a gap junction and 30 at a desmosome | Wikipedia, "Intestinal epithelium" |
| a microvillus's core of 20 to 30 filaments, and the terminal web | Wikipedia, "Microvillus" |

**Out of scale,** and the guide says so:

- The blood's cells and their prey are to one scale. Their granules and the hemoglobin are too large and too few: 42 granules of about 200, 150 molecules of about 300 million.
- Along a sarcomere the filaments are to scale. Across it nothing is: filaments 6 to 17 nanometers thick are drawn about 10 times that, and far apart.
- A fiber is up to 100 micrometers across and has thousands of myofibrils, where five are drawn, each with sarcomeres about a third of the drawn fiber's breadth long. Its length is cut short at both ends. It thickens as it shortens by as much as keeps its volume.
- An epithelial cell bears ten microvilli in the section. They, the junctions and the basement membrane are far too large.

_Judged, with no source found:_ a red blood cell's profile between its rim and its middle; the lobes' shapes and the strands; how deep the cup's fold is; the middle of a thick filament that bears no heads (0.18 micrometers); how many heads, how far each swings and how many times; a sarcomere's lengths at rest and shortened, within the cited range; an epithelial cell's height over its breadth; the lysosomes' number; and every color.

**Labels cost less than the animal cell's.** Every part of each labeled, at once, on one machine:

| every part labeled | labels | marks | processor time |
|---|---:|---:|---:|
| animal cell | 24 | 522 | 5.8 s |
| red blood cell | 5 | 97 | 0.2 s |
| lymphocyte | 17 | 339 | 2.0 s |
| neutrophil, its cup open | 13 | 315 | 3.4 s |
| neutrophil, its prey closed in | 13 | 311 | 2.0 s |
| amoeba, its prey closed in | 12 | 238 | 1.3 s |
| muscle fiber, its calcium out | 16 | 385 | 2.9 s |
| sarcomere, shortened | 11 | 153 | 2.2 s |
| intestinal epithelium | 21 | 431 | 3.6 s |

An organelle too small to name the parts of is one part, as in the neuron.

**What read wrong, and the fix.**

- The light in a T tubule covered it, so the tubule's label ended on the light. The light lies round each tubule now, which brightens.
- The strands between a neutrophil's lobes cut pale streaks in them where they crossed, wound the other way in one path. They are paths of their own.
- A red blood cell's cut edge was drawn as cytoplasm, so "cytoplasm" ended on the membrane.
- The actin in a microvillus was the terminal web's, and covered the microvillus. It is the microvillus's own down to the cell's surface.

**Search.** Two rules joined the scorer. Cells that answer alike tied, so a red blood cell came before an animal cell for "cell", and an epithelium for "lysosome". Now of several of a kind that answer alike, one that people call by the kind's word alone comes before one that is a sort of it, so the six whole cells come first. And what is asked by one of its plain names, whole, gains a little over what has those words here and there: "T cells" found a muscle fiber, for its T tubules, before a lymphocyte. An asset's parts are those drawn where its states rest, so the lysosomes that gather at an amoeba's prey on the way from one step to the next are drawn and not listed. "How muscles contract" finds the two drawings that do it; "muscles" still finds the muscles' figures. The anatomy questions' measure is as it was: 131 found, 13 with another first, 10 without a part and 7 not drawn.

**A cell that feeds stays where it was placed.** A node is centered on its box, and a meal comes to one side, so a box that grew on that side alone slid the cell the other way as it fed. The box takes the meal's room on both sides of the cell's own middle, and a test holds the nucleus to its place through every step. The other states, measured the same way, as how far what does not move is carried in a scene, in the drawing's own units (a cell is about 2 across):

| state | what is carried | how far |
|---|---|---:|
| a signal, a release, a crawl, a stroke, a beat | nothing | 0 |
| a muscle fiber shortening | its middle | 0.005 |
| a round cell dividing | its middle | 0 |
| a rod dividing | its middle, its flagella being on one side | 0.15 |
| a yeast budding | the mother, to the left as the bud grows on her right | 0.78 |

The rod and the yeast are older drawings whose rests would move if their boxes changed, so they stay as they are.

**The amoeba changed,** as it can take its prey in now: its new version follows the old, which stays kept. At rest it draws as it did.

**Left out.** Monocytes, eosinophils, basophils and platelets. Heart and smooth muscle. The synapse of a nerve on a muscle. ATP, whose splitting cocks a head. Squamous, cuboidal and layered epithelia, goblet cells, cilia, and what an enterocyte takes up.

## 2026-12-18: viruses, and how one infects a cell (#240 step 7)

`Virus` (`scene/src/virus.ts`, the virus itself in `virus-draw.ts`, the infection in `virus-infect.ts`) draws five: bacteriophage T4, an adenovirus, a coronavirus (SARS-CoV-2), influenza A and HIV-1. Each is drawn cut open, whole, and infecting its cell. It says how a virus is built and how it gets into a cell and out, at the level of a school textbook, and nothing of how one is made to spread or to do harm.

**What chose them.** Twenty-five questions were added to the measure, and seven to the questions held out, before anything was drawn: the parts of a virus, what a coronavirus's spikes do, how the flu gets into a cell, how HIV infects a T cell, the lytic cycle, how big a virus is beside a cell, whether one is alive. The five are the fewest that answer most of them, and between them they take every way in and out a textbook names.

**A component of its own, with three forms.** Cell draws an outline with organelles in it, and a virus has none: it is a genome in a shell of protein. How the shell is built is the form.

| form | built as | drawn as |
|---|---|---|
| `icosahedral` | twenty faces of hexons, `edge` steps from corner to corner, a penton and a fiber at each corner | adenovirus |
| `enveloped` | a ball of membrane with spikes in it, counted by kind, round a core: beads on a strand, rods, or a cone | coronavirus, influenza, HIV |
| `phage` | a long head on a tail that contracts, on a baseplate with fibers | T4 |

An icosahedron is worked out in three dimensions and seen down one of its edges. Four of its corners lie in the plane it is cut in, so its outline cut is its outline whole. A sphere's spikes are counted over the whole of it, and as many show at its edge as a section through so many would pass: 9 of a coronavirus's 26, 33 of influenza's 350.

**Its kind is `virus`,** in the `rig` family, with its NCBI taxon. Its parts carry the Gene Ontology's ids for a virion and for a host cell's parts.

**Infecting is one state.** `infect` is 0 near the cell, 1 attached, 2 entered, 3 copied, 4 the new ones leaving. How each does it is its build's `life`:

| | enters | copied in | leaves |
|---|---|---|---|
| T4 | injects its DNA | the cytoplasm, the cell's own DNA cut up | the cell bursts |
| adenovirus | taken in by the membrane, and let out of the vesicle | the nucleus | the cell breaks |
| coronavirus | its envelope fuses with the membrane | the cytoplasm | carried out in vesicles |
| influenza | taken in by the membrane, and fuses there | the nucleus | buds |
| HIV | its envelope fuses with the membrane | the nucleus, its RNA made into DNA and set in the cell's | buds, and then matures |

A bud and a pit are the cell's own membrane drawn on round the virus, as the cup is in `engulf`. An envelope that fuses becomes part of the membrane, and its spikes stay in it.

**Nothing drifts.** A node is centered on its box. With `infect` given the box is the cell and the room round it, the same at every step, and without it the box is the virus, the same cut and whole. A test holds the nucleus, the chromosomes and the bacterium to their places at 41 places through every one's infection, and the frame with them. An adenovirus's cell has a nucleus that swells as it fills with new ones, about a middle that stays.

**Cited.**

| what | source |
|---|---|
| T4's head 115 nanometers long and 85 wide; its sheath 92.5 by 24, contracted 42 by 33; its tube 9 across; its baseplate 27 high and 52 across; six long fibers of 145; the order in which it lands, contracts and injects | Yap and Rossmann, 2014 |
| 100 to 150 new T4 from a cell, in about half an hour | Wikipedia, "Escherichia virus T4" |
| an adenovirus 95 nanometers from corner to corner, 240 hexons, 12 pentons, fibers of about 30 | San Martín, 2012 |
| how an adenovirus enters, where it is copied and how it is let out | Wikipedia, "Adenoviridae" |
| a coronavirus's envelope 65 by 86 by 97 nanometers; 26 spikes, leaning about 40 degrees; 30 to 35 units of RNA and protein 15 across | Yao and others, 2020 |
| its spikes 20 nanometers long; its life in the cell | Wikipedia, "Coronavirus" |
| influenza 120 nanometers across on average; about 300 hemagglutinin and 40 to 50 neuraminidase, 14 and 16 long; eight rods up to 110 long | Harris and others, 2006 |
| its eight segments' lengths, 890 to 2,341 bases; its ion channel | Wikipedia, "Influenza A virus" |
| HIV 134 nanometers across with one core; its cone 119 by 60 | Briggs and others, 2003 |
| about 14 spikes on each | Zhu and others, 2006 |
| its two copies of RNA, its three enzymes, and its life in the cell | Wikipedia, "HIV" |
| attaching, entering, copying, assembly and leaving | OpenStax, _Biology 2e_, 21.2 |

**Out of scale,** and the guide says so. Alone, a virus's size, spikes, shell, cone and tail are to one scale. Beside its cell it has to be far too large: at its own scale a coronavirus would be a dot a hundred and sixty-seventh of the cell's breadth. `largerBy` works out how far, and a test holds the guide to it:

| | across, or long | its cell | a cell is as broad as | drawn too large by |
|---|---:|---:|---:|---:|
| T4 | 235 nm long | _E. coli_, 2 µm | 9 laid end to end | 2 |
| HIV | 134 nm | a lymphocyte, 8.5 µm | 63 | 9 |
| influenza | 120 nm | 15 µm | 125 | 17 |
| adenovirus | 95 nm | 15 µm | 158 | 21 |
| coronavirus | 90 nm | 15 µm | 167 | 23 |

Four to six new viruses leave where in life there are hundreds or more. Of 30 to 35 units on a coronavirus's RNA 17 are drawn, and the genome is far shorter than life in every one: T4's DNA is hundreds of times as long as its head.

_Judged, with no source found:_ a membrane 4.5 nanometers thick; how deep a hexon is; how broad the spikes are and their outlines; how many hemagglutinin stand together; where in a cell each thing happens, how many new ones are shown, and the moments between two steps; a 15 micrometer animal cell for the three that infect the airways; and every color.

**Labels cost less than the animal cell's** (24 labels, 522 marks): at most 14 labels and 263 marks, in about a quarter of its time or less.

**What read wrong, and the fix.**

- Influenza's eight rods lay in a heap and could not be counted. They stand in two rows, the back one seen between the front, and the strand on a back rod stops where a front one covers it.
- A phage's long fibers stuck out through the walls of the cell it was made in. They lie folded along the tail until it is out.
- The coronavirus's RNA was gone between its core's coming apart and the first copies. It comes free where it stands, and a test finds every virus's genome somewhere at each place between.
- Ribosomes were left floating in the pit a virus is taken in by. None is drawn on its way in.
- HIV's two strands of RNA made one solid blob. They lie one below the other.
- A spike seen from the front covered one seen from the side at the edge of a sparse envelope. Each place at the edge is drawn once.

**Search.** Three changes, one of them a rule. A species gains when it is named in a question, and a cell or a virus did not, as the rule asked for the kind `species`; it asks now for anything a component draws. By it "structure of a bacteriophage" is the phage's and no longer the placenta's, a virus is found by "flu", and no first answer about the animals, the plants or the cells is lost. "Viral" asks for a virus. Only a phage's cycle is called lytic, and only an envelope buds. The parts of the cell a virus is drawn in are called the host's, and "cell", "organelles", "nucleus" and "mitochondria" find what they found.

**Measured.** Nineteen of the 25 questions are found first. One, "bird flu in chickens", finds a chicken first; "how the covid vaccine works" wants antibodies; and four ask for viruses that are not drawn. "How a virus infects a cell", asked before there was any, is found too: it wanted a `capsid` of three viruses, two of which have a nucleocapsid instead, so either answers it now. The seven held out were read once, when all of this was done: six are found first, and nothing was changed for the seventh, "what happens to a cell when a virus leaves it", which finds a plant cell before any virus. "What do viruses look like", held out from before there were any, finds a coronavirus first, where it names two others.

**Left out.** Rabies, Ebola, the tobacco mosaic virus and the rhinoviruses. Antibodies, vaccines and drugs. How a virus passes from one person to another, and what makes one worse than another.

## 2026-12-18: a cell's membrane, and what crosses it (#240 step 7)

`Membrane` (`scene/src/membrane.ts`, the sheet in `membrane-draw.ts`, what crosses in `membrane-cross.ts`) draws a stretch of membrane cut down through, the outside of the cell above and the inside below. Three assets are data on it: `cell_membrane`, `sodium_potassium_pump` and `sodium_glucose_symporter`, the last two a pump alone and a pump with the symporter it drives.

**What chose them.** Fifteen questions were added to the measure, and four to the questions held out, before anything was drawn: what the membrane is made of, how oxygen gets in, osmosis and how it differs from diffusion, passive and active transport, how the pump works, how sodium pulls glucose in.

**A component of its own.** Cell draws a membrane as a line round its organelles, which is right at a cell's size: at 15 micrometers across, a membrane 5 nanometers thick is a three-thousandth of it. Here the membrane is the subject, and its form is two rows of lipids with proteins set in them. A protein is named, never placed: `proteins` lists them left to right, and the sheet is as wide as they need.

**Each way across is a count,** at rest on whole numbers, and the water holds what it moves only while it is given:

| count | what crosses | by | what decides the way | ends |
|---|---|---|---|---|
| `diffuse` | oxygen | the lipids themselves | there is less inside | 8 and 8, from 13 and 3; then one for one |
| `osmosis` | water | the aquaporin | there is more inside that can't cross, or more outside (`tonicity`) | water in the same share as solute, 2 to 1, and the membrane moved to fit |
| `flow` | sodium, two at each opening | the channel, its gate open | there is less inside | the gate shut |
| `carry` | glucose, one a turn | the carrier | there is less inside | open to the outside again |
| `pump` | 3 sodium out, 2 potassium in, a turn | the pump, with one ATP | the ATP: both go to where there is more | open to the inside again |
| `cotransport` | 2 sodium in, and with them 1 glucose | the symporter | the sodium's gradient: the glucose goes to where there is more | open to the outside again |

`drift` is a seventh: lipids change places with their neighbors, each in its own layer.

Tests count the particles on each side from the first moment to the last, and hold what a textbook says. What diffuses ends even. The solute never crosses. The pump moves three and two, each from less to more. Nothing in a carrier, a symporter or the pump is let go on a side it is shut to, and none of the three is ever open to both. Nothing jumps and nothing leaves the water. The frame is the same at every moment of every count.

**Osmosis moves the membrane.** With solute 10 and 5, water goes until each side has room in the same shares, so the membrane rises as the cell takes water in, or sinks as it loses it. That is the swelling and the shrinking of a cell, seen from one stretch of its edge.

**Cited.**

| what | source |
|---|---|
| a membrane 5 to 10 nanometers thick (drawn 5), its heads, tails, cholesterol and proteins, and carbohydrate only on the outside | OpenStax, _Biology 2e_, 5.1 |
| oxygen straight through the lipids; channels open or gated, tens of millions a second; carriers, a thousand to a million; osmosis and tonicity | the same, 5.2 |
| the pump's steps: three sodium bound, ATP split and its phosphate kept, the turn, two potassium bound, the phosphate gone, the turn back; secondary active transport | the same, 5.3 |
| the pump's two subunits, and its ions held between the membrane's faces | Morth and others, 2007; Shinoda and others, 2009 |
| sodium 135 to 145 millimolar outside and 5 to 15 inside, potassium 3.5 to 5 and 100 to 140 | Wikipedia, "Sodium–potassium pump" |
| a glucose carrier open to one side and then the other | Deng and others, 2014 |
| two sodium with each glucose, on the side of a gut cell that faces the food | Wikipedia, "Sodium-glucose transport proteins" |
| an aquaporin's hourglass, water in single file | Wikipedia, "Aquaporin" |
| lipids move about 2 micrometers in a second in their own layer, and seldom change layers | Wikipedia, "Fluid mosaic model" |

**Out of scale,** and the guide says so. The membrane's thickness is to scale and the proteins are near it. Water, oxygen and the ions are drawn larger than they are, so they can be seen, and far too few. The ions show which side has more, not by how much: 9 sodium outside to 7 inside before the pump's first turn, where in life it is about 10 to 1.

_Judged, with no source found:_ how far apart the lipids stand (0.82 nanometers); every protein's outline and breadth; how many particles are drawn, and the moments of each turn; how much cholesterol; and every color.

The pump and the symporter are drawn side by side, as a textbook draws them. In a gut cell they are in opposite faces, which the guide says.

**Labels cost less than the animal cell's** (24 labels, 522 marks): the whole membrane has 16 labels and 357 marks at rest, and 414 with three things crossing at once; the pump, partway through its turn, 14 and 282. With every part labeled two or three leaders cross other parts, and the check warns of them and asks for `numbered`, as it should: the proteins stand in a row with no room between.

**What read wrong, and the fix.**

- The glycoprotein had a hole where its stalk met its head: two outlines in one path, wound opposite ways. They are two shapes.
- Ions stood in heaps. Each next one takes the place farthest from those before it.
- An ion stood under the ATP, and others in the glycoprotein's sugars. Their places are clear of both.
- The water outside was a bright blue slab on a dark page, where Cell leaves the outside to the page. It is a tint now that the page shows through in either theme, and still a part to label; the cytoplasm is Cell's cream. What floats in it is of a middle tone, so it reads on dark water, on pale water and on cream, and a test holds it to that.
- Osmosis and the gate's opening took their halfway picture when nothing was in the pore. Something is in it now.
- Osmosis was allowed on a membrane with no aquaporin, the water going through the lipids. Some does, far too slowly to show beside the rest, so it asks for the aquaporin. That also leaves "osmosis" to the one drawing that shows it best.

**Search.** Nothing changed in the scorer. Each asset's counts are its motions, so "diffusion", "active transport" and "osmosis" find the drawings that do them.

**Measured.** Twelve of the 15 are found first. "How does food get into a cell" finds an amoeba, which does take food in. "What happens to a red blood cell in salt water" and "why too much fertilizer burns plants" find the red blood cell and plants, which don't yet shrink: each needs a count of the whole cell, as the cell's forms have for other things. (Since drawn: "a whole cell in salt water and in fresh", below.) The four held out were read once, when all of this was done: three are found first, and nothing was changed for the fourth, "how do things get in and out of cells", which finds _E. coli_ before the membrane.

**Left out.** Endocytosis and exocytosis, which the neutrophil's `engulf` and the synapse's `release` show. The voltage across the membrane, and the impulse it carries, which the neuron shows. Aquaporin's four pores, one of which is drawn. Proton pumps.

## 2026-12-18: DNA, and what is done with it (#240 step 7)

`Dna` (`scene/src/dna.ts`, drawn in `dna-draw.ts`) draws a stretch of DNA, unwound, copied and read into RNA. `Ribosome` (`ribosome.ts`, `ribosome-draw.ts`) reads an RNA into a protein. Both are drawn from a sequence, and `genetics.ts` holds what a sequence says: which base pairs with which, and what each codon is read as. Two assets are data on them, `dna` and `ribosome`, and both hold the start of the gene for hemoglobin's beta chain.

**What chose them.** Nineteen questions were added to the measure, and five to the questions held out, before anything was drawn: what DNA looks like, how it is copied, what a gene is and how one is read, how a ribosome makes a protein, what a mutation is, and four asked to see what isn't drawn.

**Beside Helix, not in it.** Helix draws any two strands wound round an axis, and is placed, cut and marked by rung. DNA winds by the same code (`strands.ts`: what passes in front, the gap cut behind, the far side faded). It is a component of its own because it is drawn from its letters: the second strand, the copies and the RNA all follow from the first, so a beat can't draw a pair that doesn't pair. Helix keeps every use it had. Molecule draws atoms, and at an atom's scale one pair of DNA is sixty of them, so neither is built on it.

**The helix is to scale:** 2 nanometers across, 0.34 from pair to pair and 10.5 pairs a turn, right-handed, with its strands set so that the minor groove is 1.2 nanometers and the major 2.2. The two strands are named by their ends, 5' and 3', which read opposite ways. A large base is drawn longer than a small one, and A and T are joined by two hydrogen bonds, G and C by three.

**Each thing done is a count from 0 to 1.** `copy` is what the fork does: helicase ahead, the leading strand behind it in one piece, the lagging strand in pieces made away from the fork, each from a primer of RNA that is later replaced, each joined to the last. `read` is what RNA polymerase does over the stretch named `gene`. Between them the strands are parted and wound again, so the two helices at the end are each half old. `translate` counts codons, and a step of it is what a ribosome does with one: the transfer RNA in, the bond, the ribosome on by three letters, the empty one out.

Tests hold what a textbook says. All 64 codons are read by the standard code, the right number for each amino acid. No new strand is ever made ahead of the fork, or a piece joined before it is done. At the end no RNA is left in either copy. No transfer RNA answers a stop codon. The DNA's gene and the ribosome's RNA are one gene. The sickle cell's one letter changes one amino acid, another changes none, and a third ends the protein.

**Cited.**

| what | source |
|---|---|
| two strands that run opposite ways, 2 nanometers across, 0.34 from pair to pair, and the hydrogen bonds | OpenStax, _Biology 2e_, 14.2 |
| right-handed, 10.5 pairs a turn, grooves of 2.2 and 1.2 nanometers | Wikipedia, "Nucleic acid double helix" |
| the fork: helicase, primase, polymerase from 5' to 3' only, the primers replaced, ligase; about 100 letters a second | OpenStax, _Biology 2e_, 14.5 |
| an Okazaki fragment of 100 to 200 letters, and in bacteria 1,000 to 2,000 | Wikipedia, "Okazaki fragments" |
| RNA polymerase, and RNA made from 5' to 3' | OpenStax, _Biology 2e_, 15.3 |
| 12 to 14 pairs held open | Wikipedia, "Transcription bubble" |
| the ribosome's halves, its three sites, start, bond, move, release factor; 0.05 seconds for an amino acid in _E. coli_ | OpenStax, _Biology 2e_, 15.5 |
| what each codon is read as | NCBI, "The Genetic Codes", table 1 |
| the gene's letters | RefSeq, NM_000518.5 |
| GAG to GTG in the seventh codon, and 147 amino acids | Wikipedia, "HBB" |
| a ribosome 25 to 30 nanometers across, 20 in bacteria | Wikipedia, "Ribosome" |

**Out of scale,** and the guide says so. Every protein at work on the DNA is far too small beside it. An Okazaki fragment is 9 letters. The RNA and the transfer RNAs are several times too large in their ribosome. The asset's RNA is the first 8 codons of 147 and then a stop that is not there in life.

_Judged, with no source found:_ how many letters of RNA lie on their template at once (7.5); the proteins' outlines; where in its step each thing happens; the colors of the bases, for which there is no one custom; and those of the amino acids, by whether their side chains are oily, polar, acidic or basic.

**One polymerase stands for several.** A person's DNA is begun by one polymerase and carried on by two more, one to each strand, and the primers are taken out by an RNase H. They are drawn as one kind of protein, as a first lesson has them.

**Labels cost less than the animal cell's** (24 labels, 522 marks): with every part labeled, DNA being copied is 314 marks, its gene being read 256, and a ribosome partway through a codon 288.

**Terms.** The ribosome is a component of its own in the Gene Ontology. DNA by itself is not one, so `dna` carries the chromosome, which is defined as a very long molecule of it with its proteins.

**Measured.** Fifteen of the 19 are found first. "How does DNA make a protein" finds the viruses, which have both words among their parts: the answer is two drawings, the gene read and the RNA translated, and neither has both. The last three ask for what is left out, below. The five held out were read once, when all of this was done: three are found first, and nothing was changed for the other two, "how are proteins made in a cell" and "why are the two strands antiparallel", for which the ribosome and the DNA come third and second.

One question could not have been met as it was first written. "What is a mutation" asked that "sequence" draw, and the measure gave it no letters. It gives the sickle cell's now. The change of a letter is a motion of the ribosome's, so "mutation" finds it.

**What read wrong, and the fix.**

- The 5' and 3' ends could be labeled, and a label of them pointed between the two. They are written on the drawing already, so they are no parts to label.
- The finished protein lay across the half it had left. It goes clear of it.
- A strand let what passed behind show through it. Strands and proteins are solid, and the letters lie over the proteins.

**Left out.** How DNA is packed on histones and fits in a nucleus, which has since been drawn ("how DNA fits in a nucleus", below); PCR; CRISPR. Each was asked for and is a form of its own. Splicing, and the cap and tail of a messenger RNA. Proofreading.

## 2026-12-18: antibodies, and a second meeting (#240 step 7)

`Antibody` (`scene/src/antibody.ts`, drawn in `antibody-draw.ts`) is one antibody and what it binds. `ImmuneResponse` (`immune-response.ts`, `response-draw.ts`) is how the body comes to make them, and why it is ready the second time. Each has one asset, `antibody` and `immune_response`.

**What chose them.** Fourteen questions were added to the measure, and four to the questions held out, before anything was drawn: how an antibody is built and what it does, how vaccines work, why chickenpox comes only once, what a booster is for, a puppy's and a calf's. One question already there, "how the covid vaccine works", asked the coronavirus for antibodies, which a virus doesn't have. It asks this drawing now, and finds it second, after the coronavirus.

**Two drawings, since they are two scales.** An antibody is 10 nanometers across and a B cell several micrometers. In the response an antibody is a Y and a receptor is the same Y standing in a cell, which is what a receptor is.

**The antibody** is drawn from its domains, the folds its chains are made of: four in each heavy chain and two in each light one, the last of each the part that varies. Three loops from each of the two make a site, and the antigen's epitope is the shape that fits it. An IgM is five of them, with one more domain in place of the hinge, and ten sites.

**An IgM is not a five-pointed star.** Older books draw it as one, with the J chain joining all five, and so did this at first. By electron microscopy its units stand at five of a hexagon's six places. Each is bonded to the next, halfway up the stem and at the tail, with no such bond across the empty place. The J chain sits there and is bonded to the tails of the two units beside it. A test holds the angles, the bonds, and that the J chain holds two different units.

**The response is one count,** `respond`, at rest on whole numbers: six kinds of B cell; the one that fits; its clone; plasma cells and memory cells; the germ gone and the memory staying; and the same again, from three cells in place of one. The curve under it is the antibody in the blood by the day, with a dot at the moment drawn. `first` is what is met first: the germ, which multiplies, or a vaccine's antigens alone, which can't.

The drawing is built to say what is most often got wrong. The B cells are there before the germ, each with receptors of another shape, and the germ picks out the one that fits. Nothing is made to order.

Tests hold that only the cell that fits divides, and all it becomes fit too; that the memory cells are what stays; that the second time there are more plasma cells, more memory cells after, and more antibody in fewer days; that a vaccine has no germ in it; and that nothing jumps.

**Cited.**

| what | source |
|---|---|
| two heavy and two light chains, the variable ends that bind, IgG's domains and its share of the blood's antibodies, IgM's five and ten | OpenStax, _Biology 2e_, 42.3 |
| an IgM's units as a hexagon with one missing | Li et al., _Science_, 2020 |
| its gap, about 50 degrees wide; what its J chain is bonded to; the bonds between its units, at cysteines 414 and 575 | Hiramoto et al., _Science Advances_, 2018 |
| about 10 nanometers across, domains, three loops a chain, disulfide bonds, hinge, sugars | Wikipedia, "Antibody" |
| the B cell, its helper T cell, plasma cells and memory cells; a first response after about 10 days, at its most at 14 (IgM) and 21 (IgG); a second after a few days, larger and longer | OpenStax, _Microbiology_, 18.4 |
| hundreds of millions of kinds of B cell, thousands of receptors each, a second response of tens to hundreds of times the antibody, memory of years to decades | OpenStax, _Biology 2e_, 42.2 |
| what a vaccine leaves, and boosters | OpenStax, _Microbiology_, 18.5 |
| a plasma cell's nucleus to one side, and several thousand antibodies a second | Wikipedia, "Plasma cell" |

**Out of scale,** and the guide says so: the bonds between an IgM's units, many times too long; and everything in the response, whose antibodies and germs are hundreds of times too large beside its cells, and whose numbers are a few for millions. The second response is drawn about five times as high as the first. The sources don't agree: one figure shows about three times, and the same book's text says tens to hundreds.

_Judged, with no source found:_ the day of the second meeting (60), how fast each response falls, how many cells become memory cells, each domain's outline, and every color.

**Labels cost less than the animal cell's** (24 labels, 522 marks): with every part labeled, an IgG holding its antigens is 178 marks, an IgM 169, and the response at its third step 168.

**What read wrong, and the fix.**

- The IgM's J chain was in the middle of an even star, holding one unit to itself, and no label's leader reached it without crossing another. In its place in the gap it holds two, and its label comes in from outside.
- The five B cells that don't fit stayed where they were, faded, under the clone. They draw aside now, smaller, in a column of their own, and nothing is drawn over them.
- The clone took the colors of plasma and memory cells the moment it divided, so the second step said the third's. It is blue until it has divided, then turns.
- Antibodies on the loose fell in heaps and lay across the germs. Each keeps clear of the others and of where the germs are.
- The three loops of each chain were one tangle at the tip. They are apart, and higher to either side, so the site is a hollow.
- "Plasma cells" found _E. coli_, whose membrane's label has "plasma membrane" in it. The cells the response is made of are its plain names too now.
- The second division moved a cell too far at a time. It starts sooner and takes longer.

**Measured.** Ten of the 14 are found first. "How does my body remember germs" finds it second, after yeast. "Why do you only get chickenpox once" finds nothing, since no drawing has the word; "why are calves vaccinated" finds the muscles of the calf; and the killer T cell is left out, below. (Since drawn: "a killer T cell and an infected cell", below.) Two of the 14 were written with a part under another name than it was drawn with, `antigen` for `antigens` and `pentamer` for an IgM's joining chain, and were given the names the drawing has. The four held out were seen each time the measure ran, from the first drawing on, and nothing was changed for them: three are found first, and the fourth, "why is the second dose stronger", finds the second neck bone.

**Left out.** T cells that kill infected cells, which was asked for and is a drawing of its own. The other classes, IgA, IgD and IgE. How a B cell shows its antigen to the T cell, how antibodies come to fit better with time, and how the many kinds of receptor are made. What becomes of a germ covered in antibodies, which the neutrophil's `engulf` shows.

## 2026-12-18: how DNA fits in a nucleus (#240 step 7)

`Chromatin` (`scene/src/chromatin.ts`, drawn in `chromatin-draw.ts`) takes DNA from a bare double helix to a chromosome. It has one asset, `chromatin`.

**What chose them.** "How does DNA fit inside the nucleus" was asked when DNA was drawn, and found no histones. Eleven questions were added to the measure, and four to the questions held out, before any of this had been rendered: what chromatin, a histone and a nucleosome are, how long the DNA in a cell is, what a chromosome is made of and looks like.

**One count, eight views.** From the helix to the chromosome is a range of 4,000 times, so no one picture holds it, and the usual figure sets five or six side by side at scales of their own without saying so. Here `pack` widens the view from 36 nanometers to 8.6 micrometers, at rest on whole numbers. Each stop is drawn in nanometers and to scale, and a bar says what scale. In between, one shrinks into the middle of the next, and one bar goes before the next comes. The first step is a motion and not a zoom: the DNA is seen to wind, round from its middle both ways.

**The 30-nanometer fiber is not drawn.** Older books, and _Biology 2e_ among them, coil the string into a regular fiber 30 nanometers thick, and that into thicker ones. Ou and others (_Science_, 2017) stained the DNA of human cells and looked: a disordered chain 5 to 24 nanometers wide, between divisions and in them, with no fibers of 30, 120 or 300 to 700 nanometers. They did see fibers of 30 to 40 in a bird's red blood cells treated with magnesium, so the method can find them. Two later studies froze human T cells and stained nothing. Hou and others (_Nature Communications_, 2023) saw a flexible zigzag, its linkers fairly straight, and no evenly packed fiber of 30. Kreysing and others (_Nature Communications_, 2026) looked where chromatin is closest, at the nucleus's edge, and found an irregular structure about 37 nanometers wide, some of its nucleosomes stacked and some not. Against them, Li and others (_Biophysics Reports_, 2015) report fibers of about 30 in HeLa cells, so the guide says it is still argued for some cells. The third stop is the uneven chain. A test holds that how it turns from one nucleosome to the next doesn't repeat, so it can't become a coil by accident.

**The steps are not stages a cell goes through.** The first five are all true at once. Only the last two wait for the cell to divide, and the guide says so.

**Cited.**

| what | source |
|---|---|
| 11 nanometers across and 5.5 high, two each of four histones, 146 or 147 base pairs, left-handed, linker DNA of 10 to 80, where H1 is | Wikipedia, "Nucleosome" |
| 1.65 times round | Wikipedia, "Histone" |
| the uneven chain, and no regular fiber | Ou et al., _Science_, 2017 |
| a loose zigzag with fairly straight linkers | Hou et al., _Nature Communications_, 2023, in the authors' own account |
| no regular fiber at the nucleus's edge either | Kreysing et al., _Nature Communications_, 2026, in their institute's account |
| about 10,000 loops, their feet mostly at CTCF | Rao et al., _Cell_, 2014 |
| what cohesin does | Wikipedia, "Topologically associating domain" |
| a nucleus about 6 micrometers across, 2 meters of DNA, each chromosome in its own place | Wikipedia, "Cell nucleus" |
| loops within loops on a winding scaffold of condensin, a turn of it about 200 nanometers | Gibcus et al., _Science_, 2018 |
| a chromatid 0.6 micrometers across and 7 long, in the largest chromosome | Daban, _Scientific Reports_, 2015 |

_Judged, with no source found:_ that the DNA winds from its middle both ways at once; 50 letters between one nucleosome and the next, within the range given; the outlines of the histones, the condensin and the cohesin; which way the chain wanders; where each chromosome lies in the slice; and every color.

**Out of scale,** and the guide says so: a loop holds far less DNA than in life, and so does the nucleus. A dividing chromosome's loops are within larger loops, and one size is drawn.

**What read wrong, and the fix.**

- _The histones were hidden._ The nucleosome was seen from so near its edge that the DNA covered most of them. It is tilted further toward the viewer.
- _Seen large, hairlines crossed the DNA, and a mark of its strands stopped dead._ It is drawn in pieces, behind the histones and before them, and where one met the next an edge fell on an edge. A piece behind now goes on under the one before it, whose color runs past the end of its own rim, so no end is seen. It is parted only where neither strand shows, so each mark is whole in one piece, and straight it is one piece. A test counts the marks from 0 to 1 and measures that they are a turn of the helix apart.
- _The two ends crossed the wrong way._ The winding goes down as it goes round, so the end that comes in lies over the one that goes out. It had been drawn under, which is how a right-handed one would look.
- _The folded chain sat in a lump in the middle,_ which looked like a thing and not a piece of one. It wanders through the whole view and out of it.
- _Two bars' labels lay on each other_ between stops. One goes before the next comes.

**Cost.** A stop with every part labeled is 55 to 103 marks, where the animal cell with its 24 labels is 522.

**Measured.** Eight of the 11 are found first. "How long is the DNA in one cell" finds `dna` first and this second; telomeres and heterochromatin are left out, below. "How does DNA fit inside the nucleus" was asked of `dna` before this was drawn. It is asked of `chromatin` now, with `histones` and a `nucleus`, and is found first. It wasn't at once: four viruses came before it, because "inside" asks for a section, as they are drawn, and this had been entered as seen from the side only. Its nucleus is a slice, and it is entered as both. Of the four held out, seen each time the measure ran, one is found first, "what does condensin do". "Why are chromosomes shaped like an X" finds it second, after a bacterium, and "DNA like beads on a string" and "why does DNA wrap around proteins" don't find it. Nothing was changed for them.

**Left out.** The loose and the close stretches of chromatin, euchromatin and heterochromatin, and telomeres: both were asked for. The marks on histones' tails. How a string of nucleosomes is moved aside for a gene to be read.

## 2026-12-18: a whole cell in salt water and in fresh (#240 step 7)

`Cell` has one count more, `osmosis`, for the two forms people ask it of: a red blood cell (`disk`) and a plant cell (`walled`). What it does to a cell is drawn in `scene/src/cell-osmosis.ts`.

**What chose it.** Of the questions the measure could not meet at the scale of cells and molecules, two asked for this, "what happens to a red blood cell in salt water" and "why too much fertilizer burns plants", and both cells were drawn already. It is also in every school course on cells. Eight questions were added to the measure and four to those held out, before any of it was drawn.

**One count, either way from the normal cell.** It is the first count that runs below 0. Below, the cell has lost water; above, it has taken more in; every whole number is a rest.

| | red blood cell | plant cell |
|---|---|---|
| -2 | | drawn in from its wall |
| -1 | shrunk and spiky | limp, its membrane just leaving the wall |
| 0 | as it is in blood | full, and firm against its wall |
| 1 | swollen to a ball | |
| 2 | burst | |

A plant cell has nothing above 0, since in fresh water its wall holds it, and asking for more is refused in those words. A cell that answers to neither form refuses the count and names the two that take it.

**The membrane doesn't stretch.** The usual picture swells the disk into a larger ball. A red cell's membrane gives very little, so the disk is rounded up with its area held, and the ball is narrower than the disk it was. Drawn, the area is 122 square micrometers throughout, the disk is 7.5 micrometers across and holds 82 femtoliters, and the ball is 6.2 across and holds 126: half as much again, where the source has two thirds (136, 90 and 150). A test holds the area as the volume grows. Shrinking, the cell has more membrane than it needs, and that goes into the spikes; the spikes are drawn to be read and don't add up to it.

**A plant cell's contents come in with its membrane.** The corners leave the wall first. Each organelle stays as far under the membrane as it was, what is at the nucleus goes with the nucleus so its ER stays joined, and what is lost is the vacuole's. A test holds everything inside the membrane at each step, and the wall and the box still.

**Why the water moves** is the membrane's own drawing, `cell_membrane` with its `osmosis`, and the guide for each points to the other.

**Cited.**

| what | source |
|---|---|
| a cell crenates in a hypertonic solution, and bursts in a hypotonic one when it swells past what its membrane can expand to; a plant cell's wall keeps it from bursting; its membrane slightly off the wall when as much is dissolved outside as in, and detached from it in a hypertonic solution; the plant wilts | OpenStax, _Biology 2e_, 5.2 |
| a red cell's 136 square micrometers and 90 femtoliters, and 150 as a ball without stretching | Wikipedia, "Red blood cell" |
| many small, evenly spaced projections, which can be undone | Wikipedia, "Echinocyte" |
| the gap fills with the solution outside | Wikipedia, "Plasmolysis" |
| threads from the membrane to the wall of a plasmolyzed cell | Yoneda et al., _Plants_, 2020 |

_Judged, with no source found:_ how far each cell shrinks (a red cell to 0.6 of its volume); how many spikes and how long; that a burst cell lets out about 70% of its hemoglobin, through one tear at one place; how far a plant cell draws in, and that it stays rounded; and every color. The threads are drawn one at each channel through the wall, far fewer and thicker than they are.

**What read wrong, and the fix.**

- _The hemoglobin kept the disk's shape_ in the ball, two clusters and a gap. Each molecule goes to where as much of the cell lies within it as did before, so what was even stays even.
- _The spikes looked stuck on,_ each with its outline all round. They have none at the foot now, they are drawn one by one from the back, and one that points at the viewer has a light on it, which reads as a bump.
- _Seen whole, the burst cell had a bite out of its edge._ It has a tear in its near side, and the hemoglobin comes out of that.
- _A hairline lay along the opening_ in the cut cell, where two edges met. The opening is cut a little deeper, under what fills the cell.
- _The vacuole came to a point_ beside the nucleus as it shrank. Its corners are eased.

**What did not change.** At 0 both cells are drawn to the last digit as they were.

**Cost.** With every part labeled the red cell is 81 to 161 marks, where the animal cell with its 24 labels is 522. The plant cell was already dearer, 625 with all 30 of its parts labeled; drawn in from its wall, with two parts more, it is 750, and with the eight labels this subject needs it is 159.

**Search.** The words are what becomes of a cell: shrink, crenate, swell, burst, lysis, wilt, turgor, plasmolysis. "Osmosis" alone was among them at first, and brought the plant cell before the membrane for "osmosis" and "what is osmosis"; it is the membrane's, which shows why. The measure tried a count at 0.5 and at 1 only, so a plant cell was said not to have this one; it tries -1 as well, and no other question's answer changed.

**Measured.** Six of the eight are found first, and so are the two that chose this. "Why do plants wilt" finds whole plants, which wilt, and not the cell that shows why. "Why shouldn't you drink sea water" doesn't find it. All four held out are found first; they were seen each time the measure ran, and nothing was changed for them. An older question is found first as well now: "how an amoeba eats" was written before there was an amoeba and asked for `feed`, where its motion is `engulf`. It asks for `engulf`.

**Left out.** An animal cell of another kind, which swells and bursts as well. The plates of a leaf's cells going limp together, which is how a plant wilts. What the kidney does to keep the blood from ever being that salty or that fresh. Water seen crossing: the membrane's drawing has that.

## 2026-12-18: a killer T cell and an infected cell (#240 step 7)

`KillerTCell` (`scene/src/killer-cell.ts`, drawn in `killer-draw.ts`) is a killer T cell among three cells of a tissue, one healthy and two infected. It has one asset, `killer_t_cell`.

**What chose it.** "How killer T cells kill infected cells" was asked when the antibodies were drawn, and left out. Eight questions were added to the measure and four to those held out, before any of it was drawn: what a cytotoxic T cell does, how it knows a cell is infected, what apoptosis is, perforin and granzymes, MHC class I, CD8, and how this and antibodies differ.

**One count,** `kill`, at rest on whole numbers:

| | the T cell | the infected cell |
|---|---|---|
| 0 | reads a healthy cell, whose peptides its receptors don't fit | is making the virus, and holds up pieces of it |
| 1 | fits one, and is pressed to the cell | is held |
| 2 | has opened three granules into the gap | has pores of perforin in its membrane, and granzymes inside |
| 3 | still holds on | has mended its pores, shrunk and blebbed, its chromatin in dense clumps |
| 4 | has let go, whole | is in eight apoptotic bodies |
| 5 | holds the next infected cell | the same |

**It is drawn to say three things people get wrong.**

- _What it reads is the cell, not the virus._ Every cell has the same molecules on it holding pieces of what is made inside. The three look alike but for which pieces, and a point fits the receptor's fork where a round one doesn't. Viruses lie between the cells all along, and the T cell goes by them.
- _The cell does not burst._ Its membrane is one closed line from 0 until it breaks, and then each piece has its own. A test holds, at 201 moments, that its chromatin is inside a membrane.
- _The T cell is not used up._ It is the same size at 4 as at 0, with five granules of its eight, and goes on to another.

**Antibodies or killer T cells.** The guide says which deals with what: antibodies with germs outside cells, killer T cells with cells already infected.

**Cited.**

| what | source |
|---|---|
| MHC class I and the killer T cell; perforin's pores, granzymes by way of them, apoptosis, so that the germs aren't let out | OpenStax, _Microbiology_, 18.3 |
| antibodies for what is outside cells, T cells for what is inside | the same, 18.1 |
| an infected cell killed before the germ can be copied and get out | OpenStax, _Biology 2e_, 42.2 |
| MHC class I on nearly every cell with a nucleus; pieces of 8 to 10 amino acids, its own and a virus's; CD8 holds the MHC molecule while the receptor reads | Wikipedia, "MHC class I" |
| granules brought to the side that holds the target, and the killer going on to another | Wikipedia, "Cytotoxic T cell" |
| shrinking, condensed chromatin, blebs, a nucleus in pieces, apoptotic bodies taken in by other cells before what they hold can spill | Wikipedia, "Apoptosis" |
| the pores in the target's own membrane, mended from 20 seconds and done by 80 | Lopez et al., _Blood_, 2013 (its abstract) |
| the killer's own membrane too closely packed for perforin to get in, and what does held by its charge | Rudd-Schmidt et al., _Nature Communications_, 2019 (its abstract) |
| 2 to 16 infected cells killed a day by one T cell, in mice | Halle et al., _Immunity_, 2016 (its abstract) |
| the two membranes about 15 nanometers apart where the receptor meets what it reads | Wikipedia, "Kinetic-segregation model of T cell activation" |
| a lymphocyte 8.5 micrometers across and a cell 15 | as drawn already, "the cell form" |

**Out of scale,** and the guide says so. The T cell is to scale beside the others. The gap is about 15 nanometers and is drawn 1.9 micrometers wide, 125 times too wide, so the receptors and the molecules they read can be seen to fit; the pores and granzymes are larger still beside them; a virus is more than ten times too large.

_Judged, with no source found:_ eleven MHC molecules to a cell, five of them with a piece of the virus on an infected one; eleven receptors, eight granules and three opened; the sizes of the granules; how far the cell shrinks, to three quarters of its width; how many blebs, and that each becomes one body; what each body holds; how long each step takes beside the others; and every color.

**What read wrong, and the fix.**

- _A granule lay outside the T cell_ when it was pressed flat. Those under its nucleus move up as the cell flattens.
- _The pores looked stuck on the membrane,_ which went on across them. Each is open through it now, with its wall either side. The membrane also sat lower than where the pores were put, since it was pressed a little flatter than meant; it is level where it says it is.
- _A bleb's outline showed inside the cell_ as it began to grow, before it reached the edge. One wholly inside isn't drawn yet.
- _What the bodies hold lay over their edges._ Each has a place in its body, and one thing or two.
- The receptors, the pores and the MHC molecules were too dark on the dark theme, and are lighter.

**Cost.** With every part labeled, 335 to 364 marks, where the animal cell with its 24 labels is 522.

**Search.** Three words were taken back. "T cells" is a lymphocyte's plain name already and stays its own. "Viruses outside cells" and "viruses being made", as names of parts, put this among the five viruses for "virus"; they are viral particles. "Pieces of the cell's own proteins" put it before the membrane for "what is the skin of a cell made of" and before the ribosome for "how are proteins made in a cell"; they are peptides, which is what they are called, and the guide says what one is.

**Measured.** Seven of the eight are found first, and so is the one that chose this. "How does my body fight a cell with a virus inside" finds four viruses. All four held out are found first; they were seen each time the measure ran, and nothing was changed for them.

**Left out.** How a killer T cell is made ready, by a dendritic cell and a helper T cell. Its other way to kill, by the Fas receptor. Natural killer cells, which kill the same way and look for a cell with too little MHC class I, where a virus has kept it down. The cells that take the pieces in; the neutrophil's `engulf` shows one eating. Cancer cells, which it kills in the same way.

## 2026-12-18: a malaria parasite in a red cell (#240 step 7)

`Plasmodium` (`scene/src/plasmodium.ts`, drawn in `malaria-draw.ts`) is a malaria parasite's life in the blood. It has one asset, `plasmodium_falciparum`.

**What chose it.** "Malaria parasite life cycle" was one of the first questions asked, and nothing drew it. Six questions were added to the measure and three to those held out, before it was drawn: what malaria does to the blood, how the parasite gets in, why the fever comes back every two days, its stages by name, its pigment. The old question asked for a part `merozoite` and a count `stage`; it asks for `merozoites` and `infect`, the names the drawing has.

**A component of its own, and not a form of Cell.** It had been put down as one cell more on Cell's form. Its subject is one cell living inside another, and its shape at each step is its stage and not its build.

**One count,** `infect`, the word a virus's has, at rest on whole numbers:

| | | hours |
|---|---|---|
| 0 | a merozoite in the blood, among red cells | |
| 1 | it holds one, its narrow end to it | |
| 2 | a ring, in a vacuole of the cell's own membrane | to about 24 |
| 3 | a trophozoite, with pigment in its food vacuole | from about 24 |
| 4 | a schizont, in 16 merozoites | to 48 |
| 5 | the cell has burst, and six of them hold the next cells | |

The last is the first again for each of the six, which is how one becomes a fever.

**It is a cell, and is drawn as one:** a nucleus of its own, which the red cell round it has not. The nucleus divides to 2, 4, 8 and 16 before the rest of the parasite does. A test counts them.

**It goes in through the membrane and not through a hole in it.** The cell's edge is pushed in round the merozoite, closes behind it, and what closed is the vacuole it lies in.

**All to one scale.** The red cell is 7.5 micrometers, the merozoite 1.5, the schizont 6, the pigment's crystals 160 nanometers long. This is the first of these drawings in which nothing that matters had to be made larger to be seen. A test holds the three sizes.

**The cell bursts,** as a killer T cell's target doesn't, and each guide points to the other. The vacuole's membrane goes first, then the cell's opens at one place and curls back.

**Cited.**

| what | source |
|---|---|
| a merozoite 1.5 micrometers by 1, its rhoptries, its narrow end turned to the cell, the vacuole; 16 to 18 to a schizont; knobs; 48 hours, in step | Wikipedia, "Plasmodium falciparum" |
| up to 80% of the hemoglobin eaten; the heme packed into brown crystals 100 to 200 nanometers long in the food vacuole | Wikipedia, "Hemozoin" |
| 1.2 to 1.5 micrometers as a merozoite, about 6 as a schizont; a ring hollowed on both faces | Rudlaff et al., _PLoS Pathogens_, 2020 (an excerpt) |
| pigment first seen at 24 hours, and the trophozoite with it | Grüring et al., _Nature Communications_, 2011 (an excerpt) |
| the vacuole's membrane first and then the cell's | Hale et al., _PNAS_, 2017 (its abstract) |
| the membrane curling back from its opening | Abkarian et al., _Blood_, 2011 (as later papers tell it) |
| fever and chills as many cells burst at once, every 2 days in most kinds; gametocytes taken up by a mosquito | OpenStax, _Microbiology_, 25.4 |
| the mosquito's sporozoites, and 5 to 25 days in the liver without symptoms | Wikipedia, "Malaria" |

The cycle is 48 hours in the books, and was 52.7 as filmed (Grüring et al.). The guide says about 48.

**Out of scale,** and the guide says so: the red cell's edge and its knobs are too thick, 120 dots stand for its hemoglobin, and 16 merozoites lie flat where in life they are a ball.

_Judged, with no source found:_ a ring 2 micrometers across and a trophozoite 4.2; where in the cell each lies; that the nuclei divide all together, which in life they don't quite; how many knobs; how wide the cell opens; that six of the 16 find a cell at once; and every color. Blue for the parasite and purple for its nucleus are what the usual stain gives.

**What read wrong, and the fix.**

- _Merozoites lay over each other_ in the schizont, eleven round and five within, their outlines crossing. Twelve round and four within each have room.
- _A merozoite had a kink at its middle,_ where one curve gave way to another. One curve makes it.
- _Merozoites that had found the next cells lay over the burst one's lips._ They hold the far side.
- _The pigment was lost on the dark theme._ It is brown.

**Cost.** At most 20 marks, and 11 parts with a name, against the animal cell's 522 and 24.

**Measured.** All six are found first, and so is the one asked at the start. All three held out are too; they were seen each time the measure ran, and nothing was changed for them.

**Left out.** The mosquito and the liver, which the guide says come first. Gametocytes. The cell sticking to a vessel's wall by its knobs, which is what makes this kind the most dangerous. What sickle cells change.

## 2026-12-18: the lysogenic cycle (#240 step 7)

`bacteriophage_lambda` is a sixth virus on `Virus`. Its life is drawn in `scene/src/virus-lysogeny.ts`.

**What chose it.** "Lysogenic cycle" was asked with the viruses, and nothing drew it. Five questions were added to the measure and three to those held out before it was drawn: how a virus lies dormant in a bacterium, how the two cycles differ, what a prophage is, what wakes it.

**Lambda, and not T4.** T4 is virulent: it has no way to wait, and OpenStax gives it as the example of one that can't. So T4 keeps its four steps, and lambda has seven.

**Two things are data.** `tail` is "contractile", T4's, or "flexible": a bare tube of 32 rings that bends, with a tip and four side fibers, and nothing that contracts. `life.lysogenic` is whether its DNA joins the cell's first. Any phage may have either. The five viruses there were are drawn as before, mark for mark, at 43 moments each, but for the two that burst their cell, from when it bursts (below).

| `infect` | |
|---|---|
| 0, 1 | near the cell; attached, at a pore |
| 2 | its DNA in, closed to a ring |
| 3 | joined to the cell's own, a prophage, with its repressor on it |
| 4 | copied with it, and the cell divided: both have it |
| 5 | one cell's DNA is damaged: the repressor goes, and the prophage comes out, a ring |
| 6 | copied, and new phages put together |
| 7 | that cell bursts; the other goes on with its prophage |

**Two circles become one.** The ring touches the chromosome, both are cut there, and each end is joined to one of the other's. That is drawn and not faded: a test finds each end of the phage's DNA at an end of the cell's. Coming out is the same drawn backward.

**One of the two cells wakes,** and the other is beside it as it was. The difference is the damage, which is the point.

**The frame holds both cells from the start,** so the first cell is drawn smaller than T4's, three quarters as long, and grows to twice its length before it divides.

**Cited.**

| what | source |
|---|---|
| a tail tube 135 nanometers long, of 32 rings, that bends | Campbell et al., _J. Mol. Biol._, 2020 |
| a head about 60 nanometers across | Lander et al., _Structure_, 2008 (an excerpt; Campbell et al. say about 70) |
| a tip about 41 nanometers long, with one fiber that holds the pore LamB; the strain most labs keep has no side fibers | Xiao et al., _PLoS Biology_, 2023 |
| four side fibers about 85 nanometers long | an encyclopedia's entry on lambda (an excerpt) |
| 48,502 base pairs, closing to a ring; joined at one place, between _gal_ and _bio_; the repressor, cI, cut once DNA is damaged; about 100 new phages; a cell with a prophage immune to other lambda phages | Wikipedia, "Lambda phage" |
| the prophage passed to both new cells; ultraviolet light and some chemicals bring it out; T4 virulent | OpenStax, _Microbiology_, 6.2 |

**Out of scale,** and the guide says so. Beside its cell the phage is twice too large. The chromosome is one plain loop, where in life it is folded up far more. The prophage is about a fifth of the loop and in life is a hundredth: 48,502 base pairs of some 4.6 million.

_Judged, with no source found:_ how far the tail bends; how long the fiber below the tip is; the three repressors and the three pores; the place of the damage, and the mark for it; that the cell's chromosome pales as the phages fill the cell; the empty shell dropping off before the cell divides; the shape of what runs out of a burst cell; and every color.

**What read wrong, and the fix.**

- _The prophage was lost_ in a chromosome drawn as `e_coli`'s is, a tangle, where a pink stretch looked laid on it. One plain loop shows what joined what.
- _New phages lay over the wall._ They are drawn a little smaller, and further in.
- _The second cell had no pores,_ as they were the first's. Each has its own.
- _A burst cell didn't empty._ Where the wall was gone its cytoplasm still ended in a straight edge, and faded, which on a dark page is a gray slab. Now it draws in from the wall, unevenly, swells out at each breach, and is let go there as a small cloud and drops that dwindle, with the ribosomes carried along (`spilled`). It thins by its shape and never by its color, so it reads alike on both pages. This is drawn once for all three that burst their cell, so `bacteriophage_t4` and `adenovirus`, which were published, change too, from 3.1 and 3.3 of `infect` on. Their data doesn't change by it, so it makes no new version of either.

**Measured.** All five are found first, and so is the one that chose this. Of the three held out, one is: "how lambda integrates into the E. coli chromosome" finds `e_coli` first, and "bacteriophage with a long flexible tail" finds T4. Both find lambda second. Nothing was changed for them.

**Left out.** How it chooses between the two cycles on its way in. What its neighbors in the chromosome do, and the genes a phage can carry from cell to cell, or give its host.

## 2026-12-18: PCR, three cycles of it (#240 step 7)

`Pcr` (`scene/src/pcr.ts`, drawn in `pcr-draw.ts`) is the polymerase chain reaction: one stretch of DNA copied over and over in a tube. It has one asset, `pcr`.

**What chose it.** "How PCR works" was asked with DNA, and found `dna`, which has no primers of DNA and no heat. It now asks for this. Four questions were added to the measure and three to those held out before it was drawn: what a PCR test does, the steps, why it needs heat, what the primers do.

**A component beside `Dna`.** `Dna` draws one stretch copied as a cell copies it, by a fork with two unlike strands. Here the strands part whole, both new ones are built alike, and what matters is how many there are and how long. It takes its letters from `Dna`'s stretch, the start of the gene for one of hemoglobin's chains, and the second strand from them, so nothing can be drawn mispaired.

| `step` | tube | |
|---|---|---|
| 0 | 25 °C | one pair of strands |
| 1, 4, 7 | 95 °C | every pair parted |
| 2, 5, 8 | 55 °C | a primer on each strand, at its end of the target |
| 3, 6, 9 | 72 °C | copied: 2, 4 and 8 pairs |

**The exact length comes of the third cycle.** A strand built on the first DNA starts at its primer and runs on past the target. One built on that stops where the other's primer began, so after two cycles single strands are the target alone, but each is paired with a longer one. Of the 8 pairs of the third cycle, 2 are the target alone, and those two are ringed. The lengths aren't set anywhere: a strand is built on another from its primer to that one's end (`builtOn`), and a test counts what comes of it through 12 cycles: all but 2n of the 2^n pairs are the target alone.

**Its term is a process.** The Gene Ontology names what cells have and do, and no technique, so `pcr` carries the process that is run in the tube, DNA copied from DNA (GO:0006261).

**The polymerase bears the heat.** Eight are in the tube from the start, and none is added or lost. They wait at the right while the tube is at 95 °C, and go back to work in each cycle.

**Cited.**

| what | source |
|---|---|
| heated so the strands part, cooled so two primers pair, warmed to what suits Taq polymerase | OpenStax, _Biology 2e_, 17.1 |
| about 95, 50 and 72 °C; one primer to each strand; 25 to 40 cycles | OpenStax, _Microbiology_, 12.2 |
| 94 to 98 °C, 50 to 65, then 72; targets of 100 to 10,000 letters; 1,073,741,824 after 30 cycles; everything in the tube from the start | Wikipedia, "Polymerase chain reaction" |
| what each cycle's strands are, and the third the first with the target alone | Memorial University of Newfoundland, "PCR in detail" |
| primers of 18 to 24 letters, made of DNA where a cell's are RNA | Wikipedia, "Primer (molecular biology)" |
| Taq's half-life, 40 minutes at 95 °C; its source, a bacterium of hot springs | Wikipedia, "Taq polymerase" |

**Out of scale,** and the guide says so. A primer is drawn 5 letters and the target 21. The first new strands stop where the drawing does, 9 letters on, and in a tube run far past it. The polymerase is drawn too small for its DNA, as every protein here is. One molecule of DNA stands for all there is, and eight of polymerase for a great many.

_Judged:_ 55 °C for the cool step, between the sources' 50 and 65; where the polymerases wait, as in life they drift; that a strand is drawn as a straight line and not a helix; when in a step the heat changes and when the strands move; and every color.

**What read wrong, and the fix.**

- _The copies were lit by a fill,_ and on a dark page it hid their letters. They are ringed.
- _The target's band had an edge_ on a dark page only. It has none.
- _A polymerase darted home_ from the far end. It has a third of a step to go back in.
- _The temperature was too small_ to read at story size. It is a third larger.
- _A search for "bears" found PCR,_ whose polymerase was labeled as one that bears the heat. It survives it.

**Measured.** All five are found first. Of the three held out, two are. "How to make millions of copies of one piece of DNA" finds `dna` first and not this, since it has none of PCR's own words. Nothing was changed for it.

**Left out.** Reverse transcription, with which a test for a virus of RNA begins. Real-time PCR, where the copies are counted as they come. The running out of primers that ends the doubling. What is done with the copies.

## 2026-12-18: the end of a chromosome (#240 step 7)

`Telomere` (`scene/src/telomere.ts`, drawn in `telomere-draw.ts`) is the end of a chromosome: why it shortens each time a cell divides, and how telomerase makes it longer. It has one asset, `telomere`.

**What chose it.** "What is a telomere" was asked with how DNA is packed, and `chromatin` has none. It now asks for this. Four questions were added to the measure and three to those held out before it was drawn: why they shorten, the end replication problem, what telomerase does, and telomeres and aging.

**Two views at once.** The whole chromosome stands at the left with its four ends capped, and one of them is opened out letter by letter. The small view is what a telomere is, and the large one is what happens to it.

| count | |
|---|---|
| `copy` 1 | both strands copied, one in pieces that each begin with RNA |
| `copy` 2 | the RNA taken out and filled in, but for the last piece's |
| `copy` 3 | the other copy trimmed, so one strand again reaches past the other |
| `extend` 1, 2 | telomerase adds a repeat, moves along, and adds another |
| `extend` 3 | it has gone, and the other strand is filled in |
| `divisions` 0 to 50 | the four caps, shorter and shorter |

**Two things happen at an end, and both are drawn.** Schoolbooks give the last primer, which nothing can replace, and its place is left marked. The old end already had one strand longer than the other, and this copy ends the same. The copy that comes out shorter is the other one. It is built to the tip of the shorter strand, so it is even at first, and is then trimmed. The measured account agrees: one copy starts even, and where the last primer lies matters more than its size. So of the two, one end is as it was and the other is shorter by the overhang, and a test holds both by counting letters.

**What telomerase adds is read from its RNA.** The eleven letters it carries are worked out from the end they pair with, and a test finds them to be the ones measured, 3'-CAAUCCCAAUC-5'. Five hold the end and six are copied.

**Letters laid flat are shared.** PCR's bars are drawn by the same code now (`strand-draw.ts`), and PCR draws as it did, mark for mark, at 901 moments.

**Cited.**

| what | source |
|---|---|
| TTAGGG, 100 to 1,000 times; no way to replace the last primer; telomerase's two parts; active in germ cells and adult stem cells and not in most body cells; shortening goes with aging | OpenStax, _Biology 2e_, 14.5 |
| one copy even at first, then trimmed; the last primer 70 to 100 letters from the end; its place more than its size shortens the telomere | Chow et al., _Genes & Development_, 2012 (the abstract) |
| an overhang of 75 to 300 letters; 50 to 100 base pairs lost at each division in culture; 50 to 70 divisions; a loop held by six proteins | Wikipedia, "Telomere" |
| the RNA's template; about 90% of tumors | Wikipedia, "Telomerase" |

**Out of scale,** and the guide says so. The caps are hundreds of times too long. The overhang is 12 letters, the primers 3, the pieces 9, and the end opened out has 30 letters of some thousands. At each copying it loses 12, nearly half of what is shown.

_Judged:_ how fast the caps shorten over 50 divisions, and that some is left at the end; telomerase's shape, and the tail of its RNA; that the two copies lie one over the other; that the other strand is filled in by one piece; and every color.

**What read wrong, and the fix.**

- _Telomerase's RNA changed its letters_ as it moved along. It carries one piece of RNA, and that is what is drawn.
- _The place of the last primer was bare,_ and the point of it went unseen. It is outlined.
- _The letters were too small._ The end has 30 and not 36.

**Measured.** All five are found first. Of the three held out, two are. "Why can't cells divide forever" finds whole cells first and this fifth. Nothing was changed for it.

**Left out.** The loop the end is tucked into, and the proteins that hold it, which keep it from being taken for a break. What a cell does once its telomeres are short.

## 2026-12-18: closed and open chromatin (#240 step 7)

`OpenChromatin` (`scene/src/open-chromatin.ts`, drawn in `open-chromatin-draw.ts`) is what packing does to a gene: silent where its nucleosomes lie close, and read once they are let apart. It has one asset, `euchromatin_and_heterochromatin`.

**What chose it.** "Euchromatin and heterochromatin" was asked with how DNA is packed, and `chromatin` draws neither apart. It now asks for this. Four questions were added to the measure and three to those held out before it was drawn: how a cell turns a gene on, what acetylation does, what epigenetics is, and why some genes are silenced.

**A component beside `Chromatin`.** `Chromatin` goes through the sizes, and each stop is one state. This is one size and what happens there. The two lead into one another: the nucleus and the folded chain are stops 5 and 3, and the guide says how to come from them to this.

| `open` | |
|---|---|
| 0 | the whole chain closed, against the edge of the nucleus |
| 1 | acetyl groups on the tails of the gene's histones |
| 2 | the gene's nucleosomes let apart |
| 3 | RNA polymerase on the gene, and RNA made from it |

**It is one stretch that changes,** and not one of each kind. The gene's nucleosomes are the same seven throughout, as dark as the rest while closed, and pale as they open. What lies beside them never moves. A test holds the order: tagged, then open, and only then read.

**Packed, and in no regular fiber.** The closed chain doubles back on itself, is shaken out of its rows, and is pushed apart until none overlap. The gene's nucleosomes push on one another in the same way as they leave. From middle to middle they are about 11 nanometers apart closed and 25 open, and a test holds that none overlap at any moment.

**Cited.**

| what | source |
|---|---|
| where nucleosomes lie close, RNA polymerase can't reach the DNA; acetyl groups on the tails loosen the packing; nucleosomes slide along the DNA | OpenStax, _Biology 2e_, 16.3 |
| euchromatin packed loosely, rich in genes, staining lighter | Wikipedia, "Euchromatin" |
| heterochromatin packed tightly, staining darker, some always closed and some not; genes in it read less, and not always silent | Wikipedia, "Heterochromatin" |
| the closest chromatin against the nucleus's edge, in no regular fiber | Kreysing et al., _Nature Communications_, 2026 (their institute's account) |
| a chain packed more closely in some places than others | Ou et al., _Science_, 2017 |
| a nucleosome 11 nanometers across, DNA 2, and the DNA between two about 50 letters | as in "how DNA fits in a nucleus", above |

**Out of scale,** and the guide says so. The nucleus, 6 micrometers across, is drawn about 60 times too small beside the close view. Histones' tails and the acetyl groups are far too large. The gene has 7 nucleosomes, where most are longer.

_Judged:_ how many clumps the nucleus has, and how deep; RNA polymerase's size, 14 nanometers, and its shape; the path the open chain takes; three tails to a nucleosome and one group to a tail; and every color.

**What read wrong, and the fix.**

- _The closed chain was a grid,_ which says there is an order where none was found. See above.
- _The gene's stretch was pale while it was closed,_ so nothing changed as it opened.
- _Opened, it was no looser._ Twelve nucleosomes filled the line, as close as before. It has seven, at the length of the DNA between them.
- _They passed through each other_ on the way out, which steps of a tenth had missed and steps of a hundredth found.

**Measured.** All five are found first, the last of them, "why are some genes silenced", once "silenced genes" was put among the drawing's names; before that it was second, after `dna`. Of the three held out, one is. "Why is a skin cell different from a nerve cell with the same DNA" finds this fifth, and "dark and light regions in the nucleus under an electron microscope" doesn't find it. Nothing was changed for them.

**Left out.** The marks that close a stretch, and the proteins that read either kind. The proteins that open a gene, and where on it they sit. The second X chromosome, closed whole in a woman's cells.

## 2026-12-18: a virus in a helix (#240 step 7)

The tobacco mosaic virus is a fourth form of `Virus`, `helical`, drawn in `virus-helix.ts`: one protein, over and over, in a helix round its RNA.

**A form, and not a component.** It is a virus, and what tells it from the others is how its shell is built, which is what a form is. It has a build of its own, `helix`: how wide it is and its channel, how far one turn is from the next, how far out its RNA lies, how many proteins go to a turn and letters of RNA to a protein.

**What chose it.** "Tobacco mosaic virus" was in the measure and not drawn. Three questions were added to it and three to those held out, before it was drawn.

**Three views at once.** The rod is 17 times as long as it is wide, so drawn whole nothing of its helix can be read. The whole rod stands at the left, 17 of its 130 turns beside it, cut open above and whole below, and one turn from above. The last two are to one scale.

**`assemble`, 0 to 1,** builds it round its RNA. `infect` refuses in words that name `assemble`: how it gets into a plant's cells and from one to the next isn't drawn.

**Cited.**

| what | source |
|---|---|
| 300 nanometers long; about 2,130 proteins, 16 1/3 to a turn, three letters of RNA to each; a disk of two rings of 17 that takes up the RNA and becomes a helix | Goodsell, RCSB Protein Data Bank, 2009 |
| 18 nanometers across, its channel 4; its RNA 4 from the middle and 6,395 letters long; who found it, and when | Wikipedia, "Tobacco mosaic virus" |
| 49 proteins in 6.9 nanometers, three turns, so 2.3 to a turn | Sachse et al., _Journal of Molecular Biology_, 2007 (its map's record, EMD-1316) |
| right-handed, and 23 angstroms from turn to turn, with 49 proteins in three | Namba, Pattanayek and Stubbs, _Journal of Molecular Biology_, 1989 (the entry they filed with the Protein Data Bank, 2TMV, which says so in words; the paper was not read) |
| both ends of the RNA at one end of the growing rod, one run back through it, and the RNA laid in under the proteins as they come | Lebeurier, Nicolaieff and Richards, _PNAS_, 1977 (the abstract) |
| a loop of the RNA in the hole of a two-ring disk starts it | Butler, _Philosophical Transactions B_, 1999 (the abstract) |
| it starts about five-sixths along the RNA, and so grows both ways | Butler and Lomonossoff, _Biophysical Journal_, 1980 (the abstract) |

The numbers check each other. 300 nanometers at 2.3 to a turn is 130 turns, which at 16 1/3 proteins is 2,130, and at three letters each is 6,391, against the 6,395 counted. A test holds both.

**Out of scale or simplified,** and the guide says so. It starts inside the RNA and grows both ways, and is drawn growing at its top. The close view is finished at 17 turns as the rod is at 130. Proteins come one by one, where many may come at once. The loose RNA is far shorter than in life.

Where the rod is cut open, the protein in front is taken away and the RNA in front is left standing, so that the strand can be followed round; the guide says that too, or it would look as if the RNA crossed an empty channel with nothing to hold it.

_Judged:_ how a protein is shaped, cut through and from outside; how thick the RNA is, 0.9 nanometers; the path of its loose ends; and every color.

**What read wrong, and the fix.**

- _Plain questions about viruses found this first,_ over the flu: "is a virus alive", "parts of a virus" and two more. "Virus" and "naked virus" were taken out of its names. Who asks about a virus with no name to it seldom means a plant's.
- _Its RNA was labeled as two copies of its genome,_ which is HIV's. It has one.
- _The end of the RNA's loop ran round with each turn,_ fifteen times over, and flickered. It stays where it is now.
- _It named five parts,_ where every drawing names eight or more. The loop of RNA in the channel, the RNA's loose ends and the turn from above were drawn and had no names, so a story couldn't point at them.

**Measured.** All four are found first. Of the three held out, one is. "Self-assembly of a viral capsid" finds the adenovirus first, which `assemble` isn't for, and "mosaic disease on tomato leaves" finds the tomato and not this. Nothing was changed for them.

**Closed and open chromatin, put right.** With every part labeled, "gene" pointed at the RNA polymerase on it, as the anchor of that name lay under it, and "nucleus" at a dark clump. The anchor is on bare DNA now, and the nucleus's clumps belong to `heterochromatin`, which they are.

## 2026-12-18: Jellyfish: the sting and the life (#240)

"How jellyfish sting" and "jellyfish life cycle" found jellyfish that could show neither. Four questions were added first, and two held out.

**A stinging cell is a close-up, not an asset.** `close: "stingingCell"` on Cnidarian draws one cell large, in the color of the species' own tentacles. So the four jellyfish have it, and the two anemones and the hydra, whose cells are the same: it is what makes an animal a cnidarian.

**`sting` counts one cell firing:**

| `sting` | What has happened |
| ---: | --- |
| 0 | Shut: a thread coiled in a capsule of venom, under a lid |
| 1 | Something brushes the trigger hair. Still shut |
| 2 | The lid is open, and the thread's stiff first length is through the skin |
| 3 | The rest has turned inside out beyond it, its barbs outside, and the venom is out |

From 1 to 2 nothing moves for a third of the count, and then everything does within a seventh of it. The two cells beside it, which nothing touched, stay shut. A test holds the thread that comes out to the length that lay coiled.

**What people miss is in the guide:** the sting is a thread fired from a cell, about the fastest thing any cell does; and a cell fires at a touch, with no word from the animal, so a dead jellyfish still stings.

**The life is `stage`,** 0 to 5: egg, larva, polyp, strobila, ephyra, adult. It is driven as an insect's is: what the young are is data (`young`), the stages between are passed through in order, and each gives way to the next. The share of each stage was the insects' own function, and is now one for both (`life-stages.ts`). An ephyra beats with `pulse`.

| | From a source read | Judged |
| --- | --- | --- |
| The cell | A capsule under apical flaps, a stiff shaft and a long thin thread coiled in it with its barbs inside; fired, water rushes in, the shaft goes first and turns inside out, and the thread turns inside out through it (Karabulut 2022, a sea anemone's); a hair that is the trigger (Wikipedia, "Cnidocyte"); a cell used once (the same) | One lid for three flaps; the thread's length, which is many times longer; three pairs of great barbs on the shaft; every color |
| Its speed | 700 nanoseconds at the least, up to 5,410,000 g, in a hydra (Nüchter 2006, by the journal's release) | Said in words. No drawing shows it |
| A dead one's sting | Poison Control and the Cleveland Clinic both say so | |
| The young | A larva that swims by cilia, settles and becomes a polyp, which becomes a strobila that ephyrae leave (Animal Diversity Web); about 16 tentacles on a moon jelly's polyp (Lawley 2021); eight pairs of lappets and eight sense organs on an ephyra (Florida State University's microscopy gallery); its middle 0.36 of its width (Suzuki 2019) | Eight discs in the stack, where the group's are 1 to 30 (Mayer 1910); every color; a stone |

**Only the moon jelly has its young.** The tentacle count and the ephyra are measured for it. The lion's mane and the sea nettle live the same way, and no count of theirs was found to draw from. A box jellyfish's polyp turns whole into one medusa, with no stack. Each refuses `stage` in words that say where to look.

**Search: two rules, right for any question.** "Life cycle" asked for nothing but the animal's name, so the lion's mane came before the moon jelly. It now adds to whatever is drawn through the stages of its life, as "how X moves" adds to what moves: the insects and the frogs with young, the plants that grow, and this. And a "baby" is the young of an animal, as a part or a motion names it.

**The figures guide's contents are 2,713 characters, from 2,996.** Each line held everything its page teaches. It now says only which page to open, in the words someone would ask in; the rest is at the head of the page. Photosynthesis has a page of its own, since a reader comes for one or the other: figures/plants is 22,051 characters of 25,000, from 24,568.

**Measured.** Of the 400 questions, 339 are found first, from 333 of 396: the four new ones, and the two that began this. Both of those held out are found first, 88 of 125 in all, in the sixth run of them. The body's are as they were, 194 of 232 and 25 of 48.

**Left out.** The other kinds of stinging capsule, some of which hold prey by winding round it. The cells' chemistry. How a polyp buds more polyps. The ways a sting is treated.

## 2026-12-18: Two lives: the salmon and the sea turtle (#240)

"Salmon life cycle" and "sea turtle life cycle" found the right animal, grown, with no way to be young. Four questions were added first, and two held out.

**`stage`, as the frog, the insects, the birds and the jellyfish have it.** A species' build says what its young look like (`young`), and any other is refused in words.

| | 0 | 1 | 2 | 3 | 4 | 5 | 6 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Salmon | egg | alevin | fry | parr | smolt | adult | spawner |
| Sea turtle | egg | hatching | hatchling | juvenile | adult | | |

**By degrees once it is out of its egg.** A jellyfish's stages are different bodies, so one gives way to another. A salmon from alevin to spawner is one body throughout, as a frog is, so its colors and proportions move from one stage to the next, and it can swim as it does. So a stage here is a _look_: the few of the plan's own props that differ from the adult. `lookBetween` (`life-stages.ts`) is the whole of the motion, and another salmon or turtle is data and no code. Only the egg, and the turtle tearing it, give way as the jellyfish's do.

**The adult is the build.** With a stage of "adult", every mark is the one drawn with no young given, and the box is the adult's at every stage. Tests hold both.

| | From a source read | Judged |
| --- | --- | --- |
| Salmon | Eggs pale orange and round, buried 12.7 to 25.4 cm deep in gravel; an alevin in the gravel until its yolk is gone; 8 to 11 dark bars on a parr, red spots between; a smolt's bars gone, its sides silver; a spawning male's head long, its lower jaw hooked, its sides bronze with reddish spots (Animal Diversity Web). 2 to 8 years in fresh water, one to four at sea, no food once it returns, 5 to 10% back to the sea to spawn again (Wikipedia) | Ten bars; the proportions at each stage, by the rule that the young have large eyes and shallow bodies; an alevin's fins, which are one fold all round it and are drawn as the adult's; every color not named at the left; fourteen eggs |
| Sea turtle | A nest 28 to 56 cm deep, 85 to 200 round white eggs 45 mm across, hatched in 50 to 70 days, the young out together at night; a juvenile's shell brown to olive; three to five years in open water, grown at 20 to 50 (Wikipedia). A hatchling's shell dark blue-black, its underside yellow or white; warmer nests make more females (Animal Diversity Web) | Sixteen eggs; the flask shape of the hole; the size of a hatchling's head, eyes and flippers beside its shell; a juvenile's rays; the hatchling's pale rim, left out |

**The guide's animals page is two pages.** It was at 24,043 of 25,000 characters. A reader comes for a fish or for a mammal and not both, so fish and gills have `figures/fish`.

**Measured.** Of the 404 questions, 345 are found first, from 339 of 400: the four new ones, and the two that began this. Both of those held out are found first, 90 of 127 in all, in the seventh run of them. No search rule was added. The birds' hatching now answers to "life cycle" too, as every other plan's stages do.

**Left out.** The mother digging, laying and covering, for either; the run up a fall; an alevin's single fin fold; a kelt, the thin, dark fish that goes back to the sea; a turtle's track on the sand; any Pacific salmon.

## 2026-12-18: neither plant nor animal (#240 step 7)

_Euglena gracilis_ is drawn on a new form of `Cell`, `flagellate`, in `cell-flagellate.ts`: a spindle with a plant's chloroplasts, an animal's lack of a wall, and one flagellum.

**Why a form.** It is one cell cut open, with organelles `Cell` draws already. What is new is its outline and what stands at its front, and that is what a form is. Its mitochondria, its Golgi apparatus and its contractile vacuole are the other cells'.

**What chose it.** "Euglena" was in the measure and not drawn. Three questions were added to it and three to those held out, before it was drawn.

**`dark`, 0 to 1,** is the point of it: in the light it makes its food, and after days without it the chloroplasts have shrunk and paled and it takes food in. The sunlight and the food are drawn only while `dark` is given, as a membrane's ions are with their count, so that a plain Euglena fills its frame. `swim` beats its flagellum and `pump` empties its contractile vacuole, as they do for the other cells.

**Cited.**

| what | source |
|---|---|
| 31 to 70 micrometers long and 6 to 22 wide; 7 to 10 large chloroplasts, each with a pyrenoid; a flagellum about as long as the cell | Wikipedia, "Euglena gracilis" |
| no wall, a pellicle of winding strips; two flagella in a pocket, one too short to come out; an eyespot that shades the sensor at the flagellum's base and is not itself the sensor; chloroplasts from a green alga; paramylon; that it takes in dissolved food without light; that it was placed with neither plants nor animals | Wikipedia, "Euglena" |
| that its chloroplasts shrink and stop in the dark, and it takes in nutrients from round it | _Biology 2e_, 23.3 |
| about ten small plastids without green pigment in the dark, and three days of light to make chloroplasts of them again | Chen et al., _Frontiers in Bioengineering and Biotechnology_, 2022 |
| 50 to 100 micrometers a second, rolling once or twice a second | Tsang, Lam and Riedel-Kruse, 2018, from a search's quotation of the preprint, which would not open here |

It is drawn 50 micrometers long, 15 wide, with 7 chloroplasts, and keeps all 7 in the dark.

**Where sources disagree.** Wikipedia's page on the species says it feeds by photosynthesis or by engulfing; its page on the genus, and the textbook, say it absorbs what it needs. It is drawn absorbing, and the guide says it isn't shown swallowing.

**Simplified,** and the guide says so: the path of its flagellum beside it, which in life is two loops thrown round as it rolls; its pellicle, far too thick, its strips too few; the food, far too large; and that it neither rolls nor changes its shape, which it can.

_Judged:_ where each organelle lies but for those at its front; how small and how pale the chloroplasts get; the length of the second flagellum; and every color.

**What read wrong, and the fix.**

- _Its outline had a corner at the middle and crossed itself at the rear._ One curve makes it now, and the skin's inner edge is drawn in further at the fine end.
- _A mitochondrion lay outside it._ The places were a list. They are found now, as in the other cells, so every count up to the most is drawn, smaller where it must be.
- _A thin cell's nucleus stuck out of it and a wide one's flagellum ran across it._ What stands in it is drawn smaller in a thin cell, and the flagellum keeps clear of a wide one.
- _It drew a nucleus when told to have none._
- _"Chloroplasts" found it before the plant cell,_ as it has fewer parts beside them. "Cell" was taken out of its names: nobody calls it that alone, so it no longer stands for cells.
- _Its food was first a part named `food`,_ which is what an amoeba's food vacuoles hold, and the amoeba's took its name. It is `nutrients`, and the amoeba is as it was.

**A refusal put right for all.** Asked for a paramecium's nucleus, a cell said to give it one, when it has one under the name `macronucleus`. It gives the name now, and so for a Euglena's `flagellum`.

**Measured.** All four are found first. Of the three held out, "mixotroph" is. "Single-celled creature that is part plant and part animal" finds the paramecium and the amoeba before it, and "what makes pond water green" finds the water lily and not this. Nothing was changed for them.

**Two questions looked into.** The two held out that miss it were moved to the open list, and two written in their place: "why does a euglena have a red spot", which finds the salmon first and this second, and "tiny green thing swimming in a pond", which doesn't find it. Both were written after the causes below were known, and before anything was changed.

One cause was general, and is mended. The groups of microbes are given their everyday names by a table (`scripts/taxa.ts`), and euglena's and the malaria parasite's were not in it, so "microbes" found neither and "protists" no malaria parasite. They are in it now. Euglena is not called a germ, as it makes nobody ill. No answer in either list moved by it.

The two still miss, for causes left as they are:

- _"Single-celled creature that is part plant and part animal"_ finds the paramecium first by its other name, "slipper animalcule", which begins with "animal", and euglena third. Nothing in euglena's entry says plant or animal, and to say either would have it found for plants or for animals.
- _"What makes pond water green"_ finds the water lily. Where a species lives comes from the Animal Diversity Web, which has only animals, so no microbe and no plant is known to live in a pond; and no entry says what color a living thing is. Habitats for the plants and the microbes, from a source of their own, would be the general fix.

## 2026-12-18: a virus like a bullet (#240 step 7)

The rabies virus is a fifth form of `Virus`, `bullet`, drawn in `virus-bullet.ts`: an envelope round at one end and flat at the other, over its RNA and protein wound in one coil.

**A form of its own.** It has an envelope, as the flu has, but that form is a ball: where its spikes, its matrix and its core lie is worked out from a radius. This one's are worked out along an outline. Its `spikes` are given as an enveloped virus's are.

**What chose it.** "Rabies virus in dogs" was in the measure and not drawn. Three questions were added to it and three to those held out, before it was drawn.

**Cited.**

| what | source |
|---|---|
| 180 nanometers long and 75 across | Wikipedia, "Rabies virus"; ViralZone |
| one end round, the other flat or hollowed; about 400 knobbed spikes of three proteins each, and none on the flat end; a matrix under the envelope; a helical core, nine letters of RNA to a nucleoprotein, with the polymerase and the phosphoprotein on it; 11,615 to 11,966 letters; five genes | Wikipedia, "Rabies virus" |

**The numbers check each other.** The genome is given 11,900 letters, which at nine to a protein is 1,322 proteins. Along the coil that is drawn each has 3.8 nanometers, which is a protein's size. The spikes are as far apart along the cut as 400 over the whole surface would be, 10 nanometers. Tests hold both.

**Simplified,** and the guide says so. The RNA is a line on the outside of the coil, where in life the protein covers it. Seven polymerases are drawn, to show where they lie and not how many there are. The flat end is drawn flat, though it may be hollowed.

_Judged, with no source read:_ the coil's 32 turns, which way it winds, and that it fills the envelope to the matrix; the spikes' 9 nanometers and their shape; that 180 by 75 leaves the spikes out; how long the round end is; the size of every protein; and every color.

**It refuses `infect`,** in words. How it lives in a cell isn't drawn.

**True sizes.** Every virus is 2 long or 2 across in its own drawing, so two side by side are not to scale. The guide gives the heights for all eight that make them so, and a test holds it to the drawings.

**What read wrong, and the fix.**

- _The spikes along the edge stood inward,_ and only their feet showed.
- _The coil ended in a dark blob_ at the round end, where its shade ran on past its last turn.
- _"Envelope" pointed between the envelope and the matrix,_ as the envelope's part takes in the room inside it. It has an anchor on the membrane.

**Measured.** All four are found first. Of the three held out, "rhabdovirus" is. "The germ that gives a dog rabies" finds the dog first, and "how RNA is coiled up inside a virus with an envelope" the coronavirus, the flu and HIV, which have envelopes and RNA too. Nothing was changed for them.

**Left out.** Ebola. A lookup of its structure was refused, and it was not looked for elsewhere.

## 2026-12-18: Five insects, and the one thing each is asked about (#240)

A firefly, a cricket, a mantis, an aphid and a cockroach were asked for and not drawn. What is asked is mostly what one does: how the firefly lights, whether the cricket sings with its legs, how the mantis strikes, what the aphid does to the plant, and how a cockroach gets into a crack that thin. Seven questions were added first, and four held out.

**All five are data on Insect.** Each takes its parts by name in its build (`shield`, `lantern`, `cerci`, `cornicles`, `legSpots`, `sings`, `forelegs: "raptorial"`, `squeezes`), and what it does is a count that only an insect with the part takes. The others refuse it in words: a mosquito also pierces, and does not drink from a stem. The parts are in `insect-parts.ts`, the two close views in `insect-close.ts`.

| | The count | What it shows |
| --- | --- | --- |
| Common eastern firefly | `glow`, flashes | The last three rings light from underneath, quickly, and fade slowly. `close: "lantern"` cuts it open on the same count: oxygen comes down the air tubes, then the cells light, and the white layer behind them sends the light out |
| House cricket | `chirp`, chirps | The forewings rise and rub one across the other, and the legs are still. `close: "file"` draws the edge of one wing on the teeth under the other |
| European mantis | `strike`, strikes | The forelegs draw back, go out, shut on a fly and bring it to the mouth |
| Pea aphid | `sap`, drops, with `stem: true` | Its mouthparts in the sap of a stem cut open, sap going up them, and honeydew swelling at its tail and falling |
| American cockroach | `squeeze`, 0 to 1, with `gap: true` | It goes into a crack head first, and each part of it is pressed down as it passes under the roof |

**A close view and the animal run on one count.** So the two can stand side by side and be at the same moment: the lantern's cells light as the firefly does. The jellyfish's stinging cell has a count of its own, since no jellyfish shows a sting.

**Pressed flat by one rule.** Insect draws every point through one projection. In a crack, each point is lowered before it is seen, by how far under the roof it is (`warp`, on the camera). The wings, the legs, the plate over the head and the body all follow, and no second cockroach is drawn. The eyes are moved and not flattened.

**What was wrong first.** The wings of the singing cricket came apart seen from above, and an edge that has left the file can't scrape it; they now part by 7 degrees and stay crossed. The mantis held the fly outside its grip. The lantern hardly showed in flight, hidden under the sides of the tail, so with the wing covers off it reaches up them. An aphid's sap was not back where it began on a whole count. The firefly's light was drawn as rings, one inside another, and read as a target on a dark ground; it is one gradient now that fades to nothing, and so is the light under the cut lantern. Tests hold each of these.

| | From a source read | Judged |
| --- | --- | --- |
| Firefly | 9 to 19 mm; a pale yellow plate with a black middle ringed in pink; dark elytra edged in yellow; a male's last three rings; luciferase on luciferin with ATP, magnesium and oxygen (Wikipedia). The light made in the layer toward the belly, and reflected by one behind it (Goh and others 2013, in another firefly). Turned on and off with oxygen, through ever smaller air tubes (Scientific American) | Three tubes and 36 cells; how the cells lie round a tube; how long a flash takes |
| Cricket | 16 to 21 mm; the round head, the cerci (Wikipedia). Only males sing, with a scraper on 85 to 1,000 teeth (KQED). The right wing over the left, its file the one used (Heller and Hemp 2014) | Twenty teeth; four strokes in a chirp; how high the wings rise; sounding as they shut |
| Mantis | The long front of the thorax, the triangular head, the black spots with white centers, prey held between the spines of femur and tibia (Wikipedia) | Every angle of the strike; a fly for the prey |
| Aphid | 2.5 to 4.4 mm, pear-shaped; threadlike mouthparts to the phloem, whose sap is under pressure; honeydew from the tail and not from the two tubes (Wikipedia) | How deep the phloem lies; one drop a count |
| Cockroach | About 4 cm long and 7 mm high (Wikipedia). 12.5 mm standing, through cracks of about 3 mm in 0.3 to 0.8 s, pressed to about half; antennae, head, plate, thorax, abdomen in turn (Jayaram and Full 2016) | The roof is drawn higher than 3 mm would be, to let the pressed body show; clear, for the same reason |

How a firefly lets the oxygen in is argued over: nitric oxide is one account, and not a settled one. So the drawing shows oxygen arriving and says nothing of what lets it.

**Measured.** Of the 419 questions, 365 are found first, from 353 of 412: the seven new ones, and the five that began this. Three of the four held out are found first, 95 of 137 in all. The held-out questions have now been read ten times over these sections: the eighth when the five were drawn, the ninth when the kidney, the euglena and the rabies virus came in beside them, and the tenth after a name was mended.

The name was one of the aphid's. "Is euglena a plant or an animal" found the aphid first, by a part keyed `plantStem`; it is `cutStem` now, and "plant louse" is off its names. No search rule was added. The name is a true one, so it was put back once the key was renamed, and tried again: the aphid came first for the same question, and second for "single-celled creature that is part plant and part animal". So it stays off, and "plant louse" finds plants. Three of the lists that the search tests hold gained a member: the firefly is a beetle, and a cricket hops and jumps.

**Left out.** A female firefly's answer, and a firefly's grub, which glows too. An aphid bearing live young, and ants at its honeydew. A cockroach's egg case. A mantis's display, and its turning head. A cricket's ears, on its forelegs.

## 2026-12-18: Five fish, and the one thing each is asked about (#240)

A pufferfish, an anglerfish, a hammerhead, a manta ray and an electric eel were asked for and not drawn. Each is asked about for one thing: how it puffs up, what the light is for, why the head is that shape, how it flies and whether it stings, how it makes a shock. Four questions were added to the open ones before anything was drawn.

**Drawn.** All five are Fish, data with a few parts it lacked.

- The long-spined porcupinefish swells with `puff`, 0 to 1. Its body goes to a ball between a still snout and a still tail, and spines that lay along it stand out. They are placed round the body, as they are in space, so those toward the viewer shorten as they rise. The box is the ball's from the start.
- The humpback anglerfish has a globe of a body, a mouth that stands upright and a lure. `jig` twitches it, `glow` is how bright it is, and `mouth` or `gulp` turns down the lower jaw whole.
- The scalloped hammerhead is seen from above unless told, since the side hides the hammer. From below it has its mouth and its pores. From the side it is a shark with the near end of the hammer toward the viewer.
- The giant oceanic manta ray is Fish's ray with wings that beat (`swim`), patches on its shoulders, a mouth at the front and two fins on its head, which unroll as the mouth opens.
- The electric eel shocks with `shock`, at rest on whole counts: a signal down the cord, then the pulse, the current out at the head and back in at the tail. `section` shows the three pairs of organs. `close`: "organ" draws five cells, sodium going in on the nerve's side and a line adding up their volts. The fish and its cells run on one count.

**What read wrong.** Swollen, the porcupinefish's tail moved down a little, because the ball's even belly was given to the whole length; only the ball has it now, and a test found it. The lure's halo was rings, as the firefly's first was, and is one gradient. The shading of the manta's beat cut across its shoulder patches. The eel's snout was a point and is blunt. The part was labelled "fin spines" on a fish whose spines are all over it. The hammer was keyed on a shape nobody could see, so a label at it was warned against.

| | From a source read | Judged |
| --- | --- | --- |
| Porcupinefish | Long spines over all but fins and face, flat and then at right angles; two to three times its width, nearly a ball; a beak of fused teeth (Animal Diversity Web, Wikipedia). Water swallowed into a stomach that stretches, three to four times its volume at rest, and breathing kept up (McGee and Clark 2014) | The ball's radius, 0.4 of its length without the tail; how many spines, and how long |
| Anglerfish | A female to 153 mm, short and round; a mouth nearly upright with long pointed teeth; a short spine on the snout with glowing bacteria in its bulb (Wikipedia) | How the lure bends; its twitch; the light's color |
| Hammerhead | The notch at the middle of its front edge and one to each side; eyes and nostrils at the ends; a tall first dorsal fin; pores spread over the head (Wikipedia) | The hammer's width, 0.31 of its body's length; 64 pores |
| Manta | Black above with pale marks on the shoulders, white below; a wide mouth at the very front; fins on the head curled to swim and opened to feed; no sting (Wikipedia) | How high a wing goes, 48 degrees, shown from above as the span shortening |
| Electric eel | Organs over about four fifths of it, the others in front; 0.15 V a cell, about 6,000 in a row, about 35 rows a side, at least 600 V; the head positive (Wikipedia, the National Zoo, Scientific American) | Which face of a cell its nerve comes to. The one study read says the tail's side for its relatives (Markham and Zakon 2014), and the eel's is drawn so. Where Sachs' and Hunter's organs begin and end, from a review that was read only as a search quoted it |

**Measured.** Of the 564 questions now open, 473 are found first. The five that began this are, and the four new ones. "Parts of a fish" is no longer: the anglerfish and the porcupinefish come before a fish of the usual form, and neither shows a lateral line, which it asks for. Nothing was done about it here.

With this the held-out questions of the sections above were opened, and a new blind set took their place ("The blind set", above). Its counts have been read once.

**Left out.** The male anglerfish. A smooth-skinned pufferfish, and what is poisonous in one. The eel curling round its prey, and the weak pulses it feels its way by, which Sachs' organ is for. Prey in any of them. The reef manta.

## 2026-12-18: a water bear, and how it dries (#240 step 7)

`Tardigrade` draws a water bear, from the side and seen through. The species is _Hypsibius exemplaris_, the one most studied. `walk` counts its steps, and `dry` takes it from a drop of water to a tun and back.

**A plan of its own.** It has eight legs, but they are stubs with no joints, so neither `Insect` nor `Arachnid`, whose legs are jointed plates, nor `Myriapod`, whose body is a chain of rings, draws it. Everything in it is placed by how far along the body and how far up it lies, so when the body shortens, what is in it goes with it.

**What chose it.** "Tardigrade" was in the measure and not drawn. Three questions were added to it before it was drawn. Three more were held out, read once when it was done, and then opened with the rest.

**What people get wrong,** and the guide has a story say. It is an animal, neither a microbe nor an insect. It does not live in boiling water or in space: only the dried tun endures them, and it has stopped. An active one dies of a day's heat that a person would walk about in. It doesn't always come back.

**Cited.**

| what | source |
|---|---|
| a quarter of a millimeter long; a foot lifts a third of a step after the one behind it, and half a step after the one across; the last pair is down for less of each step | Anderson and others 2024 |
| walks about half its length in a second | Nirody and others 2021 |
| a tun is 101 micrometers long, from 164, with folds in its skin | Richaud and others 2020 |
| it shortens, and its legs and the skin between its segments fold in; dried to a tenth water or less; lives through slow drying, over three days, and seldom through fast; crawls within a day of being wetted | Poprawa and others 2022 |
| of another species, half die in a day at 37.1 degrees Celsius active, and at 63.1 dried | Neves and others 2020 |
| stylets, a pharynx that pumps, salivary glands; a gut, and one ovary above it; a brain with two eyespots, and a nerve cord with a knot for each pair of legs | Wikipedia, "Tardigrade"; the Animal Diversity Web |

Four of its first six feet are down at any time, as measured, and a planted foot goes back as fast as the body goes on. Tests hold both, and the tun's length.

_Judged, with no source read:_ how far a step carries it, 0.18 of its length; how long the last pair is down; the order of drying, with the drop gone before it is done; the shape and height of a tun; where its organs lie in one; how many eggs and storage cells; and every color, for it is nearly clear, but the gut, green with the algae it is fed.

**Simplified:** one eyespot of the two shows, from the side. Its claws are drawn as four to a leg, alike. Its muscles, and the tubules where its gut ends, are left out.

**What read wrong, and the fix.**

- _Its eye was white in the light theme,_ as its colors turned with the theme. They are true colors now.
- _Its legs were pale slabs over its gut._ They join lower, and have an edge.
- _"Nerve cord" pointed at a leg,_ which covers the cord there. It points between two.

**Measured.** All four are found first, and so were the three held out. The blind set's counts are as they were, at their second reading. "Animals that hibernate" found it first too, by a word given to its drying. A tun does not hibernate, so the word was taken away and the answer is as it was. "Bears" now lists it, after the three that are.

## 2026-12-18: meiosis, beside mitosis (#240 step 7)

`germ_cell` goes from one cell to four by `divide`, 0 to 7. It is `Cell`'s round form with `division: "meiosis"`, so the mitosis an animal cell already had stands beside it: the same cell with `division: "mitosis"`.

**What chose it.** A school course asks for it and nothing drew it. Four questions were added before it was drawn and three held out. The held-out were read once when it was done and then opened.

**What people get wrong** is which division is which. So what tells them apart is drawn. The chromosomes keep mitosis's two colors, one for each parent, and it is in pairs that they line up here and in single file there. The guide has a story stop both at that moment. Two more: the number halves at the first division, not the second, and no DNA is copied between them.

**What makes the four differ** is drawn twice over. At 1 the inner chromatids of a pair exchange the end of an arm, and the exchanged piece is a piece of its own, which goes over and stays, so it can be followed to the cell it ends in. And `lineup` turns one pair round, which gives four other cells. Tests hold that no two of the four are alike with one pair, two or three, that none of what one lineup gives is given by the other, and that no piece is lost.

**Cited.**

| what | source |
|---|---|
| the pairs join and exchange, line up and part; the copies part in a second division, much as in mitosis; the number halves at the first; no DNA is copied between | Wikipedia, "Meiosis" |
| at least one crossover to a chromosome, and only one or two in people | the same |
| 8,388,608 ways for 23 pairs to fall | Wikipedia, "Independent assortment" |
| four cells with half the number, and the number made whole when egg and sperm join; what crossing over is | National Human Genome Research Institute's glossary |
| an egg keeps most of the cytoplasm, and the polar bodies usually die | Wikipedia, "Polar body" |

_Judged, with no source read:_ where on an arm the exchange is, the chromosomes' sizes, and when between two steps each thing moves.

**Simplified,** and the guide says so. Two pairs, one exchange to each. The envelope forms again between the divisions in life, and not here. In the four cells the chromosomes stay wound, so that they can be compared. The organelles the division doesn't move are left out, and asked for, are refused in words. The four cells are the same size, as sperm are when they are made and an egg isn't.

**What read wrong, and the fix.**

- _The pairs crowded a nucleus too small for them._ It is larger, and the chromosomes with it, by a new size, `sizes.chromosomes`.
- _A centrosome stood out through the membrane,_ as it rounded the nucleus. It keeps between the two.
- _Mitochondria crossed the nucleus on their way to the four cells._ They wait until its envelope opens.
- _A cell given no cytoskeleton failed as it became two,_ in mitosis too, where nothing had asked. It draws now.

**Measured.** The four are found first, and two of the three held out. "Why does a sperm have only 23 chromosomes" finds how DNA is packed first; nothing was changed for it. "Why don't brothers and sisters look the same" was found once `divide` had the words. Its motion answers to "cell division" and to its own names, and not to "divide": with that word it came fifth for "why can't cells divide forever" and pushed out the telomere, which answers it. The blind set's counts are as they were.

**Left out.** A pair that fails to part, which is how a person comes to have a chromosome too many. An egg's uneven division. A plant's meiosis.

## 2026-12-18: what a mitochondrion does (#240 step 7)

`Respiration` draws how a cell gets its energy out of sugar, in one mitochondrion cut open and in a stretch of its inner membrane. `respire`, 0 to 4, counts the same steps in both.

**It is photosynthesis run back,** in the same atoms, sizes and colors, which it takes from that drawing. The sugar, the 3 oxygens and the 3 new waters that a leaf ends with are what this begins with, and the 3 carbon dioxides and 6 waters that a leaf begins with are what it ends with. So a story can run one into the other. A test holds that no atom is lost or made on the way, and that the colors are the same ones.

**What people get wrong.** They think the oxygen breathed in is breathed out in carbon dioxide. The six atoms of it are blue here from first to last, and all six end in water.

**What is counted** is half a glucose, the least that comes out whole.

| | in | out |
|---|---|---|
| atoms | a sugar of 3 carbons, 3 oxygen, 3 water | 3 carbon dioxide, 6 water |
| hydrogen | 12, on 5 NADH and 1 FADH2 | 12, in the 6 waters |
| protons | 5 × 10 and 6, 56 pumped | 56 back, 4 to an ATP |
| ATP | | 2 made directly, and 14 |

That is 32 to a glucose. The source gives 30 or 32, and by current estimates 29 to 30, so the guide says about 30.

**The membrane** shows what two NADH do: four electrons, one oxygen, two waters, and 20 protons pumped, 8, 8 and 4. Eight come back, for one turn of a mammal's ring of eight, and make 3 ATP.

**Cited.** The steps, where each is, and what each gives: Wikipedia, "Cellular respiration". Which complexes pump, and what carries the electrons between them: Wikipedia, "Oxidative phosphorylation". The ring of eight, 3 ATP to a turn, and about one proton more for bringing in what an ATP is made from: Watt and others 2010.

_Judged, with no source read:_ the shapes of the complexes, where each stands, the number of cristae, and when between two steps each thing moves.

**Simplified,** and the guide says so. Atoms follow the net count, not each step's chemistry. The citric acid cycle is an arrow. Sizes and numbers are far from life.

**What read wrong, and the fix.**

- _Four carriers turned purple while they held nothing,_ as all five took the first one's color. Each has its own.
- _Six waters looked like three,_ a pair at each place. They stand side by side.
- _Carriers went through the folds of the inner membrane,_ which they can't cross. They go round the end of each, through the matrix.
- _Electrons ran through complex II,_ which is not on their way from NADH. They ride what carries them, and pass above it. It is drawn off to the matrix side, though in life it is set in the membrane too.

**Measured.** Eight questions were added before it was drawn, and six are found first. "Why do we need oxygen" finds the lungs, and "where does the carbon dioxide we breathe out come from" the alveolus and then this. One older answer moved: "how does oxygen get into cells" has this and the cell membrane level, and the alphabet puts this first. Two of its first names took other answers, "complex II" for photosystem II and "water made from oxygen" for what a cell's skin is made of, so the complexes go by their proteins' names and the water is "new water". The blind set's counts are as they were.

## 2026-12-18: Five mammals, and the one thing each is asked about (#240)

A hedgehog rolling up, a sloth hanging, a mole digging, a beaver at work and a deer's antlers through a year were asked for and not drawn. Six questions were added to the open ones before anything was drawn.

**Drawn.** All five are Quadruped, on its modeled body. Each brings the part it lacked, and the one act that part is for. Asked of an animal that has no such part, the act is refused, with the name of one that has it.

- The European hedgehog has `spines`, and `curl`, 0 to 1, rolls it up. The spiny skin comes down over the head, legs and belly and closes; what it covers shrinks toward the middle and is gone at 1, where only "spines" can be pointed at.
- The brown-throated sloth has `feet: "hooks"` and always hangs (`hang`). It is the standing animal turned over, its head turned back upright, so `stride` walks it along under its branch with the gait it was given.
- The European mole has `feet: "spades"`, hands whose palms face outward, so it stands on its thumbs. `dig` counts strokes: one hand leaves the ground and pushes back, then the other, and both are down at each whole count. `tunnel` cuts the earth through round it, and the loose earth goes back and up the shaft to the molehill.
- The North American beaver has `tail: "paddle"`, webbed hind feet and orange incisors. `work: "tree"` gnaws one to a waist until it falls, and `work: "dam"` steps back to a stream cut down its length, where the dam rises, the pond fills behind it and the lodge goes up in the pond. `done`, 0 to 1, runs either.
- The red deer, a stag, has `horns: "antlers"`. `year` counts from September: clean antlers through the winter, dropped in March, grown again in velvet, rubbed clean by August. Its coat goes to `winterColor` and back.

**What read wrong.** The sloth's back was as smooth as a seal's, and has coarse hair that hangs from it. Its eye patch made it a panda; it is a stripe. The hedgehog's ear was under its spines. The mole's hand hid its face, and its muzzle was all pink. The antlers fell and lay points down, and the new ones never grew, because a cast one stayed cast; the tines were too thin to count. The lodge's ways in ran outside it, and at half built it was a hump under the water.

Eight faults were found by tests and not by looking. The pond's level dipped as the dam began. The water stood as a step where the dam was about to be. The spines of a half-rolled hedgehog went under the ground. The sloth's tail was so narrow that it stopped a hair short of the body. The same tail lifted off the body when it was alert. The web of the beaver's feet was under the ground. The stag had no walk of its own, so it stepped on diagonals; it walks as the cow does. And the mole stood, walked and lay with its hands held up by its face, as if digging, which hid the face and left one foot on the ground in a walk. The study cited for its palm says how it walks, and had not been read for that: on the false thumb and first digit, ahead of the shoulder, diagonal limbs down together. Its thumb is below, and was drawn above.

The tests of every modeled species took it that each one stands. A sloth has the one pose, so it is measured against its branch as the others are against the ground: its body stays below the branch, its feet come up to it in the walk's order with two or more always holding, and every pose is refused in words.

The tree's trunk was keyed "trunk", so the beaver was listed as having an elephant's; it is "bole". A sloth and a hedgehog were given canine teeth by default, which no source read says they have, so `teeth` can be "none". A deer listed "horns", which antlers are not.

| | From a source read | Judged |
| --- | --- | --- |
| Hedgehog | Up to 6,000 spines of 3/4 to 1 inch, white at both ends and dark between, on all but the face, throat, belly and legs (Animal Diversity Web, Wikipedia); a ring of muscle at the skin's edge that closes like a purse string (Merck Veterinary Manual) | 260 spines drawn; the ball's size against the body's |
| Sloth | Arms 1.65 times as long as the legs, the order its feet move in (Mossor and others 2025); three claws, 7 to 8 cm in front; a neck that turns 270 degrees; a dark stripe by each eye (Wikipedia); tendons much like those that hold a horse up (Mossor and others, a meeting abstract) | How far it swings as it walks |
| Mole | 11 to 16 cm, the tail 25 to 40 mm; hands turned outward for good, five claws, a sickle-shaped bone by the thumb; earth pushed up as molehills (Animal Diversity Web, Wikipedia); the palm facing away from the body and the upper arm turning about its length; in a walk the false thumb and first digit on the ground, ahead of the shoulder, diagonal limbs down together and a forelimb down 0.56 of a stride (Lin and others 2019) | How far a stroke goes, and that the other hand holds the ground through it. The clods move by themselves, where the mole turns round and pushes them |
| Beaver | Tail, teeth and webbed feet; a tree under 15 cm felled in under 50 minutes; sticks, stones, grass and mud; ways in under water and a floor above it; deep water as a refuge (Wikipedia, Animal Diversity Web) | The waist's shape; the order dam, then lodge; how steep the stream is. It is drawn larger than it would be beside its dam |
| Red deer | Cast in March or April, growing in April, cleaned in July and done by August (Wildlife Online); about 71 cm long, only on stags; red-brown in summer and gray-brown in winter (Wikipedia) | Five points a side, of the 12 to 15 a good stag has in all; which side drops first; when in the spring and autumn its coat turns; its walk, after the cow's |

**Measured.** Of the 591 questions now open, 500 are found first. The five that began this are, and five of the six new ones. "Where do molehills come from" finds the mole second, after the canal in the groin that hernias "come through": "come" is a word of the question, and its entry has it. "How does a cactus survive in the desert" found the water bear first, at 14.7 against the saguaro's 11.2: it had every habitat any water bear lives in ("Drawn, and not found", below).

The blind set was read once for this, its second reading: 35 found first, 6 not first, 6 not found, 7 without a part or a motion and 6 not drawn, as at the first. None of these five moved it. Its counts are checked with every run of the tests, and did not move when this was put on top of the water bear, the germ cell and respiration.

A species that does its act whenever it is drawn, as the sloth hangs, was filed under no such motion, because drawing it with the act and without gave the same picture. An act its build always has is now among its motions.

**Left out.** A red deer calf's spots. A hedgehog's young and its winter sleep. The sloth on the ground, where it goes about once in eight days, and the algae that tint it. The mole turning round in its tunnel. A beaver swimming, slapping its tail, or carrying a stick. A hind with her calf, and how a stag's antlers gain points with age.

## 2026-12-18: an enzyme, used and not used up (#240 step 7)

`Enzyme` draws lactase and the sugar it cuts. `react`, 0 to 9, takes three lactoses through it, three steps to each. `heat` unfolds it, and an `inhibitor` stops it, in the pocket or from another site.

**Why lactase.** What it does can be seen: one sugar in, two out. And it is one people ask about, for most adults make less of it than they did as infants.

**What people get wrong,** and what is drawn against it.

- _It is used up._ Three sugars go through one enzyme, and a test holds that it is drawn the same after each.
- _It makes happen what never would, or more of it._ It makes fast what would go very slowly, and the reaction ends where it would have. That can't be seen in one drawing of one enzyme, so the guide says it.
- _Heat kills it._ It is one chain, folded. Heated, the same chain comes loose, and the pocket with it. Nothing is cut.
- _It is a stiff lock._ It closes round the sugar.
- _Every inhibitor plugs the hole._ One does, and one binds elsewhere and pulls the pocket out of shape. So more sugar helps against the first and not the second.

**Cited,** all Wikipedia: what lactase cuts, where, and by which two acids ("Lactase"); the active site, the lock and key and the induced fit, and that an enzyme isn't used up ("Enzyme"); the two kinds of inhibitor ("Enzyme inhibitor"); what becomes of lactose without it ("Lactose intolerance").

_Judged, with no source read:_ the fold, which is made up round a pocket; where the second site is; and how the chain lies when loose.

**No mix of its props is refused.** A refusal thrown by a drawing has nothing behind it when a beat moves two props at once: taking `inhibit` to 0 as `react` runs on would have passed through the mix it refused, and failed on the way. So each mix draws what would happen. A whole sugar is kept out of a pocket that is lost or taken, a cut one is let go, and what comes loose holds no inhibitor. `react` still counts what has been done, so the guide says to leave it where it is while the enzyme is stopped. Only a count out of range, and `inhibit` with no inhibitor named, are refused in words.

**What read wrong, and the fix.**

- _The second inhibitor opened a hole through the enzyme,_ as only the pocket's floor rose. It is now dented from below, inside and out, where the inhibitor binds.
- _It was nearly the enzyme's own blue._ Both inhibitors are purple, and their shapes tell them apart.
- _The sugar hid the acids that cut it._ It sits a little higher in the pocket.
- _Each part had a darker rim,_ which no part here has unless an `outline` is asked for. The rims are gone.

**Measured.** Seven questions were added before it was drawn. All seven are found first, and no older answer moved. The blind set's counts are as they were.

## 2026-12-18: Drawn, and not found (#240)

Of the 598 questions, 22 asked for something that is drawn and did not find it. Each was asked again with its words and scores printed, and a cause was mended only where a rule, or what an entry is filed under, was wrong for any question.

**Mended.**

- _A wider group's habitats were given to one species._ Where a species lives is read from its account in the Animal Diversity Web, and the water bear's cites the phylum's, which gave it 30 words for where and how any water bear lives. Only an account whose page says it is of a species is read now (`scripts/accounts.ts`). Of 189 accounts kept, it is the only one that isn't. The water bear is left with no habitat, as no source about its own species was read for one. "How does a cactus survive in the desert" finds the saguaro again, at 11.2 against 7.3.
- _Part of a kind's name counted as the kind._ Every plant is of NCBI's "green plants", so "why are leaves green" took each for the plant asked about, ahead of the leaf that shows why. A word that only says which, as "green" does of plants and "Old World" of monkeys, now names a species only where its noun is asked for too. The words are read from the kinds' own names, not listed. It also puts the mold first for "what is the fuzzy stuff on old bread", which had found the monkeys of the Old World.
- _"One" was looked for,_ when "two" and "three" were not: "why flamingos stand on one leg" found the human leg. It counts, as they do, and is not looked for.
- _"Come", "need", "should", "would" and "could"_ say nothing of their own, and the canal in the groin is titled as the place "where most groin hernias come through". Molehills are found.
- _The motion `water` lacked the words for what it shows,_ taking water up: "take up" and "absorb". "How roots take up water" finds the oak, at 22 against the alveolus's 12.8, "where blood takes up oxygen".

**One question was changed.** "How roots take up water" was written when only a root cut open could answer it, and asked for that. It now asks for what was drawn since, water going from the soil through a root hair to the xylem.

**Tried, and left out.** A rule for ties, that of a kind's species the most usual in its parts comes first, so that "parts of a fish" would show a zebrafish and not a plaice. It finds no question that was lost, puts "parts of a fish" from first to second, as a zebrafish's lateral line isn't drawn, and would be a second rule beside `suits`.

**Measured.** 514 are found first, from 507, and 20 are not found, from 22; one of the seven is the question that was changed. No question that came first was lost. The body's are as they were, 216 of 242.

**Left, with the cause of each.** What each is asked by, and what would mend it.

| Asked | What it finds, and why |
| --- | --- |
| parts of a flower | Every flowering plant has a flower, and all tied. Found first since a flower's parts are filed under it, and weighed by how many flowers have each ("Parts of a flower", below): the Venus flytrap comes first, drawn with a flower's sepals, petals, stamens and pistil |
| why do we need oxygen; do trees make oxygen; why do plants need carbon dioxide | The alveolus, the oak and the pitcher plant. One word or two is all there is to go by, and each has it in its title or its kind. What happens to the oxygen is in no word of the question |
| how does DNA make a protein; why does DNA wrap around proteins; millions of copies of one piece of DNA | DNA itself, or a virus, which has both DNA and proteins. The ribosome has no DNA, because it reads a copy of it, and the question has that wrong in the usual way. "DNA like beads on a string" is found first since chromatin is called that, from its source ("Words their sources give", below) |
| how does food get into a cell; how does my body fight a cell with a virus inside | A whole cell, as "cell" asks for, the amoeba and the yeast. The amoeba is a fair answer to the first |
| photolysis of water in photosystem II | The mitochondrion, which has a "complex II" and water |
| what makes pond water green; tiny green thing swimming in a pond | Found first since Euglena is a "green euglenoid", from its source ("Words their sources give", below), and lives in ponds |
| the largest land animal | Found first since the African bush elephant is called that, from its source ("Words their sources give", below) |
| mosaic disease on tomato leaves | Found first since a germ is filed under what it infects, from its source ("What a germ infects", below) |
| why shouldn't you drink sea water | A sponge, which lives in the sea. The blood cell that shrinks in salt water says "salt" and not "sea". No source of the red blood cell says "sea" |
| why are calves vaccinated | The calves of the leg. A cow has an `age` of "young" and is not called a calf. Its account calls its young a calf, but filed under it the cow comes first for "why my calf hurts", a question of the body's that it would lose ("Words their sources give", below) |
| chickenpox only once | The immune response is called "immunological memory" now, from its source, but chickenpox is in it only as an example, and is no name of what is drawn. "Why the second dose is stronger" is found first since it is called a "booster dose" ("Words their sources give", below) |
| dark and light regions in the nucleus | Found, not first, since the two kinds of chromatin are called "light and dark chromatin", from their source ("Words their sources give", below). Euglena ties with it, having words of its own for light and dark, and comes first in the order of the tie |

Most want a word an entry lacks. Those are for whoever next draws or revises the entry, from a source, and not for the search: filing the words of a question that failed under its answer would mend the question and measure nothing.

## 2026-12-18: where plants and microbes live (#240)

Habitats came only from the Animal Diversity Web, which has animals alone. So no plant, fungus or microbe was filed under any place: "plants that grow in ponds" found nothing that grows in one, and "what makes pond water green" no Euglena.

**Asked first.** Eight questions were written before any of these had a habitat: plants of the desert, of ponds, of the rainforest and of bogs; "forests under the sea"; trees of a forest; mushrooms of the woods; and what lives in a drop of pond water. Asked of the catalog then, one was found first, one was found but not first, and six were not found.

**The rule is an account's.** `scripts/habitats.ts` gives each species that has no account the keywords of the same glossary, from a source of its own species, which it names by its scientific name. A source of the genus, of another species or of all the kind is refused (`habitatKeywordsOf`), as an account of a wider rank is. The test holds every entry to its species' scientific name. The sources are a flora's entry (Go Botany, the New Zealand flora, Naturalis's orchid flora, Singapore's National Parks, E-Flora BC), the National Park Service's page on the saguaro, Wikipedia's article on the species, and for the water bear the paper it already cites (Poprawa et al. 2022, PLoS One): "Fine sand and pond sediments are natural habitats for freshwater tardigrades including _Hys._ _exemplaris_". So the water bear lives in ponds again, by a source of its own species. No fact here is from OpenStax.

Nineteen species have one. Each has only what its source says in so many words: the saguaro the desert; the water lily and the duckweed lakes, ponds, rivers and streams; the kelps the sea; the orchid, the pitcher plant, the oak, the pine, the blueberry and three mushrooms the forest; the puffball grassland too, read as the glossary reads grassland, by region, for the North America and Europe its source names and not for the Africa it is only "reported from", where the glossary would make it a savanna; the pitcher plant the rainforest too; the haircap moss bogs; Euglena ponds and bogs; the amoeba fresh water, and the paramecium fresh water and the sea; and the Venus flytrap the bogs of a coast. Aloe vera, said to grow wild in "arid climates", has none: arid is not a desert. Nor has the turkey tail, which grows "on logs and stumps" and is said of no forest.

**Three keywords of the glossary were added to what is read,** for the floras' words: "freshwater", "bog" and "swamp". Of the animals, only the blue crab and the harbor seal gained a word by them, "freshwater", from their own accounts. And the forest is asked for as "woods" too, so every species of a forest is filed under the word.

**A species drawn as a cell** had no habitat in the index even with one, as only an entry of the kind "species" was given its words. Euglena, the amoeba and the paramecium are species drawn as cells, so the index now gives the words to any asset that has them.

**Tried, and left out.** A word that only says which, in a kind's name, was made to count less among an entry's classes as well, so that the duckweed's "green plants" would not answer "pond water green". It moved no question, so it isn't kept.

**Measured.** Of 606 questions, 521 are found first, from 514, and 21 drawn are not found. Seven of the eight are found first. "Forests under the sea" finds the sea lion: the kelps are of the sea, and a kelp forest is the name of where they grow, which no source gives them as a keyword. "What makes pond water green" finds the duckweed and the water lily first, pond plants both, and Euglena after them. No question that came first was lost.

The blind set was read for this, its third reading: 36 found first, from 35, and 5 found but not first, from 6. The rest are as they were. Which question moved isn't read.

## 2026-12-18: parts of a flower (#240)

"Parts of a flower" found every flowering plant alike, at 23, and the index's order chose among them. The cause was that nothing said which of a plant's parts are a flower's. The drawing does. A plant drawn with its flower close up (`organ: "flower"`) nests the flower's pieces in the flower's group, and some in theirs: the rose's ovary and stigma in its pistil, its anther and filament in its stamens, and all of them, with the petals and sepals, in the flower. Their key paths say so.

**Filed under what it is within.** `scripts/within.ts` draws each species at rest and in each close-up its plan offers (`organ`, `close`), and writes which parts each part is drawn within (`src/species-within.ts`): 227 species. The index files a species' part under those parts' names, as FMA files a body's part under what it is part of. It is never in the asset, as with what a species can do, so no version changes, and the local index's format and key take the table in. For "the parts of" one of a species' parts, the species that draws the most within that part comes first, as the figure that shows the most of the brain does for "parts of the brain". A species asked for whole still gains nothing by how many parts it has.

**Measured.** "Parts of a flower" is found, not first, from not found: the Venus flytrap, a whole answer, is fourth. The moth orchid comes first, as it did by the index's order, now because its flower is drawn with the most parts, five of them its lip's. Its column is its stamens and pistil grown into one, and has neither name. The banana and the aloe come next. No other question moved: 521 are found first, 36 found but not first, and 20 not found.

The blind set, at its fourth reading, has 35 found first again and 6 found but not first, as before the habitats: one question it had gained went back. Which one isn't read. The parts filed under others change how the index weighs a word, and so the order of answers that tie: "mitochondria" now has the killer T cell among its twelve answers and not the neuron. Twelve cells are drawn with mitochondria and an answer holds eleven after the figure of one, so one is always left out by the order of a tie. The catalog's test had called the killer T cell a close-up with no organelle, which its drawing is not, and named the eleven. It now holds that every one of the eleven is a cell drawn with them.

**What flowers share.** The orchid came first by the wrong measure. Counting the parts drawn within a flower rewards a flower cut into parts of its own, as the orchid's lip is into five, and teaches the wrong flower. Someone asking for the parts of a flower wants the ones flowers share: sepals, petals, stamens and a pistil. The table already says which those are. Of the 16 species that draw a flower, 10 draw a stigma within it, 8 stamens and an ovary, 7 petals, and one each the orchid's lip and column. So each kind of part drawn within the part asked for now counts by the share of the species drawing that part that draw it too, each part known by what it is, the last word of its key in the singular: a "dorsalSepal" is a sepal, "anthers" are anthers. The part asked for counts one besides. A part only named for a flower and not drawn within one, as the orchid's flower spike, its branches and its spent flowers, counts nothing. Where nothing is drawn within the part asked for, its kinds count as before, and a figure of the body, which nests nothing in this table, is not changed, so "parts of the brain" answers as it did.

"Parts of a flower" is found first: the Venus flytrap, then the dog rose, the banana and the water lily, the flytrap ahead of the rose and the lily, which draw the same parts, by its flower's stalk. No other open question moved: 522 are found first and 35 found but not first. The blind set did not move either, at 35 and 6. The catalog's test now holds that the first answer draws within its flower a sepal, a petal, a stamen and a pistil, which the orchid did not.

The fish all draw their eye, mouth and gill cover within the head, alike, so this says nothing between them for "parts of a fish". That is found first already, by the order of a tie among every fish: the plaice, which has every part asked of it, though a flatfish is not the usual fish. The only mend would be a second rule for ties, and the one tried, that the most usual species of a kind comes first, gained nothing. It is left as it is.

## 2026-12-18: words their sources give (#240)

**Why.** Most of the questions left in the table of causes want a word an entry lacks, and the table says those are for whoever revises the entry from a source, not for the search. So each was read against the entry's own sources, and a word taken only where a source gives it as a name of what is drawn. Its sentence goes into the cite.

**Taken.**

- The African bush elephant is the "largest land animal": "the largest and heaviest living land animal" (Wikipedia).
- Chromatin is "beads on a string": nucleosomes without the linker histone look like "beads on a string of DNA" under an electron microscope (Wikipedia, Nucleosome).
- The immune response is a "booster dose" and a "booster", "an extra administration of a vaccine after an earlier (primer) dose" (Wikipedia, Booster dose), and "immunological memory" (Wikipedia, Immunological memory). Both are new sources of its own.
- Euglena is a "green euglenoid": "flexible green euglenoids were generally assigned to the genus Euglena" (Wikipedia, Euglena).
- The two kinds of chromatin are "light and dark chromatin": "in both optical and electron microscopic visualizations, euchromatin appears lighter in color than heterochromatin", which "appears darkly" (Wikipedia, Euchromatin).

Each of the five species is a new version, its old one kept.

**Not taken.** Tomato, for the tobacco mosaic virus: its source names it among the plants the virus infects, but a host is not a name, and filed as one the virus would answer for the plant. Chickenpox, for the immune response: its source has it only as an example of immunity that lasts. "Calf", for the cow, though its account says "one calf is born after approximately nine months of gestation": it is also the calf of the leg, and the cow came first for "why my calf hurts", a question of the body's found before, while "why are calves vaccinated" asks for the immune response and was not mended by it. "Sea", for the red blood cell: no source of its own says it.

**Measured.** 527 are found first, from 522, and 14 drawn are not found, from 20. The six found first are the largest land animal, beads on a string, the second dose, and both of what makes a pond green. "Dark and light regions in the nucleus" is found, not first, tied with Euglena and behind it. No question was lost, the body's included. The blind set did not move, at 35 found first and 6 not first. These questions were mended by words their failure pointed at, so they flatter the search more than the rest; the words are the sources', and would be the entries' had they been read for them first.

## 2026-12-18: what a germ infects (#240)

**Why.** The tobacco mosaic virus is named for tobacco, and said nothing of the tomato it infects too, so "mosaic disease on tomato leaves" found the tomato. A host is no name of a germ, and filed as one the virus would answer "parts of a tomato" for the plant. A germ wants a field of its own for what it infects.

**The questions, written first.** Ten were added before anything was searched for: eight that name a host and ask about a germ, "what makes tomato leaves mottled", "virus that mottles pepper leaves", "flu in pigs", "can my dog get the flu", "virus that infects E. coli", "virus bats can give to people", "fleas on my dog" and "parasite that mosquitoes carry"; and two that ask for the host itself, "parts of a tomato" and "parts of a pig". Before anything was changed, four of them were found first, the two that ask for the host among them, two found but not first, and four not found. In the catalog before the species were drawn, nine of the ten ask for something not drawn, and "parts of a pig" is found first; the table's first column counts them so.

**What a germ infects.** `scene/src/hosts.ts` gave nine germs (ten since, with the pork tapeworm, "Flatworms" below), the viruses and parasites drawn, the hosts a source on the germ itself names, in the source's words, with the sentences that say so: the tobacco mosaic virus's tobacco, tomato, pepper, cucumbers and beans; influenza A's humans, birds, bats, pigs, horses, dogs and chickens; the cat flea's cats, dogs, humans and livestock; the malaria parasite's humans and mosquitoes; E. coli for both phages; HIV's humans; the animals SARS-CoV-2 lives in; and the rabies virus's bats and mammals, with the animals that spread rabies by the article on the disease it is named for, as the malaria parasite cites the one on malaria, since its own names no dog. Where a source says what the germ does to its host, those words are its signs: the tobacco mosaic virus's leaves are mottled, a mosaic, wrinkled, crinkled and puckered. A test holds every word to a sentence of a source, and each table to one of the germ's own names. Hosts are whole living things: HIV's helper T cells are where it lives in a human, and no host. The adenovirus's source names "a broad range of vertebrate hosts" for the family, and the one drawn is the human cold virus, so it has none.

**Counted only with the germ.** The index files a germ's hosts apart from its names and kinds, and never in the full text: a host alone never finds it. A host is counted only where a question meets the germ by what it is as well: its name or title, the noun of one of its names, its kind, or a sign. "Tomato plant" meets the tobacco mosaic virus's "plant virus" only by a word that says which virus, and asks for no virus. Where a host is met so, the germ is what is asked about, and gains as a condition does in a figure of the body that draws the whole of where it is. Otherwise the tomato, whose leaves are named, comes first for "what makes tomato leaves mottled".

Two things were tried and changed on the way. HIV's "helper T cells" first made "how a virus infects a cell" find HIV, before hosts were held to whole living things. And with the hosts in the full text, each germ's text grew longer, which moved the order of the viruses that tie for that question; a host never finds a germ alone, so the full text has no need of them.

**Measured.** Of 616 questions, 540 are found first, from 531 with the ten added, and none was lost, the body's included. Nine of the ten are found first. "Virus bats can give to people" is found, not first: influenza A and SARS-CoV-2 live in bats too, by their sources, and tie with the rabies virus, and "people" is in no source's words. Four found first that were not: "bird flu in chickens", "mosaic disease on tomato leaves", "the germ that gives a dog rabies" and "how lambda integrates into the E. coli chromosome". The blind set did not move, at 35 found first and 6 not first. The local index's format is 11, with the table in its key.


## 2026-12-18: how a cut stops bleeding (#240 step 7)

`Clot` draws a small vessel cut along its length, its wall opened and closed again. `clot`, 0 to 5: a whole vessel; the wall cut and blood leaking out; platelets stuck in the gap as a plug; fibrin threads netting the plug and red cells, and the bleeding stopped; the wall healed under the clot; the clot dissolved. Blood goes by as it counts, so the vessel is seen to carry blood throughout.

**Why a small vessel.** A cut you can see opens thousands of them, and larger ones, but what stops the bleeding is the same in each, and only at this size can a platelet and a red cell be seen beside the gap. It is drawn to one scale with `gas_exchange`, whose red cells and colors it shares: a vessel about 15 micrometers across, red cells 7.5, platelets 2.5.

**What people get wrong,** and what is drawn against it.

- _A scab is dried blood._ It is the clot, dried: its threads and platelets as much as its red cells. The threads are drawn among the cells they hold.
- _Platelets are cells._ They are pieces of a large cell in the marrow, with no nucleus, and none is drawn. They change from smooth discs to spiky ones as they stick.
- _A clot is the body going wrong._ The same steps in an unbroken vessel are: `wall: "unbroken"` puts the plug and threads where the lining is hurt but nothing is cut, and the clot fills the vessel and stops the blood.
- _People with hemophilia bleed faster._ They bleed for longer. With `hemophilia` the plug forms as in anyone, and then gives way with no threads to hold it, and the blood goes on leaking however far `clot` goes.

**Cited,** all Wikipedia: what platelets are, their size, how they stick and change shape ("Platelet"); the plug in seconds and the threads in minutes ("Hemostasis"); what hemophilia lacks and does ("Haemophilia"); how a clot is dissolved ("Fibrinolysis"); a clot in an unbroken vessel ("Thrombus"); the healing under it ("Wound healing"); a red cell's size ("Red blood cell"). No OpenStax page was read.

_Judged, with no source read:_ how many platelets make the plug, where each sits and where the threads lie; the side of the plug that gives way with hemophilia; how fast blood goes by, which is drawn slow enough to follow.

**Drawn out of scale,** and said in the guide: the threads are far thicker than they are, and there are more platelets to a red cell than the one in ten or twenty in blood. Left out: the vessel tightening, the dozen factors that act in turn to make the threads, and the white cells that clean up.

**No mix of its props is refused.** `hemophilia` past 3 stays as it was at 3, and `wall` changes nothing but where the clot is; only a count out of range is refused in words.

**What read wrong, and the fix.**

- _The thrombus filled half the vessel,_ and red cells went by through it. It fills the vessel now, and nothing goes by until it is dissolved.
- _A platelet stayed under the healed wall,_ shrunk to a speck. What is under the wall goes into it as it closes, from the edges in.
- _A label pointed at a red cell hidden under the plug._ It points at one held below in the gap.

**Measured.** Eight questions were added before it was drawn. All eight are found first, and no older answer moved. The blind set's counts are as they were. Among the anatomy's questions, "what a blood clot in the leg is" found the clot first and the leg's veins second, until a region asked counted as a place (notebooks/anatomy.md, "a region asked is a place"). It now finds the leg's veins first, the leg's arteries second and the clot third. A story about a clot in a deep vein wants both: the leg's veins for where, and `blood_clot` with `wall: "unbroken"` for what.

## 2026-12-18: how insulin lets sugar in (#240 step 7)

`InsulinUptake` draws a stretch of a muscle or fat cell's membrane, cut through, with the blood above and the cell below. `uptake`, 0 to 5: no insulin, the cell's glucose carriers held inside in two vesicles; insulin on its receptor, which puts phosphates on itself and sends word in; the vesicles opened into the membrane, their carriers in it; glucose in through them and stored; the insulin gone, the carriers still there; the carriers taken back in.

**Built on Membrane.** It is drawn to Membrane's scale in nanometers, and its carrier is Membrane's, the same two halves turning about the middle, now exported (`carrierHalves`) so that one drawing can put it where the other's vesicles are. The glucose is Membrane's ring and colors. Its vesicles are 50 nanometers across, its receptor 20 or so tall.

**What people get wrong,** and what is drawn against it.

- _Insulin carries the sugar in._ It never goes in: a test holds that it stays above the membrane at every count, and the sugar comes through the carriers.
- _Insulin unlocks a door._ It is a signal: the cell answers by bringing up carriers it keeps inside, and takes them back after.
- _Diabetes comes from eating sugar._ The guide says what each type is missing instead: `type1`, no insulin, as the body has killed the cells that make it; `type2`, a weak answer, which goes with genes, weight and too little exercise, sweet drinks among much else. Drawn, type 1 brings no carriers up and lets nothing in; type 2 brings one vesicle of two, and less gets in.

**Cited,** all Wikipedia: the hormone ("Insulin"); its receptor's chains and what it sets off ("Insulin receptor"); GLUT4 held inside until insulin comes, and exercise bringing it up by another way ("GLUT4"); that it carries by facilitated diffusion ("Glucose transporter"); the two types, their shares and causes ("Diabetes"). No OpenStax page was read.

_Judged, with no source read:_ how many vesicles and carriers, and how far apart; the receptor's shape, from its two chains of each kind; the vesicles' size, from the 50 to 70 nanometers a search reported and no paper read; that a weak answer sends half as many carriers; the timing of each step.

**Drawn out of scale,** and said in the guide: the glucose 2.5 times its size, to be seen beside a vesicle; the signal inside as a few dots for a chain of proteins; the lipids as a band. Glucose is drawn stored as soon as it is in, where in life it is made into glycogen or used.

**No mix of its props is refused,** and only a count out of range is refused in words.

**What read wrong, and the fix.**

- _The glucose was a speck beside a vesicle,_ to scale. It is drawn 2.5 times its size, and the guide says so.
- _Insulin waited beside the receptor before it had come._ It comes in from the blood as small as it is far.
- _A vesicle's inside changed color as it opened._ It shows the water outside the cell from the first, which is what it holds.
- _The membrane had a notch where a vesicle met it._ It is drawn as one line through each that has opened.
- _It came first for "white blood cells"._ "Blood sugar" was among the words of its motion, and a cell's motion that says a system's word meets that system. Blood sugar is what the motion changes, not what it does, and it stays among the names the cell is found by. The fluid outside the cell, once "blood outside the cell", is named as what it is, the tissue fluid between the blood and the cell.

**A weak spot.** "White blood cells" meets four cells equally, at the same score: the lymphocyte, the neutrophil, the red blood cell and the blood clot. The two white cells come first only by the order in which a tie is broken. A word that says which, as "white" does of blood cells, counts here for no more than any other word. It is left unfixed.

**Measured.** Seven questions were added before it was drawn. Six are found first. "type 1 and type 2 diabetes" finds it third, after the pancreas and its ducts, and is left so: the word that would mend it is the question's own. No older answer moved, and the blind set's counts are as they were.

## 2026-12-18: what an allergy is (#240 step 7)

`Allergy` draws the lining of a nose and the tissue under it: pollen on the lining, a B cell, a mast cell, and a small vessel below. `allergy`, 0 to 5: before the allergen has been met; the first meeting, a B cell that fits it holding it in a receptor's fork, a helper T cell beside it; that B cell's plasma cells making IgE; the IgE seated on the mast cell's receptors, which is then armed; the second meeting, each allergen joining one IgE to the next; the mast cell's granules let go, histamine out, and the vessel widened and leaking. `allergic: false` is a body that makes no IgE to the allergen. It meets it twice, and nothing happens either time.

**The point is 3.** Nothing happens the first time. At 3 the mast cell is armed and nothing has been felt, and the guide says to stop there and say so, and that a mast cell can stay armed for months or years.

**Built on what is drawn.** The B cell, helper T cell, plasma cells and their colors are ImmuneResponse's, now exported (`PALETTE`). The IgE are Antibody's, which has a third class for them, `"IgE"`: one unit with no hinge and a fourth constant domain on each heavy chain, drawn as each of an IgM's units is. `drawAntibody` takes the units to draw and their scale, so one drawing can put seven of them round a mast cell. The vessel's red cells and the tissue's fibers are GasExchange's colors.

**What people get wrong,** and what is drawn against it.

- _The allergen is harmful._ It is pollen, harmless, and it does nothing itself: the harm is the mast cell's answer, drawn as granules let go and a vessel leaking.
- _The first meeting makes you ill._ It arms the mast cell, and nothing is felt; the drawing at 3 is the same body as at 0 but for the IgE.
- _Everyone reacts, some more._ `allergic: false` makes no IgE, so its mast cell is never armed and the second meeting is like the first.

**Cited,** all Wikipedia: a harmless allergen taken for a threat, the IgE made at a first meeting and the cells sensitized, the cross-linking at a later one and what is let out ("Allergy"); where mast cells live, near vessels and where the body meets the world, their granules, and how fast they let go ("Mast cell"); IgE's chains and domains and its high-affinity receptor ("Immunoglobulin E"); histamine widening small vessels and making them leak ("Histamine"). No OpenStax page was read.

_Judged, with no source read:_ how many cells, IgE and granules are drawn; where each sits; the timing of each step; that a B cell holds the allergen in one receptor's fork.

**Drawn out of scale,** and said in the guide: the IgE about a hundred times too large, so that what joins two of them is seen; the pollen grains far too small, one being larger than a cell; seven IgE where a mast cell holds hundreds of thousands, and 46 granules where it holds 50 to 200. Left out: the cell that first shows the allergen to the helper T cell, and the swelling hours later.

**No mix of its props is refused,** and only a count out of range is refused in words. `outline` draws a heavy line round the tissue and the lining, and a thin one round each cell.

**What read wrong, and the fix.**

- _The B cell held nothing._ The allergen came to rest beyond its receptors' tips. It rests in the fork of the receptor that points up.
- _Pollen fell from outside the frame._ Its grains start lower, inside it.
- _A label for the tissue pointed at the frame's corner._ The tissue has an anchor in open tissue, clear of every cell and of what leaks.
- _It came first for "how do things get in and out of cells"._ Its part "fluid leaking out" met "out". It is named "fluid leaked from the vessel".

**Measured.** Seven questions were added before it was drawn, and all seven are found first. "Why aren't some people allergic" asks for `allergic=false`, and the coverage read "false" as a word, not a boolean; it now reads either. No older answer moved, and the blind set's counts are as they were. Its title was "a first meeting, and a second" at first, and its word "second", which names no part of it, took "why is the second dose stronger" from the immune response; it is titled by what happens, "sensitized, then set off".

**Measured.** Seven questions were added before it was drawn, and all seven are found first. "Why aren't some people allergic" asks for `allergic=false`, and the coverage read "false" as a word, not a boolean; it now reads either. No older answer moved, and the blind set's counts are as they were.

## 2026-12-18: how a vaccine trains the body (#240 step 7)

`Vaccination` tells a vaccine over months and years: a field of cells above, and a line of time under it with three curves, the antibodies in the blood, the memory cells and, at the end, the germ, with a dashed line above which one is ill. `vaccinate`, 0 to 5: before any vaccine, a B cell and a T cell; the first dose, the germ's harmless pieces, antibodies made and the first memory B and T cells left; months on, the antibodies fallen and the memory still there; a booster, its curve rising from the memory left, sooner and higher; years on, the antibodies low again and more memory cells; the germ itself, met at once and gone under the line. `vaccinated: false` is a body never vaccinated: nothing happens until the germ, which goes over the line before the first antibodies come. `HerdImmunity` is a crowd of 35, each meeting those beside them, one ill in the middle and two babies too young for a vaccine. `spread`, 0 to 5, counts the times the germ is passed on, and `vaccinated` is the share vaccinated, 0.8 unless given.

**The point is time and memory.** ImmuneResponse already draws a first and a second meeting up close. What it can't show is what lasts: the antibodies fall within months, the memory cells stay, and a booster builds on them. So the curves are the drawing, and the cells above are counted from them, whole at rest: three memory B cells at the first dose, six after the booster, eight after the germ, and two, three and four memory T cells.

**Built on what is drawn.** The B cell, the T cells, the memory cells and the antibodies are ImmuneResponse's, in its colors (`PALETTE`, and its antibody marks, now exported). The germ is drawn as its antigens are. The crowd's colors are the same: the well in the B cell's blue, the vaccinated in the memory cells' gold, the ill in the antigens' red.

**What people get wrong,** and what is drawn against it.

- _A vaccine is a dose of the disease._ Its pieces can't multiply, and the drawing has no germ until 5; a test holds it to that.
- _Immunity is the antibodies._ At 2 and 4 they have fallen to near nothing, and the memory cells are all still there.
- _A booster starts again._ At 3 the antibody curve rises from where the memory was, sooner and higher than at 1, and the memory cells already there stay.
- _Herd immunity protects everyone, the ill too._ It is about who the germ can reach: with most vaccinated it is stopped at the first neighbors, and the babies are never reached. The one already ill is ill at every count, whatever the share.

**Cited,** all Wikipedia: a vaccine made from the germ killed or weakened, its toxins or a surface protein, protection a week or two after a dose, and some protection waning ("Vaccine"); a booster as a further dose that raises immunity back after the memory has declined ("Booster dose"); memory B and T cells lasting years to decades, and the second response faster and stronger ("Immunological memory"); who herd immunity protects, newborns and those who can't be vaccinated, the threshold 1 − 1/R0, and 92 to 95% for measles ("Herd immunity"). NCIT's "Herd Immunity", C173782, names the crowd drawing, as a GO term names a cell's process. No OpenStax page was read.

_Judged, with no source read:_ the curves' shapes and heights, how long each step lasts, how many cells are drawn, where the ill line falls, and that herd immunity does nothing for one already ill, which follows from the definition and isn't stated in it. The crowd is a grid, each meeting four, and who is vaccinated is one fixed order: a real crowd mixes far more.

**Drawn out of scale,** and said in the guide: months and years shorter than the weeks around each dose, and the line broken where they pass; antibodies and germs hundreds of times too large beside the cells.

**No mix of its props is refused,** and only a count or a share out of range is refused in words. `outline` draws a heavy line round each cell and each person, and a thin one inside.

**What read wrong, and the fix.**

- _The vaccine's pieces were specks, half gone by 1._ They are larger and stay whole through the dose.
- _The memory cells showed as fractions of a cell at rest._ They were counted from the curve. They are counted whole, and grow only between the steps.
- _The germ's curve had a dot at 4._ It began before the germ came, and begins with it now.
- _The ill line lay on the memory curve._ It is lower.
- _The people's shoulders were a bowl._ They are the top of an oval, cut flat.
- _"Babies" and the ill were one key._ The ill babies are keyed apart.
- _"Germs" found the vaccine and the crowd before the microbes._ Their titles said "the germ met" and "who a germ can reach", steps of the story and not what each is. A title names its subject: "memory kept, and a booster", and "who an infection can reach in a crowd". The germ is still a part of each.
- _"Memory cells" found the vaccine before the immune response._ It was one of the vaccine's names, though it names a part, which the vaccine also has. It is no longer one of its names.

**Measured.** Ten questions were added before it was drawn, six of the vaccine and four of herd immunity, and nine are found first. "Vaccinated and unvaccinated immune response" finds the immune response first, by its name, and the vaccine second. Five older ones, "how do vaccines work", "what is a booster for", "why do we get shots", "why do puppies need booster shots" and "what are memory B cells", named only ImmuneResponse; each is a vaccine's question, now found by the vaccine first, and each now names both. The search's own tests ask "vaccines" and "booster shots" of the vaccine for the same reason. Of 648 questions, 571 are found first, "how does my body remember germs" among them, which had been found but not first. No other open answer moved, and the anatomy's counts are as they were.

The blind set was read for this, its fifth reading: 34 found first, from 35, and 7 found but not first, from 6. Counting with the vaccine taken out, and then each of its search words, says it is the vaccine, and its word "booster shot". The word is kept: it is what the vaccine is asked by, and the open questions of shots find it by it. Taking it out because a question no one here has read moved would be tuning on the blind set. Which question moved isn't read.

## 2026-12-19: why antibiotics kill bacteria and not viruses (#240 step 7)

`Antibiotic` draws E. coli, as Cell draws it, beside an adenovirus, one of the viruses of colds, as Virus draws it, and an antibiotic coming to both. `act`, 0 to 4: the two alone, the bacterium making proteins at its ribosomes; the drug comes; it binds what it acts on, in the bacterium only; the bacterium fails; it bursts, or it makes nothing. `drug: "penicillin"`, the family amoxicillin is in, binds at the wall, the wall gives way in gaps, the membrane bulges through them and the cell bursts and spills; `"tetracycline"` sits on the ribosomes, and the new proteins stop. The virus is drawn the same at every count. `AntibioticResistance` is an infection of 45 bacteria under a course, its doses as pills below: most easily killed, eight hardier and darker, two with a resistance gene, a red ring on a plasmid. `course`, 0 to 4: the infection; the first days, the easily killed dead; the last, the hardier too, and only those with the gene left; those left multiply, their offspring like them; the same antibiotic again, which fails. `stopped: true` stops the first course after its first days, pills left in the pack.

**Built on what is drawn.** The bacterium is Cell's E. coli, its parts and keys kept: the wall, the outer membrane, the membrane, the ribosomes, the nucleoid, the plasmids, the pili and flagella. Two of its parts are drawn anew in place, under the same keys: the ribosomes, so the drug can sit on them, and the wall, so it can break. The virus is Virus's adenovirus, untouched. The bacteria of the infection are small rods in E. coli's colors, and the gene is on a plasmid, as E. coli carries its plasmids.

**What people get wrong,** and what is drawn against it.

- _The person becomes resistant._ The gene is drawn in the bacteria, and their offspring have it; the person is not in the drawing at all.
- _Antibiotics help a cold._ The virus beside the bacterium has no wall and no ribosomes of its own, and nothing binds it at any count; a test holds that no molecule comes within it.
- _Stopping early is harmless, or it breeds resistance._ `stopped: true` leaves the hardier alive to grow back, and the next course has them to kill. Whether stopping early breeds resistance is debated: for many infections, once a person is better, there is little evidence it does, and some need long courses whatever. The guide says so, and says to take a course as prescribed.

**Cited,** all Wikipedia: antibiotics not effective against viruses, those on the wall killing bacteria and those on protein synthesis usually only stopping them ("Antibiotic"); penicillin stopping the cross-linking of the wall's peptidoglycan, the wall weakened and the cell lysed, and amoxicillin reaching E. coli through its porins ("Penicillin"); tetracyclines on the 30S subunit of the bacterial ribosome, and taken into bacteria but not into human cells ("Tetracycline antibiotics"); colds caused by viruses, adenoviruses among them, and antibiotics no use against them ("Common cold"); resistance a property of the microbe and not the person, the survivors more common, genes passed on plasmids, and what is known of stopping early ("Antimicrobial resistance"). GO terms for the wall's building and a cell's response to an antibiotic, and NCIT's "Antibiotic Resistance", C17449, name the two. No OpenStax page was read.

_Judged, with no source read:_ how many molecules come and bind, and where; how many bacteria are easily killed, hardier or resistant, and when each dies; that the hardier die late in a course rather than at a higher dose; that the cell bursts where the widest gap opens.

**Drawn out of scale,** and said in the guide: the virus about ten times too large beside the bacterium, and the drug's molecules thousands of times too large.

**No mix of its props is refused,** and only a count out of range is refused in words. `outline` draws a heavy line round the bacterium, the virus and each living bacterium of the infection.

**What read wrong, and the fix.**

- _The flagella ran off the frame._ The bacterium is turned to swim left, its flagella trailing into open space, the virus on the left.
- _The wall's gaps couldn't be seen._ The membrane bulges through every gap, most through the widest.
- _Molecules flew across the virus as they came._ They come straight down or up from the nearer edge.
- _Those with the gene were never drawn._ They never die, and a death that never comes was eased to no number; it is held at none.
- _The second course ended after the story did._ It runs at a faster pace.
- _The resistance named seven parts,_ under the eight every drawing names. The next course's pills are a part of their own.
- _"Why soap kills viruses" found the antibiotic._ Its title said it kills and named the virus, and its virus was keyed "virus". The title names what it is about, what an antibiotic acts on in a bacterium, and the virus is keyed and named as the adenovirus it is.
- _"How bacteria multiply" found the resistance first._ Its motion said "multiply", and each of its parts said "bacteria". Multiplying is E. coli's division; the parts are named without the word, in a drawing that is all bacteria.

**Measured.** Eleven questions were added before they were drawn, and ten are found first. "Can your body get used to antibiotics" finds the antibiotic, not the resistance: nothing in it names resistance, and it is left as asked, a weak spot. "Difference between a virus and a bacterium" now names the antibiotic too, which draws the two side by side. No older answer moved from first. Of 659 questions, 581 are found first, and the anatomy's counts are as they were.

The blind set was read for this, its sixth reading: 33 found first, from 34, and 8 found but not first, from 7. Counting with each drawing taken out, and then each of its words, says it is the resistance's title. The title is kept, as "booster shot" was: changing it for a question no one here has read would be tuning on the blind set. Which question moved isn't read.

## 2026-12-19: why a body runs a fever (#240 step 8)

`Fever` draws three things side by side. A head seen from the left, its brain cut down the middle with the hypothalamus at its base, germs in the throat, a white blood cell beside them, and an artery up the neck to the brain. A patch of skin, its outer layer, its blood vessels and a sweat gland, over a muscle. And below them, a chart of the hypothalamus's set point and the body's temperature over the illness, the gap between them shaded: blue where the body is below its set point, red where it is above it. `fever`, 0 to 5: well, both at 37 °C; the white blood cell's pyrogens reach the hypothalamus, which turns its set point up to 39 °C, and the body, below it, shivers and narrows its skin's vessels; the temperature climbing, still shivering; the fever, the body at its set point, the shivering stopped; the germs cleared, the set point back down, and the body, above it, flushes and sweats; well again.

**Built on what is drawn.** The figures have the hypothalamus (Anatomy's `brain_inside` and `brain_base`), and no figure has the skin's vessels. A figure is pinned by the node that draws it, so one component can't draw another's figure. Fever draws its own sketch of the head, and its guide says to put Anatomy's `brain_inside` beside it, with the hypothalamus highlighted, for where it is. The colors are the figures': the skin's, the gray matter's for the hypothalamus, the brain's own. The blood and the vessels are GasExchange's and Allergy's, as the allergy draws a vessel that widens. The germs are drawn as ImmuneResponse draws them, and the white blood cell in the neutrophil's colors, as Cell paints one. The pyrogens and the set point share a purple, and the hypothalamus takes it on as its set point rises.

**What people get wrong,** and what is drawn against it.

- _The germ heats you._ The germs make none of the heat. The heat is drawn rising from the shivering muscle, under the skin, and a test holds that nothing in the head makes heat. What the germs set going is the body's own thermostat.
- _Cold while hot._ Feeling cold is the blue gap on the chart, the set point above the temperature. A test holds that the body shivers only while it is below its set point.
- _Sweat comes as the fever rises._ The sweat comes only once the set point has fallen below the temperature, and a test holds that it never comes before.

**Cited,** both Wikipedia:
- "Fever": a rise in the set point in the hypothalamus; IL-1, IL-6 and TNF raise it, through prostaglandin E2; the raised set point brings muscle contractions and a feeling of cold, and narrowed skin vessels keep heat in and make one feel cold; when it returns to normal one feels hot, flushes and sweats; normal is about 36.5 to 37.5 °C.
- "Shivering": the muscles shake in small movements and make heat, and a person with a fever feels cold until the new set point is reached.

GO's "fever generation", GO:0001660, names it.

_Judged, with no source read:_
- the head's shape and the brain's, a sketch;
- that the germs are in the throat, as in a sore throat;
- the one white blood cell standing for the cells that send pyrogens;
- the pyrogens drawn riding one artery to the hypothalamus;
- 39 °C as the fever's height;
- how far the vessels narrow and widen;
- how long each part of the illness takes.

**Drawn out of scale,** and said in the guide: the germs, the cell and the pyrogens thousands of times too large beside the head. The chart's course is a typical fever's: how high one goes, and for how long, varies.

**Filed as a response, not a cell.** The search takes the word for a drawing's kind as one of its names: an amoeba is a cell. Filed as a cell, the fever was the first answer to "what is the skin of a cell made of", and it pushed the ribosome out of "how are proteins made in a cell". A fever is no cell. It is filed as one of the body's responses, with the clot, insulin uptake and the allergy (below).

**What read wrong, and the fix.**

- _The set point's line disappeared on the dark ground._ It was drawn in the hypothalamus's own gray-pink. It is purple now, which reads on both grounds.
- _The shaded gaps were muddy on the dark ground._ They are drawn nearly opaque.
- _The widened vessel stuck out past the skin's cut edges._ Its ends are cut square.
- _At 1 and 2 the skin's vessels hardly narrowed._ They looked as they do at 0, though narrowing is half of why a fever feels cold. They now narrow to under a third of their width, and pale as they carry less blood, as plainly as they widen and redden at 4.
- _Shivering was drawn as marks set over the muscle._ The muscle's own fibers quiver now.
- _A capillary loop was out of step with the skin's ridges._ The loops stand under them, and the sweat gland moved to clear them.
- _"Why does malaria fever come back every two days" found the fever before the malaria parasite._ The fever is called "fever", and the parasite had only "malaria". Its infection has had a fever's name all along, falciparum malaria or of old malignant tertian fever, a fever every third day (Wikipedia, "Plasmodium falciparum"). Those are now among its terms, and it is first again.
- _The axis was named "the days of the illness."_ Its ticks are the steps, not days, so it is "the course of the illness". The muscle's heat is "heat, from the muscle".

**Measured.** Twelve questions were added before drawing, and eleven are found first. "Why do I get a fever when I'm sick" finds the fever fourth. The search reads "I'm" as "i" and "m", which the sarcomere's I band and M line and the allergy's type I answer, and the fever has nothing that says "sick". It is left as asked, a weak spot of the search rather than of the drawing. No older answer lost first place. Of 671 questions, 592 are found first, and the anatomy's counts are as they were. The blind set, at its seventh reading, is as it was: 33 found first and 8 not first.

## 2026-12-19: what the body does, filed under what it is (#240)

A drawing's kind is taken as one of its names ("an amoeba is a cell"). The clot, insulin uptake, the allergy, the vaccination and the antibiotic were filed as cells, so each answered "cell" as a cell does. Cells are drawn in each, but none is a cell, and "an allergy is a cell" is false.

**The first try failed.** Each was filed under its own name: "clot", "insulin", "allergy", "vaccination", "antibiotic", as the fever had been. A kind is a sort, and the search treats it as one, in two places:

- A drawing whose name has its kind's word is "one of those". Its other names only say whose, so "vaccination", filed as a vaccination, lost its own name's words. "How a booster raises immune memory" found the immune response first.
- A drawing called by its kind's word alone stands for the kind, and gains half a point over its sort, in every answer. The antibiotic, called "antibiotic", came up in answers about chromosomes and capsids, and so did the fever.

**What each is.** Before making a kind for one drawing alone, ask whether an existing kind is true of it. None of cell, virus, feather, gill, alveolus, ear, molar and crowd is. Two kinds are true of them all:

- A **response** of the body: the clot, to a cut; insulin uptake, a cell's response to insulin (GO's "cellular response to insulin stimulus"); the allergy, to an allergen; the fever, to germs.
- **Medicine**: the vaccination and the antibiotic.

Neither word is the name of any drawing. Only two open questions have "response", "primary and secondary immune response" and "vaccinated and unvaccinated immune response", and both still find the immune response first.

**Measured.**
- Of 681 species questions, 603 are found first, as before.
- No answer moved from first. "How do things get in and out of cells" no longer finds the clot first, which it did only as a cell; it is still found but not first.
- The anatomy's counts, 230 open and 28 blind, and the blind set's, 33/8/6/7/6 at its ninth reading, are as they were.
- `catalog.test.ts`'s cells are the cells alone.
- `guide-pages.test.ts` holds that a response and medicine have counts and no mood.

**The immune response, photosynthesis and cell respiration** were filed as cells too (#240, the same day).

- An immune response is a response, as the allergy and the fever are. Its name is now "one of those": "immune" says whose response it is, and its other names count as saying whose too, unless one is asked whole.
- So "why is the second dose stronger", which it had answered by one word of "booster dose", went to the atlas and axis, by "second". A second dose is a booster, which the vaccine draws. The question names the vaccine too, as the vaccine's other questions of boosters do, and the vaccine is filed under "booster dose", the name of the Wikipedia article it cites for the booster. It finds the vaccine first.
- Photosynthesis and cell respiration are processes. Each is something a cell does, so the question was whether "cell" as their kind served questions about cells. Filed as processes, they were measured against the same questions:
  - Of the questions about cells, none moved from first.
  - "How does oxygen get into cells" is now found first. Respiration had come first for it only by its kind's word.
  - The other cell questions they answered they had won with their own words, as "how do cells get energy from food" and "what does a chloroplast do" still do.
  - Neither "process" nor "response" is any drawing's name. No open question says "process".
- Of 681 species questions, 604 are found first, from 603, and 34 found but not first.
- The anatomy's counts, 230 and 28, and the blind set's, 33/8/6/7/6 at its tenth reading, are as they were.
- The three were released as cells, and a version is never remade. Each plan keeps the kind its versions were filed under before (`FORMER_KINDS` in `species.ts`), so a version a story pinned still draws. `species.test.ts` draws each kept version, which caught the break.
- `catalog.test.ts`'s cells no longer list the three, and "mitochondria" still finds cell respiration first and "chloroplasts" photosynthesis.

## 2026-12-19: how a cut heals (#240 step 8)

`Healing` draws a patch of skin cut through its outer layer into the dermis, with a hair follicle and a sweat gland in the whole skin either side and the fat below, and under it a chart of the scar's strength against the skin's, a dashed line. `heal`, 0 to 5: minutes on, the cut closed by its clot; the first days, inflammation: neutrophils and then larger macrophages come to clear germs and debris, and the clot's top dries into a scab; days 3 to 14, new tissue: granulation tissue grows up from the bottom, red with new vessels, fibroblasts laying collagen in it at random, and the outer layer creeping in from the edges under the scab; about three weeks, the skin closed, the scab off, the cut drawn together; months on, remodeling: the collagen relaid in parallel, most of the new vessels pruned, the red fading; a year on, a pale scar with no hair or sweat gland, four fifths as strong as the skin.

Eleven questions were written before it was filed in the library: "how does a cut heal", "why do cuts leave scars", "why doesn't hair grow on a scar", "what is under a scab", "what are the stages of wound healing", "why is a scar weaker than normal skin", "what does granulation tissue do", "what do macrophages do in a wound", "fibroblasts laying collagen in a healing wound", "remodeling phase of wound healing" and "re-epithelialization under the scab". "What is a scab made of" was already asked, and the clot answers it, as it should: a scab is the clot's top, dried.

**After the clot.** The clot comes before it in the story. Clot draws a vessel's torn wall at a far smaller scale, with no skin, so Healing takes its skin from Fever: the same layers, colors and part names, `epidermis`, `dermis`, `skinVessels` and `sweatGland`. What is the clot's keeps the clot's name and color here, `wound`, `fibrin` and `trappedCells`, and the clot's collagen color is the scar's collagen. The white cells are Fever's, in the neutrophil's colors as Cell paints one.

**What people get wrong,** and what is drawn against it.

- _The scab is the healing._ The scab is the clot's top, dried, a cover. The new outer layer is drawn creeping in beneath it, and the new tissue growing under both. A test holds that the scab is never off before the skin under it has closed.
- _A scar is the same skin grown back._ The scar's collagen is drawn laid at random and then relaid in parallel bundles, where the skin around it is a basket weave, and no hair or sweat gland grows in it. A test holds that every collagen stroke at 5 is level, and that the follicle and the gland stand clear of the cut.
- _It heals back to as strong as it was._ The chart's line never reaches the dashed line: a fifth of the skin's strength at three weeks, and at best four fifths after a year. A test holds it only ever rises and never passes 0.8.

**Cited,** both Wikipedia:
- "Wound healing": neutrophils arrive within an hour and macrophages replace them by two days; fibroblasts enter two or three days after; granulation tissue, of new vessels, fibroblasts and inflammatory cells, appears two to five days after and is red with its capillaries; type III collagen peaks at one to three weeks; keratinocytes migrate from the wound's edges and hair follicles over the granulation tissue but under the scab; contraction begins about a week after; in maturation type III collagen is replaced by type I, aligned along lines of tension, over a year or longer; a wound has about 20% of its strength at three weeks and 80% at twelve months, the most a scar reaches; sweat glands, hair follicles and nerves do not form in a scar.
- "Scar": normal skin's collagen lies in a random basketweave, a scar's aligned in one direction; sweat glands and hair follicles do not grow back in scar tissue; a scar lacks the skin's elasticity, and its redness fades as it matures.

GO's "wound healing", GO:0042060, names it, and it is filed as one of the body's responses, with the clot and the fever.

_Judged, with no source read:_
- the cut's V shape, and how deep it goes;
- how fast the clot's top dries, and when in step 2 the outer layer closes;
- how much the cut is drawn together, by its contraction;
- the strength between three weeks and a year, a smooth rise through 60% at a few months;
- how many cells, threads and vessels stand for the many.

**Drawn out of scale,** and said in the guide: the cells hundreds of times too large beside the skin. The times are a small, clean cut's; a large or infected wound takes longer.

**What read wrong, and the fix.**

- _The scab still showed at 3, gray._ It fades by 2.9, once the outer layer has closed under it, and dries from the clot's red to a brown.
- _The new outer layer could not be seen creeping in._ It is a thin tongue from each edge, just under the scab, and thickens to the skin's own once closed.
- _At 4 the new tissue's red showed through the scar, a muddy brown on the dark ground._ The scar is drawn whole under the fading tissue, so nothing shows through.
- _The fibroblasts and their collagen were too small to tell apart at a phone's size._ Both are larger and darker.
- _The strength's line stalled at every step._ It eased in and out of each point, a staircase. It is one smooth curve through the cited points now, and a test holds that it only rises.

**Measured.** All eleven new questions are found first, "what are the stages of wound healing" once inflammation's step was among those it shows. No older answer moved from first, and "what is a scab made of" still finds the clot. Of 692 species questions, 615 are found first. The anatomy's counts, 230 open and 28 blind, and the blind set's, 33/8/6/7/6 at its eleventh reading, are as they were.

## 2026-12-19: why a muscle is sore after new exercise, and grows (#240 step 8)

`MuscleRepair` draws three things. On the left are the sarcomeres of three myofibrils along one fiber, as MuscleFiber draws them. On the right is a bundle of seven fibers cut across, each in its basal lamina, with satellite cells between lamina and membrane. Below is a chart of the lactate, the soreness and the fibers' size. `train`, 0 to 5:

- 0: rested.
- 1: the exercise. The muscle lengthens as it pulls, as in walking downhill or lowering a weight, and in one row the two weakest sarcomeres give: they are stretched past where their thin filaments reach the thick, and the row's other two shorten to take the slack. Their Z discs smear.
- 2: an hour on. The lactate is gone, nothing is sore yet, and the damage is still there.
- 3: a day or two on, sore. White cells are at the damage, and the satellite cells are woken and dividing.
- 4: a week on, rebuilt. One of each pair of satellite cells is fused into its fiber as a new nucleus, and the other rests again. The soreness is gone.
- 5: weeks of training. Each fiber is about a quarter wider, with more myofibrils to pull, so it is stronger, and there are still seven.

Eleven questions were written before it was drawn: "why do my muscles hurt the day after exercise", "why are my legs sore two days after a hike", "how do muscles get bigger", "does lactic acid make your muscles sore", "what causes delayed onset muscle soreness", "why does walking downhill make your legs sore", "do muscles grow more cells when you work out", "what happens to muscle fibers when you lift weights", "satellite cells repairing a damaged muscle fiber", "eccentric contractions and Z-disc damage" and "muscle hypertrophy versus hyperplasia". Asked of the library before it was drawn, all eleven found nothing drawn for them. Most went to the muscles' figure, the muscle fiber or the sarcomere, and one to a crab, by "walking" and "legs".

**Built on the muscle fiber.** Its filaments, Z discs, titin, nuclei and membrane keep MuscleFiber's names and colors (`PALETTE` in `muscle.ts`), and the sarcomere's lengths come from its `lattice`. The A and I bands are drawn as MuscleFiber colors them, but are not offered as parts. Offered, they made the drawing the first answer to "what's the I band in a muscle", which the sarcomere answers. What this drawing shows is the filaments' overlap and the Z discs. The white cells are Fever's.

**What people get wrong,** and what is drawn against it.

- _Lactic acid makes you sore._ The chart's lactate rises with the work and is gone by step 2, an hour on. The soreness comes only at 3. A test holds that the two are never up at once.
- _Any hard work does the damage._ Lengthening under load does it, and only the sarcomeres stretched past their filaments' overlap are damaged. A test holds that no damage comes before the muscle lengthens, and that at its longest a weak sarcomere's thin filaments no longer reach the thick while the others' still do.
- _A muscle grows by making more fibers._ The fibers number seven at every step, and a test holds it. They grow wider, with more myofibrils packed as closely, and they gain the satellite cells' nuclei. A test holds both.

**Cited,** all Wikipedia:
- "Delayed onset muscle soreness": it increases over the first 24 hours, peaks from 24 to 72 hours, and is gone within seven days; lactic acid returns to normal within an hour of exercise, and the lactic acid theory has been largely rejected; eccentric exercise causes it, with lesions at the sarcomere's Z line, broadened and smeared, then inflamed; the muscle adapts to the same exercise.
- "Muscle contraction": in an eccentric contraction the muscle lengthens under its load, as in walking downhill or lowering a weight; damage is greater in lengthening contractions, with soreness one to two days after.
- "Myosatellite cell": between the sarcolemma and the basal lamina, quiescent in undamaged muscle; on injury they are activated and divide, and they fuse to give their fiber more nuclei or return to rest.
- "Skeletal muscle": muscle cells cannot divide; exercise increases the myofibrils, which enlarge the fibers; satellite cells give nuclei for growth or repair.
- "Muscle hypertrophy": the growth of each muscle cell rather than more of them, and damage is not its main driver. So the guide says soreness is no measure of growth.

GO's "skeletal muscle tissue regeneration", GO:0043403, and "skeletal muscle hypertrophy", GO:0014734 (both looked up in OLS), name it. It is filed as one of the body's responses.

_Judged, with no source read:_
- that the two weakest sarcomeres of one row give, and how far, 5 µm;
- the smear of the Z discs and the torn filaments' angles;
- three satellite cells for seven fibers, each dividing once;
- a quarter wider after weeks of training;
- the chart's shapes between the cited times, and the size's scale.

**Drawn out of scale,** and said in the guide: the sarcomeres and the cells far larger beside the fibers than they are.

**What read wrong, and the fix.**

- _The overstretched sarcomeres still looked overlapped._ At 4.6 µm the gap was too small to see. They are stretched to 5 µm.
- _The satellite cells were lost at the fibers' edges._ They are larger and pale green, set between the membrane and the lamina.
- _The fibers' size and the soreness were both drawn in reds._ The size is in the thin filaments' blue.
- _The stretched strip and its arrows ran past the frame._ The sarcomeres are drawn smaller, and the arrows shorter.

**Measured.** Six of the eleven new questions were found first as the drawing was first filed, and all eleven are now. Three changes were made after reading the answers, so the eleven flatter it:

- "What's the I band in a muscle" had gone to this drawing, so its bands are not offered.
- "Planarian regeneration" and "how do crabs grow a new shell" had come to it by "regeneration" and by "grow" and "new". "Muscle regeneration" is out of its terms, and "new" out of its title.
- "Lactic acid", "walking downhill" and "lowering a weight" are in the names of its parts, the lactate and the lengthening.

No older answer moved from first. Of 703 species questions, 626 are found first. The anatomy's counts, 232 open and 28 blind, are as they were. Only "why muscles work in pairs" shows the change: the elbow's muscles still answer it first, with this drawing now second. The blind set, at its twelfth reading, is as it was, at 33/8/6/7/6.

## 2026-12-19: a pearl oyster, and how it makes a pearl (#240)

**Why, and why this one first.** Thirteen of the 703 questions asked for something not drawn, each asked once, by one asker. By subject the extinct animals are asked most widely (four questions, by school students and children), then the worms, then the crabs and the woodlouse. The extinct four are drawn where open sources give their measures, and so far none has given enough; the first whose sources were enough is "how an oyster makes a pearl", a school student's, which names a pearl oyster among the oysters that would answer it and the mantle and the pearl as what it must point at.

**The pearl oyster is a form of Bivalve.** Its props are a bivalve's: two valves, a hinge, a ligament, adductors, a byssus as a mussel has, ears as a scallop has. What differs is the outline, the sculpture, its inside and the pearl, so it is a form, `pearloyster`, beside the clam, the mussel and the scallop. The species is the black-lip pearl oyster, _Pinctada margaritifera_, the oyster Tahitian pearls are grown in.

**Its shell, from its sources.**

- _The outline_ (`shell.ts`, `"pteriid"`): round below a straight hinge (SeaLifeBase: "subcircular in outline"; Wikipedia: "the hinge is long and straight"). At the front a small ear over the notch the byssus passes through, the front margin bulging well beyond the ear's tip (SeaLifeBase: "markedly protruding beyond the tip of anterior ear"). At the back the hinge runs to a short ear where the margin falls at about a right angle to it (SeaLifeBase: "short and ill-defined", "not drawn out into a wing-like process"; Wikipedia: "the long end of the shell forms a right angle to the hinge"). No hinge teeth (both).
- _The valves:_ the left slightly deeper than the right (Wikipedia), so `cup` is 0.47.
- _Outside:_ densely set flattened concentric scales, drawn as its growth lines, darker and denser than a scallop's. Flattened spines in radial rows, most at the margin, drawn as a spine at each row's end, and pale stripes where the old spines' bases were, broken at each scale (SeaLifeBase). The rows lie low: a quarter of a scallop's rib.
- _Inside:_ silvery nacre with a hint of red and green at its border, within a very dark border (SeaLifeBase), which gives it its name (Wikipedia).

_Judged, with no source found:_ the height, 0.95 of the length for "subcircular"; the width across both valves, 0.3, as nothing open gives how inflated the valves are (one paper gives only heights, another only regressions); 12 rows of spines; the front ear's 0.1 of the length ahead of the beak and the hinge's 0.55 behind it; how far the valves gape; and every color but the black lip and the pale stripes. Its test measures height and length as pearl oysters are measured, from the hinge and along it: the longest caliper of a round shell with a square back corner is a diagonal.

**Opened.** The FAO's account of the related _Pinctada fucata_ gives the anatomy no open page gives for this one. There is one adductor, the posterior, "a massive wedge-shaped bundle", its narrow end up and just behind the heart. The gills are crescent plates. The mantle's free edge is pigmented and fringed with tentacles. The foot is tongue-shaped, with the byssal gland at its root. It has no pallial line drawn and no hinge teeth.

**The pearl.** `pearl`, 0 to 1, on an opened pearl oyster: a cultured pearl grows in its gonad, drawn cut through. A bead is set with a piece of another oyster's mantle (Wikipedia, "Pearl": "a tiny piece of mantle tissue (called a graft) from a donor shell", with "a polished sphere made from freshwater mussel shell", "surgically implanted into the gonad"; FAO: "nucleus implanted in the gonad"). By 0.3 the graft's cells have grown round the bead into the pearl sac ("a pearl sac of external mantle tissue cells"), and from there nacre is laid over the bead "in concentric layers" to 1. Two sizes are judged: the grown pearl is 0.08 of the shell's length, 12 mm in a 15 cm shell, within the "up to 14 mm" of South Sea pearls, and its bead is three quarters of its width. A pearl is inside the oyster, so on a closed one `pearl` is refused, naming `"section": "open"`, and on any other form it is refused, naming the pearl oyster.

**What read wrong, and the fix.**

- Ribs at a scallop's height made it a scallop: deep grooves fanning from the beak. The rows lie at a quarter of the relief, and the pale stripes are broken at each scale, so they read as rows of marks.
- Spines as wide as a rib's crest scalloped the margin. They are half as wide and shorter.
- The pearl's layers could not be seen at six lines in a band a quarter of its radius. Four, darker, read.

**What was there before draws as it did.** The 13 species of Bivalve, Gastropod and Cephalopod, which share `shell.ts`, were drawn in 14 ways each (every view, facing either way, closed, through a count, opened and cut), on the parent commit and on this one, and every digest is the same. A refusal that names two forms now names them both, where it named none.

**Measured.** "How an oyster makes a pearl" is found first. Of 703 questions, 627 are found first and 12 ask for something not drawn; nothing else moved.

## 2026-12-19: flatworms: a planarian regrows, a tapeworm sheds (#240)

**Why.** After the extinct animals, the worms are the subject asked most widely of those not drawn: "tapeworm", by a pet owner, and "planarian regeneration", by a biology student. Five questions were added before drawing, three by school students ("how a tapeworm holds on inside the gut", "how tapeworm segments ripen and break off", "flatworms"), one by a biology student ("parts of a planarian") and one by a child ("a worm that grows back when you cut it"). Each of the two stories people ask about is a prop: `regrow` and `shed`.

**One plan, two forms.** Flatworm (`scene/src/flatworm.ts`) draws a planarian or a tapeworm from above and seen through, as under a microscope. An Annelid is a tube of segments around a body cavity, and neither flatworm is: a planarian's body is one piece, and a tapeworm's segments are each a whole reproductive unit, made at its neck and lost at its end. So it is a plan of its own, and both forms share its outline, its view and its props.

**The planarian,** the brown planarian _Girardia tigrina_ (NCBITaxon:6162; Wikipedia, "Planarian" and "Girardia tigrina"): soft, flat and wedge-shaped, a blunt triangular head with an auricle at each side, two eyespots in pale patches, a two-lobed brain and two nerve cords in a ladder, a pharynx mid-body reaching the mouth on its underside, a gut with one branch forward and two back with no other opening, its stem cells, the neoblasts, and spots of pigment over its back.

**How it regrows.** `regrow` cuts it in three at 0, behind the pharynx, through it and ahead of it, and by 1 each piece is a whole worm in proportion, as Wikipedia gives it: "fragments as small as 1/279th" regrow "within a few weeks", from the neoblasts. A pale bud of new tissue, the blastema, grows out from each cut, and the head and its eyes form in it early; then the old tissue is remodeled until the piece is a small whole worm. The old tissue keeps its place and length, as a piece does not feed while it regrows, and the test holds each end of it where it was cut. _Judged:_ where it is cut; how long the buds grow, a ninth of a whole worm at the head and a twentieth at the tail; that a bud is at least half as wide as its piece; the order and pace of each stage, the buds by 0.4, the eyes from 0.3, the pharynx from 0.6, and the pale gone by 1; the width, a sixth of the length; and every color.

**The tapeworm,** the pork tapeworm _Taenia solium_ (NCBITaxon:6204; Wikipedia, "Taenia solium"; the CDC's DPDx, "Taeniasis"; ADW): a scolex with four suckers and a rostellum with two rows of large and small hooks, 22 to 32 in all; a short neck; a chain of proglottids, each with both sexes, a common genital pore at its side, many testes and an ovary of three lobes; those full of eggs longer than wide, with 7 to 13 uterine branches each side. It has no gut and absorbs its food through its skin (ADW). The drawing gives it 26 hooks and 10 branches, and is shortened: a real one has hundreds of proglottids, 800 to 900, and the drawing 24, a judged shortening that keeps the order in which they grow.

**How its segments ripen and break off.** `shed` counts the segments moving back from the neck, as ADW gives it: "the proglottids mature sexually as they progress in the posterior direction". A new one buds at the neck each count; each grows from wider than long to about square, mature, to longer than wide, gravid (CDC), and each count the last, full of eggs, breaks off and drifts away, as gravid proglottids pass in the feces. A segment keeps its pattern, its pore's side and its testes, as it moves back, so a count ends as the next begins. `view: "scolex"` draws the head up close among the gut's villi. _Judged:_ the drawn count; the sizes of each stage; where maturity begins and ends along the chain; the drift; and the scolex's shape in the close view.

**The search.** NCBI names Platyhelminthes "flatworms", and Wikipedia ("Worm") counts the flatworms among the worms, so `worms` is one of their plain names, as it is the annelids'; "worms" now finds both. "Segmented worms" finds the six annelids first and then the flatworms, on "worms" alone; its test said the annelids only, and now says so. "Cut" is a word of `regrow`, since its story begins with a cut. ADW's account of the tapeworm gives "polar", "temperate" and "tropical" among its habitats, and it came second for "animals that live in the arctic". An endoparasite lives inside its host, and its account's places are where its hosts live. So a host entry (`scene/src/hosts.ts`) may now say, in a source's own words, where it lives inside them (`within`), held to the source by its test as its hosts are, and the places of an account or a habitat source are not read for one that does (`scripts/ways.ts`). That is a rule from the data, not a list: the tapeworm ("in the small intestine of a human host", ADW), the malaria parasite ("inside the erythrocyte", Wikipedia) and HIV ("cells in the human immune system") say so, and the tapeworm, the only one with an account, keeps "invertebrate" and "metamorphosis" and loses its places. It is no longer found for the arctic or for polar bears. The cat flea lives on its hosts, not in them, and keeps its own.

**What read wrong, and the fix.**

- _The new tissue covered half of each piece_ and the eyes came in only at the end, as the piece was drawn over the whole worm's length from the start. The new tissue now buds from the cut, the head forms in it first, and the proportions come back last.
- _A bud as wide as its piece_ was a pale block, and one shrunk to its own scale a stalk with a pinhead. It narrows from the cut to half the piece's width, and its eyes are drawn at the bud's size.
- _The eyespots and brain were twice their size,_ the gut a fishbone and the pharynx a sliver. They are smaller, thinner and wider.
- _The segment breaking off faded but its eggs did not._ It fades whole.
- _The hooks were a scribble._ They are a crown of curved hooks, the small row between and behind the large.

**Measured.** All five new questions and both of the earlier two are found, six first. "How a tapeworm holds on inside the gut" finds the throat and the esophagus first, on "inside" and "gut", and the tapeworm third. Of 708 questions, 633 are found first and 10 ask for something not drawn; with the rule for what lives inside its host, the open and the blind counts of the species and of the body's figures are all as they were (33, 8, 6, 7 and 6 blind; the body's 232, 30, 6 and 5 open and 28, 15, 1 and 4 blind). Nothing else moved. The planarian falls among the answers to "guinea pig", "parts of a pig" and "why ladybugs have spots", its "pigment spots" meeting "pig" and "spots", without changing what is first.

**Still not drawn, and why.**

- _Ebola, not drawn by decision._ A lookup of its structure was refused, and it is not looked for elsewhere.
- _Archaeopteryx, the ammonite, the trilobite and Pteranodon, blocked by sources._ Each was looked for a second time in open sources: museum pages, Wikimedia and open-access articles. For Archaeopteryx, the twelfth specimen's table (PMC5788062) and Foth and Rauhut 2017 (PMC5712154) give its limb bones and skull, and Wikipedia its feathers and the Berlin neck, but no open source gives the neck, trunk and tail of one specimen, and no plan has flight feathers. For the ammonite _Dactylioceras commune_, Wikipedia gives its diameter, width, round whorls and forked ribs, but not how far its whorls overlap or how many ribs it has. For the trilobites _Elrathia_ and _Phacops_, Wikipedia and museum pages say only what they look like; the one set of measurements is a dataset to download. For Pteranodon, Wikipedia gives its wingspans, body and tail, but no lengths of its wing bones, and it would need a plan of its own.

## 2026-12-19: A lizard's tail (#240)

**Why.** Of the five things asked once each that a plan already near could carry, the lizard dropping its tail is the nearest: Reptile draws a lizard, and only the breaking is missing. "How a lizard loses its tail" was asked by a child; two were added before drawing, by a pet owner ("my leopard gecko dropped its tail") and a school student ("autotomy in lizards").

**The species,** the common leopard gecko _Eublepharis macularius_ (NCBITaxon:481883; Wikipedia, "Common leopard gecko"): a yellow to brownish-orange ground with dark spots over the back, mobile eyelids, toes without the adhesive lamellae of climbing geckos, and "distinctly thick tails that store fat", which it can drop and regrow. It is drawn on Reptile's gecko head with clawed feet, a slit pupil (ADW) and spots. Its measures, and which numbers decided them:

- _The tail,_ from McLean and Vickaryous (2011, BMC Developmental Biology, open in PMC), who measured 89 of them: "the original tail resembles a tapering cone and represents approximately 41% of the total body length", circular to ovoid in section, with four bands of fat along its vertebrae. Reptile gives a gecko's tail 46%, so its `tail` is 0.89. A new proportion, `tailGirth`, makes the tail a broader cone, its width at the base over a lizard's, narrowing to as thin a tip; its depth stays a lizard's, the fat lying at its sides. At its default of 1 it changes nothing. 1.17 makes the cone's base as wide as the trunk where the two meet (judged: that they meet without a step).
- _The girth,_ derived from Wikipedia's lengths and weights (adults 18 to 28 cm, 50 to 80 g): at about the density of water the drawn body weighs 65 g at 23 cm, the middle of both ranges, at `girth` 1.4. The ends of the ranges give 1.2 for the longest and lightest and 1.8 for the shortest and heaviest. The girth widens and deepens the trunk, the head and the legs with it.
- _The head:_ no source read gives its measures. One paper measured the head's length and width in this species (Kratochvíl and Frynta 2002), but in a file not read here. Judged: 1.25 of a gecko's length.
- _Judged:_ the spots' number and size, and every color.

**How it drops its tail.** A build prop, `autotomy`, is given only to a lizard whose sources say it drops its tail, and `dropTail`, 0 to 1, breaks it (Wikipedia, "Autotomy"): in intravertebral autotomy the tail breaks across a fracture plane through a vertebra in the middle part of the tail, as the lizard contracts a muscle to fracture it; sphincter muscles close round the caudal artery so it hardly bleeds; "in many species the detached tail will continue to wriggle", distracting the predator from the fleeing lizard; the tail stores fat and helps it move, so it is not dropped lightly; and the tail grown again is often shorter, with cartilage in place of bone. At the first touch of `dropTail` the segment across the break is gone, a gap between the stump and the piece; the piece falls to the ground behind it, each of its segments keeping its length and turned on the ground by a wave running down it, which dies away so that by 1 it lies still. The stump's end is the anchor `breakPoint` and the piece the part and anchor `droppedTail`, refused in words while the tail is whole or on a lizard not given `autotomy`. `dropTail` is refused beside `coil`, and the box holds every stage of it. Where it breaks is from McLean and Vickaryous: every caudal vertebra but the first and the last few is crossed by an autotomy plane, so it can break almost anywhere along the tail (Wikipedia's "Eublepharidae" says near the vent), and they made it drop the tail by grasping it "halfway between the cloaca (vent) and the tail tip". It breaks there. _Judged:_ how far the piece falls behind (5% of the length); four wriggles, swinging up to 38°, and when they die away.

**What changed of what was there.** Every other Reptile species, and every species of each plan that draws with `drawSegments`, 73 of them in twelve looks each, was drawn by the code before and by this: every mark, issue, box and anchor is the same. The one difference is the warning that lists Reptile's props for one it does not take, which names `autotomy` and `dropTail` now.

**What read wrong, and the fix.**

- _No gap showed at the break._ The segments were drawn by place in a list, and skipping the one across the break moved every one behind it up a place. They are drawn by their own number now.
- _A dark stroke ran from the stump into the gap,_ a spot reaching for the same spot on the next segment and the seam running on past the end. A broken end now reaches for nothing.
- _A step on the back at the hips,_ the thick tail starting wider than the trunk ends. The tail now swells behind its base.
- _The gecko read as a newt,_ long and thin, its thick tail a whip, its head small. Its girth is now from its weight, its tail's length and shape from McLean and Vickaryous, and its head larger, judged.
- _Almost no stump._ The drawing broke the tail where its number said, 0.35 of the way down; with the legs at the hips, that left the body ending just behind them. The number was judged. It is now the source's, halfway, and the test measures it from the hips.
- _A notch on the back at the hips._ A gecko's trunk is drawn flatter than its tail, so its back steps up where they meet, slightly, in every gecko drawn before. `tailGirth` deepened the tail with its width and made the step a notch. It widens the tail alone now, and the step is the one the tokay gecko has had.

**Measured.** All three questions about it are found first, the leopard gecko ahead of the other lizards, and "lizards" and "reptile" count it. Of 710 questions, 636 are found first and 9 ask for something not drawn. The blind counts of the species and of the body's figures are as they were. No other answer moved: "difference between a leopard and a jaguar" lists the leopard gecko fourth, after the jaguar, the leopard and the leopard slug.

## 2026-12-19: A tick, and how to take one off (#240)

**Why.** "How to remove a tick", asked by a pet owner, is the next of the five things asked once each that nothing drew. Four were added before drawing: by a school student ("how a tick holds on to your skin"), by children ("why a tick gets so big", "how ticks get on you") and by a biology student ("parts of a tick").

**A plan of its own.** Arachnid draws a spider or a scorpion as two pieces joined at a waist. A tick is one piece, with its mouthparts standing out ahead on a capitulum, and what is asked of it is what no spider does: hold on in skin, swell to several times its length, and wait on grass. So `Tick` (`scene/src/tick.ts`) draws a hard tick, an adult female, from above, from the side, or feeding in the skin cut through (`view: "bite"`).

**The deer tick,** _Ixodes scapularis_ (NCBITaxon:6945; Wikipedia, "Ixodes scapularis" and "Tick"): an adult female 3 to 4 mm long, her scutum dark and plain against the orange or red rest of her body, covering close to half the body's length (Nadolny and others 2021), where a male's covers all of it, so he cannot engorge; the capitulum projecting forward, with two palps, which sense, rectangular in this species, two chelicerae, which cut the skin, and the hypostome, which anchors it ("harpoon-like" and "barbed", Wikipedia, "Hypostome (tick)"); eight legs of seven segments, dark brown or black, as the name says (UMaine), and Haller's organ on the first pair's tarsi, which detects a host's odors. A female feeds for 4 to 5 days.

- _The mouthparts._ An _Ixodes_ female's are "usually long and slender" (Wikipedia, "Ixodes"). No source read measures a deer tick's; in 50 females of another hard tick, _Dermacentor kamshadalus_, the capitulum is 0.97 mm against a scutum of 2.21 mm (Apanaskevich 2013). _Judged_ from that and the deer tick's scutum of half its body: the capitulum a quarter of the body's length.
- _Full._ No source read gives her length full; a female of her genus, _Ixodes ricinus_, is 3.0 to 3.6 mm unfed and 11 mm full, so her `engorged` is 3.3, judged from the genus. Full she may be as wide as 6 mm and may appear gray (OSU), from tan to gray or dark brown (UMaine): her half width full is at most 0.27 of her length, and she goes from red-orange to gray as she fills. _Judged:_ the gray, and her depth full.
- _From the side_ she is a flattened oval, domed above and a little rounded below. Her legs come from coxae under the front half of her body and reach out to the side as much as down, so from the side each rises a little from its coxa and bends down, low beside her, never over her back. _Judged:_ her depth, a quarter of her length unfed.

**What it does.**

- `engorge`, 0 to 1, swells the body round the scutum and the legs, which keep their size, to `engorged` times its length (Wikipedia: "Their weight may increase by 200 to 600 times"). Full, it is too heavy to stand: its belly comes down to the ground. It goes gray as it fills. _Judged:_ its outline full, and its depth.
- `mood: "questing"` (Wikipedia, "Tick"): it clings to a blade of grass by its third and fourth pairs of legs and holds its first pair out, waiting to grasp a passing host. It cannot jump. Questing is drawn from the side, so the mood chooses that view when none is given; any other view is refused in words, and so is `engorge`, as it quests before it feeds. _Judged:_ its angle on the blade.
- `view: "bite"`: the skin cut through, the hypostome and chelicerae in it past the epidermis, the capitulum's base resting on the skin and the palps lying out flat on it, the body tilted up behind. `remove`, 0 to 1, is the CDC's "Removing a Tick": fine-tipped tweezers come in and close on it at the skin's surface, so as not to squeeze its body, then pull it straight away with steady, even pressure; the skin tents a little while the barbs hold, the hypostome slides out, and a mark is left. _Judged:_ the layers' depths, the tilt (32°), the timings (the tweezers in by 0.2, closed by 0.35, the pull from 0.4), and how far the skin tents.

**What read wrong, and the fix.**

- _In the skin it lay the wrong way,_ its body tilted down into the skin. It is turned the other way, and its mouthparts are set at its belly, so its body stays clear of the skin.
- _From the side it was a thin flat slab, its thick legs arched over its back like a crab's, and its capitulum a third of its length._ It is a flattened oval with depth, its legs thinner, low from its belly and bending out and down, and its capitulum a quarter of its length, as above.
- _Feeding, its palps went into the skin beside the hypostome._ Only the hypostome and chelicerae go in; the palps lie out flat on the skin, and the capitulum's base rests on it.
- _Full, it stayed red-orange._ It goes gray, as its sources say.
- _Full, it sank below its feet._ Its belly now comes down to the ground.
- _In the dark theme its dark legs and scutum were lost._ Hard parts are lit along their top, inside their shape, as flat illustration draws a dark part (`litBand`), so they read on either page and are no outline; on a light one the band is sheen.
- _Its scutum was drawn smaller_ than half its back, from the general account that a female's is small; the deer tick's own source says close to half, and it is drawn so.

**Measured.** All five questions about it are found first. Of 714 questions, 641 are found first and 8 ask for something not drawn; the blind counts of the species and of the body's figures are as they were. The deer tick joins the answers to "deer antlers", "how fleas bite a dog" and "how mosquitoes bite", after what is first.

## 2026-12-19: A pill bug rolls into a ball (#240)

**Why.** "Pill bug rolling into a ball", asked by a child, was not drawn: nothing in the library had jointed plates that roll up. Three questions were added before drawing: by a school student ("why do roly-polies roll into a ball"), a biology student ("woodlouse body segments") and a child ("is a pill bug an insect").

**A plan of its own.** Crustacean draws a crab, a lobster or a shrimp, a carapace over head and thorax; Myriapod coils a millipede flat, as a spiral. A pill bug's back is a row of plates that bends round into a ball, so `Isopod` (`scene/src/isopod.ts`) draws it, from above (the default) or from the side.

**The common pill woodlouse,** _Armadillidium vulgare_ (NCBITaxon:13347; Wikipedia, "Armadillidium vulgare" and "Woodlouse"): 8.5 to 18 mm long; its plates dark grey or brown with faint cream or yellow spots; the head, one segment; the pereon, seven segments, each with a pair of legs, fourteen in all; the pleon, five; the pleotelson at the end with small uropods; its first antennae tiny stubs between the large second ones. It rolls into a ball when disturbed, its thick cuticle outside and its soft underside protected, and draws its antennae in as it rolls. It breathes through its pleopods. A pill millipede, which looks alike, has 17 or 19 pairs of legs and 12 segments.

_Judged:_ each plate's share of the length (the first of the pereon the longest, the pleon's each under a third of a pereon's); the breadth from above, half the length, the head narrower; the depth from the side; the spots' places, in rows. From above only the tips of its legs show past its plates: neither page says how much of a leg shows, and rolling "can protect against predators by covering the soft underside" (Woodlouse), so its plates reach past its legs.

**What it does.** `curl`, 0 to 1, rolls it. Its back is an arc that turns from a dome walking to near a whole circle rolled, keeping its length. Walking, its belly is flat under the dome; as it bends, by 0.4, its body becomes a band of one depth along the arc, the belly and legs on the inside of the curve, and it keeps that depth as it rolls. The depth is the ball's radius, the back's length over its turn at the end (0.18 of the length, near the fifth its side view is deep), so when head meets tail the band fills the circle and the ball is whole. Its legs fold in toward the middle and are inside by 0.9; its antennae draw in by 0.7. Rolling is drawn from the side; `curl` with no view draws it so, and `curl` from above is refused in words. _Judged:_ the curve's shape between, the order (antennae first, then legs) and the timings.

**What read wrong, and the fix.**

- _Half rolled, its plates were wedges reaching to the curve's middle,_ its body deeper the more it bent, a fan. Its depth had been set walking and its belly then folded to the middle. It is a band of one depth now, its legs inside the band's inner edge, and the ball closes because its radius is that depth, not by filling the middle.
- _From above its legs stood well out past its plates._ Only their tips show.
- _From the side its antenna hung to the ground,_ the head's slope carrying it down. It points ahead and a little up, its flagellum turned up.
- _The plates' edges were near black, and a light line along the back read as a rail._ The edges are a little darker than the plates, and the sheen fainter.

**Measured.** All four questions about it are found first, and "how a hedgehog rolls into a ball" answers with it after the hedgehog. Of 717 questions, 645 are found first and 7 ask for something not drawn.

## 2026-12-19: blood types, and giving blood (#240 step 8)

Nothing was drawn for it, and people get it wrong. There are three drawings, since there are three questions: what a type is, what happens when one person's blood is given to another, and why Rh matters in a second pregnancy. They share `blood-group.ts`.

Twelve questions were written before any was drawn: "what are the different blood types", "what makes blood type A different from type B", "which antibodies does type O blood have", "what does positive or negative mean in a blood type", "what happens if you are given the wrong blood type", "why can't you just give anyone any blood", "why can O negative blood be given to anyone", "why is AB the universal plasma donor", "what is agglutination of red blood cells", "what happens when an Rh negative mother has an Rh positive baby", "why is the second pregnancy at risk in Rh disease" and "how does the anti-D injection protect a baby". Asked of the library then, all twelve found nothing drawn for them. Half went to the lung's alveolus or the kidney, by "blood".

**`BloodTypes`,** `blood_types`: a red cell of A, B, AB and O in its plasma, side by side, and under each the cell's chain of sugars up close. `layers`, 0 to 3: the chain all four have; the last sugar, which is the type; the plasma's antibodies; the RhD protein. `types` draws fewer.

**`Transfusion`,** `blood_transfusion`: the bag and the receiver, each with its type, over a vessel of the receiver's. `transfuse`, 0 to 4: before; given; held; clumped; burst. `donor` and `receiver` are any of the eight types, and `give` is red cells or plasma.

**`RhPregnancy`,** `rh_pregnancy`: an Rh negative mother's blood over her Rh positive baby's, the placenta between, and a line of her anti-D. `course`, 0 to 5: the first pregnancy; the birth, when the baby's cells get into her blood; weeks after, with anti-D and memory cells; a second pregnancy; the anti-D across the placenta; the baby's cells broken up. `injection` gives her anti-D at the birth.

**The rule is written once.** A type is its sugars (`bloodOf`), and its plasma is against the ones it lacks (`plasmaOf`). An antibody holds to a cell that has its sugar (`holding`). Who can give to whom is in no table: it follows, for red cells and for plasma, for all 64 pairs.

**Built on what is drawn.** The red cells and plasma are GasExchange's colors. An IgG stands as Antibody places it, drawn as a Y of lines since it is small. An IgM keeps only what can be read at its size: five Ys round a middle, with a cap on each of its ten arms. Antibody draws the rest of it close up, its five units at five of a hexagon's six places and the J chain in the sixth. The B cell and memory cells are ImmuneResponse's. An A sugar is a square and a B a dot, as the usual symbols for those sugars are, and the antibodies' caps are flat for an A and domed for a B, so nothing is told by color alone.

**Why they clump** is in the picture. An IgM holds one cell with one of its Ys and another cell with another, and that is what pulls the cells together. The places of five cells and seven IgMs were solved for together, so that each IgM has a tip on a sugar of two cells and nothing overlaps. On a cell with both sugars the two alternate, so there are two solutions: one for cells held by one kind of antibody, and one for cells held by both, in turn. A test holds, for every donor and receiver that don't match, that each IgM's tips are on the sugar it is against, on two cells, by two of its Ys. The eighth holds one cell.

**What people get wrong,** and what is drawn against it.

- _A type is something dissolved in the blood._ It is sugars on the red cell, and the plasma holds the antibodies. A test holds that no type's plasma is against a sugar its own cells have.
- _A mismatch harms the receiver's cells._ The donor's cells are held, clumped and burst, by the receiver's antibodies, and the receiver's own stay whole. A test holds it, and that a match is the same at every count after the cells come in.
- _O negative can give anything to anyone._ For red cells. A test finds which types can give to all eight by the antibodies: O for red cells, and AB for plasma. It holds that for every pair the rule for plasma is the rule for red cells turned about. Rh is why it is O negative and not O positive.
- _Anti-D is there like the others._ It comes only after RhD is met. A test holds that none is made before the first baby's cells are in her blood, and that by then that baby is born. With the injection she never makes it.

**What each is.** The transfusion is medicine and Rh in pregnancy a response. The types are neither, and the first two kinds tried were not true of them:
- Filed as a cell, the drawing came first for "how do B cells make antibodies", by "cells".
- Filed as blood, it took "how sharks sense blood" from the shark.
- A blood type is a difference people inherit, so its kind is **trait**, named by the NCI Thesaurus as a crowd's is (NCIT:C61009).

The others are GO's "humoral immune response mediated by circulating immunoglobulin" (GO:0002455), with NCIT:C15192, "Blood Transfusion", and NCIT:C113150, "Rhesus Isoimmunization". All were looked up in OLS.

**Cited,** all Wikipedia:
- "Blood type": which antigens and antibodies each type has; O negative red cells for anyone, AB positive a receiver from anyone, and for plasma the reverse; plasma is diluted, so a strong reaction to it is unlikely.
- "ABO blood group system": the A and B epitopes are sugars, N-acetylgalactosamine and galactose; the antibodies are usually IgM, made in the first years of life against food, bacteria and viruses; Landsteiner saw cells clump in others' serum in 1900.
- "Hh blood group": both are made from the H antigen, which ends in fucose and galactose and is present in O.
- "Acute hemolytic transfusion reaction": the receiver's IgM activates complement, which opens the cells; within 24 hours; about 2 percent are fatal.
- "Rh blood group system", "Rh disease" and "Rho(D) immune globulin": RhD is a protein; anti-D is IgG and comes of pregnancy or transfusion; the baby's blood gets into the mother's at the birth; IgM doesn't cross the placenta and IgG does; 16 percent without the injection and 0.1 percent with it; given at about 28 weeks and within 72 hours of the birth.

_Judged, with no source read:_
- how many cells there are, and how many are held, clumped and burst;
- that the first to burst is in the middle of the clump;
- three of the baby's cells in the mother's blood, and four of six broken up in the second;
- the line's shape, and how far it falls between the pregnancies.

**Left out,** and said in the guide: complement; the first injection, at about 28 weeks; IgM anti-D, made first; ABO in the pregnancy; the other blood groups.

**What read wrong, and the fix.**
- _The IgMs looked like coral._ They kept Antibody's close-up detail, notched tips on thin chains, at a size with no room for it. They are five plain Ys now, with solid caps, and there are two in each plasma, not four.
- _The clump was cells set close, with IgMs lying among them._ Nothing showed what held them. Each IgM now reaches from one cell to the next.
- _In its card, an IgM touched the cell it must not hold._ It keeps clear, the gap between two of its Ys toward the cell.
- _The RhD proteins sat on the sugars' stalks._ They stand between them.
- _Plasma in the bag was gray._ It is straw yellow.
- _Loose anti-D lay over the cells._ Each is placed where it is clear of every cell.
- _Antibodies on the baby's lowest cells ran past the frame._ Each holds RhD on a side with room.

**Measured.** Nine of the twelve new questions were found first as the drawings were first filed, and all twelve are now, after the answers were read, so the twelve flatter it:
- The title of the transfusion says "blood type" and "given", and its terms "O negative donor" and "AB plasma donor".
- "Antibodies" is out of the title of the types, where it took "what do antibodies do" from the antibody, and "baby" out of the title of Rh, where it took "what is a baby duck called" from the mallard.

No older answer moved from first. Of 729 species questions, 657 are found first. The anatomy's counts, 236 open and 28 blind, are as they were, and so is the blind set at its thirteenth reading, at 33/8/6/7/6.

## 2026-12-19: A hermit crab changes shells (#240)

**Why.** "Hermit crab changing shells", asked by a child, was not drawn: nothing here had a soft body in a borrowed shell. Three questions were written before it was filed in the library: by a school student ("why do hermit crabs need a bigger shell"), a biology student ("a hermit crab's soft abdomen") and a child ("hermit crab hiding in its shell").

**A plan of its own.** Crustacean's bodies are armored from end to end, and its moods and gaits are a crab's, a lobster's or a shrimp's. What a hermit crab must show is the shell, the opening, and the soft half that lives inside, so `HermitCrab` (`scene/src/hermit.ts`) draws those, from the side.

**The shell is a snail's own.** The note above that nothing here drew a shell wound round an axis no longer holds: `shell.ts` has grown them since. The crab's is the common whelk's, with the measures of the library's whelk, posed in space with its apex raised and its opening rolled toward the viewer. So it is right-handed whichever way the crab faces, and a crab facing left is drawn for itself, never mirrored: its small left claw is then the nearer one, and the shell lies over its back. Gastropod now lends the drawing of a coil by its paint and its place (`coilSeen`, `coilEls`), and draws as it did.

**The common hermit crab,** _Pagurus bernhardus_ (NCBITaxon:174397; Wikipedia, "Pagurus bernhardus" and "Hermit crab"; the Wildlife Trusts; ADW): its carapace to 3.5 cm; reddish brown; its right claw larger than its left, both rough; four antennae; its abdomen soft and coiled to the right, the tip clasping the shell's column; its last two pairs of legs greatly reduced, holding the shell, so they are inside and not drawn. It is often found in periwinkle and whelk shells.

**What it does.**

- `withdraw`, 0 to 1, draws it in until its large claw lies across the opening, since a hermit crab drawn in blocks the entrance with its claws (Wikipedia). Only what is in the opening shows, cut at its edge.
- `change`, 0 to 1, moves it into a larger shell. It feels the empty shell with its claws while its legs hold its own, comes out, its abdomen bare and curled under, turns on the spot, and backs in. It ends facing the other way, in the new shell, with the old one left behind.

_Judged:_ its limbs' shapes; how the shell is carried; the shell's size against it, its carapace about two fifths of the shell's length; that the old shell is three quarters as long as the new; that it turns on the spot between them; and the pace of each step.

**What people get wrong,** which the guide says: it did not make its shell and cannot enlarge it, and without one its back half has no armor.

**What read wrong, and the fix.**

- _Rolled square to the viewer, the shell showed slivers of the page_ along its edges, where the whorls turn away. Its apex leans toward the viewer now, and none show.
- _The small claw, nearer when it faces left, hid the large one_ in the opening. The large claw is drawn in front, as it is the one that shuts the door.
- _Its eyes were lost on the dark._ Each has a pale rim.
- _Its near legs crossed its carapace as a zigzag._ They leave from under its edge.
- _Coming out, the curled tip of its abdomen showed through the shell's lip._ It is straight inside the shell and curls once it is out.

**Measured.** All four questions about it are found first. Of 732 questions, 661 are found first and 6 ask for something not drawn. The table's "before" column had missed 14 questions added with the flatworms, the gecko, the tick and the pill bug, none of them drawn then; it counts them now, and these three. "How a turtle hides in its shell" found the crab first while its motion was filed under "hides", so it is filed under "withdraws" alone. "How do crabs grow a new shell" now finds it ahead of the crabs; none of them is drawn molting, so it is counted, as before, as drawn without its motion.

The blind set has 32 found first, from 33, and 9 found but not first, from 8; the rest are as they were. It is the hermit crab, since the set was at 33 without it. "Move" and "switch" were taken out of the words its change is found by, because they name no change of shells in particular; the count stayed at 32. The drawing and its words are kept, as the vaccine's and the resistance's were: changing them further for a question no one here has read would be tuning on the blind set. Which question moved isn't read.

## 2026-12-19: how an artery clogs, to a heart attack or a stroke (#240 step 8)

Nothing was drawn for it, and most people picture it wrongly: grease on the inside of a pipe that slowly closes. `Clot` already had the vessel, the platelets and the threads that the last part of it needs.

Twelve questions were written before it was drawn: "what are clogged arteries", "why do arteries get clogged", "how does cholesterol build up in an artery", "how does a plaque breaking cause a heart attack", "what is the difference between a heart attack and cardiac arrest", "how does a blood clot cause a stroke", "how does a stent work", "how do statins help your arteries", "why does angina come on when you climb stairs", "how does a fatty streak become a plaque", "what makes an atherosclerotic plaque rupture" and "why does atherosclerosis have no symptoms for years". Asked of the library then, eight went to the figures of the arteries and the heart, which show where and not how. The stent and the rupture found nothing, the fatty streak went to an orchid, and the years without symptoms to a feather.

**`Atherosclerosis`,** `atherosclerosis`: one artery, cut along its length and cut across through the plaque, and beside it the heart it feeds, a ring where this is. `clog`, 0 to 6: healthy; LDL in under the lining and white cells after it; foam cells; a core of fat under a fibrous cap; the cap broken; a clot on it; the muscle past it dying. The props change what comes of it:
- `feeds: "brain"` is one of the neck's arteries. The clot doesn't fill it. A piece breaks off and sticks in an artery of the brain.
- `narrow` is a plaque with a thick cap, which narrows the channel and holds. With `effort` the muscle past it is short of blood, which is angina.
- `statin` has less LDL in the blood.
- `stent`, 0 to 3, threads one in, opens it on a balloon and takes the balloon out, at any `clog`.

It is one drawing and not three, since the plaque is the same one: a heart attack, a stroke, angina and a stent are told from it by a prop.

**The cut across is there for the wall.** Along its length the wall bulges on one side, which could be read as a bend. Cut across, the whole artery is larger than the dashed ring it began as, and the channel in it is nearly as wide.

**What people get wrong,** and what is drawn against it, each a test:
- _The fat is stuck to the inside._ It is under the lining at every count, and the cap is over it.
- _The channel slowly closes._ The wall goes out further than in at every count, and the channel loses no more than 20 percent of its width before the cap breaks. The blood is stopped by the clot: the plaque is the same size at 3 and at 5.
- _A heart attack is the heart stopping._ The heart beats between counts through the clot and the dying, all but the part that has died.
- _The plaque that hurts is the one that breaks._ The narrow one is short of blood only on an effort and goes no further than 3. The wide one is never short until its cap breaks.
- _A statin dissolves plaque, and a stent takes it out._ The core is there with either. The stent presses the plaque outward, and what had died stays dead.

**Its kind is disease,** a new one, named by the Disease Ontology (DOID:1936, with NCIT:C35768), as the conditions the figures are found by are.

**Built on what is drawn.** The red cells, platelets and fibrin are `Clot`'s own functions, now exported with a size, and its drawing is unchanged. They keep their part keys, names and colors, so one story can go from a cut to a heart attack. White cells have Fever's colors. The heart and the brain are simple shapes of `fed-organ.ts`, small beside the artery. The figures of the body show where the arteries really run, and the guide sends a story to them.

**Cited,** all Wikipedia:
- "Atherosclerosis": LDL in the wall; monocytes to macrophages to foam cells, a fatty streak; a fibrous cap; the arteries enlarge at the plaques, so decades pass without symptoms; the plaques that rupture narrowed the artery 20 percent on average.
- "Atheroma": the muscle layer stretches, and the channel stays as it was until plaque is about half of the wall's cross-section.
- "Vulnerable plaque": a thin cap and a large core, against a stable plaque's thick cap and narrower channel; statins steady a plaque.
- "Myocardial infarction": rupture is the commonest cause; minutes to block; the muscle starts to die in 15 to 30 minutes, is not regrown and scars; it is different from cardiac arrest and can cause it.
- "Angina": brought on by effort, eased by rest.
- "Percutaneous coronary intervention", "Coronary stent": the balloon, the mesh left, and that it can narrow again.
- "Statin": the enzyme it blocks, LDL lowered, fewer heart attacks and strokes.
- "Carotid artery stenosis", "Ischemic stroke": pieces break off and lodge in the brain's arteries; what they fed dies within minutes to hours.
- "Foam cell": macrophages full of cholesterol, whose death makes the core.

_Judged, with no source read:_
- how far the wall swells, the core's size and how thick each cap is;
- that the narrow artery has lost two thirds of its width;
- how much of the heart and the brain dies, and where in them it is;
- that a statin's plaque never breaks, which the guide corrects: it makes a break less likely;
- that the clot fades as the balloon opens, where in life it is pressed aside, drawn out or dissolved;
- how many cells, platelets, threads and particles there are.

**Left out,** and said in the guide or the notes: calcium in the plaque; the vessels that grow into it and bleed; plaques that wear through and don't break; the scar; a stroke from the heart's own clots, or from a burst vessel; bypass surgery.

**What read wrong, and the fix.**
- _In the cut across the core had a flat top, like a liquid in a bowl._ It thins out round the sides, as the cap does.
- _The clot was a bale:_ straight sides, and threads all one way. Its ends are uneven, its threads run every way, and it fills the break it formed on.
- _The narrow plaque was mostly fat,_ as the other is. It is mostly cap now, and the stent presses that thin.
- _Opening the stent sent the platelets back upstream._ They fade where they are.
- _The folded balloon emptied the artery before it._ The blood goes round it, and stops only when it is filled.
- _On a dark background the ring on the neck's artery was lost._ It has a light edge.

**Search.** Drawing it turned over one older answer: "how does oxygen get into cells" went from the cell membrane to the sodium-potassium pump, though it has nothing to do with either. The two score alike, and the index put them one ten-thousandth apart, by how often the whole library says "cells", so any drawing might have done it. Of entries that score alike and that the index weighs the same to a tenth, the one whose title says more of what was asked now comes first (`titled`). Without that last condition it reordered eleven other answers, and put the cell membrane before the pump for "why does a cell need energy to move ions". With it no other answer moves.

**Measured.** Of the twelve new questions, nine are found first and three are not:
- "What is the difference between a heart attack and cardiac arrest" and "why does angina come on when you climb stairs" have it fifth, after the figures of the heart and its arteries.
- "How does a blood clot cause a stroke" has it sixth, after the brain's arteries, the neck's and the blood clot, where five are counted.

Those figures show where, as the anatomy's questions ask, and the terms that would have put this first ("coronary thrombosis") took "what a blocked coronary artery is" from the coronary arteries. So they were taken out again. The title was written after the answers were read: it says "heart attack" and "stroke", which put it fifth for the first of these.

No older answer moved from first. Of 744 species questions, 670 are found first. The anatomy's counts, 236 open and 28 blind, are as they were, and so is the blind set, which this did not move.

## 2026-12-19: A sea otter cracks a shell (#240)

**Why.** "Sea otter cracking a shell", asked by a child, was not drawn: nothing here lies afloat on its back with a stone on its chest. Three questions were written before it was filed in the library: by a school student ("how do sea otters use tools"), a child ("why do sea otters float on their backs") and a biology student ("a sea otter's hind feet and tail").

**A plan of its own.** Quadruped stands on its feet and Pinniped lies on its belly or swims, neither with hands that hold a thing. What must be shown is one posture, the belly up, the head bent to face it, the two paws and what they hold, so `SeaOtter` (`scene/src/sea-otter.ts`) draws that, from the side, in the water.

**The sea otter,** _Enhydra lutris_ (NCBITaxon:34882; Wikipedia, "Sea otter" and "Tool use by sea otters"; ADW): 1.2 to 1.5 m long for a male, its tail 25 to 35 cm of it, thick and a little flattened; deep brown with silver-gray speckles, its head, throat and chest paler; short forelegs with tough pads; hind feet long, broadly flattened and fully webbed, the fifth digit, the outer one, the longest; long whiskers; small ears. At the surface it floats on its back and eats there.

**What it does.** `crack`, 0 to 1, is the whole of it. The mussel is held between both forepaws, its flat sides to the palms, and brought down on the stone with its seam to the stone, as the sources describe it. It cracks a little more at each blow, and at the sixth, at 0.72, its shell breaks open and the meat shows; by 0.94 it is at the mouth. A true one takes about 35 blows, two a second, and the guide says so, since six are drawn. `water: false` leaves the water out, for a scene that has its own.

_Judged:_ the shapes; the stone at 15 cm or so, the top of the 6 to 15 cm they choose, so it is seen; how high the mussel is lifted; the pace; the pieces of shell left on its chest; and that the paler fur of its chest fades in two steps.

**What people get wrong,** which the guide says: it does not bite the shell open here but strikes it on a stone it has carried up, and it can keep the stone and its food in a loose pouch of skin under each foreleg, the left one mostly. The pouch is not drawn: from the side, under the near arm, it would be a fold no one could read.

**What read wrong, and the fix.**

- _Its arms were long and its blows high,_ an ape's. The stone lies closer to its head, and the mussel is lifted less.
- _The speckles fell in lines,_ the two numbers that placed them adding up to one. They are scattered now.
- _Its arm hid the mussel at its mouth,_ so nothing showed it eating. The elbow drops toward the stone, and the open shell shows.
- _Its whiskers were lost on the light page,_ pale on white. They are a brown that shows on both.

**Measured.** All four questions about it are found first. Of 747 questions, 674 are found first and 5 ask for something not drawn. No older answer lost first place, and the blind set and the anatomy's counts are as they were.

## 2026-12-19: A crab and a lobster molt (#240)

**Why.** "How do crabs grow a new shell", asked by a school student, found the crabs and no molt, and once the hermit crab was drawn it found that first, which grows no shell at all. Three questions were written before the molt was filed: by a child ("what is a soft-shell crab"), a school student ("how does a lobster get out of its old shell") and a biology student ("ecdysis in a blue crab"). The old question and the last two are now found first; the soft-shell crab finds the Dungeness crab ahead of the blue crab it names as its answer.

**One count, two ways out.** `molt`, 0 to 1 on `Crustacean`, takes the animal from its old shell whole to its new one hard, and the form says how it gets out, since the sources do:

- _A crab_ "pushes out the rear of the old shell" (South Carolina's Department of Natural Resources). Seen from above, the carapace lifts at its back edge and the crab backs out from under it.
- _A lobster or crayfish_ opens at the membrane that joins its carapace and abdomen, throws itself into a V and lies on its side ("The American Lobster: Life Cycle"). It draws its thorax out first, and then frees its abdomen by flapping its tail (Radhakrishnan and Vijayakumaran, 1998, of the spiny lobster _Panulirus homarus_). Lying on its side it is seen as it is from the side, which is the view this takes. Each is refused in the other's view, in words.
- _A shrimp's_ isn't drawn: nothing read here describes it.

**A limb leaves its shell along the shell.** The old shell is a sheath. So each leg and claw lies along one line: from its root, wherever the body has taken it, to the old root and on down the old limb, every joint at its own distance along it (`sheathed`). It can't leave the old limb but by the way out. A lobster's abdomen follows the same rule over the fold, until the tail flips free. The claws are drawn narrower as they pass: a lobster's flesh there "shrivels to about a quarter of" its normal size first.

**What is measured.** A blue crab grows 25 to 35% in size at a molt, so a crab ends 1.3 times as long; a lobster's carapace lengthens by 14% (Wikipedia, "American lobster"), so it ends 1.14 times. The molt itself is minutes; a crab's shell is like parchment in a few hours and hard in two or three days, a lobster's in months. The new shell is laid down under the old one before any of it.

_Judged:_ the pace of each step; how pale the soft shell is; how far each stands from its old shell after; how high the carapace lifts; and the crab's order of limbs, which no source here gives.

**What people get wrong,** which the guide says: it does not grow a shell around itself once it is out. The new one is there already, soft and folded under the old, and it swells with water to fill before it hardens.

**What read wrong, and the fix.**

- _Its new legs lay over its old ones_ before it had moved. The old limbs are in front until the new have left them.
- _The lobster's tail rose through the back of its old tail._ It slides along it now, and bends only over the opening.
- _Its head came out through its old belly_ as it tipped. It backs out before it tips.
- _A label to a crab's old shell ran across its own old legs._ The crab lies between the layers of its old shell, its floor, its limbs and its carapace, so each layer is a group of its own and every one of them is the part "oldShell". A label or a light takes the whole shell.

The five that molt are new versions, with one part more, the old shell, and every part they had; the versions they replace are kept. The giant tiger prawn is as it was.

## 2026-12-19: how a cancer grows and spreads, and two ways it is treated (#240 step 8)

Nothing was drawn for it. The body's figures show where a breast or a prostate is, and a person asks how a cancer comes to be there. Much of what people believe of it is wrong, and some of that frightens them more than it should.

Sixteen questions were written before it was drawn: "what is cancer", "how does cancer start", "is cancer caught from someone else", "how does cancer spread", "why do older people get cancer more", "what is the difference between a benign tumor and cancer", "is breast cancer that spreads to the bones bone cancer", "how many mutations does it take to get cancer", "how does a tumor get its own blood supply", "what is carcinoma in situ", "what happens in metastasis", "how does chemotherapy work", "why does chemotherapy make your hair fall out", "why does the immune system not attack cancer", "how does immunotherapy work" and "how do checkpoint inhibitors work". Asked of the library then, those that say "cancer" went to the prostate, the one of bones to the breast, and the hair to a dog rose. Several found nothing.

**Three drawings,** one for the disease and one for each treatment, since each is a subject of its own with its own steps. They share their cells (`cell-pack.ts`), with the same colors and the same four marks.

**`Cancer`,** `cancer`: a lining on its basement membrane with a blood vessel below, the line of descent, and a piece of bone the blood goes on to. `grow`, 0 to 7: healthy; one change; a second, and a small lump; a third, and a larger one, still over the membrane; a fourth, and through it; a vessel grown to it; a cell in the blood; its offspring growing in the bone. `benign` stops at two changes: the lump grows on, presses the membrane down, and never goes through it or anywhere else.

**`Chemotherapy`,** `chemotherapy`: one cell dividing, large, and five tissues: a tumor, a hair's root, the gut's lining, the marrow and muscle. `treat`, 0 to 4: before; the drug come to all of them; the dividing cells dying; what is left; weeks after, regrown.

**`Immunotherapy`,** `immunotherapy`: a killer T cell and a cancer cell. `free`, 0 to 4: the T cell has found it; PD-L1 holds PD-1, its brake; antibodies cover PD-1; the T cell kills; the cancer cell in pieces.

**What people get wrong,** and what is drawn against it, each a test:
- _It is an invader._ Every cell of it begins as one of the lining's, in the lining's color, and nothing comes in from outside.
- _One change is enough._ The changes come one to a step, each in a cell that has those before it, and the membrane isn't broken until the fourth. The line of descent says it again from left to right.
- _Every tumor is cancer._ A benign one leaves the membrane whole at every count, and nothing of it travels.
- _Breast cancer in the bone is bone cancer._ The cells in the bone have the color and the four marks of those they came from, and no color of the bone's.
- _Chemotherapy goes to the tumor._ It comes to all five tissues. The muscle has it too and is the same at every count, since none of its cells is dividing; the tumor, the hair, the gut and the marrow lose those that are.
- _Immunotherapy poisons the cancer._ The cancer cell is drawn the same with the drug as without. The drug is on the T cell, which kills only once its brake is covered.

**Built on what is drawn.** The lining has `Epithelium`'s colors, with the membrane under it. The large cell in chemotherapy is `Cell` itself at its `divide`, so its spindle is the one a story of mitosis points to. The T cell, its receptors, the peptides, the granules, the perforin and the granzymes are `KillerTCell`'s shapes and colors, and the red cells are `Clot`'s. All keep their part keys and names. Those drawings are unchanged: only their shapes and colors are exported.

**Cited,** all Wikipedia:
- "Carcinogenesis", "Somatic evolution in cancer": several changes to certain genes are usually needed, 3 to 6 in a cancer of the colon beside 33 to 66 that only ride along; a line of cells with a change that favors it outgrows the rest.
- "Epidemiology of cancer": age goes with it more than anything else does, as it would if the changes add up.
- "Benign tumor", "Basement membrane", "Carcinoma in situ": a benign tumor doesn't invade or spread; the membrane is the barrier; a cancer still over it is in situ, which some call cancer and some don't.
- "Angiogenesis": cells short of oxygen send out VEGF, and vessels sprout toward it.
- "Metastasis", "Circulating tumor cell", "Bone metastasis": breast cells grown in a lung are metastatic breast cancer, not lung cancer; few cells live through the blood; the commonest tumor of bone came from elsewhere.
- "Chemotherapy", "Mitotic inhibitor", "Paclitaxel", "Hair follicle", "Intestinal gland": what it harms is what divides fast; a drug that holds the spindle blocks mitosis, and the cell dies; hair starts again some weeks after the last treatment.
- "Programmed cell death protein 1", "PD-1 and PD-L1 inhibitors", "Nivolumab", "Cancer immunotherapy", "Immunoediting": the brake and what it is for; the antibody that covers it; not everyone responds, and more changes go with a better response.

_Judged, with no source read:_
- that there are four changes, and which step each comes at;
- how many cells there are, how fast each lump grows, and how far a benign one presses down;
- how many cells are dividing in each tissue and how many of them die, which is far more than at any one moment in life;
- how much of the tumor is left, and how far each tissue has grown back at 4;
- where each molecule sits, and its size, far too large beside the cells.

**Left out,** and said in the guide or the notes: which genes change; lymph vessels and nodes, which many cancers reach first; the heart and lungs on the way to the bone; the bone worn away round the cancer; a benign tumor's own vessels, and one that becomes cancer; cancers that don't start in a lining; drugs that harm DNA, and what some do to nerves and the heart; surgery and radiation; CAR T cells, vaccines and antibodies to other brakes; the harm done when freed T cells turn on healthy tissue; the treatment that doesn't work. Chances and lengths of life are left out, and the guide says to leave them out.

**What read wrong, and the fix.**
- _The small lump was one wide cell._ How much room its cells have goes by how far they have come.
- _Cells turned about as they began to divide,_ at each whole count. Each keeps the way it faces.
- _The benign lump left dark gaps over the membrane it presses down._ Its lowest cells go down with it.
- _The marrow's cells lay in rows._ They are spread unevenly.
- _The molecules between the T cell and the cancer cell were too small to see._ The two lie side by side with a wider gap, with the brakes at its ends, where an antibody can reach each.
- _A new cell lay half over the one it came from_ at a whole count. Each has parted by then.
- _PD-L1 was the color of the perforin._ It is a red purple of its own.

**Search.** As first filed, these took first place from five older answers, each by a word of theirs that says nothing of a cancer:
- "Spread" took "how do spores spread" from the puffball, and "grow" took "how do crabs grow a new shell". Neither is in the title now, and "spread" is no longer a word for the motion.
- "Mutations" took "what is a mutation" from the ribosome, which shows one. It is no longer a term.
- "Attacks" took "what happens to a cell when a T cell attacks it" from the killer T cell. It is out of the title and the motions.
- "Where blood cells are made", the marrow's name, took "what is the skin of a cell made of" from the cell membrane. It is "the source of blood".

**Measured.** Fifteen of the sixteen new questions are found first. The titles and terms were changed after the answers were read, so the fifteen flatter it. "Is breast cancer that spreads to the bones bone cancer" finds the breast, the chest and the skeleton, and not the drawing that answers it: it names two parts of the body, and a figure of a part it names comes first. The term "metastatic breast cancer" was added for it and didn't change that. It left "what breast cancer is" with the breast, whose figure is the right answer to that one. The guide's contents name how cancer spreads.

No older answer moved from first. Of 766 species questions, 692 are found first. The anatomy's counts and the blind set are as they were.
