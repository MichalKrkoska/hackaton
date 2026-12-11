import { presentCreative } from '../base44/shared/creative/visual';

const shopifyPhotos = 'https://cdn.shopify.com/s/files/1/0763/3672/6195/files/';
const storefront = 'https://square-market-7uhwss2h.myshopify.com/products/';

const listings = [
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
    title: 'Louis Vuitton Neverfull MM',
    age: 124,
    amount: '3300.00',
    cost: '2860.00',
    photo: '1mIQ4L1AKmuwGqnWQuYfvqHAB_I86cE00.jpg?v=1792326012',
    handle: 'lv-neverfull-medium-reversible-white-and-khaki-ly795',
    headlines: ['Room for whatever comes next.', 'Your everyday carryall.'],
  },
  {
    title: 'Louis Vuitton Clooney crossbody',
    age: 91,
    amount: '642.47',
    photo: '1D2l61gA76Etfo-d34n2xMi2-f7n1w-yj.jpg?v=1792326014',
    handle: 'large-lv-monogram-clooney-crossbody-bag-js10729',
    headlines: ['An everyday classic.', 'Hands free. Day to night.'],
  },
];

const designs = [
  { layout: 'editorial', background: '#141414', foreground: '#ffffff', accent: '#383838' },
  { layout: 'split', background: '#f3f3f3', foreground: '#141414', accent: '#dddddd' },
  { layout: 'hero', background: '#242424', foreground: '#ffffff', accent: '#464646' },
];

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
      imageUrl: shopifyPhotos + listing.photo,
      sourceUrls: [],
      offer: price,
      design: {
        ...designs[(productIndex + alternate) % designs.length],
        headline: listing.headlines[alternate],
        cta: 'Shop now',
      },
    }),
  };
}
