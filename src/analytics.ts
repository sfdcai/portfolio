/**
 * Lightweight client-side telemetry sent to Cloudflare Worker /api/track.
 * Uses navigator.sendBeacon (with fetch keepalive fallback) so navigation
 * and link clicks are never blocked.
 */
export function trackEvent(
  event: string,
  props?: {
    target?: string
    location?: string
    path?: string
  }
): void {
  if (typeof window === 'undefined') return

  const params = new URLSearchParams(window.location.search)
  const payload = JSON.stringify({
    event,
    path: props?.path ?? window.location.pathname,
    referrer: document.referrer || undefined,
    utm_source: params.get('utm_source') || params.get('ref') || undefined,
    target: props?.target,
    location: props?.location,
  })

  try {
    if (navigator.sendBeacon) {
      const blob = new Blob([payload], { type: 'application/json' })
      if (navigator.sendBeacon('/api/track', blob)) return
    }
    void fetch('/api/track', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
    })
  } catch {
    // Telemetry must never break UX
  }
}
