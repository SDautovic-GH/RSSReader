<script lang="ts">
  import { onMount } from 'svelte';
  import Icon from './Icon.svelte';
  import { isBlueskyFeed } from '../engine/clientFeeds';
  import {
    cleanAuthor,
    formatRelativeTime,
    getHostname,
    isSafeHttpUrl,
    safeSetHTML,
  } from '../lib/sanitize';
  import {
    cleanStoryBody,
    imgDedupKey,
    isNewsletterStory,
    promoteLazyImageAttrs,
  } from '../lib/tidyArticle';
  import { appStore } from '../state/app.svelte';
  import type { Story } from '../types';

  interface Props {
    story: Story;
  }

  let { story }: Props = $props();

  let readerEl: HTMLElement | undefined = $state();
  let bodyEl: HTMLDivElement | undefined = $state();
  let lightboxEl: HTMLDialogElement | undefined = $state();
  let lightboxImgEl: HTMLImageElement | undefined = $state();
  let lightboxSrc = $state('');
  let lightboxAlt = $state('');
  let lightboxScale = $state(1);
  let lightboxTx = $state(0);
  let lightboxTy = $state(0);
  let lightboxDragging = $state(false);
  let lightboxOpenedAt = 0;
  let lastTapTime = 0;
  let lastTapX = 0;
  let lastTapY = 0;
  const activePointers = new Map<number, { x: number; y: number }>();
  let dragPointerId: number | null = null;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragOriginTx = 0;
  let dragOriginTy = 0;
  let didDrag = false;
  let isPinching = false;
  let pinchStartDist = 0;
  let pinchStartScale = 1;
  let pinchStartMidX = 0;
  let pinchStartMidY = 0;
  let pinchStartTx = 0;
  let pinchStartTy = 0;
  let suppressClickUntil = 0;
  let leadFailed = $state(false);
  let bodyHasMedia = $state(false);
  let bodyMediaChecked = $state(true);
  let swipeAnim = $state<'next' | 'prev' | null>(null);
  let swipeTimer: ReturnType<typeof setTimeout> | null = null;

  const LIGHTBOX_ZOOM = 2.5;
  const LIGHTBOX_MAX_ZOOM = 5;
  const LIGHTBOX_PINCH_MAX_ZOOM = 8;
  const DOUBLE_TAP_MS = 350;
  const DOUBLE_TAP_DIST = 48;

  function resetLightboxTransform(): void {
    lightboxScale = 1;
    lightboxTx = 0;
    lightboxTy = 0;
    lightboxDragging = false;
    activePointers.clear();
    dragPointerId = null;
    isPinching = false;
    didDrag = false;
  }

  function clampLightboxPan(tx: number, ty: number, scale: number): { x: number; y: number } {
    const imgW = lightboxImgEl?.offsetWidth || 0;
    const imgH = lightboxImgEl?.offsetHeight || 0;
    const maxX = Math.max(0, (imgW * scale - window.innerWidth) / 2);
    const maxY = Math.max(0, (imgH * scale - window.innerHeight) / 2);
    return {
      x: Math.max(-maxX, Math.min(maxX, tx)),
      y: Math.max(-maxY, Math.min(maxY, ty)),
    };
  }

  // Wide screenshots fit-to-width render tiny on phones; zoom until the image fills the viewport height.
  function targetLightboxScale(): number {
    const h = lightboxImgEl?.offsetHeight || 0;
    const fillHeight = h > 0 ? window.innerHeight / h : 1;
    return Math.min(LIGHTBOX_MAX_ZOOM, Math.max(LIGHTBOX_ZOOM, fillHeight));
  }

  function toggleLightboxZoomAt(clientX: number, clientY: number): void {
    if (lightboxScale > 1.02) {
      resetLightboxTransform();
      return;
    }
    const target = targetLightboxScale();
    const dx = clientX - window.innerWidth / 2;
    const dy = clientY - window.innerHeight / 2;
    const next = clampLightboxPan(-dx * (target - 1), -dy * (target - 1), target);
    lightboxScale = target;
    lightboxTx = next.x;
    lightboxTy = next.y;
  }

  function beginPinchFromActivePointers(): void {
    const pts = Array.from(activePointers.values());
    if (pts.length < 2) return;
    const [p1, p2] = pts;
    pinchStartDist = Math.max(1, Math.hypot(p2.x - p1.x, p2.y - p1.y));
    pinchStartScale = lightboxScale;
    pinchStartMidX = (p1.x + p2.x) / 2;
    pinchStartMidY = (p1.y + p2.y) / 2;
    pinchStartTx = lightboxTx;
    pinchStartTy = lightboxTy;
    isPinching = true;
    lightboxDragging = true;
    didDrag = true;
    dragPointerId = null;
  }

  function openLightbox(src: string, alt: string, clientX = 0, clientY = 0): void {
    if (!src) return;
    resetLightboxTransform();
    lightboxSrc = src;
    lightboxAlt = alt;
    const now = Date.now();
    lightboxOpenedAt = now;
    // Seed tap tracking from the opening click/tap so a quick double-tap/click on a Reader image zooms in immediately.
    lastTapTime = now;
    lastTapX = clientX || window.innerWidth / 2;
    lastTapY = clientY || window.innerHeight / 2;
    lightboxEl?.showModal();
  }

  function closeLightbox(): void {
    lightboxEl?.close();
  }

  function handleLightboxPointerDown(e: PointerEvent): void {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    (e.currentTarget as HTMLElement | null)?.setPointerCapture?.(e.pointerId);

    if (activePointers.size >= 2) {
      beginPinchFromActivePointers();
      return;
    }

    if (lightboxScale > 1.02) {
      dragPointerId = e.pointerId;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      dragOriginTx = lightboxTx;
      dragOriginTy = lightboxTy;
      didDrag = false;
      lightboxDragging = true;
    } else {
      dragPointerId = null;
      didDrag = false;
    }
  }

  function handleLightboxPointerMove(e: PointerEvent): void {
    if (!activePointers.has(e.pointerId)) return;
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (isPinching && activePointers.size >= 2) {
      const [p1, p2] = Array.from(activePointers.values());
      const dist = Math.max(1, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      const midX = (p1.x + p2.x) / 2;
      const midY = (p1.y + p2.y) / 2;
      const nextScale = Math.max(
        1,
        Math.min(LIGHTBOX_PINCH_MAX_ZOOM, pinchStartScale * (dist / pinchStartDist)),
      );
      const cx = window.innerWidth / 2;
      const cy = window.innerHeight / 2;
      const ratio = nextScale / pinchStartScale;
      const rawTx = midX - cx - (pinchStartMidX - cx - pinchStartTx) * ratio;
      const rawTy = midY - cy - (pinchStartMidY - cy - pinchStartTy) * ratio;
      const clamped = clampLightboxPan(rawTx, rawTy, nextScale);
      lightboxScale = nextScale;
      lightboxTx = clamped.x;
      lightboxTy = clamped.y;
      return;
    }

    if (dragPointerId !== e.pointerId || !lightboxDragging) return;
    const dx = e.clientX - dragStartX;
    const dy = e.clientY - dragStartY;
    if (!didDrag && Math.hypot(dx, dy) > 6) {
      didDrag = true;
    }
    const next = clampLightboxPan(dragOriginTx + dx, dragOriginTy + dy, lightboxScale);
    lightboxTx = next.x;
    lightboxTy = next.y;
  }

  function handleLightboxPointerUp(e: PointerEvent): void {
    const wasPinching = isPinching;
    const wasDragging = didDrag;
    activePointers.delete(e.pointerId);
    (e.currentTarget as HTMLElement | null)?.releasePointerCapture?.(e.pointerId);

    if (wasPinching) {
      suppressClickUntil = Date.now() + 250;
      if (activePointers.size === 1) {
        // Seamlessly continue panning with the remaining finger so the image never jumps.
        const [remainingId, remainingPt] = Array.from(activePointers.entries())[0];
        isPinching = false;
        dragPointerId = remainingId;
        dragStartX = remainingPt.x;
        dragStartY = remainingPt.y;
        dragOriginTx = lightboxTx;
        dragOriginTy = lightboxTy;
        didDrag = true;
        lightboxDragging = lightboxScale > 1.02;
      } else if (activePointers.size === 0) {
        isPinching = false;
        dragPointerId = null;
        lightboxDragging = false;
        didDrag = false;
        if (lightboxScale <= 1.02) resetLightboxTransform();
      }
      return;
    }

    if (dragPointerId === e.pointerId) {
      dragPointerId = null;
      lightboxDragging = false;
    }

    if ((e.pointerType === 'mouse' && e.button !== 0) || wasDragging) {
      suppressClickUntil = Date.now() + 200;
      didDrag = false;
      return;
    }

    const onImage = e.target === lightboxImgEl;
    if (!onImage) return;

    const now = Date.now();
    if (
      now - lastTapTime < DOUBLE_TAP_MS &&
      Math.hypot(e.clientX - lastTapX, e.clientY - lastTapY) < DOUBLE_TAP_DIST
    ) {
      toggleLightboxZoomAt(e.clientX, e.clientY);
      lastTapTime = 0;
    } else {
      lastTapTime = now;
      lastTapX = e.clientX;
      lastTapY = e.clientY;
    }
  }

  function handleLightboxPointerCancel(e: PointerEvent): void {
    activePointers.delete(e.pointerId);
    (e.currentTarget as HTMLElement | null)?.releasePointerCapture?.(e.pointerId);
    if (activePointers.size < 2) {
      isPinching = false;
    }
    if (activePointers.size === 0) {
      dragPointerId = null;
      lightboxDragging = false;
      didDrag = false;
      if (lightboxScale <= 1.02) resetLightboxTransform();
    } else if (dragPointerId === e.pointerId) {
      dragPointerId = null;
      lightboxDragging = false;
    }
  }

  function handleLightboxBackdropClick(e: MouseEvent): void {
    const now = Date.now();
    if (now - lightboxOpenedAt < DOUBLE_TAP_MS || now < suppressClickUntil) return;
    if (e.target === e.currentTarget || e.target === lightboxEl) {
      closeLightbox();
    }
  }

  function triggerSwipeAnim(dir: 'next' | 'prev'): void {
    if (swipeTimer) clearTimeout(swipeTimer);
    swipeAnim = null;
    requestAnimationFrame(() => {
      swipeAnim = dir;
      swipeTimer = setTimeout(() => {
        swipeAnim = null;
        swipeTimer = null;
      }, 220);
    });
  }

  $effect(() => {
    void story.link;
    leadFailed = false;
  });

  const href = $derived(isSafeHttpUrl(story.link) ? story.link : '#');
  const host = $derived(getHostname(story.link));
  const displayAuthor = $derived(cleanAuthor(story.author));
  const favicon = $derived(appStore.getFavicon(story));
  const inLater = $derived(appStore.isReadLater(story.link));
  const isSaved = $derived(appStore.isSaved(story.link));
  const inVoice = $derived(appStore.isInVoiceQueue(story.link));
  const isRead = $derived(appStore.isStoryReadLink(story.link));
  const isNewsletter = $derived(isNewsletterStory(story));
  const feedCategory = $derived(appStore.getFeedCategory(story));
  const isSocial = $derived(
    isBlueskyFeed(story.feedUrl) ||
      isBlueskyFeed(story.link) ||
      /mastodon\.|\/@[^/]+\/\d+|threads\.net|micro\.blog/i.test(story.link || '') ||
      /fediverse|mastodon|bluesky|social/i.test(`${story.category || ''} ${feedCategory}`),
  );

  const READER_ELEMENTS = [
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'a', 'img', 'picture', 'figure', 'figcaption',
    'blockquote', 'ul', 'ol', 'li', 'pre', 'code', 'table', 'thead', 'tbody', 'tfoot',
    'caption', 'colgroup', 'col', 'tr', 'th', 'td', 'hr', 'br', 'strong', 'em', 'b', 'i',
    'u', 's', 'sup', 'sub', 'span', 'div', 'article', 'section', 'main', 'header', 'footer',
    'aside', 'center', 'small', 'mark', 'time', 'abbr', 'cite', 'q', 'dl', 'dt', 'dd',
    'details', 'summary', 'video', 'audio', 'source',
  ];
  const READER_ATTRIBUTES = [
    'href', 'target', 'rel', 'src', 'srcset', 'sizes', 'media', 'alt', 'title', 'class',
    'width', 'height', 'loading', 'referrerpolicy', 'controls', 'poster', 'type', 'colspan', 'rowspan',
  ];

  // Auto-hide the floating mobile Reader bars while scrolling down and restore on scroll up, near top, or at the end.
  onMount(() => {
    appStore.readerChromeTucked = false;
    const scroller = document.querySelector<HTMLElement>('.content-scroll');
    if (!scroller) return () => { appStore.readerChromeTucked = false; };
    let lastY = scroller.scrollTop;

    const onScroll = () => {
      const y = scroller.scrollTop;
      const maxScroll = scroller.scrollHeight - scroller.clientHeight;
      if (maxScroll < 80 || y < 60 || y >= maxScroll - 40) {
        appStore.readerChromeTucked = false;
        lastY = y;
        return;
      }
      const delta = y - lastY;
      if (delta > 8) {
        appStore.readerChromeTucked = true;
        lastY = y;
      } else if (delta < -8) {
        appStore.readerChromeTucked = false;
        lastY = y;
      }
    };

    scroller.addEventListener('scroll', onScroll, { passive: true });

    let sx = 0;
    let sy = 0;
    let st = 0;
    let tracking = false;
    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1 || lightboxEl?.open) {
        tracking = false;
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target?.closest('table, pre, code, .reader-toolbar')) {
        tracking = false;
        return;
      }
      const x = e.touches[0].clientX;
      // Leave 24px edges free for iOS Safari's native back/forward swipe gesture.
      if (x < 24 || x > window.innerWidth - 24) {
        tracking = false;
        return;
      }
      sx = x;
      sy = e.touches[0].clientY;
      st = Date.now();
      tracking = true;
    };
    const onTouchEnd = (e: TouchEvent) => {
      if (!tracking || !e.changedTouches.length) {
        tracking = false;
        return;
      }
      tracking = false;
      const t = e.changedTouches[0];
      const dx = t.clientX - sx;
      const dy = t.clientY - sy;
      const dt = Date.now() - st;
      if (Math.abs(dx) >= 64 && Math.abs(dx) > Math.abs(dy) * 1.5 && (dt < 650 || Math.abs(dx) >= 100)) {
        if (dx < 0) {
          if (appStore.navigateReader(1)) triggerSwipeAnim('next');
          else appStore.notify('Last story');
        } else {
          if (appStore.navigateReader(-1)) triggerSwipeAnim('prev');
          else appStore.notify('First story');
        }
      }
    };
    const onTouchCancel = () => {
      tracking = false;
    };
    readerEl?.addEventListener('touchstart', onTouchStart, { passive: true });
    readerEl?.addEventListener('touchend', onTouchEnd, { passive: true });
    readerEl?.addEventListener('touchcancel', onTouchCancel, { passive: true });

    return () => {
      scroller.removeEventListener('scroll', onScroll);
      readerEl?.removeEventListener('touchstart', onTouchStart);
      readerEl?.removeEventListener('touchend', onTouchEnd);
      readerEl?.removeEventListener('touchcancel', onTouchCancel);
      if (swipeTimer) clearTimeout(swipeTimer);
      appStore.readerChromeTucked = false;
    };
  });

  $effect(() => {
    const html = story.body;
    const target = bodyEl;
    if (!target || !html) {
      bodyHasMedia = false;
      bodyMediaChecked = true;
      return;
    }

    let cancelled = false;
    bodyMediaChecked = false;
    const preparedHtml = promoteLazyImageAttrs(html, story.link);
    void safeSetHTML(target, preparedHtml, {
      elements: READER_ELEMENTS,
      attributes: READER_ATTRIBUTES,
    }).then(async () => {
      if (cancelled || !target.isConnected) return;
      cleanStoryBody(target, story, isNewsletter);
      const runProbe = async () => {
        const hasMedia = await probeBodyMedia(target, story.image || '');
        if (cancelled) return;
        bodyHasMedia = hasMedia;
        bodyMediaChecked = true;
      };
      target.querySelectorAll('img').forEach((img) => {
        img.addEventListener('error', () => {
          img.setAttribute('data-broken', '1');
          const fig = img.closest('figure');
          if (fig && !fig.querySelector('img:not([data-broken])')) fig.remove();
          else img.remove();
          // Re-check so the feed's lead image can fall back if the body hero image fails to load.
          void runProbe();
        });
        img.addEventListener('click', (e) => {
          const src = img.currentSrc || img.src;
          openLightbox(src, img.alt || '', e.clientX, e.clientY);
        });
      });
      await runProbe();
    });

    return () => {
      cancelled = true;
    };
  });

  // Related-story thumbnails and icons are not article imagery; only a matching photo
  // or a substantial image near the top of the body replaces the feed's lead image.
  const MIN_BODY_IMAGE_WIDTH = 300;
  const LEAD_IMAGE_MAX_PROSE_CHARS = 250;

  function textCharsBefore(root: HTMLElement, el: Element): number {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let total = 0;
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (node.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) {
        total += (node.textContent || '').trim().length;
        if (total > LEAD_IMAGE_MAX_PROSE_CHARS) return total;
      } else {
        break;
      }
    }
    return total;
  }

  function imgCandidateUrls(img: HTMLImageElement): string[] {
    const urls: string[] = [];
    const primary = img.currentSrc || img.getAttribute('src') || '';
    if (primary && !primary.startsWith('data:')) urls.push(primary);
    const srcset = img.getAttribute('srcset') || '';
    for (const part of srcset.split(',')) {
      const u = part.trim().split(/\s+/)[0];
      if (u && !u.startsWith('data:')) urls.push(u);
    }
    const picture = img.closest('picture');
    if (picture) {
      picture.querySelectorAll('source[srcset]').forEach((source) => {
        for (const part of (source.getAttribute('srcset') || '').split(',')) {
          const u = part.trim().split(/\s+/)[0];
          if (u && !u.startsWith('data:')) urls.push(u);
        }
      });
    }
    return urls;
  }

  async function probeBodyMedia(root: HTMLElement, leadImage: string): Promise<boolean> {
    if (root.querySelector('video')) return true;
    const leadKey = leadImage ? imgDedupKey(leadImage) : '';
    const imgs = Array.from(root.querySelectorAll<HTMLImageElement>('img:not([data-broken])'));
    const candidates: Array<{ img: HTMLImageElement; src: string }> = [];

    for (const img of imgs) {
      if (img.complete && img.naturalWidth === 0 && img.currentSrc) continue;
      const urls = imgCandidateUrls(img);
      const src = urls[0] || '';
      if (!src) continue;
      const matchesLead =
        leadKey.length > 6 && urls.some((u) => imgDedupKey(u) === leadKey);
      const isNearTop = textCharsBefore(root, img) <= LEAD_IMAGE_MAX_PROSE_CHARS;
      if (!matchesLead && !isNearTop) continue;

      if (img.complete && img.naturalWidth >= MIN_BODY_IMAGE_WIDTH) return true;
      if (img.complete && img.naturalWidth > 0) continue;
      candidates.push({ img, src });
      if (candidates.length >= 6) break;
    }

    if (!candidates.length) return false;

    return new Promise<boolean>((resolve) => {
      let settled = false;
      let remaining = candidates.length;
      const done = (val: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(val);
      };
      // Fail-open to showing the feed's lead image on slow mobile connections instead of hiding all imagery.
      const timer = setTimeout(() => done(false), 3000);
      for (const { src } of candidates) {
        const probe = new Image();
        probe.referrerPolicy = 'no-referrer';
        probe.onload = () => {
          if (probe.naturalWidth >= MIN_BODY_IMAGE_WIDTH) done(true);
          else if (--remaining === 0) done(false);
        };
        probe.onerror = () => {
          if (--remaining === 0) done(false);
        };
        probe.src = src;
      }
    });
  }

  const dateText = $derived.by(() => {
    if (!story.publishedAt) return '';
    const rel = formatRelativeTime(story.publishedAt);
    const full = new Date(story.publishedAt).toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
    return rel ? `${full} · ${rel}` : full;
  });

  const showLeadImage = $derived(
    appStore.showImages && isSafeHttpUrl(story.image) && !leadFailed && bodyMediaChecked && !bodyHasMedia,
  );
</script>

<article
  bind:this={readerEl}
  class={['reader-view', swipeAnim === 'next' && 'slide-next', swipeAnim === 'prev' && 'slide-prev']}
>
  <div class={['reader-toolbar', appStore.readerChromeTucked && 'is-tucked']}>
    <button
      type="button"
      class="back-btn"
      onclick={() => appStore.closeStory()}
      aria-label="Back"
      title="Back"
    >
      <Icon name="arrow-left" size={20} />
      <span class="back-label">Back</span>
    </button>

    <div class="reader-actions" role="toolbar" aria-label="Story actions">
      <button
        type="button"
        class={['tool-btn', !isRead && 'is-on']}
        aria-label={isRead ? 'Mark unread' : 'Mark read'}
        aria-pressed={!isRead}
        title={isRead ? 'Mark unread (r)' : 'Mark read (r)'}
        onclick={() => void appStore.toggleStoryRead(story)}
      >
        <Icon name="unread-dot" size={17} filled={!isRead} />
      </button>
      <button
        type="button"
        class={['tool-btn', inLater && 'is-on']}
        aria-label={inLater ? 'Remove from Read Later' : 'Read Later'}
        aria-pressed={inLater}
        title={inLater ? 'Remove from Read Later' : 'Read Later'}
        onclick={() => void appStore.toggleReadLater(story)}
      >
        <Icon name="bookmark" size={17} filled={inLater} />
      </button>
      <button
        type="button"
        class={['tool-btn', inVoice && 'is-on']}
        aria-label={inVoice ? 'Remove from Listen Later' : 'Listen Later'}
        aria-pressed={inVoice}
        title={inVoice ? 'Remove from Listen Later' : 'Listen Later'}
        onclick={() => void appStore.toggleListenLater(story)}
      >
        <Icon name="headphones" size={17} filled={inVoice} />
      </button>
      <button
        type="button"
        class={['tool-btn', isSaved && 'is-on']}
        aria-label={isSaved ? 'Unsave' : 'Save'}
        aria-pressed={isSaved}
        title={isSaved ? 'Unsave' : 'Save'}
        onclick={() => void appStore.toggleSaved(story)}
      >
        <Icon name="star" size={17} filled={isSaved} />
      </button>
      <a
        {href}
        target="_blank"
        rel="noopener noreferrer"
        class="tool-btn"
        aria-label="Open original article"
        title="Open original"
      >
        <Icon name="external" size={16} />
      </a>
    </div>
  </div>

  <div class="reader-article">
    <div class={['reader-meta', isSocial && 'is-social-meta']}>
      {#if appStore.showSourceIcons && favicon}
        <img src={favicon} alt="" class="meta-icon" referrerpolicy="no-referrer" />
      {/if}
      <span class="meta-source">{story.source || host}</span>
      {#if displayAuthor && displayAuthor !== story.source}
        <span class="meta-sep">·</span>
        <span>{displayAuthor}</span>
      {/if}
      {#if dateText}
        <span class="meta-sep">·</span>
        <span>{dateText}</span>
      {/if}
    </div>

    {#if !isSocial && story.title}
      <h1 class="reader-title">
        <a {href} target="_blank" rel="noopener noreferrer">{story.title}</a>
      </h1>
    {/if}

    {#if appStore.extractingStory}
      <p class="extract-note">Loading full article…</p>
    {/if}

    <div class="reader-body-surface">
      {#if showLeadImage}
        <figure class="lead-figure">
          <button
            type="button"
            class="lead-img-btn"
            aria-label="View image"
            onclick={(e) => openLightbox(story.image || '', story.title || '', e.clientX, e.clientY)}
          >
            <img
              src={story.image}
              alt={story.title || ''}
              class="lead-img"
              referrerpolicy="no-referrer"
              onerror={() => (leadFailed = true)}
            />
          </button>
        </figure>
      {/if}

      {#if story.body}
        <div bind:this={bodyEl} class={['reader-prose', isNewsletter && 'is-newsletter']}></div>
      {:else if story.excerpt}
        <div class="reader-prose">
          <p>{story.excerpt}</p>
        </div>
      {/if}
    </div>

    <div class="reader-footer-actions">
      <button
        type="button"
        class="footer-back-btn"
        onclick={() => appStore.closeStory()}
        aria-label="Back"
      >
        <Icon name="arrow-left" size={16} />
        <span>Back</span>
      </button>
    </div>
  </div>
</article>

<dialog
  bind:this={lightboxEl}
  class="lightbox"
  aria-label="Image viewer"
  closedby="any"
  onclose={resetLightboxTransform}
  onclick={handleLightboxBackdropClick}
>
  <button
    type="button"
    class="lightbox-close"
    onclick={closeLightbox}
    aria-label="Close image"
    title="Close"
  >
    <Icon name="x" size={22} />
  </button>
  {#if lightboxSrc}
    <div
      class={['lightbox-stage', lightboxScale > 1.02 && 'is-zoomed', lightboxDragging && 'is-dragging']}
      role="presentation"
      onclick={handleLightboxBackdropClick}
      onpointerdown={handleLightboxPointerDown}
      onpointermove={handleLightboxPointerMove}
      onpointerup={handleLightboxPointerUp}
      onpointercancel={handleLightboxPointerCancel}
    >
      <img
        bind:this={lightboxImgEl}
        src={lightboxSrc}
        alt={lightboxAlt}
        class={['lightbox-img', lightboxScale > 1.02 && 'is-zoomed', lightboxDragging && 'is-dragging']}
        style:transform={`translate3d(${lightboxTx}px, ${lightboxTy}px, 0) scale(${lightboxScale})`}
        referrerpolicy="no-referrer"
        draggable="false"
      />
    </div>
  {/if}
</dialog>

<style>
  .reader-view {
    display: flex;
    flex-direction: column;
    min-height: 100%;
    max-width: 100%;
    overflow-x: clip;
  }

  @keyframes reader-slide-next {
    from {
      opacity: 0.72;
      transform: translate3d(16px, 0, 0);
    }
    to {
      opacity: 1;
      transform: translate3d(0, 0, 0);
    }
  }

  @keyframes reader-slide-prev {
    from {
      opacity: 0.72;
      transform: translate3d(-16px, 0, 0);
    }
    to {
      opacity: 1;
      transform: translate3d(0, 0, 0);
    }
  }

  .reader-view.slide-next {
    animation: reader-slide-next 180ms ease-out;
  }

  .reader-view.slide-prev {
    animation: reader-slide-prev 180ms ease-out;
  }

  @media (prefers-reduced-motion: reduce) {
    .reader-view.slide-next,
    .reader-view.slide-prev {
      animation: none;
    }
  }

  .reader-toolbar {
    position: sticky;
    inset-block-start: var(--header-h);
    z-index: 15;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 14px 10px;
    margin-block-end: 14px;
    background-color: var(--bg-canvas);
    border-block-end: 1px solid var(--hairline);
  }

  .back-btn {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-height: 36px;
    padding: 4px 10px 4px 4px;
    border-radius: var(--radius-pill);
    font-size: 15px;
    font-weight: 600;
    color: var(--accent);
  }

  .back-btn:hover {
    background-color: var(--accent-soft);
  }

  .reader-actions {
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .tool-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    min-width: 34px;
    height: 34px;
    padding-inline: 6px;
    border-radius: var(--radius-pill);
    color: var(--text-3);
  }

  .tool-btn:hover {
    background-color: var(--bg-subtle);
    color: var(--text-1);
  }

  .tool-btn.is-on {
    color: var(--accent);
    background-color: var(--accent-soft);
  }

  /* Mobile: floating Liquid Glass Back circle + Action capsule (mirroring Build 804) */
  @media (max-width: 900px) and (hover: none), (max-width: 900px) and (pointer: coarse) {
    .reader-toolbar {
      position: fixed;
      inset-block-start: max(10px, calc(env(safe-area-inset-top, 0px) + 4px));
      inset-inline: 14px;
      z-index: 48;
      padding: 0;
      margin: 0;
      background-color: transparent;
      border: none;
      pointer-events: none;
      transition: transform 0.25s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.2s ease;
    }

    .reader-toolbar.is-tucked {
      transform: translate3d(0, calc(-100% - env(safe-area-inset-top, 0px) - 24px), 0);
      opacity: 0;
    }

    .back-btn,
    .reader-actions {
      pointer-events: auto;
      display: inline-flex;
      align-items: center;
      height: 42px;
      border-radius: 9999px;
      background-color: var(--reader-pill-bg);
      border: 0.5px solid var(--reader-pill-border);
      box-shadow: var(--reader-pill-shadow);
      -webkit-backdrop-filter: blur(20px) saturate(180%);
      backdrop-filter: blur(20px) saturate(180%);
      -webkit-transform: translate3d(0, 0, 0);
      transform: translate3d(0, 0, 0);
      will-change: transform, backdrop-filter;
      color: var(--glass-btn-color);
    }

    .back-btn {
      width: 42px;
      padding: 0;
      justify-content: center;
      color: var(--glass-btn-color);
    }

    .back-btn:hover {
      background-color: var(--reader-pill-bg);
    }

    .back-btn:active {
      background-color: var(--glass-tap-bg);
      transform: scale(0.95);
    }

    .back-label {
      display: none;
    }

    .reader-actions {
      padding: 3px;
      gap: 3px;
    }

    .tool-btn {
      width: 35px;
      min-width: 35px;
      height: 35px;
      padding: 0;
      color: inherit;
    }

    .tool-btn:hover {
      background-color: transparent;
      color: inherit;
    }

    .tool-btn.is-on {
      color: var(--reader-btn-on-color);
      background-color: var(--reader-btn-on-bg);
    }

    .tool-btn:active {
      background-color: var(--glass-tap-bg);
      transform: scale(0.95);
    }

    .reader-article {
      padding-inline: 16px;
      padding-block-start: calc(58px + env(safe-area-inset-top, 0px));
    }
  }

  .reader-article {
    max-width: var(--reader-max-w, 704px);
    width: 100%;
    margin-inline: auto;
    padding-block-end: 48px;
    overflow-x: clip;
  }

  .reader-meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    font-size: calc(13.5px * var(--app-zoom, 1));
    color: var(--text-3);
    margin-block-end: 10px;
  }

  @media (max-resolution: 1.25dppx) {
    .reader-meta {
      font-size: round(nearest, calc(13.5px * var(--app-zoom, 1)), 1px);
    }
  }

  .meta-icon {
    width: 16px;
    height: 16px;
    border-radius: 3px;
    object-fit: cover;
  }

  .reader-meta.is-social-meta {
    padding-block-end: 10px;
    margin-block-end: 12px;
    border-block-end: 1px solid var(--reader-divider);
  }

  .meta-source {
    font-weight: 600;
    color: var(--text-2);
  }

  .reader-title {
    font-family: var(--font-reading);
    font-size: calc(20px * var(--title-scale, 1) * var(--app-zoom, 1));
    line-height: 1.28;
    font-weight: 550;
    color: var(--text-1);
    padding-block-end: 12px;
    margin-block-end: 14px;
    border-block-end: 1px solid var(--reader-divider);
    text-wrap: balance;
    overflow-wrap: break-word;
  }

  @media (max-resolution: 1.25dppx) {
    .reader-title {
      font-size: round(nearest, calc(20px * var(--title-scale, 1) * var(--app-zoom, 1)), 1px);
    }
  }

  @media (min-resolution: 1.5dppx) {
    .reader-title {
      letter-spacing: -0.018em;
    }
  }

  .reader-body-surface {
    padding: 0;
    margin: 0;
    background: transparent;
    border-radius: 0;
    min-width: 0;
    max-width: 100%;
  }

  @media (hover: hover) and (pointer: fine) {
    .reader-title a:hover {
      color: var(--link);
    }
  }

  .extract-note {
    font-size: 14px;
    color: var(--text-3);
    margin-block-end: 14px;
  }

  .lead-figure {
    margin: 0 0 22px;
    max-width: 100%;
  }

  .lead-img-btn {
    display: block;
    width: 100%;
    padding: 0;
    border-radius: var(--radius-md);
    background: transparent;
    cursor: zoom-in;
    touch-action: manipulation;
  }

  .lead-img {
    width: 100%;
    max-height: 440px;
    object-fit: cover;
    border-radius: var(--radius-md);
    background-color: var(--bg-elevated);
  }

  .reader-prose {
    font-family: var(--font-reading);
    font-size: calc(17px * var(--text-scale, 1) * var(--app-zoom, 1));
    line-height: var(--reader-line-height, 1.62);
    color: var(--text-reader-body);
    hanging-punctuation: first last;
    max-width: 100%;
    overflow-x: clip;
    overflow-wrap: anywhere;
  }

  @media (max-resolution: 1.25dppx) {
    .reader-prose {
      font-size: round(nearest, calc(17px * var(--text-scale, 1) * var(--app-zoom, 1)), 1px);
    }
  }

  .reader-prose :global(p) {
    margin-block-end: var(--reader-para-gap, 1.05em);
  }

  .reader-prose :global(h1),
  .reader-prose :global(h2),
  .reader-prose :global(h3),
  .reader-prose :global(h4) {
    color: var(--text-1);
    font-weight: 600;
    line-height: 1.3;
    margin-block: 1.35em 0.55em;
  }

  .reader-prose :global(h1) {
    font-size: 1.28em;
  }

  .reader-prose :global(h2) {
    font-size: 1.18em;
  }

  .reader-prose :global(h3) {
    font-size: 1.08em;
  }

  .reader-prose :global(a) {
    color: var(--link);
    text-decoration: none;
    transition: opacity 140ms ease;
  }

  .reader-prose :global(a:hover) {
    opacity: 0.8;
  }

  .reader-prose :global(blockquote) {
    margin: 1.25em 0;
    padding: 12px 16px;
    border-inline-start: 3px solid var(--accent);
    border-radius: 0 10px 10px 0;
    background-color: var(--card-surface);
    color: var(--text-2);
  }

  .reader-prose :global(ul),
  .reader-prose :global(ol) {
    padding-inline-start: 1.4em;
    margin-block-end: 1em;
    list-style: revert;
  }

  .reader-prose :global(li) {
    margin-block-end: 0.35em;
  }

  .reader-prose :global(img),
  .reader-prose :global(video),
  .reader-prose :global(picture),
  .reader-prose :global(svg) {
    max-width: 100%;
    height: auto;
  }

  .reader-prose :global(audio),
  .reader-prose :global(iframe) {
    max-width: 100%;
  }

  .reader-prose :global(img) {
    border-radius: var(--radius-sm);
    margin-block: 14px;
    cursor: zoom-in;
    touch-action: manipulation;
  }

  .reader-prose :global(figure) {
    margin: 16px 0;
    max-width: 100%;
  }

  .reader-prose :global(figcaption) {
    font-size: 0.85em;
    color: var(--text-3);
    margin-block-start: 6px;
  }

  .reader-prose :global(pre) {
    max-width: 100%;
    overflow-x: auto;
    touch-action: pan-x pan-y;
    padding: 12px 14px;
    border-radius: var(--radius-sm);
    background-color: var(--bg-elevated);
    border: 1px solid var(--hairline);
    font-size: 0.88em;
    margin-block: 14px;
  }

  .reader-prose :global(code) {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.9em;
  }

  .reader-prose :global(hr) {
    border: none;
    border-block-start: 1px solid var(--rule);
    margin-block: 22px;
  }

  .reader-prose :global(table) {
    display: block;
    width: 100%;
    max-width: 100%;
    overflow-x: auto;
    touch-action: pan-x pan-y;
    border-collapse: collapse;
  }

  .reader-prose.is-newsletter :global(table.reader-email-table) {
    display: table;
    width: 100%;
    max-width: 100%;
    table-layout: auto;
    border-collapse: collapse;
  }

  .reader-prose.is-newsletter :global(td),
  .reader-prose.is-newsletter :global(th) {
    width: auto;
    min-width: 0;
    max-width: 100%;
    overflow-wrap: break-word;
    word-break: normal;
  }

  .reader-prose.is-newsletter :global(img) {
    margin-block: 6px;
  }

  .reader-prose.is-newsletter :global(ul) {
    list-style: disc;
    padding-inline-start: 1.25em;
  }

  .reader-prose.is-newsletter :global(ol) {
    list-style: decimal;
    padding-inline-start: 1.5em;
  }

  .reader-prose.is-newsletter :global(li) {
    margin-inline-start: 0;
  }

  .reader-prose.is-newsletter :global(.twitter-embed) {
    border: 1px solid var(--hairline);
    border-radius: var(--radius-sm);
    padding: 12px;
    margin-block: 14px;
  }

  .reader-footer-actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 10px;
    margin-block-start: 22px;
    padding-block-start: 18px;
    border-block-start: 1px solid var(--reader-divider);
  }

  .footer-back-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 36px;
    padding: 0 14px 0 11px;
    border-radius: var(--radius-pill);
    border: 1px solid var(--ghost-border);
    background-color: var(--ghost-bg);
    box-shadow: var(--ghost-shadow);
    color: var(--text-2);
    font-size: 15px;
    font-weight: 550;
    transition: color 140ms ease, background-color 140ms ease, border-color 140ms ease, box-shadow 140ms ease;
  }

  .footer-back-btn:hover {
    color: var(--text-1);
    background-color: var(--ghost-hover-bg);
    border-color: var(--ghost-hover-border);
    box-shadow: var(--ghost-hover-shadow);
  }

  @media (max-width: 900px) and (hover: none), (max-width: 900px) and (pointer: coarse) {
    .footer-back-btn {
      height: 42px;
    }
  }

  .lightbox {
    position: fixed;
    inset: 0;
    width: 100vw;
    height: 100vh;
    height: 100dvh;
    max-width: none;
    max-height: none;
    margin: 0;
    padding: 0;
    border: none;
    background: transparent;
    overflow: hidden;
  }

  .lightbox[open] {
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .lightbox::backdrop {
    background-color: rgba(0, 0, 0, 0.92);
    overflow: hidden;
    overscroll-behavior: contain;
  }

  .lightbox-stage {
    width: 100%;
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: max(20px, env(safe-area-inset-top)) max(16px, env(safe-area-inset-right))
      max(20px, env(safe-area-inset-bottom)) max(16px, env(safe-area-inset-left));
    overflow: hidden;
    touch-action: none;
  }

  .lightbox-img {
    max-width: 100%;
    max-height: 100%;
    border-radius: 8px;
    object-fit: contain;
    user-select: none;
    -webkit-user-select: none;
    -webkit-touch-callout: none;
    transform-origin: center center;
    cursor: zoom-in;
    touch-action: none;
    will-change: transform;
  }

  @media (prefers-reduced-motion: no-preference) {
    .lightbox-img {
      transition: transform 220ms cubic-bezier(0.2, 0, 0, 1);
    }
  }

  .lightbox-img.is-zoomed {
    cursor: grab;
  }

  .lightbox-img.is-dragging {
    cursor: grabbing;
    transition: none;
  }

  .lightbox-close {
    position: fixed;
    inset-block-start: max(16px, env(safe-area-inset-top));
    inset-inline-end: max(16px, env(safe-area-inset-right));
    z-index: 2;
    width: 44px;
    height: 44px;
    border-radius: var(--radius-pill);
    border: 1px solid transparent;
    background-color: rgba(20, 20, 20, 0.78);
    backdrop-filter: blur(12px);
    -webkit-backdrop-filter: blur(12px);
    box-shadow: 0 2px 12px rgba(0, 0, 0, 0.45);
    color: #ffffff;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    transition: background-color 140ms ease, transform 120ms ease;
  }

  @media (hover: hover) and (pointer: fine) {
    .lightbox-close:hover {
      background-color: rgba(44, 44, 44, 0.9);
    }
  }

  .lightbox-close:active {
    transform: scale(0.95);
  }
</style>
