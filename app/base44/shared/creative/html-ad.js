import { contrastingText } from "./contrast.js";

const tags = new Set(["div", "header", "section", "footer", "h1", "h2", "p", "span", "strong", "em", "small",
  "product-photo", "scene-image"]);
const textFields = new Set(["headline", "kicker", "valueProp", "cta", "productTitle"]);
const required = ["headline", "valueProp", "cta"];
const properties = new Set((
  "position inset top right bottom left z-index display width height min-width min-height max-width max-height " +
  "margin margin-top margin-right margin-bottom margin-left padding padding-top padding-right padding-bottom padding-left " +
  "background background-color color border border-top border-right border-bottom border-left border-radius box-shadow " +
  "font font-family font-size font-weight font-style line-height letter-spacing text-align text-transform text-shadow " +
  "text-decoration text-wrap white-space overflow opacity transform transform-origin rotate scale translate filter " +
  "mix-blend-mode aspect-ratio gap flex flex-direction flex-wrap align-items align-self align-content justify-content " +
  "grid-template-columns grid-template-rows grid-column grid-row order place-items object-position"
).split(" "));
const imageStyles = new Set((
  "position inset top right bottom left z-index width height min-width min-height max-width max-height " +
  "margin margin-top margin-right margin-bottom margin-left transform transform-origin rotate scale translate " +
  "aspect-ratio align-self grid-column grid-row order object-position box-shadow"
).split(" "));
const openTag = /^<([a-z][a-z\d-]*)(?: style="([^"]*)")?>$/;
const closeTag = /^<\/([a-z][a-z\d-]*)>$/;
const color = /^#[\da-f]{6}$/i;

function escape(value) {
  return String(value).replace(/[&<>"']/g, character =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
}

function safeCss(input, product) {
  if (!input) return "";
  const rules = input.split(";").map(rule => rule.trim()).filter(Boolean);
  for (const rule of rules) {
    const colon = rule.indexOf(":");
    const key = rule.slice(0, colon).trim();
    const value = rule.slice(colon + 1).trim();
    if (colon < 0 || !(product ? imageStyles : properties).has(key) ||
        !/^[\w\s#.,%+()'"-]{1,160}$/.test(value) ||
        /(?:url|image(?:-set)?|expression|var|attr)\s*\(/i.test(value) ||
        /(?:^|\s)fixed(?:$|\s)/i.test(value)) return null;
  }
  return rules.join(";");
}

export function readHtmlAd(input) {
  if (typeof input !== "string" || input.length > 4200) return null;
  const stack = [];
  const pieces = [];
  const found = new Set();
  let photoCount = 0;
  let sceneCount = 0;
  let index = 0;
  for (const token of input.matchAll(/<[^>]*>|[^<]+/g)) {
    if (token.index !== index) return null;
    const part = token[0];
    index += part.length;
    if (part.startsWith("<")) {
      const opened = part.match(openTag);
      if (opened) {
        const [, name, rule] = opened;
        const style = safeCss(rule, name === "product-photo");
        if (!tags.has(name) || style === null || stack.at(-1)?.endsWith("-image") || stack.at(-1) === "product-photo") return null;
        if (name === "product-photo") photoCount++;
        if (name === "scene-image") sceneCount++;
        stack.push(name);
        pieces.push(`<${name}${style ? ` style="${style}"` : ""}>`);
      } else {
        const closed = part.match(closeTag);
        if (!closed || stack.pop() !== closed[1]) return null;
        pieces.push(part);
      }
    } else {
      const text = part.trim();
      if (!text) continue;
      const field = /^\{\{(\w+)\}\}$/.exec(text)?.[1];
      if (!stack.length || !textFields.has(field) || ["scene-image", "product-photo"].includes(stack.at(-1))) return null;
      found.add(field);
      pieces.push(text);
    }
  }
  return index === input.length && !stack.length && photoCount === 1 && sceneCount <= 1 &&
      required.every(field => found.has(field)) ? pieces.join("") : null;
}

export function sceneUrl(value) {
  const url = typeof value === "string" && value.length <= 1200 ? URL.parse(value) : null;
  return url?.protocol === "https:" && !url.username && !url.password ? url : null;
}

function solidColor(value) {
  if (!value) return null;
  const normalized = value.toLowerCase();
  if (color.test(normalized)) return normalized;
  if (/^#[\da-f]{3}$/i.test(normalized)) return "#" + [...normalized.slice(1)].map(digit => digit.repeat(2)).join("");
  if (normalized === "black") return "#000000";
  if (normalized === "white") return "#ffffff";
  const rgb = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})(?:\s*,\s*1(?:\.0+)?)?\s*\)$/.exec(normalized);
  return rgb && rgb.slice(1).every(channel => Number(channel) <= 255)
    ? "#" + rgb.slice(1).map(channel => Number(channel).toString(16).padStart(2, "0")).join("") : null;
}

function renderCopy(markup, design, productTitle, foreground, background) {
  const stack = [];
  const tokens = [];
  for (const [part] of markup.matchAll(/<[^>]+>|[^<]+/g)) {
    const opened = part.match(openTag);
    if (opened) {
      const rules = (opened[2] ?? "").split(";").filter(Boolean).map(rule => rule.split(":").map(value => value.trim()));
      stack.push({ name: opened[1], rules, index: tokens.length });
      tokens.push(part);
    } else if (part.startsWith("</")) {
      stack.pop();
      tokens.push(part);
    } else {
      const field = /^\{\{(\w+)\}\}$/.exec(part)?.[1];
      const value = field === "productTitle" ? productTitle : design[field];
      if (!value) continue;
      for (const { name, rules, index } of stack) {
        const visible = rules.filter(([key]) => !["opacity", "filter", "mix-blend-mode"].includes(key));
        tokens[index] = `<${name}${visible.length ? ` style="${visible.map(rule => rule.join(":")).join(";")}"` : ""}>`;
      }
      const local = stack.at(-1).rules.findLast(([key]) => key === "background" || key === "background-color");
      const back = solidColor(local?.[1]);
      const front = stack.findLast(item => item.rules.some(([key]) => key === "color"))
        ?.rules.findLast(([key]) => key === "color");
      const ink = contrastingText(solidColor(front?.[1]) ?? foreground, back ?? background);
      tokens.push(`<span class="ad-copy${back ? "" : " ad-copy--backed"}" style="color:${ink};` +
        `${back ? "" : `background-color:${background}`}" data-contrast-background="${back ?? background}">${escape(value)}</span>`);
    }
  }
  return tokens.join("");
}

export function renderAdHtml(creative) {
  const { design, productTitle } = creative;
  const markup = readHtmlAd(design.html);
  const product = sceneUrl(creative.imageUrl);
  const scene = sceneUrl(creative.sceneImageUrl);
  const cutout = design.productTreatment === "cutout" ? sceneUrl(creative.productCutoutUrl) : null;
  if (!markup || product?.origin !== "https://cdn.shopify.com") return null;
  const origins = [...new Set([product.origin, scene?.origin, cutout?.origin].filter(Boolean))];
  const background = color.test(design.background) ? design.background : "#202020";
  const foreground = color.test(design.foreground) ? design.foreground : "#ffffff";
  const body = renderCopy(markup, design, productTitle, foreground, background)
    .replace(/<product-photo(?: style="([^"]*)")?><\/product-photo>/g, (_, style = "") =>
      `<img class="product-photo" style="${escape(style)}" alt="${escape(productTitle)}" src="${escape((cutout ?? product).href)}">`)
    .replace(/<scene-image(?: style="([^"]*)")?><\/scene-image>/g, (_, style = "") =>
      scene ? `<img class="scene-image" style="${escape(style)}" alt="" src="${escape(scene.href)}">` : "");
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${origins.join(" ")}; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer"><title>${escape(design.headline)}</title>
<style>*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;overflow:hidden}
body{display:grid;place-items:center;background:${background};color:${foreground};font-family:Arial,sans-serif}
main{width:min(100vw,56.25vh);aspect-ratio:9/16;position:relative;isolation:isolate;overflow:hidden;container-type:inline-size}
h1,h2,p{margin:0}.product-photo,.scene-image{display:block;width:100%;height:100%}
.product-photo{object-fit:contain!important}.scene-image{object-fit:cover}
.ad-copy{text-shadow:none}.ad-copy--backed{padding:0 .12em .06em;box-decoration-break:clone;-webkit-box-decoration-break:clone}
</style></head><body><main>${body}</main></body></html>`;
}
