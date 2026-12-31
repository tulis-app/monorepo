# Tulis website

The website at tulis-app.com: a front page, Demo, Media, Contact, and Tulis Academy at `/academy`. The first four are plain Astro pages in `src/pages/`. Tulis Academy is built with Astro Starlight from the pages in `../docs/`.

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

The build ends with a check that stops it if a link inside the site is broken or a page loads anything from another site. The one exception is a LinkedIn post in a frame on the Media page.

The build also writes `llms.txt`, `llms-full.txt`, and a Markdown copy of each page, for AI tools.

The Academy pages here are made from `../docs/`, so edit them there. `pnpm dev` reads them when it starts: restart it to see a change.

## Add a post to the Media page

1. On LinkedIn, open the post's menu and select **Embed this post**.
2. In `src/content/posts.yaml`, copy the four lines of a post to the top of the list.
3. Change `date` (like `2026-12-30`) and `title` (up to 120 characters). Put the title in double quotes if it has a colon.
4. Set `post` to the `urn:li:...` part of the code LinkedIn gives, and `height` to its height.
5. Run `pnpm build`. If an entry is wrong, the build stops and names it.
