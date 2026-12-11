import { useState } from 'react';
import { ArrowUpRight, Image, ScanSearch } from 'lucide-react';
import { safeHttps, selectedReferences } from './creative';

const labels = { idle: 'Awaiting first run', queued: 'Queued', running: 'Researching', completed: 'Completed', failed: 'Run failed' };
const sourceLibrary = [
  ['Meta Ad Library', 'https://www.facebook.com/ads/library/'],
  ['TikTok Top Ads', 'https://ads.tiktok.com/business/creativecenter/inspiration/topads/pc/en'],
  ['Pinterest Trends', 'https://trends.pinterest.com/'],
];
const adPlatforms = ['Meta', 'Instagram', 'TikTok', 'Pinterest'];
const agents = [
  { name: 'Researcher', image: 'scout', task: 'Finds ad patterns', platforms: adPlatforms },
  { name: 'Matchmaker', image: 'atlas', task: 'Pairs ads with products', platforms: ['Shopify', ...adPlatforms] },
  { name: 'Creator', image: 'picasso', task: 'Builds the creative', icon: Image },
];
const handoffPaths = [
  'M 100 65 L 300 2',
  'M 300 65 L 300 2',
  'M 500 65 L 300 2',
];

function AgentAvatar({ name, image, task, platforms, icon: Icon, className = '' }) {
  return (
    <figure className={`agent-role ${className}`}>
      <figcaption>{name}</figcaption>
      <img className="agent-avatar" src={`/oasis/${image}.png`} alt="" width="512" height="512" />
      {task && <p className="agent-task">{task}</p>}
      {platforms && (
        <div className="agent-platforms">
          {platforms.map(platform => (
            <img key={platform} src={`/platforms/${platform.toLowerCase()}.svg`} alt={platform} width="16" height="16" />
          ))}
        </div>
      )}
      {Icon && <div className="agent-platforms"><Icon size={16} aria-hidden="true" /></div>}
    </figure>
  );
}

function AgentWorkflow({ running }) {
  return (
    <section className="agent-workflow" aria-label="Researcher, Matchmaker, and Creator report to the Orchestrator">
      <AgentAvatar name="Orchestrator" image="dwight" className="agent-lead" />
      <svg className="workflow-links" viewBox="0 0 600 67" preserveAspectRatio="none" aria-hidden="true">
        {handoffPaths.map((path, index) => (
          <g key={path}>
            <path d={path} vectorEffect="non-scaling-stroke" />
            {running && <circle className="handoff-dot" r="3.7">
              <animateMotion path={path} dur={`${2.4 + index * .28}s`} begin={`${index * .38}s`} repeatCount="indefinite" />
            </circle>}
          </g>
        ))}
      </svg>
      <div className="agent-grid">
        {agents.map(agent => <AgentAvatar key={agent.name} {...agent} />)}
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

const metricLabels = { reach: 'Reach', impressions: 'Impressions', ctr: 'Click-through rate', likes: 'Likes', rank: 'Rank' };

function ReferenceAd({ ad }) {
  const [failedImage, setFailedImage] = useState(null);
  const href = safeHttps(ad.sourceUrl);
  const image = safeHttps(ad.visualUrl);
  if (!href) return null;

  return (
    <div className="reference-ad">
      {image && failedImage !== image && (
        <a href={href} target="_blank" rel="noreferrer">
          <img src={image} alt={`Ad by ${ad.advertiser}`} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailedImage(image)} />
        </a>
      )}
      <div>
        <a className="listing" href={href} target="_blank" rel="noreferrer">
          {ad.advertiser} · {sourceLabel(href)} <ArrowUpRight size={14} aria-hidden="true" />
        </a>
        <p className="research-signal">{metricLabels[ad.metric] ?? ad.metric} · {ad.value}</p>
        <p>{ad.period}</p>
        {ad.popularity ? <p>
          {ad.popularity.rank} of {ad.popularity.sampleSize} · {ad.popularity.cohort}
          {' · '}
          <a className="listing" href={safeHttps(ad.popularity.comparisonUrl)} target="_blank" rel="noreferrer">View comparison</a>
        </p> : <p>Popularity rank unavailable</p>}
        <p className="reference-caption">{ad.caption}</p>
      </div>
    </div>
  );
}

export default function Research({ research, creative }) {
  const error = research.status === 'error';
  const loading = research.status === 'running';
  const checked = research.checkedAt && Number.isFinite(Date.parse(research.checkedAt))
    ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(research.checkedAt))
    : null;
  const references = selectedReferences(research.references ?? [], creative);
  const leads = research.leads ?? [];

  return (
    <section className="research" aria-labelledby="research-heading">
      <header className="research-credit">
        <h1 id="research-heading" className="sr-only">Research</h1>
        <span className="powered-by"><img src="/oasis-mark.svg" alt="" /> Powered by Oasis</span>
      </header>
      <AgentWorkflow running={loading} />
      <section className="references" aria-labelledby="references-heading">
        <div className="references-heading">
          <h2 id="references-heading">Ad trends</h2>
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
              {reference.hook && <p><strong>Opening hook</strong> · {reference.hook.opening}</p>}
              {reference.hook && <p>{reference.hook.reason}</p>}
              {reference.signal && <p className="research-signal">{reference.signal}</p>}
              {reference.pattern && <p>{reference.pattern}</p>}
            </div>
            {reference.ads?.length > 0 ? (
              <div className="reference-ads">
                {reference.ads.map(ad => <ReferenceAd key={ad.sourceUrl} ad={ad} />)}
              </div>
            ) : <div className="reference-sources">
              {reference.sources.map(source => {
                const href = safeHttps(source);
                return href && <a key={href} href={href} target="_blank" rel="noreferrer" className="listing">{sourceLabel(href)} <ArrowUpRight size={14} aria-hidden="true" /></a>;
              })}
            </div>}
          </article>
        )) : (
          <div className="research-empty">
            <ScanSearch size={22} aria-hidden="true" />
            <p>{error ? 'Couldn’t load research. We’ll retry shortly.' : loading ? 'Oasis is checking ad references.' : 'No ad references yet.'}</p>
          </div>
        )}
      </section>
      {leads.length > 0 && <section className="references" aria-labelledby="research-leads-heading">
        <div className="references-heading"><h2 id="research-leads-heading">Trend leads for your store</h2></div>
        {leads.map(lead => (
          <article className="reference" key={lead.id}>
            <div>
              <h3>{lead.topic}</h3>
              <p className="research-signal">{lead.signal}</p>
              {lead.storeFit && <p>{lead.storeFit}</p>}
            </div>
            <a className="listing" href={safeHttps(lead.source)} target="_blank" rel="noreferrer">
              {lead.kind === 'search' ? 'Google Trends' : 'Research source'} <ArrowUpRight size={14} aria-hidden="true" />
            </a>
          </article>
        ))}
      </section>}
    </section>
  );
}
