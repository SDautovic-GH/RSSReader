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
  const hidden = $derived(Boolean(appStore.activeStory) && appStore.readerChromeTucked);
</script>

<nav
  class={['mobile-tab-bar', hidden && 'is-hidden']}
  aria-label="Mobile navigation"
  aria-hidden={hidden}
>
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
        tabindex={hidden ? -1 : undefined}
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
      tabindex={hidden ? -1 : undefined}
      onclick={() => appStore.openSearch()}
    >
      <Icon name="search" size={20} />
    </button>
  </div>
</nav>

<style>
  .mobile-tab-bar {
    display: none;
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 50;
    padding: 0 16px max(12px, calc(env(safe-area-inset-bottom, 0px) - 4px));
    background: transparent;
    border: none;
    pointer-events: none;
    align-items: center;
    justify-content: center;
    -webkit-transform: translate3d(0, 0, 0);
    transform: translate3d(0, 0, 0);
    transition: transform 0.25s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.2s ease;
  }

  .mobile-tab-bar.is-hidden {
    transform: translate3d(0, calc(100% + 40px), 0);
    opacity: 0;
  }

  @media (max-width: 900px) and (hover: none), (max-width: 900px) and (pointer: coarse) {
    .mobile-tab-bar {
      display: flex;
    }
  }

  .capsule {
    pointer-events: auto;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
    width: 100%;
    max-width: 320px;
    height: 46px;
    padding: 3px 4px;
    border-radius: 9999px;
    background-color: var(--glass-pill-bg);
    border: 0.5px solid var(--glass-pill-border);
    box-shadow: var(--glass-pill-shadow);
    -webkit-backdrop-filter: var(--glass-pill-filter);
    backdrop-filter: var(--glass-pill-filter);
    -webkit-transform: translate3d(0, 0, 0);
    transform: translate3d(0, 0, 0);
    will-change: transform, backdrop-filter;
    transition: background-color 0.25s ease, border-color 0.25s ease, box-shadow 0.25s ease;
  }

  .mobile-tab-bar.is-hidden .capsule {
    pointer-events: none;
  }

  .tab-btn {
    flex: 1 1 0;
    min-width: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    height: 100%;
    padding: 0;
    border-radius: 9999px;
    background: transparent;
    color: var(--glass-btn-color);
    border: 1px solid transparent;
    transition:
      background-color 0.2s cubic-bezier(0.4, 0, 0.2, 1),
      color 0.2s cubic-bezier(0.4, 0, 0.2, 1),
      transform 0.12s ease;
    -webkit-tap-highlight-color: transparent;
    -webkit-touch-callout: none;
    -webkit-user-select: none;
    user-select: none;
  }

  .tab-btn.smart-empty:not(.active) {
    opacity: 0.52;
  }

  .tab-btn.active {
    background-color: var(--glass-active-bg);
    color: var(--accent);
    box-shadow: var(--glass-active-shadow);
  }

  .tab-btn:active {
    background-color: var(--glass-tap-bg);
    transform: scale(0.95);
  }

  .tab-icon-wrap {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .tab-badge {
    position: absolute;
    top: -5px;
    right: -8px;
    min-width: 15px;
    height: 15px;
    padding: 0 4px;
    border-radius: 9999px;
    background-color: #ef4444;
    color: #ffffff;
    font-size: 9px;
    font-weight: 700;
    line-height: 15px;
    text-align: center;
    white-space: nowrap;
    box-shadow: 0 0 0 1.5px var(--glass-badge-ring);
    pointer-events: none;
    font-variant-numeric: tabular-nums;
  }
</style>
