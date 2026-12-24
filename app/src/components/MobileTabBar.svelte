<script lang="ts">
  import Icon, { type IconName } from './Icon.svelte';
  import { appStore, type MobileTab } from '../state/app.svelte';

  const TABS: { id: MobileTab; label: string; icon: IconName }[] = [
    { id: 'today', label: 'Unread', icon: 'today-tab' },
    { id: 'bookmarks', label: 'Bookmarks', icon: 'bookmark' },
    { id: 'audio', label: 'Audio', icon: 'headphones' },
    { id: 'library', label: 'Library', icon: 'bookshelf' },
  ];

  const audioEmpty = $derived(
    appStore.unplayedVoiceCount === 0 && appStore.unplayedPodcastCount === 0,
  );
</script>

{#if !appStore.activeStory}
  <nav class="mobile-tab-bar" aria-label="Mobile navigation">
    <div class="capsule">
      {#each TABS as tab (tab.id)}
        <button
          type="button"
          class={[
            'tab-btn',
            appStore.mobileTab === tab.id && !appStore.searchOpen && 'active',
            tab.id === 'audio' && audioEmpty && 'smart-empty',
          ]}
          aria-label={tab.label}
          aria-current={appStore.mobileTab === tab.id && !appStore.searchOpen ? 'page' : undefined}
          onclick={() => appStore.setMobileTab(tab.id)}
        >
          <span class="tab-icon-wrap">
            <Icon
              name={tab.icon}
              size={20}
              filled={appStore.mobileTab === tab.id && !appStore.searchOpen}
            />
            {#if tab.id === 'today' && appStore.unreadCount > 0}
              <span class="tab-badge">
                {appStore.unreadCount > 99 ? '99+' : appStore.unreadCount}
              </span>
            {/if}
          </span>
        </button>
      {/each}

      <button
        type="button"
        class={['tab-btn', appStore.searchOpen && 'active']}
        aria-label="Search"
        aria-pressed={appStore.searchOpen}
        onclick={() => appStore.openSearch()}
      >
        <Icon name="search" size={20} />
      </button>
    </div>
  </nav>
{/if}

<style>
  .mobile-tab-bar {
    display: none;
    position: fixed;
    inset-inline: 0;
    inset-block-end: max(12px, calc(env(safe-area-inset-bottom, 0px) - 2px));
    justify-content: center;
    padding-inline: 16px;
    pointer-events: none;
    z-index: 40;
  }

  @media (max-width: 900px) and (hover: none), (max-width: 900px) and (pointer: coarse) {
    .mobile-tab-bar {
      display: flex;
    }
  }

  .capsule {
    pointer-events: auto;
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    align-items: center;
    gap: 2px;
    width: min(100%, 320px);
    height: 46px;
    padding: 3px 4px;
    border-radius: var(--radius-pill);
    background-color: var(--bg-glass);
    border: 0.5px solid var(--border-glass);
    -webkit-backdrop-filter: blur(24px) saturate(200%) brightness(1.06);
    backdrop-filter: blur(24px) saturate(200%) brightness(1.06);
    box-shadow: 0 8px 32px rgba(0, 0, 0, 0.45), inset 0 0.5px 0 0 rgba(255, 255, 255, 0.1);
  }

  .tab-btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    height: 100%;
    border-radius: var(--radius-pill);
    color: var(--text-1);
    transition: background-color 180ms ease, color 180ms ease, transform 120ms ease;
    -webkit-tap-highlight-color: transparent;
  }

  .tab-btn.smart-empty:not(.active) {
    opacity: 0.52;
  }

  .tab-btn.active {
    background-color: var(--bg-glass-active);
    color: var(--accent);
    box-shadow: inset 0 0.5px 1.5px rgba(0, 0, 0, 0.35), 0 0.5px 0 rgba(255, 255, 255, 0.1);
  }

  .tab-btn:active {
    transform: scale(0.94);
  }

  .tab-icon-wrap {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .tab-badge {
    position: absolute;
    inset-block-start: -5px;
    inset-inline-end: -10px;
    min-width: 15px;
    height: 15px;
    padding-inline: 3px;
    border-radius: var(--radius-pill);
    background-color: var(--accent);
    color: #ffffff;
    font-size: 9.5px;
    font-weight: 700;
    line-height: 15px;
    text-align: center;
  }
</style>
