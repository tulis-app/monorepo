import starlight from "@astrojs/starlight";
import { defineConfig, passthroughImageService } from "astro/config";
import { readFileSync } from "node:fs";

// Made from docs/README.md by scripts/build.mjs, before Astro starts.
const sidebar = JSON.parse(
  readFileSync(
    new URL("./src/generated/sidebar.json", import.meta.url),
    "utf8",
  ),
);

export default defineConfig({
  site: "https://tulis-app.com",
  // The pictures are published as they are.
  image: { service: passthroughImageService() },
  integrations: [
    {
      // Text is shown exactly as written: no curly quotes or joined dashes.
      name: "keep-punctuation",
      hooks: {
        "astro:config:setup": ({ config }) => {
          config.markdown.processor.options.features.smartPunctuation = false;
        },
      },
    },
    starlight({
      title: "Tulis Academy",
      locales: { root: { label: "English", lang: "en-GB" } },
      logo: {
        light: "./src/assets/tulis-light.svg",
        dark: "./src/assets/tulis-dark.svg",
      },
      favicon: "/favicon.svg",
      sidebar,
      customCss: [
        "@fontsource-variable/newsreader",
        "@fontsource-variable/inter",
        "@fontsource-variable/jetbrains-mono",
        "./src/styles/site.css",
      ],
      components: {
        PageFrame: "./src/components/PageFrame.astro",
        PageTitle: "./src/components/PageTitle.astro",
        SocialIcons: "./src/components/SocialIcons.astro",
      },
      routeMiddleware: "./src/components/route-data.ts",
      expressiveCode: {
        // The copy button gives the code exactly as the page writes it.
        frames: {
          extractFileNameFromCode: false,
          removeCommentsWhenCopyingTerminalFrames: false,
        },
      },
    }),
  ],
});
