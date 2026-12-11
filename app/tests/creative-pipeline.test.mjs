import assert from "node:assert/strict";
import { test } from "node:test";
import { readCreative, readTemplates } from "../base44/shared/creative/agents.js";
import { oasisClient } from "../base44/shared/creative/oasis.js";
import { parseTrendingTopics } from "../base44/shared/creative/trending-topics.js";
import { presentCreative, styleReviewDraft } from "../base44/shared/creative/visual.js";
import { advanceProduct, drainJobs, startWeek, syncCatalog } from "../base44/shared/creative/pipeline.js";
import { nextReview, recordDecision } from "../base44/shared/creative/review.js";
import { productRow } from "../base44/shared/creative/store.js";
import { createPreviewUrl, readPreview } from "../base44/shared/creative/preview.js";
import { contrastRatio } from "../base44/shared/creative/contrast.js";
import { maskPlainBackground } from "../base44/shared/creative/alpha-mask.js";

function entity() {
  const rows = new Map();
  let id = 0;
  const records = () => [...rows.values()];
  const get = (id) => structuredClone(rows.get(id));
  const create = (record) => {
    const row = { id: String(++id), revision: 0, ...record };
    rows.set(row.id, row);
    return get(row.id);
  };
  return {
    get, create, records,
    filter(query, sort, limit, skip = 0) {
      const result = records().filter((row) => Object.entries(query).every(([key, value]) =>
        value?.$gte ? row[key] >= value.$gte : row[key] === value
      ));
      if (sort === "-week") result.sort((a, b) => b.week.localeCompare(a.week));
      return structuredClone(result.slice(skip, skip + limit));
    },
    upsert(values, { key }) {
      for (const value of values) {
        const row = records().find((record) => record[key] === value[key]);
        if (row) Object.assign(row, value);
        else create(value);
      }
    },
    updateMany({ id, revision }, { $set, $inc }) {
      const row = rows.get(id);
      if (row?.revision !== revision) return { updated: 0 };
      Object.assign(row, $set);
      row.revision += $inc.revision;
      return { updated: 1 };
    },
  };
}

const template = (id) => ({
  id, name: id, pattern: "Item first", evidence: "Observed test reference",
  visualLayout: id === "editorial" ? "editorial" : "hero",
  captionPattern: "Take [item] to the match.",
  hook: { opening: "Shop the archive.", placement: "caption", device: "reveal", reason: "The ad opens by promising access to archival stock." },
  ads: [{
    sourceUrl: "https://www.facebook.com/ads/library/?id=123", visualUrl: "https://scontent.fbcdn.net/ad.jpg",
    advertiser: "Example Resale", caption: "Shop the archive.", metric: "reach", value: "25,000", period: "Last 7 days",
    popularity: {
      rank: 1, sampleSize: 10, periodStart: new Date().toISOString().slice(0, 10),
      periodEnd: new Date().toISOString().slice(0, 10),
      comparisonUrl: "https://www.facebook.com/ads/library/", cohort: "UK static fashion ads, last seven days",
    },
  }],
});
const canvas = (headline) => ({
  headline, primaryText: "See the original item.", description: "Pre-owned", cta: "View item",
  layout: "hero", background: "#111111", foreground: "#eeeeee", accent: "#888888", style: "simple",
});
const photo = "https://cdn.shopify.com/example.jpg";
const scenery = "https://assets.example.com/generated-scene.png";
const htmlLayout = [
  '<scene-image style="position:absolute;inset:0"></scene-image>',
  '<h1 style="position:absolute;left:8%;top:8%;font:900 12cqw Impact, sans-serif;transform:rotate(-4deg)">{{headline}}</h1>',
  '<product-photo style="position:absolute;top:31%;left:10%;width:80%;height:52%;transform:rotate(6deg);box-shadow:0 2cqw 6cqw rgba(0,0,0,0.45)"></product-photo>',
  '<p style="position:absolute;bottom:12%;left:9%">{{valueProp}}</p>',
  '<strong style="position:absolute;bottom:7%;left:9%">{{cta}}</strong>',
].join("");

test("HTML artwork permits layered type and keeps imagery and content constrained", () => {
  const design = readCreative({ ...canvas("A gift with & history"), valueProp: "Original finish", html: htmlLayout });
  const draft = styleReviewDraft({ design, imageUrl: photo, sceneImageUrl: scenery }, { title: 'Vintage "Archive" Tote' });
  const { html } = presentCreative(draft);
  assert.match(html, /default-src 'none'; img-src https:\/\/cdn\.shopify\.com https:\/\/assets\.example\.com/);
  assert.match(html, /class="product-photo"[^>]+object-position|class="product-photo"[^>]+rotate\(6deg\)/);
  assert.match(html, /A gift with &amp; history/);
  assert.ok(html.indexOf(scenery) < html.indexOf(photo));
  for (const unsafe of [
    '<script>window.top.location="https://example.com"</script>', '<img src="https://example.com">',
    '<div style="background:url(https://example.com)"></div>', '<div onclick="doSomething()"></div>',
  ]) {
    assert.equal(readCreative({ ...design, html: htmlLayout + unsafe }).html, undefined);
  }
});

test("HTML text corrects white-on-white and black-on-black and uses a solid backing over scenery", () => {
  const design = readCreative({ ...canvas("Look closer"), valueProp: "Original finish", html: htmlLayout
    .replace("position:absolute;left:8%;top:8%", "background:#fff;color:#fff;position:absolute;left:8%;top:8%")
    .replace("position:absolute;bottom:12%", "background:rgb(0,0,0);color:black;position:absolute;bottom:12%") });
  const draft = styleReviewDraft({ design, imageUrl: photo, sceneImageUrl: scenery }, { title: "Original listing" });
  const { html } = presentCreative(draft);
  const colors = [...html.matchAll(/class="(ad-copy[^"]*)" style="color:(#[a-f\d]+);[^"]*" data-contrast-background="(#[a-f\d]+)"/g)];
  assert.equal(colors.length, 3);
  assert.ok(colors.every(([, , ink, background]) => contrastRatio(ink, background) >= 4.5));
  assert.deepEqual(colors.map(([, kind, ink, background]) => [kind, ink, background]), [
    ["ad-copy", "#000000", "#ffffff"], ["ad-copy", "#ffffff", "#000000"],
    ["ad-copy ad-copy--backed", "#eeeeee", "#111111"],
  ]);
});

test("cutouts remove only connected plain background and leave busy photos intact", () => {
  const size = 80;
  const data = new Uint8Array(size * size * 4).fill(255);
  for (let y = 14; y < 66; y++) {
    for (let x = 17; x < 63; x++) data.set([82, 37, 24, 255], (y * size + x) * 4);
  }
  const busy = data.slice();
  for (let x = 0; x < size; x++) busy.set([x * 3, 60, 120, 255], x * 4);
  const before = busy.slice();
  assert.equal(maskPlainBackground(busy, size, size), false);
  assert.deepEqual(busy, before);
  assert.equal(maskPlainBackground(data, size, size), true);
  assert.deepEqual([...data.slice(0, 4)], [255, 255, 255, 0]);
  assert.deepEqual([...data.slice((40 * size + 40) * 4, (40 * size + 40) * 4 + 4)], [82, 37, 24, 255]);
});

test("free-form artwork keeps the real photo and supports rotated layers and different fonts", () => {
  const artboard = [
    { kind: "photo", x: 150, y: 650, width: 780, height: 800, rotation: -8 },
    { kind: "headline", x: 125, y: 160, width: 830, height: 330, rotation: 5,
      color: "#ffffff", font: "condensed", size: 138, align: "center" },
    { kind: "value", x: 100, y: 1520, width: 850, height: 85, color: "#ffffff", font: "serif", size: 53, align: "left" },
    { kind: "cta", x: 100, y: 1680, width: 500, height: 80, color: "#ffffff", font: "mono", size: 45, align: "left" },
  ];
  const design = readCreative({ ...canvas("Pack light? I tried."), valueProp: "Room for the extras", artboard });
  const draft = styleReviewDraft({ design, imageUrl: photo }, { title: "Leather tote" });
  const { svg } = presentCreative(draft);
  assert.match(svg, /href="https:\/\/cdn.shopify.com\/example.jpg"[^>]+rotate\(-8 540 1050\)/);
  assert.match(svg, /Impact, Haettenschweiler, sans-serif/);
  assert.match(svg, /Courier New, monospace/);
  assert.equal(readCreative({ ...canvas("Pack light?"), artboard: [{ ...artboard[0], x: 0 }, ...artboard.slice(1)] }).artboard, undefined);
});

test("a catalog headline becomes a first-glance Story hook without changing the photo", () => {
  const draft = { imageUrl: photo, design: canvas("Louis Vuitton Neverfull MM, Beige Clair") };
  const styled = styleReviewDraft(draft, { title: "Louis Vuitton Neverfull MM, Beige Clair (LY795)" });
  assert.equal(styled.design.headline, "Never been one to pack light.");
  const rendered = presentCreative(styled);
  assert.equal(rendered.imageUrl, draft.imageUrl);
  assert.match(rendered.svg, /viewBox="0 0 1080 1920"/);
  assert.ok(rendered.svg.indexOf("Never been one to") < rendered.svg.indexOf("<image"));
});

test("a rejected headline changes both the hook and product placement", () => {
  const draft = { imageUrl: photo, design: canvas("Louis Vuitton Neverfull MM, Beige Clair") };
  const item = { title: "Louis Vuitton Neverfull MM, Beige Clair (LY795)" };
  const first = styleReviewDraft(draft, item);
  const second = styleReviewDraft(draft, item, { plan: { reviewId: "review" },
    votes: [{ action: "reject_creative", reviewId: "review", headline: first.design.headline, reviewVariation: first.reviewVariation }] });
  assert.equal(second.design.headline, "Bring the extra layer.");
  assert.equal(second.design.valueProp, "Room for daily essentials");
  assert.match(presentCreative(first).svg, /<image [^>]*y="594"/);
  assert.match(presentCreative(second).svg, /<image [^>]*x="54" y="210"/);
  const third = styleReviewDraft({ ...draft, design: { ...draft.design, layout: "editorial" } }, item,
    { plan: { reviewId: "review" }, votes: [{ action: "reject_creative", reviewId: "review", reviewVariation: second.reviewVariation }] });
  assert.match(presentCreative(third).svg, /<image [^>]*x="220" y="535"/);
});

test("rejections explore unused colorways while preserving the original photo", () => {
  const draft = { imageUrl: photo, design: { ...canvas("A winter wardrobe staple"), colorway: "ruby" } };
  const item = { title: "Vintage leather clutch" };
  const plan = { reviewId: "review" };
  const votes = [];
  const fills = [];
  for (const expected of ["ruby", "cobalt", "jade", "plum", "saffron"]) {
    const styled = styleReviewDraft(draft, item, { plan, votes });
    assert.equal(styled.storyColorway, expected);
    const rendered = presentCreative(styled);
    assert.equal(rendered.imageUrl, photo);
    fills.push(rendered.svg.match(/<rect width="1080" height="1920" fill="([^"]+)"/)[1]);
    votes.push({ action: "reject_creative", reviewId: "review", headline: styled.design.headline, colorway: expected });
  }
  assert.equal(new Set(fills).size, 5);
});
const product = (id, days) => ({
  id, title: id, stock: 1, image: { url: photo }, createdAt: new Date(Date.now() - days * 86_400_000).toISOString(),
  price: { amount: "400.00", currencyCode: "USD" },
});

async function fixture({ preview = false } = {}) {
  const entities = { CreativeProduct: entity(), CreativeWeek: entity(), CreativeTrend: entity() };
  const calls = [];
  const catalog = [{ ...product("older", 160), unitCost: { amount: "300.00", currencyCode: "USD" } }, product("newer", 1)];
  const context = {
    entities,
    ...(preview ? { makeCreativePreview: (creative) => createPreviewUrl(creative, "a".repeat(24), "test-key") } : {}),
    fetchCatalog: async () => catalog,
    fetchBrand: async () => ({ theme: "Test theme" }),
    fetchTrendingTopics: async () => parseTrendingTopics(
      "<rss><channel><title>Feed</title><item><title>Sports &amp; fashion</title>" +
      "<ht:approx_traffic>2,000+</ht:approx_traffic><pubDate>Fri, 11 Dec 2026 12:00:00 -0800</pubDate></item></channel></rss>"
    ),
    oasis: {
      configured: true,
      start(role, id, payload) { calls.push({ role, id, payload }); },
      async replies(role, ids) {
        return new Map(calls.filter((call) => call.role === role && ids.has(call.id)).map(({ id, payload }) => {
          if (role === "researcher") return [id, { templates: [template("editorial"), template("detail")] }];
          if (role === "matchmaker") return [id, { matches: preview
            ? ["gift", "detail", "use"].map(concept => ({
              templateId: payload.templates[0].id, reason: "Fits", concept, hook: `A ${concept} hook`, visualBrief: `A ${concept} scene`,
            }))
            : payload.templates.map(({ id }) => ({ templateId: id, reason: "Fits" })) }];
          if (payload.previewReview?.canRevise && payload.conceptBrief.concept === "gift") {
            return [id, { ...canvas("The box has competition."), composition: "bold-reveal",
              kicker: "A gift worth keeping", valueProp: "Original finish visible", previewDecision: "revise" }];
          }
          if (payload.previewReview) return [id, { previewDecision: "accept" }];
          if (preview && payload.conceptBrief) {
            const composition = { gift: "gift-reveal", detail: "detail-inset", use: "image-led" }[payload.conceptBrief.concept];
            return [id, { ...canvas(`Take ${payload.variant + 1} & original`), composition, valueProp: "Original listing photo" }];
          }
          return [id, canvas(`Take ${payload.variant + 1} & original`)];
        }));
      },
    },
  };
  async function settle() {
    for (let i = 0; i < (preview ? 9 : 5); i++) await drainJobs(context);
  }
  await syncCatalog(context);
  await startWeek(context);
  await settle();
  return { context, entities, calls, catalog, settle };
}

test("the creator reviews distinct angles, can revise once, and serves the exact signed artwork", async () => {
  const { calls, context } = await fixture({ preview: true });
  const first = await nextReview(context);
  const reviews = calls.filter(({ payload }) => payload.product?.id === "older" && payload.previewReview);
  const firstFinal = reviews.find(({ payload }) => !payload.previewReview.canRevise);
  assert.equal(first.creative.previewStatus, "accepted");
  assert.equal(first.creative.design.composition, "bold-reveal");
  assert.equal(first.creative.design.headline, "The box has competition.");
  const signed = firstFinal.payload.previewReview.url;
  assert.equal(await readPreview(signed, "a".repeat(24), "test-key"), first.creative.svg);
  assert.equal(await readPreview(signed, "a".repeat(24), "wrong-key"), null);
  assert.ok(firstFinal.payload.previewReview.previousPreviews.length >= 1);
  const reject = (card) => recordDecision(context, {
    action: "reject_creative", reviewId: card.reviewId, creativeId: card.creative.id,
  });
  await reject(first);
  const second = await nextReview(context);
  assert.equal(second.creative.design.composition, "detail-inset");
  assert.notEqual(second.creative.design.headline, first.creative.design.headline);
  assert.ok(second.creative.svg.includes(photo));
});

test("the worker replaces unshown legacy drafts, keeps the active card, and retries a similar draft", async () => {
  const { calls, context, entities, settle } = await fixture();
  const first = await nextReview(context);
  const record = entities.CreativeProduct.records().find(({ shopify_id }) => shopify_id === first.product.id);
  const state = JSON.parse(record.review);
  delete state.plan.designVersion;
  for (const candidate of state.plan.candidates) delete candidate.designVersion;
  record.review = JSON.stringify(state);
  context.oasis.replies = async (role, ids) => new Map(calls.filter(call => call.role === role && ids.has(call.id))
    .map(({ id, payload }) => {
      if (role === "matchmaker") return [id, { matches: ["gift", "detail", "use"].map(concept => ({
        templateId: payload.templates[0].id, reason: "Fits", concept, hook: `A ${concept} hook`, visualBrief: `A ${concept} scene`,
      })) }];
      const distinct = payload.diversityRetry || payload.conceptBrief.concept === "use";
      const font = distinct ? (payload.diversityRetry ? "mono" : "serif") : "display";
      const background = distinct ? (payload.diversityRetry ? "#4422aa" : "#117722") : "#9d2222";
      const headline = { gift: "The box has competition.", detail: "Look at the stitching.", use: "Room for the extras." };
      return [id, { ...canvas(headline[payload.conceptBrief.concept]), background, valueProp: "Original listing photo",
        artboard: [
          { kind: "photo", x: 130, y: distinct && !payload.diversityRetry ? 400 : 620, width: 800, height: 840,
            rotation: payload.diversityRetry ? 10 : -6 },
          { kind: "headline", x: 135, y: 150, width: 800, height: 250, color: "#ffffff", font, align: "left", size: 108 },
          { kind: "value", x: 120, y: 1510, width: 800, height: 90, color: "#ffffff", font, align: "left", size: 46 },
          { kind: "cta", x: 120, y: 1670, width: 700, height: 90, color: "#ffffff", font, align: "left", size: 43 },
        ],
      }];
    }));
  for (let i = 0; i < 3; i++) await settle();
  assert.equal((await nextReview(context)).creative.id, first.creative.id);
  const ready = JSON.parse(record.review).plan.candidates.filter(candidate => candidate.status === "ready" && candidate.id !== first.creative.id);
  assert.equal(ready.length, 3);
  assert.ok(ready.every(candidate => candidate.creative.design.artboard));
  assert.equal(new Set(ready.map(candidate => candidate.creative.design.background)).size, 3);
  assert.ok(calls.some(({ payload }) => payload.diversityRetry && payload.conceptBrief.concept === "detail"));
  const second = await recordDecision(context, {
    reviewId: first.reviewId, creativeId: first.creative.id, action: "reject_creative",
  });
  assert.equal(second.creative.design.headline, "The box has competition.");
  assert.equal(second.creative.imageUrl, photo);
});

test("the creator can request one generated scene and its signed preview keeps the separate original photo", async () => {
  const { entities, context, calls, settle } = await fixture();
  const row = entities.CreativeProduct.records().find(({ shopify_id }) => shopify_id === "older");
  row.review = "{}";
  const prompts = [];
  const cutouts = [];
  context.makeCreativePreview = (draft) => createPreviewUrl(draft, "a".repeat(24), "test-key");
  context.generateCreativeScene = async (prompt) => { prompts.push(prompt); return scenery; };
  context.makeProductCutout = async (url) => { cutouts.push(url); return "https://assets.example.com/cutout.png"; };
  context.oasis.replies = async (role, ids) => new Map(calls
    .filter(call => call.role === role && ids.has(call.id))
    .map(({ id, payload }) => {
      if (role === "matchmaker") return [id, { matches: [{
        templateId: payload.templates[0].id, reason: "Fits", concept: "gift", hook: "A gift with history", visualBrief: "Graphic backdrop",
      }] }];
      if (payload.previewReview) return [id, { previewDecision: "accept" }];
      return [id, { ...canvas("A gift with history"), valueProp: "Original finish", html: htmlLayout, productTreatment: "cutout",
        scenePrompt: "Red velvet curtain, wide folds and warm light, empty center" }];
    }));
  for (let i = 0; i < 3; i++) await settle();
  const first = await nextReview(context);
  assert.deepEqual(prompts, ["Red velvet curtain, wide folds and warm light, empty center"]);
  assert.equal(first.creative.imageUrl, photo);
  assert.equal(first.creative.sceneImageUrl, scenery);
  assert.deepEqual(cutouts, [photo]);
  assert.equal(first.creative.productCutoutUrl, "https://assets.example.com/cutout.png");
  assert.match(first.creative.html, /class="product-photo"[^>]+https:\/\/assets\.example\.com\/cutout\.png/);
  assert.equal(first.creative.previewStatus, "accepted");
  const signed = calls.find(call => call.payload.previewReview)?.payload.previewReview.url;
  assert.equal(await readPreview(signed, "a".repeat(24), "test-key"), first.creative.html);
});

test("oldest product first, original photo, reload, rejection, rematch and opt-out", async () => {
  const { context, entities, calls, settle } = await fixture();
  const first = await nextReview(context);
  assert.equal(first.product.id, "older");
  assert.equal(first.product.unitCost.amount, "300.00");
  assert.ok(calls.filter(({ payload }) => payload.product).every(({ payload }) => !("unitCost" in payload.product)));
  assert.equal(first.creative.imageUrl, photo);
  assert.match(first.creative.svg, /viewBox="0 0 1080 1920"/);
  assert.match(first.creative.svg, /&amp; original/);
  assert.equal((await nextReview(context)).reviewId, first.reviewId);

  const reject = (card) => recordDecision(context, {
    action: "reject_creative", reviewId: card.reviewId, creativeId: card.creative.id,
  });
  const second = await reject(first);
  await settle();
  assert.equal(second.reviewId, first.reviewId);
  assert.equal(second.creative.templateId, first.creative.templateId);
  assert.equal(second.creative.design.layout, first.creative.design.layout);
  assert.notEqual(second.creative.design.headline, first.creative.design.headline);
  const third = await reject(second);
  await settle();
  assert.equal(third.product.id, first.product.id);
  assert.notEqual(third.creative.templateId, first.creative.templateId);
  assert.equal(calls.filter(({ role }) => role === "researcher").length, 1);
  assert.ok(calls.some(({ role, payload }) => role === "matchmaker" && payload.feedback.length >= 2));
  const skipped = await recordDecision(context, {
    action: "hide_product", reviewId: third.reviewId, creativeId: third.creative.id,
  });
  assert.equal(skipped.product.id, "newer");
  const hidden = productRow(entities.CreativeProduct.records()[0]).state;
  assert.equal(hidden.hidden, true);
  assert.equal(hidden.shown, 1);
});

test("rejecting the last ready ad for a product advances to the next ready product", async () => {
  const { context, entities, settle } = await fixture();
  const first = await nextReview(context);
  const row = productRow(entities.CreativeProduct.records()[0]);
  row.state.plan.candidates = row.state.plan.candidates.filter(({ id }) => id === first.creative.id);
  await entities.CreativeProduct.updateMany({ id: row.id, revision: row.revision }, {
    $set: { review: JSON.stringify(row.state) }, $inc: { revision: 1 },
  });

  const next = await recordDecision(context, {
    action: "reject_creative", reviewId: first.reviewId, creativeId: first.creative.id,
  });
  assert.equal(next.status, "ready");
  assert.equal(next.product.id, "newer");
  await settle();
  assert.equal((await nextReview(context)).reviewId, next.reviewId);
});

test("fast swipes return not_ready, exhaustion cools down, and rejections preserve an approval", async () => {
  const { context, entities, settle } = await fixture();
  const first = await nextReview(context);
  const { product: nextProduct } = await recordDecision(context, {
    action: "approve", reviewId: first.reviewId, creativeId: first.creative.id,
  });
  assert.equal(nextProduct.id, "newer");

  const active = productRow(entities.CreativeProduct.records()[0]);
  assert.equal(presentCreative(active.state.approved).svg, first.creative.svg);
  const plan = {
    ...active.state.plan, closed: false, reviewId: null, currentId: null, rematchUsed: true,
    candidates: active.state.plan.candidates.filter(({ templateId }) => templateId === "detail"),
    matches: [{ templateId: "detail", reason: "Better visual angle" }],
  };
  await entities.CreativeProduct.updateMany({ id: active.id, revision: active.revision }, {
    $set: { review: JSON.stringify({ ...active.state, plan }) }, $inc: { revision: 1 },
  });
  // Complete the newer product's open review before returning to the older replacement.
  const newer = await nextReview(context);
  await recordDecision(context, { action: "hide_product", reviewId: newer.reviewId, creativeId: newer.creative.id });
  const replacement = await nextReview(context);
  const decline = (card) => recordDecision(context, {
    action: "reject_creative", reviewId: card.reviewId, creativeId: card.creative.id,
  });
  assert.equal((await decline(replacement)).status, "not_ready");
  assert.equal((await nextReview(context)).status, "not_ready");
  await settle();
  await advanceProduct(context, active.id);
  const last = await nextReview(context);
  assert.equal(last.status, "ready");
  await decline(last);
  const finished = productRow(entities.CreativeProduct.records()[0]).state;
  assert.equal(finished.approved.id, first.creative.id);
  assert.equal(finished.plan.closed, true);
  assert.ok(finished.cooldownUntil > Date.now() + 71 * 3_600_000);
  assert.equal((await nextReview(context)).status, "empty");
});

test("sold-out product cannot be approved", async () => {
  const { context, catalog } = await fixture();
  const first = await nextReview(context);
  catalog[0].stock = 0;
  await assert.rejects(recordDecision(context, {
    action: "approve", reviewId: first.reviewId, creativeId: first.creative.id,
  }), /no longer in stock/);
});

test("rejection triage can retire a template without blocking the next card", async () => {
  const { context, entities, calls, settle } = await fixture();
  const originalReplies = context.oasis.replies;
  context.oasis.triageConfigured = true;
  context.oasis.replies = async (role, ids) => role === "triage"
    ? new Map(calls.filter((entry) => entry.role === role && ids.has(entry.id)).map(({ id }) => [
      id, { issue: "template", direction: "Show the shoulder strap in full." },
    ]))
    : originalReplies(role, ids);
  const first = await nextReview(context);
  const callCount = calls.length;
  const second = await recordDecision(context, {
    action: "reject_creative", reviewId: first.reviewId, creativeId: first.creative.id,
  });
  assert.equal(second.status, "ready");
  assert.equal(calls.length, callCount);
  await settle();
  const { state } = productRow(entities.CreativeProduct.records()[0]);
  assert.deepEqual(state.plan.retiredTemplates, [first.creative.templateId]);
  assert.equal((await nextReview(context)).creative.id, second.creative.id);
  const triage = calls.find(({ role }) => role === "triage");
  assert.equal(triage.payload.recentVotes[0].action, "reject_creative");
  assert.equal(calls.filter(({ role }) => role === "researcher").length, 1);
});

test("the recommender serves a ready creative even when an older product is still generating", async () => {
  const { context, entities, calls } = await fixture();
  const record = entities.CreativeProduct.records().find(({ shopify_id }) => shopify_id === "older");
  const { state } = productRow(record);
  state.plan.candidates = state.plan.candidates.map((candidate) => ({ ...candidate, status: "generating" }));
  await entities.CreativeProduct.updateMany({ id: record.id, revision: record.revision }, {
    $set: { review: JSON.stringify(state) }, $inc: { revision: 1 },
  });

  const callCount = calls.length;
  const card = await nextReview(context);
  assert.equal(card.status, "ready");
  assert.equal(card.product.id, "newer");
  assert.equal(calls.length, callCount);
});

test("the background worker replenishes an unapproved product after its cooldown", async () => {
  const { context, entities, calls, settle } = await fixture();
  const record = entities.CreativeProduct.records().find(({ shopify_id }) => shopify_id === "older");
  const { state } = productRow(record);
  const originalIds = new Set(state.plan.candidates.map(({ id }) => id));
  state.plan.closed = true;
  state.cooldownUntil = Date.now() + 60_000;
  await entities.CreativeProduct.updateMany({ id: record.id, revision: record.revision }, {
    $set: { review: JSON.stringify(state) }, $inc: { revision: 1 },
  });
  const callCount = calls.length;
  await settle();
  assert.equal(calls.length, callCount);

  const cooling = entities.CreativeProduct.get(record.id);
  state.cooldownUntil = Date.now() - 1;
  await entities.CreativeProduct.updateMany({ id: record.id, revision: cooling.revision }, {
    $set: { review: JSON.stringify(state) }, $inc: { revision: 1 },
  });
  await settle();
  const newReady = productRow(entities.CreativeProduct.get(record.id)).state.plan.candidates;
  assert.equal(newReady.length, 3);
  assert.ok(newReady.every(({ id, status }) => !originalIds.has(id) && status === "ready"));
});

test("research is stored in the trend library before matching", async () => {
  const { entities, calls } = await fixture();
  const trends = entities.CreativeTrend.records();
  assert.deepEqual(trends.map(({ trend_key }) => trend_key), ["editorial", "detail"]);
  assert.deepEqual(JSON.parse(trends[0].template).ads, template("editorial").ads);
  const match = calls.find(({ role }) => role === "matchmaker");
  assert.deepEqual(match.payload.templates.map(({ id }) => id), trends.map(({ trend_key }) => trend_key));
  assert.equal(match.payload.templates[0].ads, undefined);
  assert.equal(calls.find(({ role }) => role === "creator").payload.matchReason, "Fits");
  const source = calls.find(({ role }) => role === "creator").payload.template;
  assert.equal(source.referenceAd.caption, template("editorial").ads[0].caption);
  assert.equal(source.referenceAd.visualUrl, template("editorial").ads[0].visualUrl);
  assert.equal(source.captionPattern, "Take [item] to the match.");
  assert.equal(source.hook.opening, "Shop the archive.");
});

test("new patterns require an ad with a listing, an image, a caption and a popularity signal", () => {
  const reference = template("editorial");
  const [ad] = reference.ads;
  const incomplete = [
    { ...ad, caption: "" },
    { ...ad, sourceUrl: "https://www.facebook.com/ads/library/" },
    { ...ad, visualUrl: "https://www.facebook.com/ads/library/?id=123" },
    { ...ad, metric: "active" },
  ];
  assert.equal(readTemplates({ templates: [{ ...reference, ads: incomplete }] }, { requireAds: true }), null);
  assert.equal(readTemplates({ templates: [{ ...reference, ads: [{ ...ad, popularity: undefined }] }] }, { requireRanked: true }), null);
  assert.equal(readTemplates({ templates: [{ ...reference, ads: [{ ...ad, popularity: { ...ad.popularity, rank: 3 } }] }] }, { requireRanked: true }), null);
  assert.equal(readTemplates({ templates: [{ ...reference, hook: { ...reference.hook, opening: "Invented hook" } }] },
    { requireRanked: true, requireHook: true }), null);
});

test("Oasis results are read from the thread of the original request", async (t) => {
  const value = { requestId: "research-1", templates: [template("editorial")] };
  const result = { sender_type: "agent", sender_id: "scout", content: JSON.stringify(value) };
  const fetch = t.mock.method(globalThis, "fetch", (input) => {
    const url = new URL(input);
    if (url.pathname.endsWith("/threads/first")) {
      return Response.json({ replies: { messages: [{ ...result, sender_id: "another-agent" }, result] } });
    }
    return Response.json({ messages: [
      { id: "first", sender_type: "human", idempotency_key: value.requestId, reply_count: 2 },
      { id: "unrelated", sender_type: "human", idempotency_key: "different-request", reply_count: 1 },
    ] });
  });
  const config = { OASIS_API_KEY: "test", OASIS_RESEARCHER_ID: "scout", OASIS_RESEARCHER_ROOM_ID: "research-room" };
  const replies = await oasisClient((key) => config[key]).replies("researcher", new Set([value.requestId]));
  assert.deepEqual(replies.get(value.requestId), value);
  assert.equal(fetch.mock.callCount(), 2);
});

test("continuous mode asks Oasis to browse again when the hourly search is due", async () => {
  const { context, entities, calls } = await fixture();
  await drainJobs(context, { continuous: true });
  assert.equal(calls.filter(({ role }) => role === "researcher").length, 1);
  const readWeek = () => entities.CreativeWeek.records()[0];
  const previous = readWeek();
  const research = JSON.parse(previous.research);
  await entities.CreativeWeek.updateMany({ id: previous.id, revision: previous.revision }, {
    $set: { research: JSON.stringify({ ...research, nextProbeAt: 0 }) },
    $inc: { revision: 1 },
  });

  await drainJobs(context, { continuous: true });
  await drainJobs(context, { continuous: true });
  const searches = calls.filter(({ role }) => role === "researcher");
  assert.equal(searches.length, 2);
  assert.match(searches[1].payload.sources.tiktok, /creativecenter/);
  assert.deepEqual(searches[1].payload.inventory, { inStockCount: 2, exampleTitles: ["older", "newer"] });
  assert.equal(searches[1].payload.brand.theme, "Test theme");
  assert.deepEqual(searches[1].payload.trendingTopics,
    [{ topic: "Sports & fashion", startedAt: "2026-12-11T20:00:00.000Z", searchVolume: 2000 }]);
  assert.equal(Object.hasOwn(searches[1].payload, "observations"), false);
  assert.equal(entities.CreativeTrend.records().length, 2);
});

test("worker claims each event once and hands off to a new pulse", async () => {
  const { runPulse, wakeWorker } = await import("../base44/shared/creative/worker.js");
  const CreativeWorker = entity();
  const context = { entities: { CreativeWorker } };
  const now = () => 1_000_000;
  assert.equal((await wakeWorker(context, now())).status, "started");
  const worker = structuredClone(CreativeWorker.records()[0]);
  let drains = 0;
  const options = { now, drain: async (_, { continuous }) => { assert.equal(continuous, true); drains++; } };
  const results = await Promise.all([
    runPulse(context, worker.id, worker.pulse, options),
    runPulse(context, worker.id, worker.pulse, options),
  ]);
  assert.deepEqual(results.map(({ status }) => status).sort(), ["handed_off", "stale"]);
  assert.equal(drains, 1);
  assert.notEqual(CreativeWorker.records()[0].pulse, worker.pulse);
  assert.equal((await wakeWorker(context, now())).status, "active");
  assert.equal((await wakeWorker(context, now() + 120_000)).status, "resumed");
});

test("a matchmaker gap queues targeted research and gets handed back to the matchmaker", async () => {
  const { context, entities, calls, catalog } = await fixture();
  const originalReplies = context.oasis.replies;
  context.oasis.replies = async (role, ids) => {
    const results = await originalReplies(role, ids);
    for (const call of calls.filter((item) => ids.has(item.id))) {
      if (role === "matchmaker" && call.role === role &&
          call.payload.product.id === "handoff" && !call.payload.researcherHandoff) {
        results.set(call.id, { matches: [], gap: "Find evidence for a strap-led composition." });
      }
    }
    return results;
  };
  catalog.push(product("handoff", 10));
  await syncCatalog(context);
  const record = entities.CreativeProduct.records().find(({ shopify_id }) => shopify_id === "handoff");
  await advanceProduct(context, record.id);
  await advanceProduct(context, record.id);
  assert.match(productRow(entities.CreativeProduct.get(record.id)).state.plan.researchGap.reason, /strap-led/);
  assert.equal(calls.filter(({ role }) => role === "researcher").length, 1);
  for (let i = 0; i < 4; i++) await drainJobs(context, { continuous: true });
  const researched = calls.find(({ role, payload }) => role === "researcher" && payload.matchmakerRequests?.length);
  assert.match(researched.payload.matchmakerRequests[0].reason, /strap-led/);
  assert.ok(calls.some(({ role, payload }) => role === "matchmaker" &&
    payload.product.id === "handoff" && payload.researcherHandoff?.requestId));
});

test("a creator no-fit hands its reason to the matchmaker and excludes the failed template", async () => {
  const { context, entities, calls, catalog } = await fixture();
  const originalReplies = context.oasis.replies;
  context.oasis.replies = async (role, ids) => {
    const results = await originalReplies(role, ids);
    for (const call of calls.filter((item) => ids.has(item.id))) {
      if (role === "creator" && call.role === role && call.payload.product.id === "no-fit" &&
          call.payload.template.id === "editorial") {
        results.set(call.id, { status: "no_fit", reason: "Listing image cannot support a full-width crop." });
      }
    }
    return results;
  };
  catalog.push(product("no-fit", 10));
  await syncCatalog(context);
  const record = entities.CreativeProduct.records().find(({ shopify_id }) => shopify_id === "no-fit");
  for (let i = 0; i < 6; i++) await advanceProduct(context, record.id);
  const rematch = calls.find(({ role, payload }) => role === "matchmaker" &&
    payload.product.id === "no-fit" && payload.creatorFeedback?.length);
  assert.match(rematch.payload.creatorFeedback[0].reason, /full-width crop/);
  assert.ok(!rematch.payload.templates.some(({ id }) => id === "editorial"));
  assert.equal(calls.filter(({ role }) => role === "researcher").length, 1);
});
