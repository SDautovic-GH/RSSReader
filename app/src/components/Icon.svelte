<script lang="ts" module>
  export type IconName =
    | 'sun'
    | 'today-tab'
    | 'inbox'
    | 'bookmark'
    | 'star'
    | 'clock'
    | 'headphones'
    | 'podcast'
    | 'folder'
    | 'chevron-left'
    | 'chevron-right'
    | 'chevron-down'
    | 'chevron-up'
    | 'repeat'
    | 'refresh'
    | 'panel-left'
    | 'moon'
    | 'contrast'
    | 'log-out'
    | 'library'
    | 'bookshelf'
    | 'search'
    | 'plus'
    | 'arrow-left'
    | 'rss'
    | 'external'
    | 'check'
    | 'unread-dot'
    | 'play'
    | 'pause'
    | 'skip-back'
    | 'skip-forward'
    | 'x'
    | 'trash'
    | 'edit'
    | 'settings'
    | 'zap'
    | 'more'
    | 'eye'
    | 'eye-off'
    | 'arrow-up-down';
</script>

<script lang="ts">
  interface Props {
    name: IconName;
    size?: number;
    filled?: boolean;
  }

  let { name, size = 18, filled = false }: Props = $props();
</script>

{#if name === 'today-tab'}
  <svg
    width={size}
    height={size}
    viewBox="10 10 44 44"
    fill="none"
    aria-hidden="true"
    class="icon"
  >
    <path
      d="M13 12 C34 12, 52 30, 52 51 C47 51, 44 48, 44 44 C44 31, 33 20, 20 20 C16 20, 13 17, 13 12 Z"
      fill="currentColor"
    />
    <path
      d="M13 26 C27 26, 38 37, 38 51 C33.5 51, 31 48.5, 31 45 C31 38.5, 25.5 33, 19 33 C15.5 33, 13 30.5, 13 26 Z"
      fill="currentColor"
      fill-opacity="0.65"
    />
    <circle cx="19" cy="45" r="6.6" fill="currentColor" />
  </svg>
{:else}
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width={filled ? 2.1 : 1.8}
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    class="icon"
  >
    {#if name === 'sun'}
      <circle cx="12" cy="12" r="4" fill={filled ? 'currentColor' : 'none'} />
      <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
    {:else if name === 'inbox'}
      {#if filled}
        <path d="M2 12h6l2 3h4l2-3h6v6a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z" fill="currentColor" stroke="none" />
      {:else}
        <polyline points="22 12 16 12 14 15 10 15 8 12 2 12" />
      {/if}
      <path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z" />
    {:else if name === 'bookmark'}
      <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z" fill={filled ? 'currentColor' : 'none'} />
    {:else if name === 'star'}
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" fill={filled ? 'currentColor' : 'none'} />
    {:else if name === 'clock'}
      <circle
        cx="12"
        cy="12"
        r="10"
        fill={filled ? 'currentColor' : 'none'}
        fill-opacity={filled ? '0.2' : undefined}
      />
      <polyline points="12 6 12 12 16 14" />
    {:else if name === 'headphones'}
      <path d="M3 18v-6a9 9 0 0 1 18 0v6" />
      <path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" fill={filled ? 'currentColor' : 'none'} />
    {:else if name === 'podcast'}
      <circle cx="12" cy="11" r={filled ? 2.6 : 2} fill="currentColor" />
      <path d="M12 13v8M8.5 16.5a5 5 0 1 1 7 0M5.5 19.5a9 9 0 1 1 13 0" />
    {:else if name === 'folder'}
      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    {:else if name === 'chevron-left'}
      <path d="m15 18-6-6 6-6" />
    {:else if name === 'chevron-right'}
      <path d="m9 18 6-6-6-6" />
    {:else if name === 'chevron-down'}
      <path d="m6 9 6 6 6-6" />
    {:else if name === 'refresh'}
      <path d="M21 12a9 9 0 1 1-2.64-6.36" />
      <polyline points="21 3 21 9 15 9" />
    {:else if name === 'panel-left'}
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <line x1="9" y1="3" x2="9" y2="21" />
    {:else if name === 'moon'}
      <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" fill={filled ? 'currentColor' : 'none'} />
    {:else if name === 'contrast'}
      <circle cx="12" cy="12" r="9" />
      <path d="M12 3a9 9 0 0 1 0 18Z" fill="currentColor" stroke="none" />
    {:else if name === 'log-out'}
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" y1="12" x2="9" y2="12" />
    {:else if name === 'library'}
      <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
    {:else if name === 'bookshelf'}
      <path d="M4 19V5" />
      <path d="M9 19V5" />
      <path d="M14 19V6" />
      <path d="M18.5 6.5 21 19" />
    {:else if name === 'search'}
      <circle cx="11" cy="11" r="7" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
    {:else if name === 'plus'}
      <line x1="12" y1="5" x2="12" y2="19" />
      <line x1="5" y1="12" x2="19" y2="12" />
    {:else if name === 'arrow-left'}
      <path d="m15 18-6-6 6-6" />
    {:else if name === 'rss'}
      <path d="M4 11a9 9 0 0 1 9 9M4 4a16 16 0 0 1 16 16" />
      <circle cx="5" cy="19" r="1.5" fill="currentColor" stroke="none" />
    {:else if name === 'external'}
      <path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    {:else if name === 'check'}
      <polyline points="20 6 9 17 4 12" />
    {:else if name === 'unread-dot'}
      <circle cx="12" cy="12" r="8" fill="none" />
      {#if filled}
        <circle cx="12" cy="12" r="3.6" fill="currentColor" stroke="none" />
      {/if}
    {:else if name === 'play'}
      <polygon points="6 4 20 12 6 20 6 4" fill="currentColor" stroke="none" />
    {:else if name === 'pause'}
      <rect x="6" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none" />
      <rect x="14" y="4" width="4" height="16" rx="1" fill="currentColor" stroke="none" />
    {:else if name === 'skip-back'}
      <polygon points="11 19 2 12 11 5 11 19" fill="currentColor" stroke="none" />
      <polygon points="22 19 13 12 22 5 22 19" fill="currentColor" stroke="none" />
    {:else if name === 'skip-forward'}
      <polygon points="13 19 22 12 13 5 13 19" fill="currentColor" stroke="none" />
      <polygon points="2 19 11 12 2 5 2 19" fill="currentColor" stroke="none" />
    {:else if name === 'x'}
      <path d="M18 6 6 18M6 6l12 12" />
    {:else if name === 'trash'}
      <path d="M3 6h18M8 6V4h8v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
    {:else if name === 'edit'}
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z" />
    {:else if name === 'chevron-up'}
      <path d="m18 15-6-6-6 6" />
    {:else if name === 'repeat'}
      <path d="m17 2 4 4-4 4" />
      <path d="M3 11v-1a4 4 0 0 1 4-4h14" />
      <path d="m7 22-4-4 4-4" />
      <path d="M21 13v1a4 4 0 0 1-4 4H3" />
    {:else if name === 'zap'}
      <polygon
        points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"
        fill={filled ? 'currentColor' : 'none'}
      />
    {:else if name === 'more'}
      <circle cx="5" cy="12" r="1.6" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
      <circle cx="19" cy="12" r="1.6" fill="currentColor" stroke="none" />
    {:else if name === 'eye'}
      <path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" />
      <circle cx="12" cy="12" r="3" />
    {:else if name === 'eye-off'}
      <path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49" />
      <path d="M14.084 14.158a3 3 0 0 1-4.242-4.242" />
      <path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143" />
      <path d="m2 2 20 20" />
    {:else if name === 'arrow-up-down'}
      <path d="m21 16-4 4-4-4" />
      <path d="M17 20V4" />
      <path d="m3 8 4-4 4 4" />
      <path d="M7 4v16" />
    {:else if name === 'settings'}
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
    {/if}
  </svg>
{/if}

<style>
  .icon {
    flex-shrink: 0;
  }
</style>