const positions = {
  hero: { photo: [64, 176, 952, 696], title: [64, 116], cta: [64, 975] },
  split: { photo: [435, 52, 595, 976], title: [54, 300], cta: [54, 825] },
  editorial: { photo: [155, 55, 770, 680], title: [130, 844], cta: [130, 1000] },
};

function xml(value) {
  return String(value).replace(/[&<>"']/g, (character) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[character]
  );
}

export function presentCreative(creative) {
  const { layout, headline, cta, background, foreground, accent } = creative.design;
  const position = positions[layout];
  const [x, y, width, height] = position.photo;
  const [tx, ty] = position.title;
  const [cx, cy] = position.cta;
  const lineLimit = layout === "split" ? 15 : 36;
  const lines = [""];
  for (const word of headline.trim().split(/\s+/)) {
    const last = lines.length - 1;
    const line = lines[last] ? lines[last] + " " + word : word;
    if (line.length > lineLimit && lines[last]) lines.push(word);
    else lines[last] = line;
  }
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
