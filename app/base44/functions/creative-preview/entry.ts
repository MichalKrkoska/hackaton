import { secrets } from "base44:runtime";
import { readPreview } from "../../shared/creative/preview.js";

export default async function creativePreview(request: Request): Promise<Response> {
  const headers = {
    "Cache-Control": "private, no-store",
    "Content-Security-Policy": "default-src 'none'; img-src https:; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    "Content-Type": "text/html; charset=utf-8",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
  };
  if (request.method !== "GET") return new Response("Use GET.", { status: 405, headers });
  const svg = await readPreview(request.url, request.headers.get("Base44-App-Id"), secrets.get("OASIS_API_KEY"));
  if (!svg) return new Response("Preview link is invalid or expired.", { status: 404, headers });
  if (svg.startsWith("<!doctype html>")) return new Response(svg, { headers });
  return new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1"><title>Stockroom creative preview</title>
    <style>body{margin:0;background:#171717}main{max-width:390px;margin:auto}svg{display:block;width:100%;height:auto}</style>
    </head><body><main>${svg}</main></body></html>`, { headers });
}
