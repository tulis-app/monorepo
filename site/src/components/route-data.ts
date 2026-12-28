import { defineRouteMiddleware } from "@astrojs/starlight/route-data";

// Academy pages are "Tulis Academy"; the rest of the website is "Tulis".
export const onRequest = defineRouteMiddleware((context) => {
  const route = context.locals.starlightRoute;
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
