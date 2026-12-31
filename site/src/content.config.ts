import { docsLoader } from "@astrojs/starlight/loaders";
import { docsSchema } from "@astrojs/starlight/schema";
import { defineCollection } from "astro:content";
import { file } from "astro/loaders";
import { parseFrontmatter } from "astro/markdown";
import { z } from "astro/zod";

const post = z.strictObject({
  date: z.iso.date(),
  title: z.string().min(1).max(120),
  post: z.string().regex(/^urn:li:(activity|share|ugcPost):\d{10,25}$/),
  height: z.int().min(200).max(1500),
});

/**
 * Reads posts.yaml. Each entry is known by its place and title, so a message
 * about a bad entry names it.
 */
function readPosts(text: string): Record<string, Record<string, unknown>> {
  // Such a line would end the list early, and the posts after it would be lost.
  if (/^(?:---|\+\+\+)/m.test(text)) {
    throw new Error('posts.yaml: no line may start with "---" or "+++".');
  }
  // A date is kept as written: read as a date, 30 February would become March.
  const quoted = text.replace(
    /^([ \t-]*date:[ \t]*)(\d{4}-\d{2}-\d{2})(?=[ \t]*(?:#|\r?$))/gm,
    '$1"$2"',
  );
  const list: unknown = parseFrontmatter(`---\n${quoted}\n---`).frontmatter;
  if (!Array.isArray(list)) {
    throw new Error("posts.yaml must be a list of posts.");
  }
  return Object.fromEntries(
    list.map((entry: unknown, index) => {
      const fields = z.record(z.string(), z.unknown()).safeParse(entry);
      const data = fields.success ? fields.data : {};
      const title = typeof data.title === "string" ? data.title : "";
      return [`entry ${String(index + 1)} "${title.slice(0, 120)}"`, data];
    }),
  );
}

export const collections = {
  docs: defineCollection({ loader: docsLoader(), schema: docsSchema() }),
  posts: defineCollection({
    loader: file("src/content/posts.yaml", { parser: readPosts }),
    schema: post,
  }),
};
