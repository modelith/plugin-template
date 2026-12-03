# plugin-template

Starter template for [Modelith](https://github.com/modelith/modelith) plugins.
It holds two templates. Keep the one you need and delete the other.

| Folder | Kind (`runtime`) | What it can do | Runs in |
| --- | --- | --- | --- |
| [`rules/`](rules) | Check rules (`rules`) | Check the model against your rules, written in YAML. No code | The app and the command line (CI) |
| [`script/`](script) | TypeScript (`browser`) | Check the model with code, and add commands, importers and exporters | The app |

Start with `rules/` if your rules fit [what check rules can say](https://github.com/modelith/modelith/blob/dev/docs/reference/check-rules.md):
they run the same in the app and in CI, and need no build. Use `script/` when you need code
([TypeScript plugins](https://github.com/modelith/modelith/blob/dev/docs/reference/script-plugins.md)).

> [!NOTE]
> Plugins use `apiVersion` `"0"` while [plugin-sdk](https://github.com/modelith/plugin-sdk) is below 1.0.0:
> the contract may still change between minor releases.

## Make your plugin

1. Click **Use this template** on GitHub, and clone your new repository.
2. Delete the folder you do not use (`rules/` or `script/`). A release needs exactly one plugin folder.
3. In `modelith-plugin.json`, change `id` to a reverse-domain ID that you own (for example `com.example.fmea-check`),
   and change `name`, `description` and `license`. Update `LICENSE` to match.
4. Write your plugin, and change the tests to match.

   ```sh
   cd rules     # or: cd script
   npm install
   npm test
   ```

## The rules template

| File | What it is |
| --- | --- |
| `modelith-plugin.json` | The manifest. `contributes.rules` lists the rule files |
| `rules.yaml` | The rules: a requirement must be satisfied and verified, and part definitions are named in UpperCamelCase |
| `test/model/model.sysml` | A small model with one element that passes and one that fails each rule |
| `test/rules.test.mjs` | Runs the rules on the model with Modelith itself (the `modelith-cli` package) and compares the problems |

`npm test` first runs `modelith-plugin validate`, which checks the manifest and the rule files against the schemas.
What a rule means for a model (element kinds, regular expressions) is checked by the test that runs Modelith.

## The script template

| File | What it is |
| --- | --- |
| `modelith-plugin.json` | The manifest. It asks for `model:read` and adds the exporter "Trace table (CSV)" |
| `src/main.ts` | Receives messages from Modelith and answers them. No decisions here |
| `src/check.ts` | Warns about elements that share a name |
| `src/trace-csv.ts` | Makes the trace table: what satisfies and verifies each requirement |
| `src/*.test.ts` | Unit tests |
| `test/main.test.mjs` | Runs the bundled `main.js` with fake messages, the way Modelith runs it |

`npm test` ends with a coverage table: the share of lines, branches and functions in `src/` that the tests ran.
It does not fail on a low number; use it to find code that no test reaches.

Modelith runs the plugin as one classic script in a sandboxed worker, so `npm run build` bundles everything into `main.js`
with esbuild. `main.js` is built, not committed.

## Try it in Modelith

1. For the script template, run `npm run build` first.
2. In Modelith, choose **プラグイン → プラグインの一覧… → 追加…** (Plugins → Plugin list… → Add…), select the plugin folder, and add it to the project or the browser.
3. Problems appear in the problem list. In a project, `modelith.json` records the plugin, so your team and CI get the same rules.

## Release and register

1. Change `version` in `modelith-plugin.json`, commit, and push a matching tag:

   ```sh
   git tag v0.1.0
   git push origin v0.1.0
   ```

2. The `Release` workflow tests the plugin and publishes a GitHub Release with two files:
   - `plugin.zip`: the manifest and the files it names (`main` or `contributes.rules`), at the top of the archive.
     The same source always gives the same file, so anyone can check the SHA-256.
   - `registry-entry.json`: the entry for [plugin-registry](https://github.com/modelith/plugin-registry).
3. To list the plugin in Modelith's registry, open a pull request there from the account that owns this repository:
   add `registry-entry.json` as `plugins/<id>.json` the first time, and add only its `versions` item for later releases.
   Check `publisher.name` (it is the manifest's `author`, or the GitHub owner) and `pricing` before you open it.

To build the same files locally: `node tools/package.mjs <folder> dist --repository <owner>/<repository>`.

## This repository

`tools/` makes the release files and has its own tests (`node --test "tools/**/*.test.mjs" ".github/quality/*.test.mjs"`; the `Check` workflow adds a coverage table).
The `Check` workflow runs every test on pull requests.

### Measuring the tests

The tests are checked in five ways. The first two run in `Check` on every pull request; the last three take longer, so the `Quality` workflow runs them once a week (and by hand).
Nothing fails on a low number: read the job summary to find what to improve. Fuzzing is the exception: an input that breaks a target fails the run.

| What | How | Where |
| --- | --- | --- |
| Coverage: the share of code the tests run | Node's built-in coverage | `npm test` in `script/`, and the tools step of `Check` |
| Property-based tests: rules that hold for many generated inputs | Seeded random inputs, no extra package | `script/src/properties.test.ts` |
| Mutation testing: does a test fail when the code is changed a little? | [Stryker](https://stryker-mutator.io/) for `tools/` and `script/`; `.github/quality/mutate-rules.mjs` for the rule files, which Stryker cannot read | `npm run --prefix .github/quality mutation` and `mutation:rules`. Reports in `reports/mutation/` |
| Performance: how long the code takes on models of 10, 100 and 1000 elements | `node:perf_hooks`, no extra package | `npm run --prefix .github/quality bench` |
| Fuzzing: an input that breaks a rule, found by changing the input while watching the coverage | [Jazzer.js](https://github.com/CodeIntelligenceTesting/jazzer.js) on `.github/quality/fuzz/*.fuzz.*`: `zip` (an archive reads back to the same files) and `script` (`duplicateNames` and `traceCsv` on any model) | `npm run --prefix .github/quality fuzz -- [<seconds>]`. An input that breaks a target goes to `reports/fuzz/artifacts/` |

Install the tools once with `npm ci --prefix .github/quality`, and the plugin folder's packages with `npm ci` in that folder.
Stryker changes the files in place and puts them back when it ends. If you stop it halfway, check `git status`.
The rules template has no fuzz target of its own: Modelith reads and runs the rules, and Modelith fuzzes that code.
Jazzer.js pulls in `tar` 7, which has open advisories, so `.github/quality/package.json` moves it to `tar` 8 with `overrides`.
`.github/quality/` is not part of any plugin; delete it, and `.github/workflows/quality.yml`, if you do not want these checks.

## License

[MIT](LICENSE). The templates are meant to be copied: your plugin can use any license.
