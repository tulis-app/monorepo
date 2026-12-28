# Tulis website

The website at tulis-app.com: a start page, and Tulis Academy at `/academy`. It's built with Astro Starlight from the pages in `../docs/`.

It needs Node 22.23.4 or later and pnpm 12.23.0. It's a separate project from the rest of the repo, with its own lockfile.

From this folder, install:

```bash
pnpm install --frozen-lockfile
```

Run it on your computer:

```bash
pnpm dev
```

Build it into `dist/`, then look at the result:

```bash
pnpm build
pnpm preview
```

The build also writes `llms.txt`, `llms-full.txt`, and a Markdown copy of each page, for AI tools.

The Academy pages here are made from `../docs/`, so edit them there. `pnpm dev` reads them when it starts: restart it to see a change.
