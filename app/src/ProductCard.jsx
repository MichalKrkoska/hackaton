import { useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Check, Facebook, Globe, ImageOff, Instagram, Shield, X } from 'lucide-react';
import { animate, motion, useIsPresent, useMotionValue, useReducedMotion, useTransform } from 'motion/react';
import { money, renderCreative, safeHttps } from './creative';

const placementIcons = new Map([['instagram', Instagram], ['facebook', Facebook]]);
const placementLogos = new Map(['meta', 'pinterest', 'tiktok'].map(name => [name, `/platforms/${name}.svg`]));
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
  const phone = useRef(null);
  const dragStart = useRef(0);
  const committing = useRef(false);
  const x = useMotionValue(0);
  const phoneOpacity = useMotionValue(1);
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
  const budget = money(adPlan?.budget?.amount, adPlan?.budget?.currencyCode, { minimumFractionDigits: 0 });
  const placements = adPlan?.placements ?? [];
  const asset = useMemo(() => renderCreative(creative.svg, creative.imageUrl), [creative.svg, creative.imageUrl]);
  const listing = safeHttps(product.url);
  const storyBackdrop = /^#[0-9a-f]{6}$/i.test(creative.design?.background) ? creative.design.background : undefined;

  function resetPhone() {
    progress.set(0);
    setArmed(null);
    if (reducedMotion) {
      x.set(0);
      phoneOpacity.set(1);
    } else {
      animate(x, 0, { type: 'spring', stiffness: 480, damping: 37 });
      animate(phoneOpacity, 1, { duration: .12 });
    }
  }

  async function commit(action) {
    if (disabled || committing.current) return;
    committing.current = true;
    setArmed(null);

    let departure;
    if (action !== 'hide_product') {
      const direction = action === 'reject_creative' ? -1 : 1;
      const bounds = phone.current.getBoundingClientRect();
      progress.set(direction);
      if (reducedMotion) phoneOpacity.set(0);
      else {
        const distance = direction < 0 ? bounds.right : window.innerWidth - bounds.left;
        departure = animate(x, x.get() + direction * (distance + 24), { duration: .23, ease: [.37, 0, .34, 1] });
        animate(phoneOpacity, 0, { duration: .23, ease: 'easeIn' });
      }
    }

    const saved = await onDecision(action, departure);
    if (!saved) {
      committing.current = false;
      resetPhone();
    }
  }

  function trackDrag(_event, info) {
    if (disabled || committing.current) return;
    x.set(dragStart.current + info.offset.x);
    const completion = swipeProgress(info.offset, phone.current.clientWidth / 4);
    progress.set(completion);
    setArmed(completion <= -1 ? 'reject_creative' : completion >= 1 ? 'approve' : null);
  }

  function finishDrag(event, info) {
    if (committing.current) return;
    const completion = swipeProgress(info.offset, phone.current.clientWidth / 4);
    if (event.type === 'pointercancel' || disabled || Math.abs(completion) < 1) resetPhone();
    else commit(completion < 0 ? 'reject_creative' : 'approve');
  }

  return (
    <motion.article
      className="review-card"
      aria-labelledby="product-title"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reducedMotion ? 0 : .12 }}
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
            <div className="profit" data-tone={gross ? profitTone : undefined}>
              <dt>Gross profit</dt>
              {gross ? <dd>≈ {gross}</dd> : <dd className="profit-unavailable">Cost unavailable</dd>}
            </div>
          </dl>
          {listing && <a className="listing" href={listing} target="_blank" rel="noreferrer">View listing <ArrowUpRight size={14} aria-hidden="true" /></a>}
        </div>
        <div className="review-stage">
          <motion.div
            ref={phone}
            className="creative"
            aria-label="Ad creative"
            style={{ x, opacity: phoneOpacity, rotate: reducedMotion ? 0 : rotate }}
            onPanStart={() => {
              if (disabled || committing.current) return;
              x.stop();
              dragStart.current = x.get();
            }}
            onPan={trackDrag}
            onPanEnd={finishDrag}
          >
            <div className="story-screen" style={{ '--story-backdrop': storyBackdrop }}>
              <div className="story-top">
                <span className="story-progress" aria-hidden="true" />
                <span className="story-sponsor"><Instagram size={15} aria-hidden="true" /> Sponsored</span>
              </div>
              <div className="story-art" data-portrait={creative.height > creative.width || undefined}>
                {creative.html ? <iframe title="Ad artwork" sandbox="" tabIndex={-1} srcDoc={creative.html} />
                  : asset || <span className="no-image"><ImageOff aria-hidden="true" /> Creative unavailable</span>}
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
          {placements.length > 0 && <p className="ad-plan">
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
              <strong>{budget} total budget</strong>
            </>}
          </p>}
          <div className="decisions" aria-label="Ad decisions">
            {Object.entries(actions).map(([action, { label, icon: Icon, button }]) => (
              <button key={action} className={button} data-armed={armed === action || undefined} disabled={disabled} onClick={() => commit(action)}>
                <Icon size={16} aria-hidden="true" />{label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </motion.article>
  );
}
