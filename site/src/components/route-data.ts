import { defineRouteMiddleware } from "@astrojs/starlight/route-data";

// Academy pages are "Tulis Academy"; the rest of the website is "Tulis".
export const onRequest = defineRouteMiddleware((context) => {
  const route = context.locals.starlightRoute;
  // The fade from one page to the next, as in motion.css. It is repeated in the
  // head, because the browser decides before the Academy's style sheets apply.
  route.head.push({
    tag: "style",
    content:
      "@media screen and (prefers-reduced-motion:no-preference){@view-transition{navigation:auto}}",
  });
  const academy = route.id === "academy" || route.id.startsWith("academy/");
  if (academy) {
    route.siteTitleHref = "/academy/";
    return;
  }
  route.siteTitle = "Tulis";
  for (const { tag, attrs } of route.head) {
    if (tag === "meta" && attrs?.["property"] === "og:site_name") {
      attrs["content"] = "Tulis";
    }
  }
});
