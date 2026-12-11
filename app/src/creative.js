import { createElement } from 'react';

export function safeHttps(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export function money(amount, currency, options) {
  if (!Number.isFinite(Number(amount)) || amount == null || !currency) return null;
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency, ...options }).format(Number(amount));
  } catch {
    return null;
  }
}

const svgProps = {
  svg: { viewBox: 'viewBox' },
  rect: { width: 'width', height: 'height', x: 'x', y: 'y', rx: 'rx', fill: 'fill' },
  image: { href: 'href', width: 'width', height: 'height', x: 'x', y: 'y', preserveAspectRatio: 'preserveAspectRatio' },
  text: { x: 'x', y: 'y', fill: 'fill', 'font-family': 'fontFamily', 'font-size': 'fontSize' },
  tspan: { x: 'x', y: 'y' },
  title: {},
};

export function renderCreative(svg, imageUrl) {
  if (typeof svg !== 'string' || svg.length > 20000) return null;
  const root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
  if (root.localName !== 'svg') return null;
  const image = safeHttps(imageUrl);
  function render(node, key) {
    if (node.nodeType === 3) return node.textContent;
    if (!Object.hasOwn(svgProps, node.localName)) return null;
    const props = { key };
    for (const [attribute, prop] of Object.entries(svgProps[node.localName])) {
      const value = node.getAttribute(attribute);
      if (value == null) continue;
      if (attribute === 'href') {
        if (image) props.href = image;
      } else if (attribute !== 'fill' || /^#[0-9a-f]{6}$/i.test(value)) {
        props[prop] = value;
      }
    }
    if (node.localName === 'svg') props.role = 'img';
    return createElement(node.localName, props, ...Array.from(node.childNodes, render));
  }
  return render(root, 0);
}

export function selectedReferences(references, creative) {
  const exact = references.find(reference => reference.id === creative?.templateId);
  const sources = new Set(creative?.sourceUrls ?? []);
  const related = references.filter(reference => reference.sources.some(source => sources.has(source)));
  return [...new Set([exact, ...related, ...references].filter(Boolean))].slice(0, 3);
}
