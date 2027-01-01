const SCHLEP_PAGE = new Set([
  "/pages/schlep",
  "/pages/schlep/",
  "/pages/schlep/index.html",
  "/pages/schlep/QV",
  "/pages/schlep/QV/",
  "/pages/schlep/QV/index.html",
  "/QV",
  "/QV/",
  "/QV/index.html",
]);

const FAVICON = "/assets/schlep-favicon.png";
const THUMB = "https://jacobconlanshields.com/assets/schlep-link-thumbnail.png";
const PAGE = "https://jacobconlanshields.com/pages/schlep/";
const DESC = "Race every piece to the far back row.";

const FAVICON_TAGS = `
    <link rel="icon" type="image/png" sizes="512x512" href="${FAVICON}" />
    <link rel="apple-touch-icon" href="${FAVICON}" />
`;

const SHARE_TAGS = `
    <meta name="description" content="${DESC}" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="Schlep" />
    <meta property="og:description" content="${DESC}" />
    <meta property="og:url" content="${PAGE}" />
    <meta property="og:image" content="${THUMB}" />
    <meta property="og:image:type" content="image/png" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta property="og:image:alt" content="Schlep" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="Schlep" />
    <meta name="twitter:description" content="${DESC}" />
    <meta name="twitter:image" content="${THUMB}" />
`;

class HeadShare {
  constructor() {
    this.hasThumb = false;
    this.hasFavicon = false;
  }

  element(element) {
    element.onEndTag((end) => {
      if (!this.hasFavicon) {
        end.before(FAVICON_TAGS, { html: true });
      }
      if (!this.hasThumb) {
        end.before(SHARE_TAGS, { html: true });
      }
    });
  }
}

class IconLink {
  constructor(state) {
    this.state = state;
  }

  element(element) {
    const href = element.getAttribute("href") || "";
    if (href.includes("schlep-favicon.png")) {
      this.state.hasFavicon = true;
      return;
    }
    element.setAttribute("type", "image/png");
    element.setAttribute("sizes", "512x512");
    element.setAttribute("href", FAVICON);
    this.state.hasFavicon = true;
  }
}

class ThumbMeta {
  constructor(state) {
    this.state = state;
  }

  element(element) {
    const content = element.getAttribute("content") || "";
    if (content.includes("schlep-link-thumbnail.png")) {
      this.state.hasThumb = true;
    }
  }
}

export async function onRequest(context) {
  const response = await context.next();
  const path = new URL(context.request.url).pathname;
  if (!SCHLEP_PAGE.has(path)) return response;

  const type = response.headers.get("content-type") || "";
  if (!type.includes("text/html")) return response;

  const state = new HeadShare();
  return new HTMLRewriter()
    .on('meta[property="og:image"]', new ThumbMeta(state))
    .on('link[rel="icon"]', new IconLink(state))
    .on("head", state)
    .transform(response);
}
