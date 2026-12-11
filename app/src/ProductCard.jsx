import { useRef, useState } from 'react';
import { ArrowUpRight, ImageOff } from 'lucide-react';

export default function ProductCard({ product, onAdvance }) {
  const start = useRef(null);
  const [imageFailed, setImageFailed] = useState(false);
  const age = Math.max(0, Math.floor((Date.now() - Date.parse(product.createdAt)) / 86400000));
  const price = new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency: product.price.currencyCode,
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
          : <span className="no-image"><ImageOff size={23} /> No product photo</span>}
      </div>
      <div className="product-details">
        <dl>
          <div><dt>Catalog age</dt><dd>{age} {age === 1 ? 'day' : 'days'}</dd></div>
          <div><dt>In stock</dt><dd>{product.stock}</dd></div>
        </dl>
        <h2>{product.title}</h2>
        <p className="price">{product.hasPriceRange ? 'From ' : ''}{price}</p>
        <a className="listing" href={product.url} target="_blank" rel="noreferrer">View listing <ArrowUpRight size={15} /></a>
      </div>
    </article>
  );
}
