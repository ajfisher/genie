# Releasing @ajfisher/genie

Genie follows [Presso’s release process](https://github.com/ajfisher/presso/blob/main/docs/release-process.md) for one package. [Release](../.github/workflows/release.yml) maintains the version, changelog, Git tag and GitHub Release. [Publish npm Packages](../.github/workflows/publish-npm.yml) runs only when dispatched by a maintainer. Its default is a dry run. Merging a PR never publishes to npm.

## Try the package before publication

From a Genie checkout on macOS or Linux with Node.js 22+ and npm, run the following. The offline tests need no npm login.

```sh
make release-check
version=$(node -p "require('./package.json').version")
archive="$PWD/.local/packages/ajfisher-genie-$version.tgz"
tar -tzf "$archive"
```

`make release-check` runs the serial tests and `make release-pack`. The latter checks syntax, packs the allowlist, installs the tarball offline into a disposable app, exercises the CLI, demo and standalone skill with a temporary Codex home and retains the tested bytes. Playwright, development tools, workflows, handoff notes, feedback and credentials stay out of the package. The published CLI uses only Node.js built-ins. The MIT licence, lamp, adapter, workflow and contract travel with it.

Keep the archive variable in that terminal and try the same install a consumer would use.

```sh
demo=$(mktemp -d) && cd "$demo"
mkdir genie-consumer && cd genie-consumer
git init
npm init -y
printf 'node_modules/\n.local/feedback/\n' > .gitignore
npm install --save-dev "$archive"
npx @ajfisher/genie --version
npx @ajfisher/genie init-demo
npx @ajfisher/genie demo
```

The demo lives in a fresh temporary directory outside the Genie checkout. Save a note in the browser. From the consumer directory in a second terminal run `npx @ajfisher/genie --project lamp queue`. Check the ID, set a status and verify it appears in **Queue**. Confirm the log lives under the consumer’s ignored `.local/feedback/`. Press Ctrl+C in the first terminal. See [the README](../README.md) for agent setup and working with an existing app.

## First release only

npm requires an [existing package for trusted publishing](https://docs.npmjs.com/cli/v11/commands/npm-trust/). The release candidate creates the public package under the `next` tag. The stable version goes through GitHub Actions. No long-lived token is needed.

1. Merge the reviewed setup PR with the conventional `feat:` commit intact, or use a `feat:` squash title. Keep the generated Release Please PR open for now. The zero in the initial [manifest](../.release-please-manifest.json) means there is no prior release. The [configuration](../release-please-config.json) requests 0.1.0 for the first release.
2. Verify the release PR, including the [review gate](../.github/workflows/review.yml). If GitHub shows **Approve workflows to run** on a bot PR, [approve the checks](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow) and wait for the current commit to pass. Check that the version, lockfile, manifest and changelog agree.
3. From a clean checkout of the merged setup commit on `main`, before merging the release PR, run the rehearsal below. Use `npm login` if needed. Confirm `npm whoami` returns `ajfisher` and review the file list.

```sh
npm whoami --registry=https://registry.npmjs.org
make release-check
archive=.local/packages/ajfisher-genie-0.1.0-rc.0.tgz
npm publish "$archive" --access public --tag next --ignore-scripts --dry-run
```

4. When ready to make the candidate public, run the following once with your npm account and 2FA. This publishes the tested candidate and leaves the stable version for Actions.

```sh
npm publish "$archive" --access public --tag next --ignore-scripts
npm view @ajfisher/genie@next version
```

5. In [npm package settings](https://www.npmjs.com/package/@ajfisher/genie/access), add a **GitHub Actions** trusted publisher. Use the following exact values. Configure it when you are ready for the stable release. [npm requires the first successful trusted publish within two days](https://docs.npmjs.com/trusted-publishers/). Recreate the configuration if it expires.

| Field | Value |
| --- | --- |
| Organisation or user | `ajfisher` |
| Repository | `genie` |
| Workflow filename | `publish-npm.yml` |
| Environment | Leave blank |
| Allowed action | Enable direct `npm publish` |

6. Continue with the regular release steps. To smoke-test the public candidate first, use `npm install --save-dev @ajfisher/genie@next` in a fresh project. Once the stable version is available, use `npm install --save-dev @ajfisher/genie`. The bootstrap `next` tag continues to point at the candidate until a maintainer updates or removes it.

## Regular releases

- Use conventional commits on `main`. A `fix:` drives a patch and a `feat:` drives a minor. Before 1.0, breaking changes drive a minor. Include migration instructions for any queue format change. Stop older writers before upgrading an existing queue and keep a private backup.
- Release Please opens or updates its PR on pushes to `main`. Keep GitHub Actions creation of PRs enabled. Preserve the generated PR body so Release Please can parse it after merge. Edit the changelog for release notes.
- Review the candidate and run `make release-check`. Verify the current PR gate and browser checks. The maintainer merges the release PR. Wait for **Release** to create the matching GitHub Release and `vX.Y.Z` tag.
- In [Publish npm Packages](https://github.com/ajfisher/genie/actions/workflows/publish-npm.yml) select `main`, leave `dry_run` checked and inspect the package, version and files. A dry run does not test npm trust. Run again on the same commit with `dry_run` unchecked only when ready to publish. Real publication requires the stable manifest version and its tag to point to the selected commit. Publish before advancing `main`.
- Confirm `npm view @ajfisher/genie@latest version`, provenance and a clean install. The executable is `genie-agent`. The scoped invocation is `npx @ajfisher/genie`. Never reuse a published version.

The publish job uses a GitHub-hosted runner, Node.js 24, OIDC, public access and disabled package-manager caching. Keep the repository URL aligned with `ajfisher/genie`. Do not add npm token secrets. If trust fails, check the workflow filename, allowed action, expiry and repository identity before retrying.
