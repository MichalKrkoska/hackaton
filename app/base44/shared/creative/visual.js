import { isCatalogHeadline } from "./agents.js";
import { colorways } from "./colorways.js";
import { artboardLayers } from "./artboard.js";
import { renderAdHtml } from "./html-ad.js";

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
const photoPlacements = [
  { x: 58, y: 594, width: 964, height: 880, align: "xMidYMid" },
  { x: 54, y: 210, width: 850, height: 940, align: "xMinYMid" },
  { x: 220, y: 535, width: 805, height: 940, align: "xMaxYMid" },
];
const layoutPlacement = { hero: 0, editorial: 1, split: 2 };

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

export function styleReviewDraft(creative, product, state = {}) {
  if (creative.reviewStory === "composition-v1") return creative;
  const { design } = creative;
  const title = product.title;
  if (design.composition || design.artboard || design.html) {
    return { ...creative, productTitle: title, reviewStory: "composition-v1",
      storyColorway: design.colorway, design };
  }
  const rejected = (state.votes ?? []).filter(vote =>
    vote.action === "reject_creative" && vote.reviewId === state.plan?.reviewId
  );
  const seen = new Set(rejected.map(vote => vote.headline?.toLowerCase()));
  const first = draftHook(title);
  const options = [first, ...alternativeHooks(title)];
  const bland = isCatalogHeadline(design.headline, title) || /\b(shown as listed|clasp and wear shown|wear and clasp in view)\b/i.test(design.headline);
  const headline = bland || seen.has(design.headline.toLowerCase())
    ? options.find(option => !seen.has(option.toLowerCase())) ?? design.headline
    : design.headline;
  const previous = rejected.at(-1)?.reviewVariation;
  const preferred = layoutPlacement[design.layout] ?? 0;
  const reviewVariation = Number.isInteger(previous) ? (previous + 1) % photoPlacements.length
    : (preferred + rejected.length) % photoPlacements.length;
  return {
    ...creative, productTitle: title, reviewStory: "swipe-v3", reviewVariation,
    storyColorway: selectColorway(title, design.colorway, rejected),
    design: { ...design, headline, valueProp: design.valueProp || draftValueProp(title) },
  };
}

const compositions = {
  "gift-reveal": {
    panel: [0, 0, 1080, 858], photo: [120, 650, 840, 882], hookY: 388, size: 122, serif: true,
  },
  "detail-inset": {
    panel: [0, 0, 1080, 643], photo: [60, 680, 738, 828], hookY: 367, size: 106, serif: false,
  },
  "image-led": {
    panel: [0, 1120, 1080, 800], photo: [18, 120, 1044, 1010], hookY: 1280, size: 109, serif: true,
  },
};

function boldReveal(creative) {
  const { headline, kicker, valueProp = "", cta, artDirection, photoAnchor } = creative.design;
  const palette = artDirection === "mono" ? { ground: "#ece9e3", panel: "#191919", accent: "#ffffff" }
    : colorways[creative.storyColorway];
  const ground = palette?.ground ?? creative.design.background;
  const panel = palette?.panel ?? creative.design.accent;
  const ink = contrastingText("#111111", ground);
  const panelInk = contrastingText("#ffffff", panel);
  const lines = wrapHeadline(headline.toUpperCase(), 15);
  const size = Math.min(167, Math.floor(1375 / Math.max(...lines.map(line => line.length))), lines.length > 2 ? 100 : 167);
  const alignment = { left: "xMinYMid", right: "xMaxYMid" }[photoAnchor] ?? "xMidYMid";
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1920" role="img">',
    `<title>${xml(headline)}</title><rect width="1080" height="1920" fill="${ground}"/>`,
    `<rect y="1445" width="1080" height="475" fill="${panel}"/>`,
    ...(kicker ? [`<text x="540" y="203" text-anchor="middle" fill="${ink}" font-family="Arial, sans-serif" font-size="52" font-weight="700">${xml(kicker.toUpperCase())}</text>`] : []),
    `<text text-anchor="middle" fill="${ink}" font-family="Arial Black, Arial, sans-serif" font-size="${size}" font-weight="900">`,
    ...lines.map((line, index) => `<tspan x="540" y="${230 + size + index * (size + 4)}">${xml(line)}</tspan>`),
    "</text>",
    `<image href="${xml(creative.imageUrl)}" x="26" y="620" width="1028" height="877" preserveAspectRatio="${alignment} meet"/>`,
    `<text x="540" y="1607" text-anchor="middle" fill="${panelInk}" font-family="Arial, sans-serif" font-size="${Math.min(62, Math.floor(1380 / Math.max(valueProp.length, 1)))}" font-weight="700">${xml(valueProp)}</text>`,
    `<rect x="318" y="1666" width="444" height="100" rx="50" fill="${panelInk}"/>`,
    `<text x="540" y="1730" text-anchor="middle" fill="${panel}" font-family="Arial, sans-serif" font-size="${Math.min(43, Math.floor(630 / cta.length))}">${xml(cta)} →</text>`,
    "</svg>",
  ].join("");
  return { ...creative, svg, width: 1080, height: 1920 };
}

function compositionStory(creative) {
  const { headline, valueProp = "", cta, background, foreground, accent, composition, photoAnchor } = creative.design;
  if (creative.design.artboard) {
    const svg = [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1920" role="img">',
      `<title>${xml(headline)}</title><rect width="1080" height="1920" fill="${background}"/>`,
      ...artboardLayers(creative.design, creative.imageUrl, xml, wrapHeadline, contrastingText),
      "</svg>",
    ].join("");
    return { ...creative, svg, width: 1080, height: 1920 };
  }
  if (composition === "bold-reveal") return boldReveal(creative);
  const palette = colorways[creative.storyColorway];
  const ground = palette?.ground ?? background;
  const panel = palette?.panel ?? accent;
  const ink = contrastingText(foreground, ground);
  const panelInk = contrastingText(foreground, panel);
  const geometry = compositions[composition] ?? compositions["image-led"];
  const { panel: [px, py, pw, ph], photo: [x, y, width, height], hookY, size, serif } = geometry;
  const alignment = { left: "xMinYMid", center: "xMidYMid", right: "xMaxYMid" }[photoAnchor] ?? "xMidYMid";
  const photoX = composition === "gift-reveal" ? ({ left: 42, right: 198 }[photoAnchor] ?? x) : x;
  const lines = wrapHeadline(headline, 22);
  const fontSize = Math.min(size, Math.floor(1360 / Math.max(...lines.map(line => line.length), 1)),
    lines.length > 2 ? 75 : size);
  const photoFirst = composition === "image-led";
  const footerInk = photoFirst ? panelInk : ink;
  const image = xml(creative.imageUrl);
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1920" role="img">',
    `<title>${xml(headline)}</title><rect width="1080" height="1920" fill="${ground}"/>`,
    `<rect x="${px}" y="${py}" width="${pw}" height="${ph}" fill="${panel}"/>`,
    `<rect x="76" y="${photoFirst ? 1160 : 184}" width="100" height="10" fill="${panelInk}"/>`,
    `<image href="${image}" x="${photoX}" y="${y}" width="${width}" height="${height}" preserveAspectRatio="${alignment} meet"/>`,
    ...(composition === "detail-inset" ? [
      `<rect x="728" y="1068" width="298" height="352" fill="${panel}"/>`,
      `<image href="${image}" x="742" y="1082" width="270" height="324" preserveAspectRatio="${alignment} slice"/>`,
    ] : []),
    `<text fill="${panelInk}" font-family="${serif ? "Georgia, serif" : "Arial, sans-serif"}" font-size="${fontSize}">`,
    ...lines.map((line, index) => `<tspan x="76" y="${hookY + index * (fontSize + 12)}">${xml(line)}</tspan>`),
    "</text>",
    `<text x="76" y="1570" fill="${footerInk}" font-family="Arial, sans-serif" font-size="${Math.min(53, Math.floor(1360 / Math.max(valueProp.length, 1)))}">${xml(valueProp)}</text>`,
    `<rect x="76" y="1640" width="928" height="2" fill="${footerInk}"/>`,
    `<text x="76" y="1730" fill="${footerInk}" font-family="Arial, sans-serif" font-size="49">${xml(cta)}</text>`,
    `<text x="944" y="1730" fill="${footerInk}" font-family="Arial, sans-serif" font-size="55">→</text>`,
    "</svg>",
  ].join("");
  return { ...creative, svg, width: 1080, height: 1920 };
}

function selectColorway(title, preferred, rejected) {
  const options = Object.keys(colorways);
  const seed = Array.from(title).reduce((sum, letter) => sum + letter.codePointAt(0), 0);
  const first = options.includes(preferred) ? options.indexOf(preferred) : seed % options.length;
  const start = (first + rejected.length) % options.length;
  const sequence = [...options.slice(start), ...options.slice(0, start)];
  const used = new Set(rejected.map(({ colorway }) => colorway));
  return sequence.find(option => !used.has(option)) ??
    sequence.find(option => option !== rejected.at(-1)?.colorway) ?? sequence[0];
}

function alternativeHooks(title) {
  if (/\bboston\b.*\bcrossbody\b/i.test(title)) return ["One strap. No juggling.", "Keep a hand free for coffee."];
  if (/\bcrossbody\b/i.test(title)) return ["Your hands have plans.", "One strap. Both hands free."];
  if (/\bbracelet\b/i.test(title)) return ["Let your wrist do the talking.", "Give the gift box competition."];
  if (/\bclutch\b/i.test(title)) return ["Small bag. Big night.", "Let the bag make the entrance."];
  if (/\btote\b|\bneverfull\b/i.test(title)) return ["Bring the extra layer.", "More room for the detours."];
  return ["Go straight to the good bit.", "Would you keep it for yourself?"];
}

function draftValueProp(title) {
  if (/\bostrich leather\b/i.test(title)) return "Ostrich leather crossbody";
  if (/\bmetallic\b.*\bsilver\b/i.test(title)) return "Silver metallic finish";
  if (/\bthree-in-one\b|\b3-piece\b/i.test(title)) return "Three-piece set";
  if (/\btiffany\b.*\bbracelet\b/i.test(title)) return "Pre-owned Tiffany bracelet";
  if (/\bcrossbody\b/i.test(title)) return /\bmonogram\b/i.test(title) ? "Monogram crossbody" : "Hands-free carry";
  if (/\bdual-use\b/i.test(title)) return "Two ways to carry";
  if (/\btote\b|\bneverfull\b/i.test(title)) return "Room for daily essentials";
  if (/\bclutch\b/i.test(title)) return "Compact evening carry";
  return "Original listing photos";
}

function draftHook(title) {
  if (/\bneverfull\b/i.test(title)) return "Never been one to pack light.";
  if (/\bostrich leather\b/i.test(title)) return "Let the texture do the talking.";
  if (/\bboston\b.*\bcrossbody\b/i.test(title)) return "Polished. With both hands free.";
  if (/\bclutch\b/i.test(title)) return "The outfit was missing one thing.";
  if (/\bthree-in-one\b|\b3-piece\b/i.test(title)) return "Look what comes with it.";
  if (/\bbracelet\b/i.test(title)) return "Your sleeve can take a day off.";
  if (/\bcrossbody\b/i.test(title)) return "Go out hands-free.";
  if (/\btote\b/i.test(title)) return "For days that need a little more.";
  return "Take a closer look.";
}

function hookFirstStory(creative) {
  const { headline, cta, foreground, layout } = creative.design;
  const palette = colorways[creative.storyColorway];
  const background = palette?.ground ?? creative.design.background;
  const ink = contrastingText(foreground, background);
  const variation = creative.reviewVariation;
  const header = palette?.panel ?? (variation === 1 ? "#e8d6bd" : variation === 2 ? "#20382f"
    : luminance(background) > 0.35 ? "#30241f" : "#eaded0");
  const headerInk = contrastingText("#fff8e9", header);
  const inset = variation === 1 ? 120 : variation === 2 ? 30 : layout === "editorial" ? 92 : 58;
  const hookY = variation === 1 ? 1288 : 336;
  const productPhotoY = variation === 1 ? 200 : 594;
  const photoHeight = variation === 1 ? 950 : 880;
  const photo = creative.reviewStory === "swipe-v3" ? photoPlacements[variation]
    : { x: inset, y: productPhotoY, width: 1080 - 2 * inset,
      height: creative.reviewStory === "swipe-v2" ? photoHeight : 950, align: "xMidYMid" };
  const lines = wrapHeadline(headline, 21);
  const fontSize = Math.min(126, Math.floor(1630 / Math.max(...lines.map((line) => line.length), 1)),
    lines.length > 2 ? 78 : 126);
  const name = creative.productTitle.replace(/\s*\([^)]*\)\s*$/, "").trim();
  const label = name.length > 58 ? name.slice(0, 57).trimEnd() + "…" : name;
  const svg = [
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1080 1920" role="img">',
    `<title>${xml(headline)}</title><rect width="1080" height="1920" fill="${background}"/>`,
    `<rect y="${variation === 1 ? 1040 : 0}" width="1080" height="${variation === 1 ? 700 : 645}" fill="${header}"/>`,
    ...(palette && creative.reviewStory === "swipe-v3" && variation === 2
      ? [`<rect x="75" y="614" width="78" height="840" fill="${palette.accent}"/>`] : []),
    ...(palette ? [`<rect x="76" y="${variation === 1 ? 1160 : 181}" width="104" height="9" fill="${palette.accent}"/>`] : []),
    `<text fill="${headerInk}" font-family="Georgia, serif" font-size="${fontSize}">`,
    ...lines.map((line, index) => `<tspan x="76" y="${hookY + index * (fontSize + 14)}">${xml(line)}</tspan>`),
    "</text>",
    `<image href="${xml(creative.imageUrl)}" x="${photo.x}" y="${photo.y}" width="${photo.width}" height="${photo.height}" preserveAspectRatio="${photo.align} meet"/>`,
    ...(creative.design.valueProp ? [
      `<text x="76" y="${variation === 1 ? 1545 : 1530}" fill="${variation === 1 ? headerInk : ink}" font-family="Arial, sans-serif" font-size="${Math.min(46, Math.floor(1580 / creative.design.valueProp.length))}">${xml(creative.design.valueProp)}</text>`,
    ] : []),
    `<text x="76" y="1586" fill="${palette && variation === 1 ? headerInk : ink}" font-family="Arial, sans-serif" font-size="${Math.min(43, Math.floor(1530 / Math.max(label.length, 1)))}">${xml(label)}</text>`,
    `<rect x="76" y="1647" width="928" height="2" fill="${variation === 1 ? headerInk : ink}"/>`,
    `<text x="76" y="1732" fill="${variation === 1 ? headerInk : ink}" font-family="Arial, sans-serif" font-size="51">${xml(cta)}</text>`,
    `<text x="946" y="1732" fill="${variation === 1 ? headerInk : ink}" font-family="Arial, sans-serif" font-size="55">→</text>`,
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
  const html = creative.design.html && renderAdHtml(creative);
  if (html) return { ...creative, html, width: 1080, height: 1920 };
  if (creative.reviewStory === "composition-v1") return compositionStory(creative);
  if (["hook-first", "swipe-v2", "swipe-v3"].includes(creative.reviewStory)) return hookFirstStory(creative);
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
