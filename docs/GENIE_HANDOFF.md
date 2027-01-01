# Genie project handoff

**Start here in a fresh agent session.** The next home for the feedback work is this repository. Run `make demo` for the small example and [follow a note](WORKFLOW.md) from capture to reopening. Read [the skill](../skills/genie/SKILL.md) for the actual agent workflow. The [contract](CONTRACT.md) describes the wire format and private storage. [Distribution](DISTRIBUTION.md) covers npm and installation.

## What we learned in Hearthvale

Hearthvale is a browser village simulation. A player could see a problem, switch to the editor to explain it and find that the simulated moment had already passed. We wanted to keep the player in the app, give the agent enough information to reproduce an issue and show progress back in the same place. The feedback controls had to disappear entirely from the exported game.

A useful example is the guided walk. The first walk introduced the village. A player wanted the same guide to introduce friends and family. A later iteration added a fifth stop, kept the guide selected, and returned to the same step after visiting a relative. A narrow screen also needed room for the skip button. A useful resolution explained which navigation paths were checked and how to try them. This is the model for the lamp exercise, where a short observation about refresh behaviour can reveal a decision about storage lifetime.

Several user requests shaped the workflow.

- **“Can I leave notes while I play?”** Inject controls into the response from a loopback server. Support typing everywhere. Add editable on-device dictation where available.
- **“Can I see what is being worked on?”** Return durable, readable statuses to the app. Display a clear question when a decision belongs in chat.
- **“More arrived while you were working.”** Re-read the ordered queue after every item. A full pass continues through new arrivals. An unanswered question can wait while the agent handles other work.
- **“When will it wake up?”** A file watcher only prints. The host must explicitly invoke an agent. Hourly runs were useful temporarily and were turned off when testing ended.
- **“Can you reproduce this village?”** Capture the active visit and its seed, layout revision and clock at observation time. Retake context with the screenshot. A seed alone cannot recover later interventions.
- **“The queue still says working.”** Treat a visible, verified status change as part of finishing. Read back the ID after the update. When a session stops early, resume by comparing the actual changes, checks and pending state.

## Provenance

The source is [ajfisher/experiments at 2247ddd](https://github.com/ajfisher/experiments/tree/2247ddde2119e56755315f51a1d4fe17c7d77b46/tools/feedback). The early implementation and the exported starter can be traced by these commits in that repository.

| Change | Source commit |
| --- | --- |
| In-memory overlay, local speech and append-only notes | `6734f97` |
| Priority order and live build changes | `0e4cea9` |
| Archive and restore completed notes | `0b3814f` |
| Optional scene attachments | `73dc2a2` |
| Remember the queue filter | `1b370b9` |
| Record the active seed, terrain, revision and tick | `59b9ce2` |
| Guided walk, return paths, controls and family visit | `6b26b13`, `7cd8ae9`, `ce2f5d9`, `f4652dd` |
| Portable skill, CLI, lamp and source-only starter | [`1e44756`](https://github.com/ajfisher/experiments/commit/1e44756552b4c6aad2c89b383bf35490c1f5e446) |
| Chrome teardown fix for the macOS updater | `10a893c` |

The original `make genie-starter` used `tools/feedback/pack_genie.py` to write `exports/genie-starter.zip`. All ten archive entries matched the source allowlist and generated ignore file. The [initial import](https://github.com/ajfisher/genie/tree/fb73d67ff9e1982e6276804b5c396336f8792316) preserves them. Its [original handoff](https://github.com/ajfisher/genie/blob/fb73d67ff9e1982e6276804b5c396336f8792316/docs/GENIE_HANDOFF.md) was the archive README. The current instructions supersede that snapshot. There is no need to regenerate the ZIP or obtain the game to work here.

Only reusable code, tests, instructions and the synthetic lamp were transferred. Real notes, recordings, screenshots, save files, schedules, credentials, conversations, game builds and marketing media stay out of this repository.

## What moved and what changed

The earlier Genie CLI ran as `python3 -IB skills/genie/scripts/genie.py`. This repository now uses `node skills/genie/scripts/genie.cjs` on Node.js 22+ for macOS and Linux. The preview, queue, skill installer, tests and process guard all run on Node.js. Existing JSONL and attachments keep their format. [Stop the old tools](CONTRACT.md#queue-storage) before switching a queue to the new locking protocol.

| Area | Current owner | Behaviour |
| --- | --- | --- |
| Agent guidance | [SKILL.md](../skills/genie/SKILL.md) and [metadata](../skills/genie/agents/openai.yaml) | Inspection, preview and authorised passes have separate behaviours. |
| Entry point | [genie.cjs](../skills/genie/scripts/genie.cjs) | One implementation for a checkout, installed skill or [npm command](../package.json). Explicit target paths replace the old Make environment. |
| Private state | [notes.cjs](../skills/genie/scripts/runtime/notes.cjs) | Compatible JSONL, per-project locking, deduplication, priority and history. Completed notes reject stale status writes under the lock. |
| Static preview | [server.cjs](../skills/genie/scripts/runtime/server.cjs) and [live.cjs](../skills/genie/scripts/runtime/live.cjs) | IPv4 loopback, public subdirectory, in-memory injection, revision digest and manual reload. |
| Interaction | [overlay.js](../skills/genie/scripts/runtime/overlay.js) | Shadow DOM, keyboard controls, draft recovery, dictation, queue, optional capture, polling. No automatic game detection by slug. |
| Consumer example | [lamp](../examples/lamp/index.html) and [adapter](../examples/lamp.adapter.js) | The same HTML works with and without context and image hooks. |
| Verification | [tests](../tests) and [Makefile](../Makefile) | Temporary directories, CLI and browser isolation, simulated speech, a real local tarball install and shutdown checks. |

## Returning to the first consumer

Keep Hearthvale on its existing tooling while work moves here. These commands belong at the **experiments** root. Use them only when working on that integration.

| Existing operation | Standalone equivalent |
| --- | --- |
| `make feedback NAME=hearthvale` | `preview --build dist/hearthvale --port 8765` against the experiments checkout, with only generic features by default |
| `make -s notes NAME=hearthvale` | `queue` returns a JSON array |
| `make watch-notes NAME=hearthvale` | `watch` prints changed pending snapshots |
| `make notes NAME=hearthvale NOTE=<id> STATUS=working MESSAGE="..."` | `status <id> working "..."` |
| `make test-feedback` and `make check-feedback NAME=hearthvale` | `make check` and `make browser` cover Genie. Retain game-specific checks in experiments. |

The old preview reads the selected village, date, population, homes, speed, panel and activity. A hook reads the live map identifiers even for a visit via a share link. For disposable reproduction the original engine uses `Village.create(Number(context.seed), Number(context.kind), Number(context.revision))`. Preserve zero, use the same engine revision, advance to the recorded tick and account for interventions or missing state. Do not replace a player's save.

The host supplied two additional behaviours. It exposed a freshly rendered WebGL frame on request and could replace compatible simulation logic or CSS in place. The latter depended on a particular single-script build, material boundaries, a new-reader round trip of the current save, and compatible exports. Otherwise it signalled a reload. Those string markers and the module endpoint are specific to the original game. Genie implements a generic opt-in capture adapter and ordinary reload. The game's public PNG camera is separate.

### Consumer migration checklist

1. Pin a reviewed Genie revision. Use a disposable public build and synthetic queue first. Compare priority, follow-ups, filenames, questions and archived entries. Keep any private migration copies outside Git and packages.
2. Implement app-owned preview hooks and test seed zero, shared visits, a new frame on request and ordinary reload. Keep tests for compatible live updates in the host if that feature remains necessary.
3. Check that release HTML, public exports and bundles have no Genie scripts or hooks. Verify the existing user's storage origin and browser navigation in a disposable profile.
4. Stop old servers and processors before handing over a port or a queue. Preserve the checkout, slug and origin where needed. A rollback returns to the old Make targets with the original compatible data. Keep a private backup before any future schema change.

## Suggested next work

1. **Second real consumer.** Try a non-game static app. Check input shortcuts, navigation, CSP and asset paths. Record which needs belong in an adapter. Treat dev-server proxying and server-backed apps as a separate design.
2. **Before concurrent agents or long-lived installations.** Define ownership leases or versioned writes, schema migrations, repair of interrupted logs, retention and deletion. The lock serialises individual reads and writes. Current readers replay the whole file.
3. **Public distribution.** Use the [release checklist](DISTRIBUTION.md) for the MIT-licensed `@ajfisher/genie` package, Release Please and manual npm publication.

A good first prompt in the new repository is “Read docs/GENIE_HANDOFF.md, run the lamp acceptance checks, then help me try Genie on a second local app. Keep the current Hearthvale integration and schedules untouched.”
