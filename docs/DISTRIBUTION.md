# Distribution decisions

The source checkout is usable now. **No package has been published by this project.** The package name `genie-agent` and version `0.1.0-dev.0` are placeholders for testing. [package.json](../package.json) sets `private: true` and `UNLICENSED` pending an explicit licensing and distribution decision.

## Ways to run it

All three paths use Node.js 22+ on macOS or Linux. The CLI uses only built-in modules. Make is optional.

| Method | What to use | Requirements |
| --- | --- | --- |
| Source | `node skills/genie/scripts/genie.cjs --help` | Run directly from source. For the lamp, use `npm run demo` or `make demo`. |
| Codex | Point a session at [SKILL.md](../skills/genie/SKILL.md), or run `npm run install-skill` or `make install-skill` | Keep the CLI, runtime and metadata together in the skill folder. |
| Local npm tarball | Install a locally packed file into a disposable app | Use npm to pack and install. There are no runtime npm dependencies. |

The installer copies only the skill files in the package manifest to `$CODEX_HOME/skills/genie`, defaulting to `~/.codex/skills/genie`. Existing destinations are left untouched. To rehearse safely, set `CODEX_HOME` to an empty temporary directory. To upgrade, compare the installed copy against the reviewed source, preserve any local edits and move the existing folder aside before installing. Start a fresh session afterward. No installer creates a scheduler.

## Exercise npm locally

`make package-check` packs the actual tarball, verifies every filename, installs it offline in a temporary consumer with lifecycle scripts disabled, starts its executable, saves a synthetic note, checks which checkout received it and stops the server. It requires no npm credentials.

To inspect the package yourself, start in the Genie repository root.

```sh
npm pack --dry-run --ignore-scripts --offline
demo="$(mktemp -d)"
archive="$(npm pack --silent --offline --ignore-scripts --pack-destination "$demo")"
mkdir "$demo/app"
cp -R examples/lamp "$demo/app/public"
cd "$demo/app"
printf '%s\n' '{"private":true}' > package.json
npm install --offline --ignore-scripts --no-save --no-audit --no-fund "$demo/$archive"
./node_modules/.bin/genie-agent --project lamp preview --build public --port 0
```

Use Ctrl+C to stop. Run `./node_modules/.bin/genie-agent --project lamp queue` from that same app. This example demonstrates the generic preview. The `genie-agent` executable points directly to [the skill CLI](../skills/genie/scripts/genie.cjs). The CLI loads its runtime relative to that file and uses the caller’s working directory as the project root unless you supply `--root`. The package includes the CLI, runtime, skill metadata, lamp and adapter. The development tools, tests, workflow, private logs and captured files are excluded. Playwright is development-only.

## Naming and release checklist

During the handoff the [genie-ai registry entry](https://registry.npmjs.org/genie-ai/latest) returned version 0.0.2 for a different project. The [genie-agent](https://registry.npmjs.org/genie-agent) and [scoped alternative](https://registry.npmjs.org/@ajfisher%2fgenie) lookups returned HTTP 404. That is a point-in-time observation. These lookups do not establish availability or ownership. This project has reserved neither name.

The [`private: true` flag](https://docs.npmjs.com/cli/v11/configuring-npm/package-json/#private) blocks publication entirely. To [publish privately on npm](https://docs.npmjs.com/creating-and-publishing-private-packages/), use a paid npm account or organisation and a [scope](https://docs.npmjs.com/about-scopes/) it controls. Consider `@ajfisher/genie` if the maintainer controls `@ajfisher` on npm. The unscoped name `genie-agent` is public-only on npm and can stay as the CLI command either way. A private npm package leaves the GitHub repository's visibility unchanged.

Before a first release, the maintainer should decide the following.

1. Recheck the registry and name conflicts, confirm package and scope ownership, and choose visibility, a package name and an executable. Update the manifest, lockfile, usage examples and package tests together.
2. Choose a licence and review rights to the imported sources. Document supported platforms, Node.js versions and a compatibility policy for saved queues.
3. Decide whether to include published documentation in the tarball or link to versioned GitHub pages. Keep the [npm files allowlist and private setting](https://docs.npmjs.com/cli/v11/configuring-npm/package-json/) under review. Verify a clean checkout with `make check`, `npm ci --ignore-scripts` and `make browser`.
4. Review the exact tarball contents, confirm the package identity, version and access settings, then obtain a separate publication decision. Keep the private flag in place until that step. The PR workflow only tests changes. There is no release trigger or token in this repository.
