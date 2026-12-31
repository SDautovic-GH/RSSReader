<script lang="ts" module>
  let suppressCardClickUntil = 0;
</script>

<script lang="ts">
  import Icon from './Icon.svelte';
  import { isSocialStory } from '../engine/clientFeeds';
  import {
    formatMergedHeading,
    formatRelativeTime,
    getGoogleFaviconUrl,
    getHostname,
    isSafeHttpUrl,
    splitSocialLead,
  } from '../lib/sanitize';
  import { alignNextAfterRemoval, getScrollAnchorContext } from '../lib/scrollAnchor';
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
  const hasPhoto = $derived(appStore.pictureMode !== 'off' && isSafeHttpUrl(story.image));
  const inLater = $derived(appStore.isReadLater(story.link));
  const isSaved = $derived(appStore.isSaved(story.link));
  const inVoice = $derived(appStore.isInVoiceQueue(story.link));
  const feedCategory = $derived(appStore.getFeedCategory(story));
  const isSocial = $derived(isSocialStory(story, feedCategory));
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
  const mergedHeading = $derived(formatMergedHeading(story.title));
  let imageFailed = $state(false);
  let faviconFailed = $state(false);
  let triedFallbackFavicon = $state(false);
  let moreMenuEl: HTMLDivElement | undefined = $state();
  let closingFromAction = false;
  const showLargePhoto = $derived(hasPhoto && appStore.pictureMode === 'large' && !imageFailed);
  const showSmallThumb = $derived(hasPhoto && appStore.pictureMode === 'small' && !imageFailed);
  const hasSecondaryActive = $derived(inLater || inVoice || isSaved);

  function toggleMoreMenu(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    const menu = moreMenuEl;
    const btn = event.currentTarget as HTMLElement;
    if (!menu) return;
    if (menu.matches(':popover-open')) {
      menu.hidePopover();
      return;
    }
    const r = btn.getBoundingClientRect();
    const menuW = 196;
    const menuH = durable ? 148 : 192;
    const left = Math.max(8, Math.min(window.innerWidth - menuW - 8, r.right - menuW));
    const spaceBelow = window.innerHeight - r.bottom - 76;
    const openAbove = spaceBelow < menuH && r.top > menuH + 16;
    const top = openAbove
      ? Math.max(8, r.top - menuH - 6)
      : Math.min(window.innerHeight - menuH - 8, r.bottom + 6);
    menu.style.left = `${Math.round(left)}px`;
    menu.style.top = `${Math.round(top)}px`;
    menu.showPopover();
  }

  function runMenuAction(fn: () => void): void {
    closingFromAction = true;
    moreMenuEl?.hidePopover();
    fn();
  }

  function handleMenuToggle(event: ToggleEvent): void {
    if (event.newState === 'closed') {
      if (!closingFromAction) {
        suppressCardClickUntil = Date.now() + 450;
      }
      closingFromAction = false;
    }
  }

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

  function markReadWithAlign(card: HTMLElement | null): void {
    const ctx = getScrollAnchorContext();
    const shouldAlign = Boolean(card && card.getBoundingClientRect().top < ctx.visibleTop - 1);
    const nextEl = shouldAlign
      ? ((card?.nextElementSibling as HTMLElement | null) ??
        (card?.closest('.cat-section')?.nextElementSibling as HTMLElement | null) ??
        null)
      : null;

    void appStore.markRead(story);

    if (shouldAlign && nextEl) {
      void alignNextAfterRemoval(nextEl, ctx);
    }
  }

  function handleMarkRead(event: MouseEvent): void {
    event.preventDefault();
    event.stopPropagation();
    const card = (event.currentTarget as HTMLElement | null)?.closest<HTMLElement>('.media-card') ?? null;
    markReadWithAlign(card);
  }

  let cardEl: HTMLElement | undefined = $state();
  let swipeX = $state(0);
  let swipeDragging = $state(false);
  let swipeSettling = $state(false);
  let swipeThreshold = $state(88);
  let swipeTimer: ReturnType<typeof setTimeout> | null = null;
  const swipeArmed = $derived(
    swipeX >= swipeThreshold ? 'right' : swipeX <= -swipeThreshold && !durable ? 'left' : null,
  );
  const swipeActive = $derived(swipeX !== 0 || swipeDragging || swipeSettling);

  function dampOffset(dx: number, limit: number): number {
    const abs = Math.abs(dx);
    if (abs <= limit) return dx;
    return Math.sign(dx) * (limit + (abs - limit) * 0.28);
  }

  function clearSwipeTimer(): void {
    if (swipeTimer) {
      clearTimeout(swipeTimer);
      swipeTimer = null;
    }
  }

  function resetSwipe(): void {
    swipeDragging = false;
    swipeSettling = true;
    swipeX = 0;
    clearSwipeTimer();
    swipeTimer = setTimeout(() => {
      swipeSettling = false;
      swipeTimer = null;
    }, 200);
  }

  $effect(() => {
    const el = cardEl;
    if (!el) return;

    let startX = 0;
    let startY = 0;
    let lastDx = 0;
    let lock: 'idle' | 'pending' | 'horizontal' | 'cancelled' = 'idle';
    let threshold = 88;
    let reducedMotion = false;

    const onTouchStart = (event: TouchEvent): void => {
      if (event.touches.length !== 1 || moreMenuEl?.matches(':popover-open')) {
        lock = 'cancelled';
        return;
      }
      const target = event.target as HTMLElement | null;
      if (target?.closest('button, .card-more-menu')) {
        lock = 'cancelled';
        return;
      }
      const touch = event.touches[0];
      // Leave bezel edges free for iOS Safari's native back/forward swipe navigation.
      if (touch.clientX < 32 || touch.clientX > window.innerWidth - 24) {
        lock = 'cancelled';
        return;
      }
      clearSwipeTimer();
      startX = touch.clientX;
      startY = touch.clientY;
      lastDx = 0;
      threshold = Math.max(76, Math.min(104, el.clientWidth * 0.24));
      swipeThreshold = threshold;
      reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      lock = 'pending';
    };

    const onTouchMove = (event: TouchEvent): void => {
      if (lock === 'idle' || lock === 'cancelled') return;
      if (event.touches.length !== 1) {
        lock = 'cancelled';
        if (swipeX !== 0 || swipeDragging) resetSwipe();
        return;
      }
      const touch = event.touches[0];
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;

      if (lock === 'pending') {
        if (Math.abs(dy) >= 10 && Math.abs(dy) >= Math.abs(dx)) {
          lock = 'cancelled';
          return;
        }
        if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy) * 1.5) {
          if (dx < 0 && durable) {
            lock = 'cancelled';
            return;
          }
          lock = 'horizontal';
          swipeDragging = true;
          swipeSettling = false;
        } else {
          return;
        }
      }

      if (dx < 0 && durable) {
        lastDx = 0;
        swipeX = 0;
        return;
      }

      event.preventDefault();
      lastDx = dx;
      swipeX = dampOffset(dx, threshold * 1.35);
    };

    const onTouchEnd = (): void => {
      if (lock !== 'horizontal') {
        lock = 'idle';
        return;
      }
      lock = 'idle';
      swipeDragging = false;
      suppressCardClickUntil = Date.now() + 420;

      if (lastDx >= threshold) {
        void appStore.toggleReadLater(story);
        resetSwipe();
        return;
      }

      if (lastDx <= -threshold && !durable) {
        if (reducedMotion) {
          swipeX = 0;
          swipeSettling = false;
          markReadWithAlign(el);
          return;
        }
        swipeSettling = true;
        swipeX = -el.clientWidth;
        clearSwipeTimer();
        swipeTimer = setTimeout(() => {
          swipeTimer = null;
          markReadWithAlign(el);
        }, 145);
        return;
      }

      resetSwipe();
    };

    const onTouchCancel = (): void => {
      if (lock === 'horizontal' || swipeX !== 0 || swipeDragging) {
        resetSwipe();
      }
      lock = 'idle';
    };

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchCancel, { passive: true });

    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchCancel);
      clearSwipeTimer();
    };
  });

  function openInReader(event: MouseEvent): void {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    if (
      Date.now() < suppressCardClickUntil ||
      document.querySelector('.card-more-menu:popover-open')
    ) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    event.preventDefault();
    appStore.openStory(story);
  }
</script>

<article
  bind:this={cardEl}
  class={[
    'media-card',
    showSmallThumb && 'has-thumb',
    showLargePhoto && 'has-large-photo',
    swipeActive && 'is-swiping',
  ]}
>
  {#if swipeActive}
    <div
      class={[
        'swipe-bg',
        swipeX > 0 && 'is-right',
        swipeX < 0 && 'is-left',
        swipeArmed && 'is-armed',
      ]}
      aria-hidden="true"
    >
      {#if swipeX > 0}
        <span class="swipe-pill">
          <Icon name="bookmark" size={20} filled={inLater || swipeArmed === 'right'} />
        </span>
      {:else if swipeX < 0 && !durable}
        <span class="swipe-pill">
          <Icon name="check" size={22} />
        </span>
      {/if}
    </div>
  {/if}

  <div
    class={['card-swipe-content', swipeSettling && 'is-settling']}
    style:transform={swipeX !== 0 ? `translate3d(${swipeX}px, 0, 0)` : undefined}
  >
  {#if story.repostBy}
    <div class="social-repost-pill">
      <Icon name="repeat" size={13} />
      <span>Reposted by {story.repostBy}</span>
    </div>
  {/if}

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
          <span class="source-sep" aria-hidden="true">·</span>
          <span class="source-time">{timeLabel}</span>
        {/if}
      </div>
    </div>

    <div class="triage-actions">
      <button
        type="button"
        class={['act-btn', 'act-desktop-only', isSaved && 'active']}
        aria-label={isSaved ? 'Unsave' : 'Save'}
        aria-pressed={isSaved}
        title={isSaved ? 'Unsave' : 'Save'}
        onclick={(e) => stopAndRun(e, () => void appStore.toggleSaved(story))}
      >
        <Icon name="star" size={17} filled={isSaved} />
      </button>
      <button
        type="button"
        class={['act-btn', 'act-desktop-only', inVoice && 'active']}
        aria-label={inVoice ? 'Remove from Listen Later' : 'Add to Listen Later'}
        aria-pressed={inVoice}
        title={inVoice ? 'Remove from Listen Later' : 'Listen Later'}
        onclick={(e) => stopAndRun(e, () => void appStore.toggleListenLater(story))}
      >
        <Icon name="headphones" size={17} filled={inVoice} />
      </button>
      <button
        type="button"
        class={['act-btn', 'act-desktop-only', inLater && 'active']}
        aria-label={inLater ? 'Remove from Read Later' : 'Add to Read Later'}
        aria-pressed={inLater}
        title={inLater ? 'Remove from Read Later' : 'Read Later'}
        onclick={(e) => stopAndRun(e, () => void appStore.toggleReadLater(story))}
      >
        <Icon name="bookmark" size={17} filled={inLater} />
      </button>
      {#if !durable}
        <button
          type="button"
          class="act-btn act-check"
          aria-label="Mark read"
          title="Mark read"
          onclick={handleMarkRead}
        >
          <Icon name="check" size={20} />
        </button>
      {/if}
      <button
        type="button"
        class={['act-btn', 'act-more-btn', hasSecondaryActive && 'active']}
        aria-label="More actions"
        aria-haspopup="menu"
        onclick={toggleMoreMenu}
      >
        <Icon name="more" size={21} />
      </button>
    </div>
  </div>

  <div class="card-body-row">
    {#if showSmallThumb}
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
  </div>

  {#if showLargePhoto}
    <div class="card-large-wrap">
      <a {href} onclick={openInReader} class="card-large-photo" tabindex="-1" aria-hidden="true">
        <img
          src={story.image}
          alt=""
          class="card-large-img"
          loading={lead ? 'eager' : 'lazy'}
          fetchpriority={lead ? 'high' : undefined}
          referrerpolicy="no-referrer"
          onerror={() => (imageFailed = true)}
        />
      </a>
    </div>
  {/if}
  </div>

  <div bind:this={moreMenuEl} popover="auto" class="card-more-menu" role="menu" onbeforetoggle={handleMenuToggle}>
    {#if !durable}
      <button
        type="button"
        class="more-menu-item"
        role="menuitem"
        onclick={() => runMenuAction(() => markReadWithAlign(cardEl ?? null))}
      >
        <Icon name="check" size={17} />
        <span>Mark Read</span>
      </button>
    {/if}
    <button
      type="button"
      class={['more-menu-item', inLater && 'is-active']}
      role="menuitem"
      onclick={() => runMenuAction(() => void appStore.toggleReadLater(story))}
    >
      <Icon name="bookmark" size={17} filled={inLater} />
      <span>{inLater ? 'Remove Read Later' : 'Read Later'}</span>
      {#if inLater}<span class="more-menu-check"><Icon name="check" size={15} /></span>{/if}
    </button>
    <button
      type="button"
      class={['more-menu-item', inVoice && 'is-active']}
      role="menuitem"
      onclick={() => runMenuAction(() => void appStore.toggleListenLater(story))}
    >
      <Icon name="headphones" size={17} filled={inVoice} />
      <span>{inVoice ? 'Remove Listen Later' : 'Listen Later'}</span>
      {#if inVoice}<span class="more-menu-check"><Icon name="check" size={15} /></span>{/if}
    </button>
    <button
      type="button"
      class={['more-menu-item', isSaved && 'is-active']}
      role="menuitem"
      onclick={() => runMenuAction(() => void appStore.toggleSaved(story))}
    >
      <Icon name="star" size={17} filled={isSaved} />
      <span>{isSaved ? 'Unsave' : 'Save'}</span>
      {#if isSaved}<span class="more-menu-check"><Icon name="check" size={15} /></span>{/if}
    </button>
  </div>
</article>

<style>
  /* Open editorial stream: hairline separator between stories, zero boxes or gradients. */
  .media-card {
    position: relative;
    display: flex;
    flex-direction: column;
    width: 100%;
    margin: 0;
    padding: 0;
    border: none;
    border-radius: 0;
    overflow: hidden;
    background: transparent;
    transition: background-color 150ms ease;
  }

  .card-swipe-content {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    width: 100%;
  }

  .media-card.is-swiping .card-swipe-content {
    background-color: var(--bg-canvas);
  }

  @media (prefers-reduced-motion: no-preference) {
    .card-swipe-content.is-settling {
      transition: transform 190ms cubic-bezier(0.2, 0.8, 0.2, 1);
    }

    .swipe-pill {
      transition:
        background-color 140ms ease,
        color 140ms ease,
        transform 140ms cubic-bezier(0.2, 0.8, 0.2, 1);
    }
  }

  .swipe-bg {
    position: absolute;
    inset: 0;
    z-index: 0;
    display: flex;
    align-items: center;
    padding-inline: 20px;
    background-color: var(--bg-subtle);
    pointer-events: none;
  }

  .swipe-bg.is-right {
    justify-content: flex-start;
  }

  .swipe-bg.is-left {
    justify-content: flex-end;
  }

  .swipe-pill {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    border-radius: 9999px;
    background-color: var(--bg-elevated);
    color: var(--text-3);
    transform: scale(0.9);
  }

  .swipe-bg.is-armed .swipe-pill {
    background-color: var(--accent);
    color: #fff;
    transform: scale(1);
  }

  .media-card::after {
    content: '';
    position: absolute;
    inset-inline: 14px;
    inset-block-end: 0;
    height: 1px;
    background-color: var(--story-divider);
    pointer-events: none;
    transition: opacity 150ms ease;
  }

  .media-card:last-of-type::after {
    display: none;
  }

  @media (min-width: 901px), (hover: hover) and (pointer: fine) {
    .media-card:hover {
      background: var(--bg-subtle);
      border-radius: 10px;
    }

    .media-card:hover::after,
    .media-card:has(+ :global(.media-card:hover))::after {
      opacity: 0;
    }

    .media-card:hover .card-thumb-img {
      transform: scale(1.03);
    }

    .triage-actions .act-btn:not(.active) {
      opacity: 0.38;
      transition: opacity 150ms ease, background-color 150ms ease, color 150ms ease;
    }

    .triage-actions .act-btn.active {
      opacity: 1;
    }

    .media-card:hover .triage-actions .act-btn:not(.active),
    .media-card:focus-within .triage-actions .act-btn:not(.active) {
      color: var(--text-2);
      opacity: 1;
    }

    .media-card:hover .triage-actions .act-btn.active,
    .media-card:focus-within .triage-actions .act-btn.active {
      opacity: 1;
    }

    .triage-actions .act-more-btn {
      display: none;
    }
  }

  @media (max-width: 900px) and (hover: none), (max-width: 900px) and (pointer: coarse) {
    .triage-actions .act-btn:not(.active) {
      color: var(--text-3);
      opacity: 0.82;
    }

    .triage-actions .act-desktop-only,
    .triage-actions .act-check {
      display: none;
    }
  }

  /* 2. Headline, excerpt & optional right-side small thumbnail */
  .social-repost-pill {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 12px 14px 0;
    font-size: calc(13px * var(--app-zoom, 1));
    font-weight: 550;
    color: var(--text-3);
  }

  .social-repost-pill + .card-meta {
    padding-block-start: 4px;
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
    font-size: calc(14px * var(--text-scale, 1) * var(--app-zoom, 1));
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
    font-weight: 550;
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
    font-size: calc(15px * var(--text-scale, 1) * var(--app-zoom, 1));
    line-height: 1.45;
    color: var(--text-2);
    display: -webkit-box;
    -webkit-line-clamp: 3;
    line-clamp: 3;
    -webkit-box-orient: vertical;
    overflow: hidden;
  }

  .card-body-row {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    padding: 2px 14px 14px;
    min-width: 0;
  }

  .media-card.has-large-photo .card-body-row {
    padding-block-end: 0;
  }

  /* Float small thumbnails inside flow-root so text wraps full-width underneath; overflow: clip avoids creating a BFC. */
  .media-card.has-thumb .card-body-row {
    display: flow-root;
  }

  .media-card.has-thumb .card-thumb {
    float: right;
    margin: 2px 0 6px 12px;
  }

  .media-card.has-thumb .card-copy {
    display: block;
  }

  .media-card.has-thumb .card-excerpt {
    margin-block-start: 6px;
    display: block;
    overflow: clip;
    -webkit-line-clamp: unset;
    line-clamp: unset;
    max-height: calc(var(--excerpt-lines, 4) * 1.5em + 0.1em);
  }

  .media-card.has-thumb .card-excerpt.is-social {
    margin-block-start: 0;
    max-height: calc(var(--social-excerpt-lines, 10) * 1.5em + 0.1em);
  }

  .media-card.has-thumb .card-merged-copy {
    display: block;
    overflow: clip;
    -webkit-line-clamp: unset;
    line-clamp: unset;
    max-height: calc(var(--excerpt-lines, 4) * 1.5em + 0.1em);
  }

  .media-card.has-thumb .social-parent-card {
    display: flow-root;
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
    width: 88px;
    height: 88px;
    border-radius: 10px;
    overflow: hidden;
    background-color: var(--bg-elevated);
  }

  .card-thumb::after,
  .card-large-photo::after {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: inherit;
    box-shadow: inset 0 0 0 1px var(--thumb-ring);
    pointer-events: none;
  }

  .card-thumb-img,
  .card-large-img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
    transition: transform 200ms cubic-bezier(0.2, 0.8, 0.2, 1);
  }

  /* Full-width 16:9 editorial picture spanning story left-to-right at the bottom of the card. */
  .card-large-wrap {
    padding: 10px 14px 14px;
  }

  .card-large-photo {
    position: relative;
    display: block;
    width: 100%;
    aspect-ratio: 16 / 9;
    border-radius: 12px;
    overflow: hidden;
    background-color: var(--bg-elevated);
  }

  .card-title {
    font-family: var(--font-reading);
    font-size: calc(20px * var(--title-scale, 1) * var(--app-zoom, 1));
    line-height: 1.32;
    font-weight: 550;
    color: var(--text-1);
    text-wrap: pretty;
    hanging-punctuation: first last;
    overflow-wrap: break-word;
  }

  @media (min-resolution: 1.5dppx) {
    .card-title {
      letter-spacing: -0.012em;
    }
  }

  .card-excerpt {
    font-family: var(--font-reading);
    font-size: calc(17px * var(--text-scale, 1) * var(--app-zoom, 1));
    line-height: var(--preview-line-height, 1.5);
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
    font-size: calc(17px * var(--title-scale, 1) * var(--app-zoom, 1));
    font-weight: 550;
    color: var(--text-1);
  }

  .card-merged-copy {
    font-family: var(--font-reading);
    font-size: calc(17px * var(--text-scale, 1) * var(--app-zoom, 1));
    line-height: var(--preview-line-height, 1.5);
    color: var(--text-2);
    hanging-punctuation: first last;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: var(--excerpt-lines, 4);
    line-clamp: var(--excerpt-lines, 4);
    overflow: hidden;
  }

  .merged-title {
    font-size: calc(17px * var(--title-scale, 1) * var(--app-zoom, 1));
    font-weight: 550;
    color: var(--text-1);
  }

  .merged-excerpt {
    font-weight: 400;
    color: var(--text-2);
  }

  /* Single compact top header: source · time left; desktop shows 4 icons (✓ furthest right), mobile shows ✓ + •••. */
  .card-meta {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 10px 6.5px 4px 14px;
    min-width: 0;
  }

  .source-meta {
    flex: 1 1 auto;
    display: flex;
    align-items: center;
    gap: 7px;
    font-size: calc(15px * var(--text-scale, 1) * var(--app-zoom, 1));
    color: var(--text-3);
    min-width: 0;
  }

  /* Snap font sizes to integer pixels only on 1x monitors for crisp ClearType rendering. */
  @media (max-resolution: 1.25dppx) {
    .social-repost-pill {
      font-size: round(nearest, calc(13px * var(--app-zoom, 1)), 1px);
    }

    .social-parent-header {
      font-size: round(nearest, calc(14px * var(--text-scale, 1) * var(--app-zoom, 1)), 1px);
    }

    .social-parent-text {
      font-size: round(nearest, calc(15px * var(--text-scale, 1) * var(--app-zoom, 1)), 1px);
    }

    .card-title {
      font-size: round(nearest, calc(20px * var(--title-scale, 1) * var(--app-zoom, 1)), 1px);
    }

    .card-excerpt,
    .card-merged-copy {
      font-size: round(nearest, calc(17px * var(--text-scale, 1) * var(--app-zoom, 1)), 1px);
    }

    .social-lead,
    .merged-title {
      font-size: round(nearest, calc(17px * var(--title-scale, 1) * var(--app-zoom, 1)), 1px);
    }

    .source-meta {
      font-size: round(nearest, calc(14px * var(--text-scale, 1) * var(--app-zoom, 1)), 1px);
    }
  }

  .source-icon {
    width: 19px;
    height: 19px;
    border-radius: 4px;
    object-fit: cover;
    flex-shrink: 0;
  }

  .source-dot {
    width: 15px;
    height: 15px;
    border-radius: 4px;
    background-color: var(--accent);
    flex-shrink: 0;
  }

  .meta-text {
    flex: 1 1 auto;
    display: flex;
    flex-direction: row;
    align-items: baseline;
    gap: 5px;
    min-width: 0;
  }

  .source-name {
    font-weight: 550;
    line-height: 1.25;
    color: var(--text-2);
    max-width: 100%;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .source-sep {
    color: var(--text-3);
    opacity: 0.65;
    flex-shrink: 0;
  }

  .source-time {
    font-size: 0.92em;
    line-height: 1.25;
    color: var(--text-3);
    white-space: nowrap;
    flex-shrink: 0;
    font-variant-numeric: tabular-nums;
  }

  .triage-actions {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }

  .act-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 34px;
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

  @media (min-width: 901px), (hover: hover) and (pointer: fine) {
    .card-meta {
      padding: 10px 5.5px 4px 14px;
    }

    .source-meta {
      font-size: calc(14px * var(--text-scale, 1) * var(--app-zoom, 1));
    }

    .source-icon {
      width: 18px;
      height: 18px;
    }

    .source-dot {
      width: 14px;
      height: 14px;
    }

    .triage-actions .act-btn {
      width: 34px;
      height: 32px;
    }

    .triage-actions .act-check :global(svg) {
      width: 18px;
      height: 18px;
    }
  }

  @media (min-width: 901px) and (max-resolution: 1.25dppx),
    (hover: hover) and (pointer: fine) and (max-resolution: 1.25dppx) {
    .source-meta {
      font-size: round(nearest, calc(14px * var(--text-scale, 1) * var(--app-zoom, 1)), 1px);
    }
  }

  /* Native top-layer popover menu for mobile ••• actions */
  .card-more-menu {
    position: fixed;
    inset: auto;
    margin: 0;
    padding: 6px;
    width: 196px;
    border-radius: 14px;
    border: 1px solid rgba(0, 0, 0, 0.08);
    background-color: rgba(255, 255, 255, 0.94);
    color: #111827;
    box-shadow: 0 14px 40px rgba(0, 0, 0, 0.16), inset 0 0.5px 0 rgba(255, 255, 255, 0.95);
    -webkit-backdrop-filter: blur(24px) saturate(180%);
    backdrop-filter: blur(24px) saturate(180%);
    opacity: 0;
    transform: translateY(-4px) scale(0.97);
    transition:
      display,
      overlay,
      opacity cubic-bezier(0.2, 0.8, 0.2, 1),
      transform cubic-bezier(0.2, 0.8, 0.2, 1);
    transition-duration: 150ms;
    transition-behavior: allow-discrete;
  }

  :global(:root.dark) .card-more-menu {
    border: 1px solid rgba(255, 255, 255, 0.14);
    background-color: rgba(28, 28, 32, 0.94);
    color: #f5f5f7;
    box-shadow: 0 18px 48px rgba(0, 0, 0, 0.62), inset 0 0.5px 0 rgba(255, 255, 255, 0.14);
  }

  :global(:root.sepia) .card-more-menu {
    border: 1px solid rgba(44, 36, 27, 0.14);
    background-color: rgba(244, 239, 230, 0.96);
    color: #2c241b;
    box-shadow: 0 18px 48px rgba(44, 36, 27, 0.18), inset 0 0.5px 0 rgba(255, 250, 240, 0.7);
  }

  @media (prefers-color-scheme: dark) {
    :global(:root:not(.light):not(.sepia)) .card-more-menu {
      border: 1px solid rgba(255, 255, 255, 0.14);
      background-color: rgba(28, 28, 32, 0.94);
      color: #f5f5f7;
      box-shadow: 0 18px 48px rgba(0, 0, 0, 0.62), inset 0 0.5px 0 rgba(255, 255, 255, 0.14);
    }
  }

  .card-more-menu:popover-open {
    display: flex;
    flex-direction: column;
    gap: 2px;
    opacity: 1;
    transform: translateY(0) scale(1);
  }

  @starting-style {
    .card-more-menu:popover-open {
      opacity: 0;
      transform: translateY(-4px) scale(0.97);
    }
  }

  .more-menu-item {
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;
    min-height: 42px;
    padding: 0 12px;
    border-radius: 10px;
    font-size: 15px;
    font-weight: 500;
    color: inherit;
    text-align: start;
  }

  .more-menu-item:hover,
  .more-menu-item:active {
    background-color: rgba(120, 120, 128, 0.16);
  }

  .more-menu-item.is-active {
    color: var(--accent);
    font-weight: 600;
  }

  .more-menu-check {
    margin-inline-start: auto;
    display: inline-flex;
    color: var(--accent);
  }
</style>
