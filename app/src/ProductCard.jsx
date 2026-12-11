import { useMemo } from 'react';
import { ArrowUpRight, ImageOff } from 'lucide-react';
import { motion, useMotionValue, useReducedMotion, useTransform } from 'motion/react';
import { money, renderCreative, safeHttps } from './creative';

const exitCard = (direction) => ({ x: direction * 210, opacity: 0 });

export default function ProductCard({ card, saving, onDecision }) {
  const { product, creative } = card;
  const reducedMotion = useReducedMotion();
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-250, 0, 250], [-8, 0, 8]);
  const left = useTransform(x, [-115, -24], [1, 0]);
  const right = useTransform(x, [24, 115], [0, 1]);
  const age = Math.max(0, Math.floor((Date.now() - Date.parse(product.createdAt)) / 86400000));
  const currentPrice = money(product.price.amount, product.price.currencyCode);
  const asset = useMemo(() => renderCreative(creative.svg, creative.imageUrl), [creative.svg, creative.imageUrl]);
  const listing = safeHttps(product.url);

  function finishDrag(event, info) {
    if (event.type === 'pointercancel' || saving) return;
    const { x: horizontal, y: vertical } = info.offset;
    if (Math.abs(horizontal) < 85 || Math.abs(horizontal) < Math.abs(vertical) * 1.2) return;
    onDecision(horizontal < 0 ? 'reject_creative' : 'approve');
  }

  return (
    <motion.article
      className="review-card"
      aria-labelledby="product-title"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      variants={{ dismiss: exitCard }}
      exit={reducedMotion ? { opacity: 0 } : 'dismiss'}
      transition={{ duration: reducedMotion ? 0 : 0.16 }}
    >
      <motion.div
        className="creative"
        aria-label="Ad creative"
        style={{ x, rotate: reducedMotion ? 0 : rotate }}
        drag={saving ? false : 'x'}
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={0.86}
        dragMomentum={false}
        dragSnapToOrigin
        onDragEnd={finishDrag}
        onDragStart={event => event.preventDefault()}
      >
        {asset || <span className="no-image"><ImageOff aria-hidden="true" /> Creative unavailable</span>}
        <motion.span className="swipe-label swipe-label--left" style={{ opacity: left }} aria-hidden="true">Try another ad</motion.span>
        <motion.span className="swipe-label swipe-label--right" style={{ opacity: right }} aria-hidden="true">Approve creative</motion.span>
      </motion.div>
      <div className="review-details">
        <div className="product-label">
          <h2 id="product-title">{product.title}</h2>
          <span>{age} {age === 1 ? 'day' : 'days'} in catalog · {product.stock} in stock</span>
          {listing && <a className="listing" href={listing} target="_blank" rel="noreferrer">View listing <ArrowUpRight size={14} aria-hidden="true" /></a>}
        </div>
        <div className="current-price"><span>Current price</span><strong>{product.hasPriceRange ? 'From ' : ''}{currentPrice}</strong></div>
      </div>
    </motion.article>
  );
}
