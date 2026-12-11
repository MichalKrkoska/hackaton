import { Fragment, useState } from 'react';
import { ArrowRight, ArrowUpRight, CornerUpLeft, ScanSearch, Workflow } from 'lucide-react';
import { safeHttps, selectedReferences } from './creative';

const labels = { idle: 'Awaiting first run', queued: 'Queued', running: 'Researching', completed: 'Completed', failed: 'Run failed' };
const sourceLibrary = [
  ['Meta Ad Library', 'https://www.facebook.com/ads/library/'],
  ['TikTok Top Ads', 'https://ads.tiktok.com/business/creativecenter/inspiration/topads/pc/en'],
  ['Pinterest Trends', 'https://trends.pinterest.com/'],
];
const roles = {
  Orchestrator: { details: 'Base44 schedules research and passes the results to the agents that prepare each ad.' },
  Researcher: { image: 'scout', short: 'Finds ad patterns', details: 'Finds creative patterns and returns source links with an observed signal for each.' },
  Matchmaker: { image: 'atlas', short: 'Pairs ads with products', details: 'Ranks the patterns for a specific Shopify product and explains why they fit.' },
  Creator: { image: 'picasso', short: 'Builds the creative', details: 'Composes a static ad around the original Shopify listing photo.' },
  'Rejection triage': { image: 'dwight', short: 'After a left swipe', details: 'Uses the rejection to decide whether to revise the visual or try a different pattern.' },
};
const stages = ['Researcher', 'Matchmaker', 'Creator'];

function AgentWorkflow() {
  const [selected, select] = useState('Researcher');
  return (
    <section className="agent-workflow" aria-label="Creative workflow">
      <button type="button" className="button button--primary orchestrator" aria-pressed={selected === 'Orchestrator'} onClick={() => select('Orchestrator')}>
        <Workflow size={17} aria-hidden="true" /><strong>Orchestrator</strong><span>Base44 workflow</span>
      </button>
      <div className="workflow-stem" aria-hidden="true" />
      <div className="agent-grid" aria-label="Oasis team">
        {stages.map((name, index) => (
          <Fragment key={name}>
            {index > 0 && <ArrowRight className="handoff-arrow" size={17} aria-hidden="true" />}
            <button type="button" className="agent-role" aria-pressed={selected === name} onClick={() => select(name)}>
              <strong>{name}</strong>
              <img src={`/oasis/${roles[name].image}.png`} alt="" />
              <span>{roles[name].short}</span>
            </button>
          </Fragment>
        ))}
      </div>
      <div className="workflow-feedback">
        <button type="button" className="triage" aria-pressed={selected === 'Rejection triage'} onClick={() => select('Rejection triage')}>
          <img src="/oasis/dwight.png" alt="" />
          <span><strong>Rejection triage</strong><small>After a left swipe</small></span>
          <CornerUpLeft size={17} aria-hidden="true" />
        </button>
        <div className="workflow-detail" aria-live="polite"><strong>{selected}</strong><p>{roles[selected].details}</p></div>
      </div>
    </section>
  );
}

function sourceLabel(href) {
  const host = new URL(href).hostname;
  if (host === 'facebook.com' || host.endsWith('.facebook.com')) return 'Meta Ad Library';
  if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) return 'TikTok';
  if (host === 'pinterest.com' || host.endsWith('.pinterest.com')) return 'Pinterest';
  if (host === 'youtube.com' || host.endsWith('.youtube.com')) return 'YouTube';
  return host;
}

export default function Research({ research, creative }) {
  const error = research.status === 'error';
  const loading = research.status === 'running';
  const checked = research.checkedAt && Number.isFinite(Date.parse(research.checkedAt))
    ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(research.checkedAt))
    : null;
  const references = selectedReferences(research.references ?? [], creative);

  return (
    <section className="research" aria-labelledby="research-heading">
      <header className="section-heading research-title">
        <h1 id="research-heading">Research</h1>
        <span className="powered-by"><img src="/oasis-mark.svg" alt="" /> Powered by Oasis</span>
      </header>
      <AgentWorkflow />
      <section className="references" aria-labelledby="references-heading">
        <div className="references-heading">
          <h2 id="references-heading">Relevant ads</h2>
          <div className="scout-status" role="status">
            {loading && <span className="run-pulse" aria-hidden="true" />}
            <strong>{error ? 'Status unavailable' : research.status === 'loading' ? 'Checking status' : research.configured === false ? 'Setup required' : labels[research.status]}</strong>
            {checked && <span>Last checked {checked}</span>}
          </div>
        </div>
        <div className="source-library" aria-label="Research sources">
          {sourceLibrary.map(([name, href]) => <a key={href} href={href} target="_blank" rel="noreferrer" className="listing">{name} <ArrowUpRight size={13} aria-hidden="true" /></a>)}
        </div>
        {creative?.design?.headline && references.length > 0 && <div className="research-hook"><span>Current creative</span><strong>{creative.design.headline}</strong></div>}
        {references.length ? references.map(reference => (
          <article className="reference" key={reference.id}>
            <div>
              <h3>{reference.title}</h3>
              {reference.signal && <p className="research-signal">{reference.signal}</p>}
              {reference.pattern && <p>{reference.pattern}</p>}
            </div>
            <div className="reference-sources">
              {reference.sources.map(source => {
                const href = safeHttps(source);
                return href && <a key={href} href={href} target="_blank" rel="noreferrer" className="listing">{sourceLabel(href)} <ArrowUpRight size={14} aria-hidden="true" /></a>;
              })}
            </div>
          </article>
        )) : (
          <div className="research-empty">
            <ScanSearch size={22} aria-hidden="true" />
            <p>{error ? 'Couldn’t load research. Refresh to try again.' : loading ? 'Oasis is checking ad references.' : 'No ad references yet.'}</p>
          </div>
        )}
      </section>
    </section>
  );
}
