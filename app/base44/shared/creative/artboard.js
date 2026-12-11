const fonts = {
  display: "Arial Black, Arial, sans-serif",
  serif: "Georgia, serif",
  condensed: "Impact, Haettenschweiler, sans-serif",
  mono: "Courier New, monospace",
  sans: "Arial, sans-serif",
};
const textRoles = { headline: "headline", kicker: "kicker", value: "valueProp", cta: "cta" };
const hex = /^#[0-9a-f]{6}$/i;

function inRange(value, min, max) {
  return Number.isInteger(value) && value >= min && value <= max;
}

function fitsFrame(x, y, width, height, rotation) {
  const radians = Math.abs(rotation) * Math.PI / 180;
  const across = (width * Math.cos(radians) + height * Math.sin(radians)) / 2;
  const down = (width * Math.sin(radians) + height * Math.cos(radians)) / 2;
  const centerX = x + width / 2;
  const centerY = y + height / 2;
  return centerX - across >= 0 && centerX + across <= 1080 &&
    centerY - down >= 0 && centerY + down <= 1920;
}

export function readArtboard(input) {
  if (!Array.isArray(input) || input.length > 8) return null;
  const used = new Set();
  const layers = [];
  for (const layer of input) {
    if (!layer) return null;
    const { kind, x, y, width, height, rotation = 0, color, font, size, align, radius = 0 } = layer;
    if (!inRange(x, 0, 1080) || !inRange(y, 80, 1790) ||
        !inRange(width, 64, 1080 - x) || !inRange(height, 25, 1820 - y) ||
        !inRange(rotation, -18, 18) || !fitsFrame(x, y, width, height, rotation)) return null;
    if (kind !== "panel" && used.has(kind)) return null;
    if (kind === "photo" && (width < 400 || height < 420)) return null;
    if (kind === "panel" && (!hex.test(color) || !inRange(radius, 0, 140))) return null;
    if (Object.hasOwn(textRoles, kind)) {
      const minimum = kind === "headline" ? 64 : 32;
      if (!hex.test(color) || !Object.hasOwn(fonts, font) || !inRange(size, minimum, 190) ||
          !["left", "center", "right"].includes(align)) return null;
    } else if (!["panel", "photo"].includes(kind)) return null;
    used.add(kind);
    layers.push({ kind, x, y, width, height, rotation, color, font, size, align, radius });
  }
  return ["photo", "headline", "value", "cta"].every(kind => used.has(kind)) ? layers : null;
}

export function artboardLayers(design, imageUrl, escape, wrap, contrast) {
  return design.artboard.flatMap(layer => {
    const { kind, x, y, width, height, rotation, radius, color, font, size, align } = layer;
    const transform = rotation ? ` transform="rotate(${rotation} ${x + width / 2} ${y + height / 2})"` : "";
    if (kind === "photo") {
      return [`<image href="${escape(imageUrl)}" x="${x}" y="${y}" width="${width}" height="${height}" preserveAspectRatio="xMidYMid meet"${transform}/>`];
    }
    if (kind === "panel") {
      return [`<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${color}" rx="${radius}"${transform}/>`];
    }
    const value = design[textRoles[kind]];
    if (!value) return [];
    const lines = wrap(value, Math.max(8, Math.floor(width / (size * 0.62))));
    const lineSize = Math.max(20, Math.min(size, Math.floor(width / (0.7 * Math.max(...lines.map(line => line.length)))),
      Math.floor(height / (lines.length * 1.12))));
    const anchor = { left: "start", center: "middle", right: "end" }[align];
    const textX = { left: x, center: x + width / 2, right: x + width }[align];
    const weight = ["display", "condensed"].includes(font) ? 900 : 700;
    const fill = contrast(color, layerBackdrop(design, layer));
    return [
      `<text fill="${fill}" font-family="${fonts[font]}" font-size="${lineSize}" font-weight="${weight}" text-anchor="${anchor}"${transform}>`,
      ...lines.map((line, index) => `<tspan x="${textX}" y="${y + lineSize + index * Math.ceil(lineSize * 1.12)}">${escape(line)}</tspan>`),
      "</text>",
    ];
  });
}

function layerBackdrop(design, text) {
  return design.artboard.slice(0, design.artboard.indexOf(text)).findLast(layer =>
    layer.kind === "panel" && layer.rotation === 0 &&
    layer.x <= text.x && layer.x + layer.width >= text.x + text.width &&
    layer.y <= text.y && layer.y + layer.height >= text.y + text.height
  )?.color ?? design.background;
}
