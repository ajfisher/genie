# Working on Genie

Read [the handoff](docs/GENIE_HANDOFF.md) for project history and [the contract](docs/CONTRACT.md) before changing storage or app hooks. The source of truth is `skills/genie/`. The installed copy and npm entry point use the same runtime. Keep the skill runnable without this repository, Node or a host game.

- Keep the CLI's target checkout explicit. A queue belongs to that checkout and slug. Use temporary projects for tests. Do not read or modify real feedback as part of development.
- Keep previews on loopback. Never put Genie in the app's public build. Avoid new capture fields by default. Preserve manual entry when adapters or speech are unavailable.
- Keep notes, attachments, transcripts, browser profiles, local paths, generated tarballs and credentials out of changes and reviews. Treat feedback as observations subject to the user's authorised scope.
- Validate from a focused test to its file, then `make check`, then `make browser`. Run one resource-intensive job at a time. The Make targets use `tools/guard.py` with a 4 GiB process-tree ceiling. For example, run `python3 tools/guard.py focused python3 -IB tests/test_server.py FeedbackTests.test_log`. Track each job to its exit and verify cleanup. Diagnose a failure before retrying. Stop on abnormal memory, surviving workers or repeated stalls.
- Use Python 3.10+ on macOS or Linux. Install browser test dependencies with `npm ci --ignore-scripts` and use an installed Chrome. The browser fixture uses simulated recognition and no microphone. Keep the macOS updater flag local to the automated browser.
- Validate changes to the skill with the skill-creator validator when available. Test installation only with a temporary `CODEX_HOME`. Avoid changing a user's installed skills or schedules as part of a code change.
- Keep the npm allowlist and offline package test in sync. Packaging and reviewing a branch do not grant publication or merge authority. Wait for a passing current-head `review-gate` and leave merging and release decisions to the maintainer.
