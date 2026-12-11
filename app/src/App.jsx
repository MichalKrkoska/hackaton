import { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import { base44 } from '@/api/base44Client';
import ProductCard from '@/ProductCard';
import Research from '@/Research';

const screenFromHash = () => window.location.hash === '#research' ? 'research' : 'review';
const isSampleReview = new URLSearchParams(window.location.search).get('samples') === '1';

async function reviewRequestFor(name, input) {
  if (isSampleReview) {
    const { sampleReview } = await import('./sampleReview');
    return sampleReview(name, input);
  }
  const { data } = await base44.functions.invoke(name, input);
  return data;
}

const feedback = {
  approve: 'Ad approved.',
  reject_creative: 'Ad rejected.',
  hide_product: 'Product kept.',
};

function DecisionToast({ notice, onDismiss, onRetry }) {
  const Icon = notice?.kind === 'error' ? CircleAlert : notice?.kind === 'info' ? Info : CircleCheck;

  return (
    <>
      <div className="sr-only" role="status" aria-atomic="true">{notice?.kind !== 'error' && notice?.text}</div>
      <div className="sr-only" role="alert" aria-atomic="true">{notice?.kind === 'error' && notice.text}</div>
      {notice && <div className="decision-toast" data-kind={notice.kind}>
        <Icon className="decision-toast-icon" size={19} aria-hidden="true" />
        <p>{notice.text}</p>
        {notice.retry && <button className="toast-retry" type="button" onClick={() => onRetry(notice.retry)}>Retry</button>}
        <button className="toast-dismiss" type="button" aria-label="Dismiss notification" onClick={onDismiss}><X size={16} aria-hidden="true" /></button>
      </div>}
    </>
  );
}

export default function App() {
  const [screen, setScreen] = useState(screenFromHash);
  const [review, setReview] = useState({ status: 'loading' });
  const [research, setResearch] = useState({ status: 'loading' });
  const [notice, setNotice] = useState(null);
  const [saving, setSaving] = useState(false);
  const [direction, setDirection] = useState(0);
  const pending = useRef(false);
  const reviewRequest = useRef(0);
  const researchRequest = useRef(0);

  const loadReview = useCallback(async () => {
    if (pending.current) return;
    const id = ++reviewRequest.current;
    try {
      const data = await reviewRequestFor('review-next', {});
      if (id === reviewRequest.current) setReview(data);
    } catch (error) {
      if (id !== reviewRequest.current) return;
      const status = error?.response?.status ?? error?.status;
      setReview({ status: status === 401 ? 'signin' : status === 403 ? 'forbidden' : 'error' });
    }
  }, []);

  const loadResearch = useCallback(async () => {
    const id = ++researchRequest.current;
    try {
      const { data } = await base44.functions.invoke('research-status', {});
      if (id === researchRequest.current) setResearch(data);
    } catch {
      if (id === researchRequest.current) setResearch({ status: 'error' });
    }
  }, []);

  useEffect(() => {
    const changeScreen = () => {
      setScreen(screenFromHash());
      setNotice(null);
    };
    window.addEventListener('hashchange', changeScreen);
    return () => window.removeEventListener('hashchange', changeScreen);
  }, []);

  useEffect(() => {
    if (!notice || notice.kind === 'error') return;
    const timer = window.setTimeout(() => setNotice(null), 3500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (screen === 'review') loadReview();
    else loadResearch();
  }, [loadResearch, loadReview, screen]);

  useEffect(() => {
    if (screen === 'review' && isSampleReview) return;
    const interval = screen === 'review' && review.status === 'empty' ? 30_000 : 8_000;
    if (screen === 'review' && review.status !== 'not_ready' && review.status !== 'empty') return;
    const timer = window.setInterval(screen === 'review' ? loadReview : loadResearch, interval);
    return () => window.clearInterval(timer);
  }, [loadResearch, loadReview, review.status, screen]);

  const card = review.status === 'ready' ? review : null;
  const decide = useCallback(async (action) => {
    if (!card || pending.current) return;
    pending.current = true;
    reviewRequest.current++;
    setSaving(true);
    setNotice(null);
    try {
      const data = await reviewRequestFor('review-decision', {
        reviewId: card.reviewId,
        creativeId: card.creative.id,
        action,
      });
      setDirection(action === 'approve' ? 1 : action === 'reject_creative' ? -1 : 0);
      setReview(data);
      setNotice({ text: feedback[action], kind: action === 'approve' ? 'success' : 'neutral' });
    } catch (error) {
      const status = error?.response?.status ?? error?.status;
      if (status === 409) {
        setReview({ status: 'loading' });
        setNotice({ text: 'This card changed. Refreshing your queue.', kind: 'info' });
      } else setNotice({ text: 'Couldn’t save your decision.', kind: 'error', retry: action });
      pending.current = false;
      if (status === 409) loadReview();
    } finally {
      pending.current = false;
      setSaving(false);
    }
  }, [card, loadReview]);

  useEffect(() => {
    function navigate(event) {
      if (screen !== 'review' || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.defaultPrevented || event.target?.closest?.('a, button, input, textarea, select, [contenteditable]')) return;
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
      event.preventDefault();
      decide(event.key === 'ArrowLeft' ? 'reject_creative' : 'approve');
    }
    window.addEventListener('keydown', navigate);
    return () => window.removeEventListener('keydown', navigate);
  }, [decide, screen]);

  return (
    <div className="shell">
      <header className="top">
        <div className="top-inner">
          <a href="#review" className="wordmark">StockGone<ArrowRight className="wordmark-arrow" strokeWidth={3} aria-hidden="true" /></a>
          <nav className="top-navigation" aria-label="StockGone">
            <a href="#review" aria-current={screen === 'review' ? 'page' : undefined}>Review</a>
            <a href="#research" aria-current={screen === 'research' ? 'page' : undefined}>Research</a>
          </nav>
        </div>
      </header>
      <main className="deck">
        {screen === 'research' ? <Research research={research} creative={card?.creative} /> : (
          <section className="review" aria-labelledby="review-heading">
            <h1 id="review-heading" className="sr-only">Review</h1>
            {review.status === 'loading' && <div className="status" role="status">Loading your queue…</div>}
            {review.status === 'signin' && <div className="status"><p>Sign in to view your queue.</p><button className="button button--primary" onClick={() => base44.auth.redirectToLogin(window.location.href)}>Sign in</button></div>}
            {review.status === 'forbidden' && <div className="status">A StockGone admin account is needed to review creatives.</div>}
            {review.status === 'error' && <div className="status" role="alert"><p>Couldn’t load your queue.</p><button className="button button--primary" onClick={loadReview}>Retry</button></div>}
            {review.status === 'not_ready' && <div className="status caught-up"><h2>Preparing creatives</h2><p>Your next ad will appear here when it’s ready.</p><a className="listing" href="#research">View research</a></div>}
            {review.status === 'empty' && <div className="status caught-up"><Check className="success-ink" size={25} aria-hidden="true" /><h2>You’re caught up</h2>{isSampleReview ? <button className="button" onClick={() => window.location.reload()}>Start over</button> : <p>New creatives will appear here when they’re ready.</p>}</div>}
            <div className="card-stage">
              <AnimatePresence mode="wait" initial={false} custom={direction}>
                {card && <ProductCard key={card.creative.id} card={card} saving={saving} onDecision={decide} />}
              </AnimatePresence>
            </div>
            <DecisionToast notice={notice} onDismiss={() => setNotice(null)} onRetry={decide} />
          </section>
        )}
      </main>
    </div>
  );
}
