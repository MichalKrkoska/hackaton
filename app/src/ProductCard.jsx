import { useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Check, Facebook, Globe, ImageOff, Instagram, Shield, X } from 'lucide-react';
import { motion, useIsPresent, useMotionValue, useReducedMotion, useTransform } from 'motion/react';
import { money, renderCreative, safeHttps } from './creative';

const exitCard = (direction) => ({ x: direction * 210, opacity: 0 });
const placementIcons = new Map([['instagram', Instagram], ['facebook', Facebook]]);
const placementLogos = new Map(['meta', 'pinterest', 'tiktok'].map(name => [name, `/platforms/${name}.svg`]));
const defaultPlacements = ['Instagram', 'Facebook'];
const defaultBudget = { amount: '40', currencyCode: 'USD' };
const actions = {
  reject_creative: { label: 'Reject ad', icon: X, button: 'button' },
  hide_product: { label: 'Keep product', icon: Shield, button: 'button button--quiet' },
  approve: { label: 'Approve ad', icon: Check, button: 'button button--approve' },
};

function swipeProgress({ x, y }, threshold) {
  return Math.abs(x) >= Math.abs(y) * 1.2 ? x / threshold : 0;
}

export default function ProductCard({ card, saving, onDecision }) {
  const { product, creative, adPlan } = card;
  const reducedMotion = useReducedMotion();
  const isPresent = useIsPresent();
  const disabled = saving || !isPresent;
  const [armed, setArmed] = useState(null);
  const threshold = useRef(85);
  const x = useMotionValue(0);
  const progress = useMotionValue(0);
  const rotate = useTransform(x, [-250, 0, 250], [-7, 0, 7]);
  const left = useTransform(progress, [-1, -.18], [1, 0]);
  const right = useTransform(progress, [.18, 1], [0, 1]);
  const days = Math.floor((Date.now() - Date.parse(product.createdAt)) / 86_400_000);
  const age = Number.isFinite(days) ? Math.max(0, days) : null;
  const price = product.price;
  const wholeMoney = {
    maximumFractionDigits: 0,
    currencyDisplay: price.currencyCode === 'USD' ? 'narrowSymbol' : 'symbol',
    signDisplay: 'negative',
  };
  const cash = money(price.amount, price.currencyCode, wholeMoney);
  const cost = product.unitCost;
  const grossAmount = !product.hasPriceRange && cost?.currencyCode === price.currencyCode && cost.amount != null
    ? Number(price.amount) - Number(cost.amount)
    : null;
  const gross = money(grossAmount, price.currencyCode, wholeMoney);
  const profitTone = grossAmount > -.5 && grossAmount < .5 ? undefined : grossAmount > 0 ? 'gain' : 'loss';
  const plannedBudget = adPlan?.budget ?? defaultBudget;
  const budget = money(plannedBudget.amount, plannedBudget.currencyCode, { minimumFractionDigits: 0 });
  const placements = adPlan?.placements?.length ? adPlan.placements : defaultPlacements;
  const asset = useMemo(() => renderCreative(creative.svg, creative.imageUrl), [creative.svg, creative.imageUrl]);
  const listing = safeHttps(product.url);
  const storyBackdrop = /^#[0-9a-f]{6}$/i.test(creative.design?.background) ? creative.design.background : undefined;

  function trackDrag(_event, info) {
    const completion = swipeProgress(info.offset, threshold.current);
    progress.set(completion);
    setArmed(completion <= -1 ? 'reject_creative' : completion >= 1 ? 'approve' : null);
  }

  function finishDrag(event, info) {
    const completion = swipeProgress(info.offset, threshold.current);
    progress.set(0);
    setArmed(null);
    if (event.type === 'pointercancel' || disabled || Math.abs(completion) < 1) return;
    onDecision(completion < 0 ? 'reject_creative' : 'approve');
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
      <div className="review-layout">
        <div className="review-details">
          <div className="product-label">
            <h2 id="product-title">{product.title}</h2>
            <p>{age !== null && <><span className="listing-age">{age} {age === 1 ? 'day' : 'days'} listed</span> · </>}{product.stock} in stock</p>
          </div>
          <dl className="review-finances">
            {cash && <div className="cash">
              <dt>Cash freed up</dt>
              <dd>{product.hasPriceRange ? <small>From </small> : null}{cash}</dd>
            </div>}
            {gross && <div className="profit" data-tone={profitTone}>
              <dt>Gross profit</dt>
              <dd>≈ {gross}</dd>
            </div>}
          </dl>
          {listing && <a className="listing" href={listing} target="_blank" rel="noreferrer">View listing <ArrowUpRight size={14} aria-hidden="true" /></a>}
        </div>
        <div className="review-stage">
          <motion.div
            className="creative"
            aria-label="Ad creative"
            style={{ x, rotate: reducedMotion ? 0 : rotate }}
            drag={disabled ? false : 'x'}
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.86}
            dragMomentum={false}
            dragSnapToOrigin
            onDragStart={(event) => {
              event.preventDefault();
              if (event.target instanceof Element) {
                const width = event.target.closest('.creative')?.clientWidth;
                if (width) threshold.current = width / 4;
              }
            }}
            onDrag={trackDrag}
            onDragEnd={finishDrag}
          >
            <div className="story-screen" style={{ '--story-backdrop': storyBackdrop }}>
              <div className="story-top">
                <span className="story-progress" aria-hidden="true" />
                <span className="story-sponsor"><Instagram size={15} aria-hidden="true" /> Sponsored</span>
              </div>
              <div className="story-art" data-portrait={creative.height > creative.width || undefined}>
                {asset || <span className="no-image"><ImageOff aria-hidden="true" /> Creative unavailable</span>}
              </div>
              <span className="phone-home" aria-hidden="true" />
            </div>
            <motion.span className="swipe-label swipe-label--left" style={{ opacity: left }} aria-hidden="true">
              <X size={20} />{actions.reject_creative.label}
            </motion.span>
            <motion.span className="swipe-label swipe-label--right" style={{ opacity: right }} aria-hidden="true">
              <Check size={20} />{actions.approve.label}
            </motion.span>
          </motion.div>
          <p className="ad-plan">
            <span className="ad-placements" role="group" aria-label="Planned platforms">
              {placements.map((name, index) => {
                const platform = name.trim().toLowerCase();
                const logo = placementLogos.get(platform);
                const Icon = placementIcons.get(platform) ?? Globe;
                return <span className="ad-placement" key={name}>
                  {index > 0 && <span className="placement-separator" aria-hidden="true">+</span>}
                  {logo ? <img src={logo} alt="" width="15" height="15" /> : <Icon size={15} aria-hidden="true" />}
                  {name}
                </span>;
              })}
            </span>
            {budget && <>
              <span aria-hidden="true">·</span>
              <strong>{budget} proposed budget</strong>
            </>}
          </p>
          <div className="decisions" aria-label="Ad decisions">
            {Object.entries(actions).map(([action, { label, icon: Icon, button }]) => (
              <button key={action} className={button} data-armed={armed === action || undefined} disabled={disabled} onClick={() => onDecision(action)}>
                <Icon size={16} aria-hidden="true" />{label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </motion.article>
  );
}
