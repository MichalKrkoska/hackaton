import jpeg from "npm:jpeg-js@0.4.4";
import { PNG } from "npm:pngjs@7.0.0";
import { Buffer } from "node:buffer";
import { maskPlainBackground } from "./alpha-mask.js";

const MAX_PIXELS = 4_000_000;
const MAX_INPUT = 9_000_000;

export async function buildProductCutout(imageUrl: string): Promise<File | null> {
  const original = URL.parse(imageUrl);
  if (original?.origin !== "https://cdn.shopify.com" || original.username || original.password) return null;
  original.searchParams.set("width", "1000");
  const response = await fetch(original, {
    redirect: "error", signal: AbortSignal.timeout(8_000), headers: { Accept: "image/jpeg,image/png" },
  });
  if (!response.ok || Number(response.headers.get("Content-Length")) > MAX_INPUT) return null;
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > MAX_INPUT) return null;
  const isPng = bytes.length >= 24 && bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  const isJpeg = bytes[0] === 255 && bytes[1] === 216;
  if (!isPng && !isJpeg) return null;
  if (isPng && bytes.readUInt32BE(16) * bytes.readUInt32BE(20) > MAX_PIXELS) return null;
  const { width, height, data } = isPng ? PNG.sync.read(bytes)
    : jpeg.decode(bytes, { maxResolutionInMP: MAX_PIXELS / 1_000_000, maxMemoryUsageInMB: 72 });
  if (!maskPlainBackground(data, width, height)) return null;
  const png = PNG.sync.write({ width, height, data });
  return new File([new Uint8Array(png)], "product-cutout.png", { type: "image/png" });
}
