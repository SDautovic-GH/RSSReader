/**
 * Standalone iOS Home Screen layout-height lock (ported from Build 804).
 * Under 115% Safari Page Zoom, WebKit's viewport family (dvh, innerHeight, fixed viewport)
 * can report transient shrunk heights during relayouts and tab switches. Computing body height
 * from hardware screen dimensions and running max visualViewport.scale keeps the floating
 * bottom tab bar rock-solid across views and launches.
 */
export function lockMobileLayoutHeight(): void {
  const nav = navigator as Navigator & { standalone?: boolean };
  const isStandalone =
    nav.standalone === true ||
    Boolean(window.matchMedia?.('(display-mode: standalone)').matches);
  if (!isStandalone) return;

  let maxScale = 0;

  const sample = () => {
    if (!window.matchMedia('(orientation: portrait)').matches) {
      document.body.style.height = '';
      document.body.style.transform = '';
      return;
    }

    let s = window.visualViewport?.scale || 1;
    s = Math.min(Math.max(s, 1), 3);
    if (s <= 1.05) maxScale = 1;
    if (s > maxScale && s <= 1.25) maxScale = s;

    let glassH = Math.round(Math.max(screen.width, screen.height) / (maxScale || 1));
    const minH = Math.max(
      window.innerHeight || 0,
      Math.round(window.visualViewport?.height || 0),
    );
    if (glassH < minH) glassH = minH;
    if (glassH > 0) {
      document.body.style.height = `${glassH}px`;
    }

    // Counter negative iOS standalone launch offsets without interfering with keyboard pan (> 0).
    const off = window.visualViewport?.offsetTop || 0;
    document.body.style.transform = off < -1 ? `translateY(${off.toFixed(1)}px)` : '';
  };

  window.addEventListener('resize', sample);
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', sample, { passive: true });
    window.visualViewport.addEventListener('scroll', sample, { passive: true });
  }
  window.addEventListener('orientationchange', () => {
    setTimeout(sample, 120);
    setTimeout(sample, 500);
  });

  let burstTimer: ReturnType<typeof setInterval> | null = null;
  const runSampleBurst = () => {
    if (burstTimer) clearInterval(burstTimer);
    let ticks = 0;
    sample();
    burstTimer = setInterval(() => {
      sample();
      if (++ticks >= 12 && burstTimer) {
        clearInterval(burstTimer);
        burstTimer = null;
      }
    }, 250);
  };

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) runSampleBurst();
  });

  runSampleBurst();
}
