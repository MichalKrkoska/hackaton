import { isCatalogHeadline } from "./agents.js";

const positions = {
  hero: { photo: [64, 176, 952, 696], title: [64, 116], cta: [64, 975] },
  split: { photo: [435, 52, 595, 976], title: [54, 300], cta: [54, 825] },
  editorial: { photo: [155, 55, 770, 680], title: [130, 844], cta: [130, 1000] },
};
const storyPositions = {
  hero: { photo: [60, 288, 960, 1040], title: [70, 1410], size: 82 },
  split: { photo: [102, 525, 876, 930], title: [72, 305], size: 72 },
  editorial: { photo: [154, 325, 772, 925], title: [120, 1370], size: 78 },
};
const reviewPositions = {
  hero: { photo: [45, 255, 990, 1030], title: [78, 1410], size: 100 },
  split: { photo: [45, 530, 990, 1000], title: [78, 285], size: 92 },
  editorial: { photo: [75, 250, 930, 990], title: [78, 1380], size: 100 },
};

function xml(value) {
  return String(value).replace(/[&<>"']/g, (character) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[character]
  );
}

function wrapHeadline(headline, lineLimit) {
  const lines = [""];
  for (const word of headline.trim().split(/\s+/)) {
    const last = lines.length - 1;
    const line = lines[last] ? lines[last] + " " + word : word;
    if (line.length > lineLimit && lines[last]) lines.push(word);
    else lines[last] = line;
  }
  return lines;
}

function luminance(color) {
  const channels = color.slice(1).match(/../g).map((hex) => {
    const value = parseInt(hex, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function contrastingText(foreground, background) {
  const front = luminance(foreground) + 0.05;
  const back = luminance(background) + 0.05;
  if (Math.max(front, back) / Math.min(front, back) >= 4.5) return foreground;
  return back > 0.229 ? "#000000" : "#ffffff";
}

function storyCreative(creative) {
  const { layout, headline, cta, background, foreground, accent } = creative.design;
  const ink = contrastingText(foreground, background);
  const { photo: [x, y, width, height], title: [tx, ty], size } = storyPositions[layout];
  const lines = wrapHeadline(headline, 23);
  const fontSize = Math.min(size, Math.floor(1480 / Math.max(...lines.map((line) => line.length), 1)));
  const name = creative.productTitle.length > 52 ? creative.productTitle.slice(0, 51).trimEnd() + "…" : creative.productTitle;
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1920" role="img">',
    `<title>${xml(headline)}</title><rect width="1080" height="1920" fill="${background}"/>`,
    `<rect x="72" y="189" width="76" height="5" fill="${accent}"/>`,
    `<text x="72" y="240" fill="${ink}" font-family="Arial, sans-serif" font-size="${Math.min(29, Math.floor(1320 / name.length))}">${xml(name)}</text>`,
    `<image href="${xml(creative.imageUrl)}" x="${x}" y="${y}" width="${width}" height="${height}" preserveAspectRatio="xMidYMid meet"/>`,
    `<text fill="${ink}" font-family="Georgia, serif" font-size="${fontSize}">`,
    ...lines.map((line, index) => `<tspan x="${tx}" y="${ty + index * (fontSize + 12)}">${xml(line)}</tspan>`),
    "</text>",
    `<rect x="72" y="1668" width="380" height="86" rx="3" fill="${ink}"/>`,
    `<text x="101" y="1724" fill="${background}" font-family="Arial, sans-serif" font-size="${Math.min(33, Math.floor(550 / cta.length))}">${xml(cta)}</text>`,
    "</svg>",
  ].join("");
  return { ...creative, svg, width: 1080, height: 1920 };
}

export function styleReviewDraft(creative, product) {
  const { design } = creative;
  const title = product.title;
  return {
    ...creative, productTitle: title, reviewStory: "hook-first",
    design: isCatalogHeadline(design.headline, title) ? { ...design, headline: draftHook(title) } : design,
  };
}

function draftHook(title) {
  if (/\bneverfull\b/i.test(title)) return "Never been one to pack light.";
  if (/\bclutch\b/i.test(title)) return "The outfit was missing one thing.";
  if (/\bthree-in-one\b|\b3-piece\b/i.test(title)) return "Look what comes with it.";
  if (/\bbracelet\b/i.test(title)) return "The detail they’ll notice.";
  if (/\bcrossbody\b/i.test(title)) return "Go out hands-free.";
  if (/\btote\b/i.test(title)) return "For days that need a little more.";
  return "Take a closer look.";
}

function hookFirstStory(creative) {
  const { headline, cta, background, foreground, layout } = creative.design;
  const ink = contrastingText(foreground, background);
  const header = luminance(background) > 0.35 ? "#30241f" : "#eaded0";
  const headerInk = contrastingText("#fff8e9", header);
  const inset = layout === "editorial" ? 92 : 58;
  const lines = wrapHeadline(headline, 21);
  const fontSize = Math.min(126, Math.floor(1630 / Math.max(...lines.map((line) => line.length), 1)),
    lines.length > 2 ? 78 : 126);
  const name = creative.productTitle.replace(/\s*\([^)]*\)\s*$/, "").trim();
  const label = name.length > 58 ? name.slice(0, 57).trimEnd() + "…" : name;
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1920" role="img">',
    `<title>${xml(headline)}</title><rect width="1080" height="1920" fill="${background}"/>`,
    `<rect width="1080" height="645" fill="${header}"/>`,
    `<text fill="${headerInk}" font-family="Georgia, serif" font-size="${fontSize}">`,
    ...lines.map((line, index) => `<tspan x="76" y="${336 + index * (fontSize + 14)}">${xml(line)}</tspan>`),
    "</text>",
    `<image href="${xml(creative.imageUrl)}" x="${inset}" y="594" width="${1080 - 2 * inset}" height="950" preserveAspectRatio="xMidYMid meet"/>`,
    `<text x="76" y="1586" fill="${ink}" font-family="Arial, sans-serif" font-size="${Math.min(43, Math.floor(1530 / Math.max(label.length, 1)))}">${xml(label)}</text>`,
    `<rect x="76" y="1647" width="928" height="2" fill="${ink}"/>`,
    `<text x="76" y="1732" fill="${ink}" font-family="Arial, sans-serif" font-size="51">${xml(cta)}</text>`,
    `<text x="946" y="1732" fill="${ink}" font-family="Arial, sans-serif" font-size="55">→</text>`,
    "</svg>",
  ].join("");
  return { ...creative, svg, width: 1080, height: 1920 };
}

function reviewStoryboard(creative) {
  const { headline, cta, background, foreground, layout } = creative.design;
  const ink = contrastingText(foreground, background);
  const { photo: [x, y, width, height], title: [tx, ty], size } = reviewPositions[layout];
  const lines = wrapHeadline(headline, 25);
  const fontSize = Math.min(size, Math.floor(1550 / Math.max(...lines.map((line) => line.length), 1)), lines.length > 2 ? 70 : size);
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1920" role="img">',
    `<title>${xml(headline)}</title><rect width="1080" height="1920" fill="${background}"/>`,
    `<image href="${xml(creative.imageUrl)}" x="${x}" y="${y}" width="${width}" height="${height}" preserveAspectRatio="xMidYMid meet"/>`,
    `<text fill="${ink}" font-family="Georgia, serif" font-size="${fontSize}">`,
    ...lines.map((line, index) => `<tspan x="${tx}" y="${ty + index * (fontSize + 13)}">${xml(line)}</tspan>`),
    "</text>",
    `<rect x="78" y="1655" width="924" height="2" fill="${ink}"/>`,
    `<text x="78" y="1736" fill="${ink}" font-family="Arial, sans-serif" font-size="48">${xml(cta)}</text>`,
    `<text x="945" y="1736" fill="${ink}" font-family="Arial, sans-serif" font-size="55">→</text>`,
    "</svg>",
  ].join("");
  return { ...creative, svg, width: 1080, height: 1920 };
}

export function presentCreative(creative) {
  if (creative.reviewStory === "hook-first") return hookFirstStory(creative);
  if (creative.reviewStory) return reviewStoryboard(creative);
  if (creative.productTitle) return storyCreative(creative);
  const { layout, headline, cta, background, foreground, accent } = creative.design;
  const position = positions[layout];
  const [x, y, width, height] = position.photo;
  const [tx, ty] = position.title;
  const [cx, cy] = position.cta;
  const lineLimit = layout === "split" ? 15 : 36;
  const lines = wrapHeadline(headline, lineLimit);
  // Shopify's original photo is referenced directly. The frontend can mount the SVG inline or use the visual fields.
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1080" role="img">',
    `<title>${xml(headline)}</title><rect width="1080" height="1080" fill="${background}"/>`,
    `<image href="${xml(creative.imageUrl)}" x="${x}" y="${y}" width="${width}" height="${height}" preserveAspectRatio="xMidYMid meet"/>`,
    `<text fill="${foreground}" font-family="Georgia, serif" font-size="${layout === "split" ? 43 : 56}">`,
    ...lines.map((line, index) => `<tspan x="${tx}" y="${ty + index * 58}">${xml(line)}</tspan>`),
    "</text>",
    `<rect x="${cx}" y="${cy - 52}" width="335" height="66" rx="3" fill="${accent}"/>`,
    `<text x="${cx + 18}" y="${cy - 10}" font-family="Arial, sans-serif" font-size="25" fill="${foreground}">${xml(cta)}</text>`,
    "</svg>",
  ].join("");
  return { ...creative, svg, width: 1080, height: 1080 };
}
