# Genie

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="examples/lamp/genie.svg#steady">
  <img src="examples/lamp/genie.svg#readme" alt="" width="166" align="right">
</picture>

An agent workflow and skill for giving feedback while you use a web app.

Light a lamp, spot something awkward, press **N** and leave a note. Keep using the app while your coding agent works. Open **Queue** to see what is in progress, answer a question in chat or reopen a fix with a follow-up.

Genie adds a small feedback panel to a **local preview**. Your static build stays byte-for-byte unchanged. Each checkout keeps its own notes and optional images. You decide when the agent takes a pass.

## Try it in a clean repo

Use Node.js 22+ on macOS or Linux. The CLI has no runtime dependencies. From a fresh npm project, install Genie as a development tool. For a prerelease, specify its version in the install line. The [release guide](https://github.com/ajfisher/genie/blob/main/docs/DISTRIBUTION.md) also covers testing a local tarball before publication.

```sh
npm install --save-dev @ajfisher/genie
npx @ajfisher/genie init-demo
npx @ajfisher/genie demo
```

`init-demo` creates an editable `genie-demo/public/` and a separate `genie-demo/lamp.adapter.js`. It refuses to overwrite an existing directory. Run `demo` again to restart the preview on a free port.

Open the printed loopback URL. Click **Light the lamp**, press **N** and try “Remember whether the lamp was lit when I refresh.” Choose **Take screenshot** if you like, review the image, then **Save note**. Open **Queue**.

In a second terminal in the same checkout, read the queue. Replace the example ID with your note's 12-character ID to see the status change in the browser.

```sh
npx @ajfisher/genie --project lamp queue
npx @ajfisher/genie --project lamp status 0123456789ab working "Checking refresh behaviour."
```

The card should change within about three seconds. Try [the rest of the loop](docs/WORKFLOW.md), including **Feedback required**, **Done**, **Archive** and **Reopen**. Ctrl+C stops the preview. Use `npx @ajfisher/genie --project lamp watch` to print changes until stopped.

If you cloned Genie itself, `npm run demo` and `npm run queue` use the original lamp in `examples/lamp/`. Use `make demo PORT=8765` for a stable browser origin.

## Give an agent the queue

Point Codex at [the skill](skills/genie/SKILL.md) for a trial. For a persistent copy, run `npx @ajfisher/genie install-skill` from your npm project or `make install-skill` from the source checkout. It copies the skill and runtime into `$CODEX_HOME/skills/genie` (default `~/.codex/skills/genie`) and refuses to overwrite an existing installation. Open a fresh session in the target project.

> Use $genie to inspect the lamp queue in this checkout. Tell me what’s open and leave the notes unchanged.

> Use $genie to work through all actionable lamp notes here. Post progress in the queue. Verify each fix, pick up follow-ups and leave completed notes for me to archive.

Capturing a note, polling the browser and running the watcher do not start an agent. Scheduling is optional and separate. Only run one processor per queue. When upgrading an existing queue, [stop the old preview and processors first](docs/CONTRACT.md#queue-storage).

## Try your own static build

From a trusted npm project with `dist/index.html` and relative asset paths, run the following. Keep the same root and slug for all commands. The CLI uses the current directory if you omit `--root`.

```sh
npx @ajfisher/genie --project sketchbook preview --build dist --port 0
# From another terminal in the same project
npx @ajfisher/genie --project sketchbook queue
```

Only serve a dedicated public directory. Keep `.local/feedback/` ignored and private. The default context is time and viewport. The [lamp adapter](examples/lamp.adapter.js) shows how to opt into app labels and a scene image without importing Genie into the app. Local speech support depends on the browser. Typing always works.

## Develop Genie from source

| If you want to… | Start here |
| --- | --- |
| Take over from Hearthvale | [Project handoff, source history and priorities](https://github.com/ajfisher/genie/blob/main/docs/GENIE_HANDOFF.md) |
| Run a session or diagnose missing updates | [Tester and agent workflow](docs/WORKFLOW.md) |
| Connect another app or read the event log | [Adapter, storage and HTTP contract](docs/CONTRACT.md) |
| Test the local npm package or plan distribution | [Release process](https://github.com/ajfisher/genie/blob/main/docs/DISTRIBUTION.md) |
| Change the skill or run the checks | [Repository guide](https://github.com/ajfisher/genie/blob/main/AGENTS.md) |

`npm test` (`make test`) runs the Node.js tests. `npm run check` (`make check`) adds syntax checks and an offline npm package install. For browser acceptance, install Chrome, run `npm ci --ignore-scripts`, then `npm run test:browser` (`make browser`). Tests use temporary projects and simulated speech.

[MIT licence](LICENSE) · [Report an issue](https://github.com/ajfisher/genie/issues)
