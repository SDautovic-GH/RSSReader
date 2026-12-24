<script lang="ts">
  import Icon from './Icon.svelte';
  import { isBlueskyFeed } from '../engine/clientFeeds';
  import {
    formatRelativeTime,
    getGoogleFaviconUrl,
    getHostname,
    isSafeHttpUrl,
    splitSocialLead,
  } from '../lib/sanitize';
  import { appStore } from '../state/app.svelte';
  import type { Story } from '../types';

  interface Props {
    story: Story;
    favicon?: string;
    lead?: boolean;
    durable?: boolean;
  }

  let { story, favicon, lead = false, durable = false }: Props = $props();

  const href = $derived(isSafeHttpUrl(story.link) ? story.link : '#');
  const timeLabel = $derived(formatRelativeTime(story.publishedAt));
  const fallbackHost = $derived(getHostname(story.link || story.feedUrl));
  const hasPhoto = $derived(appStore.imageMode !== 'off' && isSafeHttpUrl(story.image));
  const inLater = $derived(appStore.isReadLater(story.link));
  const isSaved = $derived(appStore.isSaved(story.link));
  const inVoice = $derived(appStore.isInVoiceQueue(story.link));
  const feedCategory = $derived(appStore.getFeedCategory(story));
  const isSocial = $derived(
    isBlueskyFeed(story.feedUrl) ||
      isBlueskyFeed(story.link) ||
      /mastodon\.|\/@[^/]+\/\d+|threads\.net|micro\.blog/i.test(story.link || '') ||
      /fediverse|mastodon|bluesky|social/i.test(`${story.category || ''} ${feedCategory}`),
  );
  const socialBody = $derived.by(() => {
    const t = (story.title || '').trim().replace(/\s+/g, ' ');
    const e = (story.excerpt || '').trim().replace(/\s+/g, ' ');
    if (!isSocial) return null;
    if (!t) return e || null;
    if (!e) return t;
    const prefix = Math.min(30, t.length, e.length);
    if (
      t === e ||
      e.startsWith(t.slice(0, prefix)) ||
      t.startsWith(e.slice(0, prefix))
    ) {
      return e.length >= t.length ? e : t;
    }
    return null;
  });
  const socialParts = $derived(socialBody !== null ? splitSocialLead(socialBody) : null);
  const clampLines = $derived(isSocial ? appStore.socialExcerptLines : appStore.excerptLines);
  const shouldMerge = $derived(
    !isSocial && appStore.mergeTitlePreview && clampLines > 0 && Boolean(story.excerpt),
  );
  const mergedHeading = $derived.by(() => {
    const t = (story.title || '').trim();
    if (!t) return '';
    return /[.?!:…]["'”’)]?$/.test(t) ? t : `${t}.`;
  });
  let imageFailed = $state(false);
  let faviconFailed = $state(false);
  let triedFallbackFavicon = $state(false);
  const showHero = $derived(hasPhoto && appStore.imageMode === 'full' && !imageFailed);
  const showThumb = $derived(hasPhoto && appStore.imageMode === 'small' && !imageFailed);

  function handleFaviconError(event: Event): void {
    const img = event.currentTarget as HTMLImageElement;
    if (!triedFallbackFavicon) {
      triedFallbackFavicon = true;
      const fallback = getGoogleFaviconUrl(story.link || story.feedUrl, 64);
      if (fallback && img.src !== fallback) {
        img.src = fallback;
        return;
      }
    }
    faviconFailed = true;
  }

  function stopAndRun(event: MouseEvent, fn: () => void): void {
    event.preventDefault();
    event.stopPropagation();
    fn();
  }

  function openInReader(event: MouseEvent): void {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    appStore.openStory(story);
  }
</script>

<article class={['media-card', showHero && 'has-hero', showThumb && 'has-thumb']}>
  {#if showHero}
    <a {href} onclick={openInReader} class="card-hero" tabindex="-1" aria-hidden="true">
      <div class="card-ambient">
        <img
          src={story.image}
          alt=""
          class="card-ambient-img"
          loading={lead ? 'eager' : 'lazy'}
          referrerpolicy="no-referrer"
        />
      </div>
      <img
        src={story.image}
        alt=""
        class="card-hero-img"
        loading={lead ? 'eager' : 'lazy'}
        fetchpriority={lead ? 'high' : undefined}
        referrerpolicy="no-referrer"
        onerror={() => (imageFailed = true)}
      />
    </a>
  {/if}

  {#if story.repostBy}
    <div class="social-repost-pill">
      <Icon name="repeat" size={13} />
      <span>Reposted by {story.repostBy}</span>
    </div>
  {/if}

  <div class="card-body-row">
    <a {href} onclick={openInReader} class="card-copy">
      {#if socialBody !== null}
        {#if clampLines > 0}
          <p class="card-excerpt is-social">
            {#if socialParts?.lead}<span class="social-lead">{socialParts.lead}</span>{/if}{socialParts?.rest ?? ''}
          </p>
        {:else}
          <h2 class="card-title">{socialBody}</h2>
        {/if}
      {:else if shouldMerge}
        <div class="card-merged-copy">
          <span class="merged-title">{mergedHeading}</span>{' '}
          <span class="merged-excerpt">{story.excerpt}</span>
        </div>
      {:else}
        <h2 class="card-title">{story.title}</h2>
        {#if story.excerpt && clampLines > 0}
          <p class={['card-excerpt', isSocial && 'is-social']}>{story.excerpt}</p>
        {/if}
      {/if}

      {#if story.socialParent}
        <div class="social-parent-card">
          <div class="social-parent-header">
            {#if story.socialParent.avatar && isSafeHttpUrl(story.socialParent.avatar)}
              <img
                src={story.socialParent.avatar}
                alt=""
                class="social-parent-avatar"
                loading="lazy"
                referrerpolicy="no-referrer"
              />
            {/if}
            {#if story.socialParent.author}
              <span class="social-parent-name">{story.socialParent.author}</span>
            {/if}
            {#if story.socialParent.handle}
              <span class="social-parent-handle">@{story.socialParent.handle}</span>
            {/if}
          </div>
          {#if story.socialParent.text}
            <p class="social-parent-text">{story.socialParent.text}</p>
          {/if}
        </div>
      {/if}
    </a>

    {#if showThumb}
      <a {href} onclick={openInReader} class="card-thumb" tabindex="-1" aria-hidden="true">
        <img
          src={story.image}
          alt=""
          class="card-thumb-img"
          loading={lead ? 'eager' : 'lazy'}
          referrerpolicy="no-referrer"
          onerror={() => (imageFailed = true)}
        />
      </a>
    {/if}
  </div>

  <div class="card-meta">
    <div class="source-meta">
      {#if appStore.showSourceIcons}
        {#if favicon && !faviconFailed}
          <img
            src={favicon}
            alt=""
            class="source-icon"
            loading="lazy"
            referrerpolicy="no-referrer"
            onerror={handleFaviconError}
          />
        {:else}
          <span class="source-dot" aria-hidden="true"></span>
        {/if}
      {/if}
      <div class="meta-text">
        <span class="source-name">{story.source || fallbackHost}</span>
        {#if timeLabel}
          <span class="source-time">{timeLabel}</span>
        {/if}
      </div>
    </div>

    <div class="triage-actions">
      {#if !durable}
        <button
          type="button"
          class="act-btn"
          aria-label="Mark read"
          title="Mark read"
          onclick={(e) => stopAndRun(e, () => void appStore.markRead(story))}
        >
          <Icon name="check" size={16} />
        </button>
      {/if}
      <button
        type="button"
        class={['act-btn', inLater && 'active']}
        aria-label={inLater ? 'Remove from Read Later' : 'Add to Read Later'}
        aria-pressed={inLater}
        title={inLater ? 'Remove from Read Later' : 'Read Later'}
        onclick={(e) => stopAndRun(e, () => void appStore.toggleReadLater(story))}
      >
        <Icon name="bookmark" size={15} filled={inLater} />
      </button>
      <button
        type="button"
        class={['act-btn', inVoice && 'active']}
        aria-label={inVoice ? 'Remove from Listen Later' : 'Add to Listen Later'}
        aria-pressed={inVoice}
        title={inVoice ? 'Remove from Listen Later' : 'Listen Later'}
        onclick={(e) => stopAndRun(e, () => void appStore.toggleListenLater(story))}
      >
        <Icon name="headphones" size={15} filled={inVoice} />
      </button>
      <button
        type="button"
        class={['act-btn', isSaved && 'active']}
        aria-label={isSaved ? 'Unsave' : 'Save'}
        aria-pressed={isSaved}
        title={isSaved ? 'Unsave' : 'Save'}
        onclick={(e) => stopAndRun(e, () => void appStore.toggleSaved(story))}
      >
        <Icon name="star" size={15} filled={isSaved} />
      </button>
    </div>
  </div>
</article>

<style>
  /* Open editorial feed: hairline separator between stories; full-bleed hero keeps ambient bottom-fade. */
  .media-card {
    position: relative;
    isolation: isolate;
    display: flex;
    flex-direction: column;
    width: 100%;
    margin: 0;
    padding: 0;
    border: none;
    border-radius: 0;
    border-block-end: 1px solid var(--hairline);
    overflow: hidden;
    background: transparent;
    transition: background-color 150ms ease;
  }

  .media-card:last-of-type:not(.has-hero) {
    border-block-end: none;
  }

  .media-card.has-hero {
    margin: 0 0 18px 0;
    border-radius: 0 0 12px 12px;
    border: none;
    background: var(--mc-photo-bg);
  }

  @media (min-width: 901px), (hover: hover) and (pointer: fine) {
    .media-card:hover {
      background: var(--bg-subtle);
      border-radius: 10px;
    }

    .media-card.has-hero:hover {
      border-radius: 0 0 12px 12px;
      background: var(--mc-photo-bg-hover);
    }

    .media-card:hover .card-thumb-img {
      transform: scale(1.03);
    }

    .triage-actions .act-btn:not(.active) {
      opacity: 0.25;
      transition: opacity 150ms ease, background-color 150ms ease, color 150ms ease;
    }

    .triage-actions .act-btn.active {
      opacity: 1;
    }

    .media-card:hover .triage-actions .act-btn,
    .media-card:focus-within .triage-actions .act-btn {
      opacity: 1;
    }
  }

  @media (max-width: 900px) and (hover: none), (max-width: 900px) and (pointer: coarse) {
    .media-card.has-hero {
      margin-block-end: 16px;
    }

    .triage-actions .act-btn:not(.active) {
      opacity: 0.62;
    }
  }

  /* 1. Full-bleed edge-to-edge top hero photo + ambient color reflection */
  .card-hero {
    position: relative;
    display: block;
    width: 100%;
    aspect-ratio: 16 / 9;
    margin-block-end: 16px;
    overflow: visible;
    background-color: var(--bg-elevated);
  }

  .card-hero-img {
    position: relative;
    z-index: 2;
    width: 100%;
    height: 100%;
    object-fit: cover;
    border-radius: 0;
  }

  .card-ambient {
    position: absolute;
    inset-inline: 0;
    inset-block-start: calc(100% - 8px);
    height: 135px;
    z-index: 0;
    pointer-events: none;
    overflow: hidden;
    mix-blend-mode: var(--mc-ambient-blend);
    -webkit-mask-image: linear-gradient(
      to bottom,
      rgba(0, 0, 0, 0.88) 0%,
      rgba(0, 0, 0, 0.4) 38%,
      rgba(0, 0, 0, 0.09) 70%,
      transparent 100%
    );
    mask-image: linear-gradient(
      to bottom,
      rgba(0, 0, 0, 0.88) 0%,
      rgba(0, 0, 0, 0.4) 38%,
      rgba(0, 0, 0, 0.09) 70%,
      transparent 100%
    );
  }

  .card-ambient-img {
    position: absolute;
    inset-inline-start: -14%;
    inset-block-start: -36px;
    width: 128%;
    height: calc(100% + 56px);
    max-width: none;
    max-height: none;
    object-fit: cover;
    object-position: center bottom;
    transform: scaleY(-1);
    filter: var(--mc-ambient-filter);
    opacity: var(--mc-ambient-opacity);
    pointer-events: none;
  }

  /* 2. Headline, excerpt & optional right-side small thumbnail */
  .social-repost-pill {
    position: relative;
    z-index: 2;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 12px 14px 0;
    font-size: calc(12px * var(--app-zoom, 1));
    font-weight: 550;
    color: var(--text-3);
  }

  .social-repost-pill + .card-body-row {
    padding-block-start: 6px;
  }

  .social-parent-card {
    margin-block-start: 6px;
    padding: 10px 14px;
    border-radius: 12px;
    border: 1px solid var(--card-quote-border);
    background-color: var(--bg-elevated);
  }

  .social-parent-header {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-block-end: 4px;
    font-size: calc(13px * var(--text-scale, 1) * var(--app-zoom, 1));
    min-width: 0;
    overflow: hidden;
  }

  .social-parent-avatar {
    width: 16px;
    height: 16px;
    border-radius: 50%;
    object-fit: cover;
    flex-shrink: 0;
  }

  .social-parent-name {
    font-weight: 600;
    color: var(--text-1);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .social-parent-handle {
    color: var(--text-3);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .social-parent-text {
    font-size: calc(14px * var(--text-scale, 1) * var(--app-zoom, 1));
    line-height: 1.45;
    color: var(--text-2);
    display: -webkit-box;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .card-body-row {
    position: relative;
    z-index: 2;
    display: flex;
    align-items: flex-start;
    gap: 12px;
    padding: 14px 14px 0;
    min-width: 0;
  }

  .media-card.has-hero .card-body-row {
    padding-block-start: 0;
  }

  .card-copy {
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
    gap: 7px;
    min-width: 0;
  }

  .card-thumb {
    position: relative;
    flex: 0 0 auto;
    width: calc(82px * var(--app-zoom, 1));
    max-width: 30%;
    aspect-ratio: 1 / 1;
    border-radius: 10px;
    overflow: hidden;
    background-color: var(--bg-elevated);
  }

  .card-thumb::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    box-shadow: inset 0 0 0 1px var(--thumb-ring);
    pointer-events: none;
  }

  .card-thumb-img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
    transition: transform 200ms cubic-bezier(0.2, 0.8, 0.2, 1);
  }

  .card-title {
    font-family: var(--font-reading);
    font-size: calc(18px * var(--title-scale, 1) * var(--app-zoom, 1));
    line-height: 1.32;
    font-weight: 600;
    letter-spacing: -0.012em;
    color: var(--text-1);
    text-wrap: pretty;
    hanging-punctuation: first last;
    overflow-wrap: break-word;
  }

  .card-excerpt {
    font-family: var(--font-reading);
    font-size: calc(15px * var(--text-scale, 1) * var(--app-zoom, 1));
    line-height: 1.48;
    color: var(--text-2);
    hanging-punctuation: first last;
    display: -webkit-box;
    -webkit-line-clamp: var(--excerpt-lines, 4);
    line-clamp: var(--excerpt-lines, 4);
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .card-excerpt.is-social {
    -webkit-line-clamp: var(--social-excerpt-lines, 10);
    line-clamp: var(--social-excerpt-lines, 10);
  }

  .social-lead {
    font-size: calc(15px * var(--title-scale, 1) * var(--app-zoom, 1));
    font-weight: 600;
    color: var(--text-1);
  }

  .card-merged-copy {
    font-family: var(--font-reading);
    font-size: calc(15px * var(--text-scale, 1) * var(--app-zoom, 1));
    line-height: 1.48;
    color: var(--text-2);
    hanging-punctuation: first last;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: var(--excerpt-lines, 4);
    line-clamp: var(--excerpt-lines, 4);
    overflow: hidden;
  }

  .merged-title {
    font-size: calc(15px * var(--title-scale, 1) * var(--app-zoom, 1));
    font-weight: 600;
    color: var(--text-1);
  }

  .merged-excerpt {
    font-weight: 400;
    color: var(--text-2);
  }

  /* 3. Bottom attribution & triage bar */
  .card-meta {
    position: relative;
    z-index: 2;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    padding: 12px 14px 14px;
    min-width: 0;
  }

  .source-meta {
    flex: 1 1 auto;
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: calc(13px * var(--text-scale, 1) * var(--app-zoom, 1));
    color: var(--text-3);
    min-width: 0;
  }

  .source-icon {
    width: 1.55em;
    height: 1.55em;
    border-radius: 0.35em;
    object-fit: cover;
    flex-shrink: 0;
  }

  .source-dot {
    width: 1.1em;
    height: 1.1em;
    border-radius: 0.3em;
    background-color: var(--accent);
    flex-shrink: 0;
  }

  .meta-text {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    column-gap: 6px;
    row-gap: 2px;
    min-width: 0;
  }

  .source-name {
    font-weight: 550;
    color: var(--text-2);
    max-width: 100%;
  }

  .source-time {
    flex-shrink: 0;
    font-variant-numeric: tabular-nums;
  }

  .triage-actions {
    display: flex;
    align-items: center;
    gap: 2px;
    flex-shrink: 0;
  }

  .act-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 30px;
    height: 30px;
    border-radius: var(--radius-pill);
    color: var(--text-3);
  }

  .act-btn:hover {
    background-color: var(--bg-elevated);
    color: var(--text-1);
  }

  .act-btn.active {
    color: var(--accent);
  }
</style>
