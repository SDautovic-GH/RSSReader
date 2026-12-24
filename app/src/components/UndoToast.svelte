<script lang="ts">
  import { appStore } from '../state/app.svelte';
  import { audioStore } from '../state/audio.svelte';

  function handleUndo(): void {
    const fn = appStore.undoToast?.undo;
    appStore.dismissUndo();
    fn?.();
  }
</script>

{#if appStore.undoToast}
  <div
    class={['undo-toast', audioStore.track && 'above-player']}
    role="status"
    aria-live="polite"
  >
    <span class="msg">{appStore.undoToast.message}</span>
    <button type="button" class="undo-btn" onclick={handleUndo}>Undo</button>
  </div>
{/if}

<style>
  .undo-toast {
    position: fixed;
    inset-inline-start: 50%;
    inset-block-end: 20px;
    transform: translateX(-50%);
    display: inline-flex;
    align-items: center;
    gap: 14px;
    min-height: 40px;
    padding: 6px 14px 6px 16px;
    border-radius: var(--radius-pill);
    background-color: var(--bg-elevated);
    border: 1px solid var(--border);
    box-shadow: 0 10px 28px rgba(0, 0, 0, 0.36);
    font-size: 13.5px;
    color: var(--text-1);
    z-index: 50;
  }

  .undo-toast.above-player {
    inset-block-end: 112px;
  }

  @media (max-width: 900px) and (hover: none), (max-width: 900px) and (pointer: coarse) {
    .undo-toast {
      inset-block-end: calc(66px + env(safe-area-inset-bottom, 0px));
    }

    .undo-toast.above-player {
      inset-block-end: calc(166px + env(safe-area-inset-bottom, 0px));
    }
  }

  .msg {
    white-space: nowrap;
  }

  .undo-btn {
    font-weight: 650;
    color: var(--link);
    padding: 4px 6px;
    border-radius: var(--radius-pill);
  }

  .undo-btn:hover {
    background-color: var(--accent-soft);
  }
</style>
