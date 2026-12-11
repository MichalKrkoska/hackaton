import { useRef, useState } from 'react';
import { ArrowUpRight, ImageOff } from 'lucide-react';

export default function ProductCard({ product, onAdvance }) {
  const start = useRef(null);
  const [imageFailed, setImageFailed] = useState(false);
  const age = Math.max(0, Math.floor((Date.now() - Date.parse(product.createdAt)) / 86400000));
  const price = new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: product.price.currencyCode,
    currencyDisplay: 'narrowSymbol',
  }).format(Number(product.price.amount));

  function finishSwipe(event) {
    if (start.current?.id !== event.pointerId) return;
    const { x, y } = start.current;
    start.current = null;
    const distance = event.clientX - x;
    if (Math.abs(distance) >= 55 && Math.abs(distance) > Math.abs(event.clientY - y) * 1.2) onAdvance();
  }

  return (
    <article
      className="product"
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0 || event.target.closest('a')) return;
        start.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerUp={finishSwipe}
      onPointerCancel={() => { start.current = null; }}
      onLostPointerCapture={() => { start.current = null; }}
    >
      <div className="product-image">
        {product.image && !imageFailed
          ? <img src={product.image.url} alt={product.image.altText || product.title} draggable={false} onError={() => setImageFailed(true)} />
          : <span className="no-image"><ImageOff size={23} aria-hidden="true" /> No product photo</span>}
      </div>
      <div className="product-details">
        <div className="product-label">
          <h2>{product.title}</h2>
          <a className="listing" href={product.url} target="_blank" rel="noreferrer">View listing <ArrowUpRight size={15} aria-hidden="true" /></a>
        </div>
        <dl className="product-facts">
          <div><dt>Catalog age</dt><dd>{age} {age === 1 ? 'day' : 'days'}</dd></div>
          <div><dt>Current price</dt><dd>{product.hasPriceRange ? 'From ' : ''}{price} <span className="currency">{product.price.currencyCode}</span></dd></div>
          <div><dt>In stock</dt><dd>{product.stock}</dd></div>
        </dl>
      </div>
    </article>
  );
}
