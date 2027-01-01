# Genie

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="examples/lamp/genie.svg#steady">
  <img src="examples/lamp/genie.svg#readme" alt="" width="166" align="right">
</picture>

Leave feedback for your coding agent while you use a web app. Press **N** to start a note. Use **Queue** to follow progress and **For you** to answer questions, compare an image with the running app or try a fix.

Genie adds a feedback panel to a **local preview** without changing your static build. Notes and optional images stay in your checkout. You decide when the agent starts work.

## Try the lamp demo

Install [`@ajfisher/genie`](https://www.npmjs.com/package/@ajfisher/genie) in an npm project on macOS or Linux. The CLI needs Node.js 22+ and has no runtime dependencies.

```sh
npm install --save-dev @ajfisher/genie
npx @ajfisher/genie init-demo
npx @ajfisher/genie demo
```

`init-demo` creates an editable `genie-demo/public/` and a separate `genie-demo/lamp.adapter.js`. It refuses to overwrite an existing directory. To restart the preview, run just the last command.

Open the local URL printed in the terminal. Click **Light the lamp**, press **N** and try “Remember whether the lamp was lit when I refresh.” To attach an image of the lamp, choose **Take screenshot** and review it. Select **Save note**, then open **Queue**.

In a second terminal in the same project, read the queue your agent will see.

```sh
npx @ajfisher/genie --project lamp queue
```

For a short list, use `queue --summary`. Run `show ID` for one note or `history ID --decisions` for past answers. The [lamp walkthrough](docs/WORKFLOW.md#see-what-the-agent-sees) shows how to ask a question, reply in the preview and request a try-out. [Upgrade all queue readers](docs/CONTRACT.md#queue-storage) before saving the first reply.

Use `watch` in place of `queue` to print changes as they happen. Press Ctrl+C to stop either the watcher or the preview.

## Give an agent the queue

For a trial, point your agent at [the skill](skills/genie/SKILL.md) in `node_modules/@ajfisher/genie/skills/genie/SKILL.md`. To install it for Codex, run `npx @ajfisher/genie install-skill`. This copies the skill and runtime into `$CODEX_HOME/skills/genie` (default `~/.codex/skills/genie`) and refuses to overwrite an existing installation. Open a fresh Codex session in the project and try one of these prompts.

> Use $genie to inspect the lamp queue in this checkout. Tell me what’s open and leave the notes unchanged.

> Use $genie to work through all actionable lamp notes here. Post progress in the queue. Verify each fix, pick up follow-ups and leave completed notes for me to archive.

Saving a note or watching the queue never starts an agent. Run one agent at a time per queue. The [feedback workflow](docs/WORKFLOW.md) covers scheduling and troubleshooting.

## Try your own static build

From a trusted npm project with `dist/index.html` and relative asset paths, run the following. Keep the same root and slug for all commands. The CLI uses the current directory if you omit `--root`.

```sh
npx @ajfisher/genie --project sketchbook preview --build dist --port 0
# From another terminal in the same project
npx @ajfisher/genie --project sketchbook queue
```

Only serve a dedicated public directory. Keep `.local/feedback/` ignored and private. By default, Genie records the time and viewport alongside your note. The [integration contract](docs/CONTRACT.md) and [lamp adapter](examples/lamp.adapter.js) show how to add app labels and a scene image without importing Genie into the app. Local dictation depends on the browser. Typing always works.

## Develop Genie from source

From a Genie checkout, `npm run demo` and `npm run queue` use the lamp in `examples/lamp/`. Use `make demo PORT=8765` for a stable browser origin. To install the skill from source, run `make install-skill`.

`npm test` (`make test`) runs the Node.js tests. `npm run check` (`make check`) adds syntax checks and an offline npm package install. For browser acceptance, install Chrome, run `npm ci --ignore-scripts`, then `npm run test:browser` (`make browser`). Tests use temporary projects and simulated speech.

See the [repository guide](https://github.com/ajfisher/genie/blob/main/AGENTS.md) for development checks and the [release guide](https://github.com/ajfisher/genie/blob/main/docs/DISTRIBUTION.md) for testing a local package and publishing it.

[Changelog](https://github.com/ajfisher/genie/blob/main/CHANGELOG.md) · [Report an issue](https://github.com/ajfisher/genie/issues) · [MIT licence](LICENSE)
