<script lang="ts">
  import Icon from './Icon.svelte';
  import { appStore } from '../state/app.svelte';
  import { audioStore, formatAudioTime } from '../state/audio.svelte';

  const maxSeek = $derived(audioStore.duration > 0 ? audioStore.duration : 100);
  const progressValue = $derived(Math.min(audioStore.currentTime, maxSeek));
  const tabBarTucked = $derived(Boolean(appStore.activeStory) && appStore.readerChromeTucked);

  let dragStartX = 0;
  let dragStartY = 0;
  let dragging = false;

  function onTouchStart(event: TouchEvent): void {
    if (event.touches.length !== 1) {
      dragging = false;
      return;
    }
    const target = event.target as HTMLElement | null;
    if (target?.closest('.seek-slider')) {
      dragging = false;
      return;
    }
    dragStartX = event.touches[0].clientX;
    dragStartY = event.touches[0].clientY;
    dragging = true;
  }

  function onTouchEnd(event: TouchEvent): void {
    if (!dragging || !event.changedTouches.length) {
      dragging = false;
      return;
    }
    dragging = false;
    const dx = event.changedTouches[0].clientX - dragStartX;
    const dy = event.changedTouches[0].clientY - dragStartY;
    if (dy >= 36 && Math.abs(dy) > Math.abs(dx) * 1.4) {
      audioStore.setMinimized(true);
    }
  }
</script>

{#if audioStore.track}
  {#if audioStore.minimized}
    <aside class={['mini-pill', tabBarTucked && 'is-tucked']} aria-label="Minimized audio player">
      <button
        type="button"
        class="pill-play-btn"
        aria-label={audioStore.playing ? 'Pause' : 'Play'}
        onclick={() => audioStore.togglePlay()}
      >
        <Icon name={audioStore.playing ? 'pause' : 'play'} size={15} />
      </button>

      <button
        type="button"
        class="pill-expand-btn"
        aria-label="Expand audio player"
        title={audioStore.track.title}
        onclick={() => audioStore.setMinimized(false)}
      >
        {#if audioStore.track.artwork}
          <img
            src={audioStore.track.artwork}
            alt=""
            class="pill-art"
            referrerpolicy="no-referrer"
          />
        {:else}
          <Icon name="headphones" size={15} />
        {/if}
        <Icon name="chevron-up" size={14} />
      </button>
    </aside>
  {:else}
    <aside
      class="mini-player"
      aria-label="Audio player"
      ontouchstart={onTouchStart}
      ontouchend={onTouchEnd}
      ontouchcancel={() => (dragging = false)}
    >
      <div class="player-row">
        <div class="track-info">
          <span class="track-title">{audioStore.track.title}</span>
          <span class="track-sub">{audioStore.track.subtitle}</span>
        </div>

        <div class="controls">
          <button
            type="button"
            class="ctrl-btn"
            aria-label="Skip back 15 seconds"
            title="-15s"
            onclick={() => audioStore.skip(-15)}
          >
            <Icon name="skip-back" size={16} />
          </button>

          <button
            type="button"
            class="play-btn"
            aria-label={audioStore.playing ? 'Pause' : 'Play'}
            onclick={() => audioStore.togglePlay()}
          >
            <Icon name={audioStore.playing ? 'pause' : 'play'} size={18} />
          </button>

          <button
            type="button"
            class="ctrl-btn"
            aria-label="Skip forward 15 seconds"
            title="+15s"
            onclick={() => audioStore.skip(15)}
          >
            <Icon name="skip-forward" size={16} />
          </button>

          <button
            type="button"
            class="rate-btn"
            aria-label="Playback speed"
            onclick={() => audioStore.cycleRate()}
          >
            {audioStore.rate}×
          </button>

          <button
            type="button"
            class="ctrl-btn"
            aria-label="Minimize player"
            title="Minimize"
            onclick={() => audioStore.setMinimized(true)}
          >
            <Icon name="chevron-down" size={16} />
          </button>

          <button
            type="button"
            class="ctrl-btn"
            aria-label="Close player"
            onclick={() => audioStore.close()}
          >
            <Icon name="x" size={17} />
          </button>
        </div>
      </div>

      <div class="seek-row">
        <span class="time-label">{formatAudioTime(audioStore.currentTime)}</span>
        <input
          type="range"
          min="0"
          max={maxSeek}
          step="1"
          value={progressValue}
          aria-label="Seek audio position"
          oninput={(e) => audioStore.seek(Number((e.currentTarget as HTMLInputElement).value))}
          class="seek-slider"
        />
        <span class="time-label">{formatAudioTime(audioStore.duration)}</span>
      </div>

      {#if audioStore.error}
        <p class="player-error" role="alert">{audioStore.error}</p>
      {/if}
    </aside>
  {/if}
{/if}

<style>
  .mini-player {
    position: fixed;
    inset-inline: 0;
    inset-block-end: 14px;
    width: min(calc(100vw - 24px), 720px);
    margin-inline: auto;
    padding: 10px 14px;
    border-radius: var(--radius-lg);
    background-color: var(--bg-elevated);
    border: 1px solid var(--border);
    box-shadow: 0 12px 36px rgba(0, 0, 0, 0.42);
    z-index: 45;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  @media (max-width: 900px) and (hover: none), (max-width: 900px) and (pointer: coarse) {
    .mini-player {
      inset-block-end: calc(64px + env(safe-area-inset-bottom, 0px));
    }
  }

  .player-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  .track-info {
    display: flex;
    flex-direction: column;
    min-width: 0;
    flex: 1;
  }

  .track-title {
    font-size: calc(13.5px * var(--app-zoom, 1));
    font-weight: 600;
    color: var(--text-1);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .track-sub {
    font-size: calc(12px * var(--app-zoom, 1));
    color: var(--text-3);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .controls {
    display: flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }

  .ctrl-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    border-radius: var(--radius-pill);
    color: var(--text-2);
  }

  .ctrl-btn:hover {
    background-color: var(--bg-subtle);
    color: var(--text-1);
  }

  .play-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    border-radius: var(--radius-pill);
    background-color: var(--accent);
    color: #ffffff;
  }

  .rate-btn {
    min-width: 36px;
    height: 28px;
    padding-inline: 6px;
    border-radius: var(--radius-pill);
    font-size: 12px;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--text-2);
  }

  .rate-btn:hover {
    background-color: var(--bg-subtle);
    color: var(--text-1);
  }

  .seek-row {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .time-label {
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    color: var(--text-3);
    min-width: 36px;
    text-align: center;
  }

  .seek-slider {
    flex: 1;
    min-height: 22px;
    cursor: pointer;
    accent-color: var(--accent);
  }

  .player-error {
    font-size: 12px;
    color: var(--danger);
  }

  /* Compact collapsed pill: docks bottom-right on desktop, bottom-left (clear of ↑ Top) on mobile. */
  .mini-pill {
    position: fixed;
    inset-inline-end: 24px;
    inset-block-end: 20px;
    z-index: 45;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 42px;
    padding: 4px 10px 4px 5px;
    border-radius: var(--radius-pill);
    background-color: var(--bg-elevated);
    border: 1px solid var(--border);
    box-shadow: 0 10px 28px rgba(0, 0, 0, 0.36);
    color: var(--text-1);
    transition: inset-block-end 0.25s cubic-bezier(0.4, 0, 0.2, 1), background-color 150ms ease;
  }

  .pill-play-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    border-radius: var(--radius-pill);
    background-color: var(--accent);
    color: #ffffff;
    flex-shrink: 0;
  }

  .pill-expand-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 32px;
    padding: 0 2px;
    border-radius: var(--radius-pill);
    color: var(--text-2);
  }

  .pill-expand-btn:hover {
    color: var(--text-1);
  }

  .pill-art {
    width: 24px;
    height: 24px;
    border-radius: 6px;
    object-fit: cover;
    display: block;
    flex-shrink: 0;
  }

  @media (max-width: 900px) and (hover: none), (max-width: 900px) and (pointer: coarse) {
    .mini-pill {
      inset-inline-start: 16px;
      inset-inline-end: auto;
      inset-block-end: calc(max(12px, env(safe-area-inset-bottom, 0px)) + 60px);
      background-color: var(--glass-pill-bg);
      border: 0.5px solid var(--glass-pill-border);
      box-shadow: var(--glass-pill-shadow);
      -webkit-backdrop-filter: var(--glass-pill-filter);
      backdrop-filter: var(--glass-pill-filter);
      color: var(--glass-btn-color);
    }

    .mini-pill.is-tucked {
      inset-block-end: max(14px, env(safe-area-inset-bottom, 0px));
    }

    .pill-expand-btn {
      color: var(--glass-btn-color);
    }
  }
</style>
