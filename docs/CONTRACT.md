# Integration and data contract

## Static preview

The preview works on macOS and Linux with Node.js 22+. After [installing Genie](../README.md#try-the-lamp-demo), run the CLI from your app's checkout. To target a different checkout, pass its path with `--root`.

```sh
npx @ajfisher/genie --project sketchbook preview --build dist --port 0
```

- Use a slug matching `[a-z0-9]+(?:-[a-z0-9]+)*`. The default build is `dist/<slug>` and the default port is 8765. Port 0 requests a free port. The server prints its URL to stdout.
- Use a dedicated subdirectory of the target checkout with a regular `index.html` and relative asset URLs. The server injects scripts immediately before the last closing body tag, or appends them if it is missing. It never writes to the build. Root-relative asset paths, server rewrites, nested history routes and backend requests are outside this static server.
- A changed index or overlay changes the revision reported by the queue endpoint. The overlay offers a reload and guards against losing an unsaved draft. External assets alone require a manual refresh. The server reads an adapter once at startup.
- The host page must permit same-origin scripts and requests, the overlay's inline styles and, for image previews, data images for new frames and blob images for saved comparisons. Genie leaves content security policies in place. Test a restrictive app in isolation before adopting this integration.

## Optional adapter v1

By default the overlay sends the opening time and viewport only. The slug never activates special capture. Keep trusted adapter code separate from public assets, for example in `tools/genie-preview.js` **inside the target checkout**. Add `--adapter tools/genie-preview.js` to the preview command. The server loads that file before the overlay. Both run in the page's origin.

```js
// Example for a sketchbook with a public tool indicator and a 2D scene.
window.geniePreview = {
  version: 1,
  context() {
    return {
      tool: document.querySelector('[data-active-tool]')?.dataset.activeTool,
      layer: 0,
    };
  },
  capture(paint) {
    paint(document.querySelector('canvas.scene'));
  },
};
```

- Both methods are optional. Choose safe public labels explicitly. Context is read synchronously at draft creation and again on successful capture. Use up to 14 extra alphabetic field names. Values may be strings, booleans or numbers. They are converted to strings and clipped to 320 characters, preserving zero and false. Avoid forms, account names, storage, cookies, share codes and URLs. A failed context hook must leave typing usable.
- The screenshot button appears only when a capture function is provided. Call `paint(canvas)` once with a readable, origin-clean scene. For WebGL, arrange a one-shot callback in the same frame directly after drawing. The overlay accepts the first callback within three seconds. It scales the longest edge to at most 1,920 pixels and encodes JPEG at quality 0.9. The tester previews, detaches or retakes the image before saving. The app controls what is drawn, including any sensitive content.
- [The lamp adapter](../examples/lamp.adapter.js) uses a boolean and renders only the lamp icon. [The HTML](../examples/lamp/index.html) never imports it. To test your integration, compare the public build before and after preview, inspect a synthetic note with `queue` and try both with and without the flag.

## Queue storage

The target checkout owns `.local/feedback/<slug>.jsonl` and `.local/feedback/<slug>/<submission-id>.jpg`. Keep the folder outside public output. Genie creates a local ignore file on first write if missing. Check the project's ignore rules, backup systems and packaging configuration separately. Ignore rules cannot untrack files already committed.

Each line is an append-only event with a UTC timestamp. The following example is synthetic.

```jsonl
{"type":"note","id":"0000000000aa","project":"lamp","text":"Keep the light on after refresh.","context":{"viewport":"390×844","lit":"true"},"dictated":false,"at":"2026-01-01T09:00:00+00:00"}
{"type":"working","id":"0000000000aa","message":"Checking refresh.","at":"2026-01-01T09:01:00+00:00"}
{"type":"done","id":"0000000000aa","message":"Checked a refresh in Chrome.","at":"2026-01-01T09:04:00+00:00"}
{"type":"followup","id":"0000000000aa","submission":"0000000000bb","text":"What about another tab?","context":{"lit":"false"},"dictated":false,"at":"2026-01-01T09:07:00+00:00"}
```

| Event | Replay rule |
| --- | --- |
| `note` | A lowercase 12-hex ID starts queued. Retry an unchanged submission with its original ID. |
| `queued`, `working`, `required`, `done` | CLI statuses for open notes. Supply a visible 1–500 character message. A `required` question may include up to four distinct `choices` (80 characters each) and a `recommend` reason (240). A `done` event can include a `try` prompt (240) for tester review. |
| `reply` | A fresh `submission` ID, `question` revision and `text` answer the active question once. Return to queued with priority, context and images intact. `latestDecision` carries the most recent answered question, even if a different question is now open. |
| `move` | Place the ID before or after `target` using Boolean `after`. The pending array has one-based priorities. |
| `archive`, `restore` | File a completed note or return it to done. Preserve the resolution. |
| `followup` | Reopen a completed or archived note under its original ID. Record a fresh submission ID. Append text and refresh the context. Keep earlier shots and the original event. |

A note or follow-up may include a `shot` basename. Read `shots` on a replayed entry for the list. The `dictated` flag records use of the speech feature. No audio is recorded by Genie. The pending array includes unanswered and working notes. The `--all` view includes the current state of each ID, while the JSONL retains its full event history.

A summary cursor counts nonblank events from the start of the log. The revision returned by `show` is the one-based position of the note’s last event other than a priority move. Neither depends on timestamp precision. Use `status ID STATE MESSAGE --if-revision N` to reject a stale update under the write lock. Check the latest note before acting again. A changed question, choice or recommendation gets a new revision. Repeating the same outstanding question leaves it intact.

**Upgrading**. Stop all previews, watchers and processors before changing versions. Back up the log and attachments privately. Existing rows and screenshots need no conversion. Upgrade every reader and writer, including copied skills, before the first in-app reply. Earlier releases cannot read a log containing `reply` events. Never reorder or prune rows in place. The earlier Python tools use a different lock and must never run against the same log as the Node.js CLI.

Genie creates a temporary `.local/feedback/<slug>.jsonl.lock` directory to serialise access. A writer holds the lock across status checks and the append. Readers of an existing log acquire the same lock. Use one agent processor per queue because the lock is released between commands, including while an agent investigates or tests a fix.

Lock waits are bounded. If a timeout persists after a crash, confirm that all previews, watchers, readers and writers for that queue have stopped before removing the empty lock directory with `rmdir`. Keep the log and image directory intact. A truncated JSON row is reported for manual repair. Back up a private copy before recovery. Logs remain local until explicitly removed.

## HTTP boundary

| Route | Behaviour |
| --- | --- |
| `GET /`, `GET /<slug>` | Redirect to the trailing-slash page for relative assets. |
| `GET /<slug>/`, `GET /<slug>/index.html` | Serve the in-memory preview. Regular assets stay under the public directory. Hidden paths and symlink assets are excluded. |
| `GET /_feedback/overlay.js`, `GET /_feedback/adapter.js` | Local UI and optional reviewed adapter. The latter returns 404 when disabled. |
| `GET /_feedback/queue` | Requires `X-Playtest: <slug>`. Returns ID, text, status, revision, updated time, message, attachment names, optional question and review fields and a decision indicator. Omits full context and answer bodies. `X-Preview-Version` signals index or overlay changes. |
| `GET /_feedback/decisions/<id>` | Requires the same header. Returns only answered questions for this note, with suggestions, answer text and answer time. |
| `GET /_feedback/shots/<id>.jpg` | Requires the same header and a valid filename. |
| `POST /_feedback/notes` | Submit JSON containing `id`, `text`, `context`, optional `dictated` and optional JPEG data URL in `image`. For follow-up, `id` is fresh and `reopen` is the original ID. |
| `POST /_feedback/replies` | Send the note `id`, a fresh 12-hex `submission`, the outstanding `question` revision and `text` (1–4,000 characters). Reuse the same submission for a lost response. No attachments or additional context. |
| `POST /_feedback/move`, `POST /_feedback/archive` | Submit `id`, `target`, `after` for movement or `id`, `archived` for filing. Successful writes return HTTP 204. CLI status updates go directly to the log. |

The overlay includes `expected` with the current note revision for filing and reopening. Older clients can omit it. A stale comparison or question returns HTTP 409 without a write. Retry checks run before revision checks for a previously saved reply or follow-up. **Compare** reads a saved image on demand. **Capture now** and **Retake** use the optional scene adapter without uploading or saving a frame.

The server binds `127.0.0.1`, checks Host and requires the exact Origin for JSON writes. It rejects transfer encoding. Limits include 4,000 note characters, 16 total context fields, a 32 KiB metadata budget and 1,500,000 JPEG bytes. Attachment checks cover the data URL, size and JPEG markers. They do not establish image provenance.

Use a trusted local build. Anyone able to access the local service can read notes and attachments. The custom header and origin checks provide no client authentication. Keep previews off public tunnels, LAN bindings and hosted infrastructure. Keep feedback and app labels out of commit messages, test artifacts and unrelated external services.
