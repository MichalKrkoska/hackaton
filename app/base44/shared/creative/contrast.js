export function luminance(color) {
  const channels = color.slice(1).match(/../g).map(hex => {
    const value = parseInt(hex, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

export function contrastRatio(foreground, background) {
  const front = luminance(foreground) + 0.05;
  const back = luminance(background) + 0.05;
  return Math.max(front, back) / Math.min(front, back);
}

export function contrastingText(foreground, background) {
  if (contrastRatio(foreground, background) >= 4.5) return foreground;
  return contrastRatio("#000000", background) >= contrastRatio("#ffffff", background) ? "#000000" : "#ffffff";
}
