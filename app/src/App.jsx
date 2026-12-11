import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, RefreshCw } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import ProductCard from '@/ProductCard';

export default function App() {
  const [state, setState] = useState({ status: 'loading', products: [] });
  const [index, setIndex] = useState(0);
  const activeRequest = useRef(0);

  const refresh = useCallback(async () => {
    const id = ++activeRequest.current;
    setState({ status: 'loading', products: [] });
    try {
      const { data } = await base44.functions.invoke('catalog', {});
      if (id !== activeRequest.current) return;
      if (!Array.isArray(data?.products)) throw Error('Invalid catalog response');
      setIndex(0);
      setState({ status: 'ready', products: data.products });
    } catch (error) {
      if (id !== activeRequest.current) return;
      const status = error?.response?.status ?? error?.status;
      const message = status === 503 ? 'The Shopify catalog has not been connected yet.' : 'Could not load the Shopify catalog.';
      setState({ status: status === 401 ? 'signin' : 'error', products: [], message });
    }
  }, []);

  useEffect(() => {
    refresh();
    return () => { activeRequest.current++; };
  }, [refresh]);

  const count = state.products.length;
  const advance = useCallback(direction => {
    if (count > 1) setIndex(current => (current + direction + count) % count);
  }, [count]);

  useEffect(() => {
    function navigate(event) {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.defaultPrevented || event.target?.closest?.('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      advance(event.key === 'ArrowLeft' ? -1 : 1);
    }
    window.addEventListener('keydown', navigate);
    return () => window.removeEventListener('keydown', navigate);
  }, [advance]);

  const product = state.products[index];

  return (
    <main className="shell">
      <header className="top">
        <div className="wordmark">Stockroom<span>.</span></div>
        <span className="store">When I Am demo</span>
      </header>
      <section className="deck" aria-labelledby="deck-heading">
        <div className="deck-heading">
          <div>
            <h1 id="deck-heading">Aging inventory</h1>
            <p>In stock · Oldest first</p>
          </div>
          <button className="refresh" onClick={refresh} disabled={state.status === 'loading'}><RefreshCw size={16} /> Refresh</button>
        </div>
        {state.status === 'loading' && <div className="status" role="status">Loading Shopify catalog…</div>}
        {state.status === 'signin' && <div className="status"><p>Sign in to see the catalog.</p><button onClick={() => base44.auth.redirectToLogin(window.location.href)}>Sign in</button></div>}
        {state.status === 'error' && <div className="status" role="alert"><p>{state.message}</p><button onClick={refresh}>Retry</button></div>}
        {state.status === 'ready' && !product && <div className="status" role="status">No in-stock products.</div>}
        {product && <>
          <ProductCard key={product.id} product={product} onAdvance={() => advance(1)} />
          <nav className="navigation" aria-label="Product cards">
            <button className="previous" onClick={() => advance(-1)} disabled={count < 2}><ArrowLeft size={17} /> Previous</button>
            <span role="status" aria-live="polite">{index + 1} / {count}</span>
            <button className="next" onClick={() => advance(1)} disabled={count < 2}>Next <ArrowRight size={17} /></button>
          </nav>
          {count > 1 && <p className="hint">Swipe on the card or use the arrow keys.</p>}
        </>}
      </section>
    </main>
  );
}
