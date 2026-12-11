import { presentCreative } from '../base44/shared/creative/visual';
import { oasisPitchAd } from './sampleArtwork';

const shopifyPhotos = 'https://cdn.shopify.com/s/files/1/0763/3672/6195/files/';
const storefront = 'https://square-market-7uhwss2h.myshopify.com/products/';

const listings = [
  {
    title: 'Louis Vuitton Neverfull MM',
    age: 124,
    amount: '3300.00',
    cost: '2860.00',
    photo: '1mIQ4L1AKmuwGqnWQuYfvqHAB_I86cE00.jpg?v=1792326012',
    handle: 'lv-neverfull-medium-reversible-white-and-khaki-ly795',
    headlines: ['One in stock. One to unwrap.', 'Pack light? I tried.'],
  },
  {
    title: 'Gucci ostrich leather crossbody',
    age: 160,
    amount: '449.00',
    cost: '349.00',
    photo: '1vsx6kYcpYs2M20X6iDe2TAxeUwZbf7GS.jpg?v=1792326011',
    handle: 'gucci-ostrich-leather-logo-crossbody-bag-in-yellow-js10630',
    headlines: ['A little gold goes a long way.', 'The crossbody with character.'],
  },
  {
    title: 'Louis Vuitton Clooney crossbody',
    age: 91,
    amount: '642.47',
    photo: '1D2l61gA76Etfo-d34n2xMi2-f7n1w-yj.jpg?v=1792326014',
    handle: 'large-lv-monogram-clooney-crossbody-bag-js10729',
    headlines: ['A little less baggage.', 'Hands free looks good.'],
  },
];

const pitchStyles = [
  { ground: "#a72d2b", ink: "#fff5dc", panel: "#631e24", title: "#fff5dc",
    font: "Impact, sans-serif", photo: "left:8%;top:38%;width:82%;height:47%;transform:rotate(-9deg)",
    heading: "left:10%;top:14%;width:79%;font-size:15cqw;line-height:.9;text-transform:uppercase", cta: "Shop the tote" },
  { ground: "#f6d94c", ink: "#1c210e", panel: "#faf1bb", title: "#17250c",
    font: "Georgia, serif", photo: "left:20%;top:9%;width:72%;height:48%;transform:rotate(8deg)",
    heading: "left:8%;top:59%;width:84%;font-size:13cqw;line-height:.95", cta: "See the bag" },
  { ground: "#3a285e", ink: "#fff4dd", panel: "#241742", title: "#fff4dd",
    font: "Courier New, monospace", photo: "left:9%;top:30%;width:82%;height:45%",
    heading: "left:9%;top:13%;width:82%;font-size:11cqw;line-height:.98", cta: "Take a look" },
  { ground: "#174134", ink: "#f4f2d2", panel: "#0d2921", title: "#f4f2d2",
    font: "Impact, sans-serif", photo: "left:4%;top:22%;width:91%;height:46%;transform:rotate(-6deg)",
    heading: "left:9%;top:68%;width:84%;font-size:13cqw;line-height:.94", cta: "View listing" },
  { ground: "#f4e0cf", ink: "#4c172c", panel: "#482036", title: "#fff4dd",
    font: "Georgia, serif", photo: "left:18%;top:31%;width:76%;height:46%;transform:rotate(8deg)",
    heading: "left:8%;top:11%;width:75%;font-size:13cqw;line-height:.95", cta: "See the details" },
];

function sampleDesign(index, attempt, listing) {
  if (index === 0 && attempt === 0) return oasisPitchAd;
  const pick = pitchStyles[index * 2 + attempt - 1];
  const { ground, ink, panel, font, photo, heading, cta } = pick;
  const details = ["Original listing photo", "Ostrich leather crossbody", "Room to go hands-free"][index];
  const photoCss = `position:absolute;${photo};box-shadow:0 2cqw 4cqw #00000033`;
  const html = [
    `<div style="position:absolute;left:0;top:0;width:100%;height:100%;background:linear-gradient(155deg,${ground},${panel})"></div>`,
    `<product-photo style="${photoCss}"></product-photo>`,
    `<h1 style="position:absolute;${heading};font-family:${font};font-weight:900;color:${ink}">{{headline}}</h1>`,
    `<p style="position:absolute;left:9%;bottom:9%;font-family:Arial;font-size:4.1cqw;color:${ink}">{{valueProp}}</p>`,
    `<strong style="position:absolute;right:8%;bottom:4%;padding:1cqw 3cqw;border-radius:8cqw;background:${panel};color:${pick.title};font-size:4.2cqw">{{cta}}</strong>`,
  ].join("");
  return {
    imageUrl: shopifyPhotos + listing.photo,
    design: { layout: "hero", background: ground, foreground: ink, accent: panel, html,
      headline: listing.headlines[attempt], valueProp: details, cta },
  };
}

let productIndex = 0;
let alternate = 0;

export function sampleReview(name, input) {
  if (name === 'review-decision') {
    if (input.reviewId !== `sample-${productIndex}` || input.creativeId !== `sample-${productIndex}-${alternate}`) {
      throw new Error('The sample card has changed.');
    }
    if (input.action === 'reject_creative' && alternate === 0) alternate = 1;
    else {
      productIndex += 1;
      alternate = 0;
    }
  }

  const listing = listings[productIndex];
  if (!listing) return { status: 'empty' };
  const price = { amount: listing.amount, currencyCode: 'USD' };
  return {
    status: 'ready',
    reviewId: `sample-${productIndex}`,
    adPlan: { placements: ['Instagram', 'Facebook'], budget: { amount: '40', currencyCode: 'USD' } },
    product: {
      title: listing.title,
      createdAt: new Date(Date.now() - listing.age * 86_400_000).toISOString(),
      stock: 1,
      price,
      ...(listing.cost ? { unitCost: { amount: listing.cost, currencyCode: 'USD' } } : {}),
      url: storefront + listing.handle,
    },
    creative: presentCreative({
      id: `sample-${productIndex}-${alternate}`,
      ...sampleDesign(productIndex, alternate, listing),
      productTitle: listing.title,
      sourceUrls: [],
      offer: price,
    }),
  };
}
