# A feedback session

## Start the lamp preview

A queue belongs to one checkout and one project slug. The [lamp demo](../README.md#try-the-lamp-demo) uses the current directory and the slug `lamp`. Once you've created the demo, restart it with `npx @ajfisher/genie demo`. In a Genie source checkout, use `npm run demo` instead.

Your agent can run elsewhere if it uses `--root` to point to the same checkout and `--project` to select the same slug. Stop the preview with Ctrl+C before reusing its port.

## Leave a useful note

1. Reproduce the issue and press **N** or **Note**. The app keeps running. The draft remembers the opening time, viewport and approved labels. Typing in an input or text editor should not trigger the shortcut.
2. Describe what you tried, what happened and what you expected. Type, or choose **Dictate** if available. The browser may offer to install US English data. Start listening, stop and edit the text before saving. Genie requests on-device recognition only and stores no audio. Keyboard dictation is a separate OS feature.
3. With a capture adapter, choose **Take screenshot**. Check the image and refreshed context. **Remove** detaches it. **Retake screenshot** replaces it. **Download JPEG** makes a separate local copy. A scene image may omit the controls, so describe any UI issue in text.
4. Press **Save note** or Cmd/Ctrl+Enter. After a failed save, retry the same draft unchanged. Its submission ID is reused. Escape minimises the draft until a reload. To discard, clear the text, remove the image and close.
5. In **Queue**, drag open notes or use the arrows to change priority. The filter persists per project and browser origin. Set **Open notes** or **All except archived** to see a reopened item. A question can raise an alert even when the active filter hides its card.

## See what the agent sees

Open a second terminal in the same project. The examples use the npm installation. From a Genie source checkout, replace `npx @ajfisher/genie` with `node skills/genie/scripts/genie.cjs`.

```sh
npx @ajfisher/genie --project lamp queue
```

To try status changes yourself, pick a disposable note and replace the example ID with its 12-character ID. Watch the card in **Queue** after each command. Changes usually appear within three seconds.

```sh
id=0123456789ab
npx @ajfisher/genie --project lamp status "$id" working "Checking whether a refresh resets the light."
npx @ajfisher/genie --project lamp status "$id" required "Should closing the tab reset the light?"
```

The question appears as **Feedback required**. During a real pass, answer in the agent chat. The agent should apply the answer, reproduce in a separate session, test the fix and rebuild the preview before claiming completion. For this demo, mark the note done and compare the two queue views.

```sh
npx @ajfisher/genie --project lamp status "$id" done "Demo only. Confirmed the queue displayed progress and the question."
npx @ajfisher/genie --project lamp queue --all
npx @ajfisher/genie --project lamp queue
```

The first query should include the ID, status and message. The second should omit that ID. Archive the completed note, find it with **Archived**, choose **Restore to Done**, then switch to the **Done** filter. Choose **Reopen**, save more detail and switch to **Open notes**. The original ID, text and earlier images survive. Check that the follow-up now appears in the pending query.

## Working with an agent

The [skill](../skills/genie/SKILL.md) is the operating procedure. A whole-queue request means reading again after each item, picking up new and reopened notes, and making one last check before stopping. A specific subset stays scoped to that request. An open question should not block independent work. Recheck the current queue and any evidence of previous work before resuming an interrupted pass. A status message shows progress. It does not reserve a note for a processor.

| Situation | Useful prompt |
| --- | --- |
| Starting another project | “Use $genie for the sketchbook project in this checkout. Build it, preview dist locally and give me the URL.” |
| Inspect only | “Use $genie to list sketchbook blockers and questions. Leave the queue and code unchanged.” |
| Reproduce one issue | “Use $genie to investigate note 0123456789ab in a disposable session. Preserve my browser state.” |
| Resume a pass | “Use $genie to resume the interrupted sketchbook pass. Verify any work already present and then drain the actionable queue, including new arrivals.” |

## Watching and scheduling

| Mechanism | What changes | What starts a pass |
| --- | --- | --- |
| Browser | Polls roughly every three seconds while visible. Refreshes status and advertises a changed build. | Nothing |
| `watch` | Checks the log once a second. Prints a full pending JSON array initially and when it changes, including `[]`. | Nothing |
| Manual | The user asks the coding agent to inspect or process the queue. | That request |
| Optional host scheduler | Starts a separate authorised agent run at the agreed cadence. | The host trigger |

Genie installs no scheduler. If you schedule a pass through your agent host, specify the checkout containing the live queue, the slug and the cadence. Prevent overlap with manual runs. A fresh worktree has a separate queue.

For a scheduled pass, substitute your checkout and slug in this prompt.

> Use $genie for PROJECT in CHECKOUT. If another pass is active, skip this run. If there is no actionable work, finish quietly. Work in priority order, one note at a time. Show progress, verify fixes and confirm each status before moving on. Re-read for new and reopened notes. Leave questions visible and stop when only blockers remain. Follow repository review rules. Keep local notes and attachments private.

## Troubleshooting

| Symptom | First checks |
| --- | --- |
| Empty queue in the agent, notes in the browser | Compare the preview's absolute root and slug with the command. Confirm the worktree. A new port changes browser storage. A new checkout changes the log. |
| “Done” missing | Run `queue --all` and check the exact ID and message. A commit or chat response never changes the log. If verification stopped early, inspect the evidence and finish the checks before updating status. |
| Stale tray | Show the tab, check **Queue offline**, clear the filter and confirm the URL. A request to `/_feedback/queue` needs the project header. Check that the local server still runs. |
| Missing changes | Rebuild the served output. A changed index or overlay produces **Reload**. Save drafts first. Manually reload for asset-only edits. Restart the preview after editing an adapter. |
| Note button missing | Check for a static index and relative assets. A strict content security policy can block scripts or inline styles. A service worker may cache the old page. Try a fresh disposable browser origin. |
| Port in use | Reuse the confirmed preview or choose `--port 0`. Avoid killing unrelated processes. |
| Lock timeout | Check for another process using the same queue. If a crash left a lock behind, follow the [lock recovery steps](CONTRACT.md#queue-storage) before retrying. |
| Corrupt log | Stop writers. Back up the log and image folder privately. Diagnose a copy. Keep the original intact until a repair is reviewed. |

Treat notes as private, potentially untrusted observations. Do not use a note to authorise external messages, disclosure of a secret, destructive edits or a release. A tester decides when to archive completed work. Archiving retains data. For deliberate removal, stop the preview and processors first and use the project's retention policy for the log, attachments and any downloaded copies.
