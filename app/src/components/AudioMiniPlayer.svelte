<script lang="ts">
  import Icon from './Icon.svelte';
  import { audioStore, formatAudioTime } from '../state/audio.svelte';

  const maxSeek = $derived(audioStore.duration > 0 ? audioStore.duration : 100);
  const progressValue = $derived(Math.min(audioStore.currentTime, maxSeek));
</script>

{#if audioStore.track}
  <aside class="mini-player" aria-label="Audio player">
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
</style>
