# Tulis

The source code of Tulis, which checks new docs against the house style in the docs a team has already published.

- **New to Tulis?** Read [what it does and how often it's right](https://github.com/tulis-app).
- **Want to use it?** Read [Tulis Academy](https://tulis-app.com/academy/).

Get Tulis for [VS Code](https://marketplace.visualstudio.com/items?itemName=tulis-app.tulis), for [other editors based on VS Code](https://open-vsx.org/extension/tulis-app/tulis), or as a [command line tool](https://www.npmjs.com/package/@tulis-app/cli).

## What's in this repo

| Folder             | What it holds                                                                                        |
| ------------------ | ---------------------------------------------------------------------------------------------------- |
| `packages/pena`    | Pena, the engine: reads the docs, learns the house style and checks pages                            |
| `packages/cli`     | The `tulis` command                                                                                  |
| `packages/vscode`  | The VS Code extension                                                                                |
| `packages/testkit` | Helpers for the tests                                                                                |
| `docs`             | Tulis Academy, the docs for people who use Tulis                                                     |
| `site`             | The website                                                                                          |
| `scripts`          | Tools for development, such as the speed test and the [precision check](scripts/precision/README.md) |
| `tests`            | Checks on the whole repo, such as "no network code" and "every setting has docs"                     |

## Build and test

You need Node 22.12 or later, [pnpm](https://pnpm.io) and git.

```bash
git clone https://github.com/tulis-app/monorepo.git
cd monorepo
pnpm install
pnpm typecheck
```

`pnpm typecheck` checks the types and builds the packages. To run Tulis from the source, in a repo with docs:

```bash
node <path to this repo>/packages/cli/dist/main.js report
```

| Command                | What it does                       |
| ---------------------- | ---------------------------------- |
| `pnpm test`            | Runs all the tests                 |
| `pnpm lint`            | Checks the code and its formatting |
| `pnpm build:extension` | Builds the VS Code extension       |
| `pnpm check:packages`  | Checks the npm packages            |

The website has [its own steps](site/README.md).

## Problems and ideas

Bug reports and feature requests are welcome as [issues](https://github.com/tulis-app/monorepo/issues). We don't accept code or pull requests from outside.

## Privacy

Tulis runs on your computer and sends nothing anywhere. The [privacy page](PRIVACY.md) says what it reads and saves.

## Licence

[Functional Source License (FSL-1.1-MIT)](LICENSE)

The docs in `docs` are licensed under [CC BY 4.0](docs/LICENSE). The website in `site` has [its own licence](site/LICENSE).
