# Genie

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="examples/lamp/genie.svg#steady">
  <img src="examples/lamp/genie.svg#readme" alt="" width="166" align="right">
</picture>

An agent workflow and skill for giving feedback while you use a web app.

Light a lamp, spot something awkward, press **N** and leave a note. Keep using the app while your coding agent works. Open **Queue** to see what is in progress, answer a question in chat or reopen a fix with a follow-up.

Genie adds a small feedback panel to a **local preview**. Your static build stays byte-for-byte unchanged. Each checkout keeps its own notes and optional images. You decide when the agent takes a pass.

## Try it in two terminals

Use Node.js 22+ on macOS or Linux. The CLI uses only Node.js built-ins. From the repository root, run

```sh
npm run demo
```

Open the printed loopback URL. Click **Light the lamp**, press **N** and try “Remember whether the lamp was lit when I refresh.” Choose **Take screenshot** if you like, review the image, then **Save note**. Open **Queue**.

In a second terminal in the same checkout, run

```sh
npm run queue
```

Copy the note's 12-character ID. To see the round trip, replace the example ID here and run the command.

```sh
id=0123456789ab
node skills/genie/scripts/genie.cjs --project lamp status "$id" working "Checking refresh behaviour."
```

The card should change within about three seconds. Try [the rest of the loop](docs/WORKFLOW.md), including **Feedback required**, **Done**, **Archive** and **Reopen**. Ctrl+C stops the preview. Use `npm run watch` to print changes until stopped. The equivalent Make targets are `make demo`, `make queue` and `make watch`. Use `make demo PORT=8765` for a stable browser origin.

## Give an agent the queue

Point Codex at [the skill](skills/genie/SKILL.md) for a trial. For a persistent copy, run `npm run install-skill` or `make install-skill` from the source checkout. It copies the skill and runtime into `$CODEX_HOME/skills/genie` (default `~/.codex/skills/genie`) and refuses to overwrite an existing installation. Open a fresh session in the target project.

> Use $genie to inspect the lamp queue in this checkout. Tell me what’s open and leave the notes unchanged.

> Use $genie to work through all actionable lamp notes here. Post progress in the queue. Verify each fix, pick up follow-ups and leave completed notes for me to archive.

Capturing a note, polling the browser and running the watcher do not start an agent. Scheduling is optional and separate. Only run one processor per queue. When upgrading an existing queue, [stop the old preview and processors first](docs/CONTRACT.md#queue-storage).

## Try your own static build

Set `app` to a trusted checkout with `dist/index.html` and relative asset paths. Keep the same root and slug for all commands. The CLI uses the current directory if you omit `--root`.

```sh
cli="$PWD/skills/genie/scripts/genie.cjs"
app="$HOME/dev/sketchbook"
node "$cli" --root "$app" --project sketchbook preview --build dist --port 0
# From another terminal with the same variables
node "$cli" --root "$app" --project sketchbook queue
```

Only serve a dedicated public directory. Keep `.local/feedback/` ignored and private. The default context is time and viewport. The [lamp adapter](examples/lamp.adapter.js) shows how to opt into app labels and a scene image without importing Genie into the app. Local speech support depends on the browser. Typing always works.

## Continue development

| If you want to… | Start here |
| --- | --- |
| Take over from Hearthvale | [Project handoff, source history and priorities](docs/GENIE_HANDOFF.md) |
| Run a session or diagnose missing updates | [Tester and agent workflow](docs/WORKFLOW.md) |
| Connect another app or read the event log | [Adapter, storage and HTTP contract](docs/CONTRACT.md) |
| Test the local npm package or plan distribution | [Packaging and release decisions](docs/DISTRIBUTION.md) |
| Change the skill or run the checks | [Repository guide](AGENTS.md) |

`npm test` (`make test`) runs the Node.js tests. `npm run check` (`make check`) adds syntax checks and an offline npm package install. For browser acceptance, install Chrome, run `npm ci --ignore-scripts`, then `npm run test:browser` (`make browser`). Tests use temporary projects and simulated speech.

**Distribution status** — Genie is unpublished. The local package uses the provisional name `genie-agent` with publishing disabled. No registry install, global skill, scheduled job or hosted service is required for the demo.
