import { readCreative } from "./agents.js";
import { presentCreative } from "./visual.js";

const TTL = 30 * 60_000;
const encoder = new TextEncoder();

function encode(bytes) {
  return btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

function decode(value) {
  return Uint8Array.from(atob(value.replaceAll("-", "+").replaceAll("_", "/")), character => character.charCodeAt(0));
}

function signingKey(secret) {
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

function validPhoto(input) {
  const url = typeof input === "string" && input.length <= 1000 ? URL.parse(input) : null;
  return url?.origin === "https://cdn.shopify.com" && !url.username && !url.password;
}

export async function createPreviewUrl({ design, imageUrl, sceneImageUrl, productCutoutUrl, storyColorway, productTitle, reviewStory, reviewVariation }, appId, secret) {
  if (!appId || !/^[a-f0-9]{24}$/i.test(appId) || !secret || !validPhoto(imageUrl)) return null;
  const payload = encode(encoder.encode(JSON.stringify({
    design, imageUrl, sceneImageUrl, productCutoutUrl, storyColorway, productTitle, reviewStory, reviewVariation,
    expiresAt: Date.now() + TTL,
  })));
  if (payload.length > 10_500) return null;
  const signature = encode(new Uint8Array(await crypto.subtle.sign("HMAC", await signingKey(secret),
    encoder.encode(`stockroom-preview:${appId}:${payload}`))));
  return `https://stockroom-90b2d99a.base44.app/functions/creative-preview?p=${payload}&s=${signature}`;
}

export async function readPreview(url, appId, secret) {
  const params = new URL(url).searchParams;
  const payload = params.get("p");
  const signature = params.get("s");
  if (!appId || !secret || !payload || !signature ||
      !/^[\w-]{1,10500}$/.test(payload) || !/^[\w-]{43}$/.test(signature)) return null;
  try {
    const valid = await crypto.subtle.verify("HMAC", await signingKey(secret), decode(signature),
      encoder.encode(`stockroom-preview:${appId}:${payload}`));
    if (!valid) return null;
    const creative = JSON.parse(new TextDecoder().decode(decode(payload)));
    const design = readCreative(creative.design);
    if (!design || !validPhoto(creative.imageUrl) || !(creative.expiresAt > Date.now())) return null;
    const rendered = presentCreative({ ...creative, design });
    return rendered.html ?? rendered.svg;
  } catch {
    return null;
  }
}
