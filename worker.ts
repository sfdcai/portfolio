import { onRequestGet, onRequestOptions, onRequestPost } from './functions/api/chat'
import { onRequestContactOptions, onRequestContactPost } from './functions/api/contact'

interface CfProperties {
  country?: string
  city?: string
  region?: string
  colo?: string
  asn?: number
  asOrganization?: string
}

interface AnalyticsEngineDataset {
  writeDataPoint(event?: {
    blobs?: string[]
    doubles?: number[]
    indexes?: string[]
  }): void
}

export interface Env {
  AI: any
  ASSETS: {
    fetch: (request: Request | string) => Promise<Response>
  }
  ANALYTICS?: AnalyticsEngineDataset
  CF_WEB_ANALYTICS_TOKEN?: string
  CF_ACCOUNT_ID?: string
  CF_API_TOKEN?: string
  GEMINI_API_KEY?: string
  GROQ_API_KEY?: string
  BREVO_API_KEY?: string
  CONTACT_TO_EMAIL?: string
}

const STATIC_EXT_RE = /\.(?:js|css|png|jpg|jpeg|webp|svg|ico|woff2?|ttf|json|xml|txt|map)$/i
const BOT_UA_RE = /bot|crawl|spider|slurp|bingpreview|facebookexternalhit|linkedinbot|whatsapp|telegram|headless|curl|wget/i
const MOBILE_UA_RE = /mobile|android|iphone|ipad|ipod/i

function classifyDevice(ua: string): 'bot' | 'mobile' | 'desktop' {
  if (!ua || BOT_UA_RE.test(ua)) return 'bot'
  if (MOBILE_UA_RE.test(ua)) return 'mobile'
  return 'desktop'
}

function parseReferrerHost(referer: string | null): string {
  if (!referer) return 'direct'
  try {
    return new URL(referer).hostname.replace(/^www\./, '') || 'direct'
  } catch {
    return 'unknown'
  }
}

function writeTelemetry(
  env: Env,
  payload: Record<string, string | number | undefined>,
  aeBlobs: string[],
  indexKey: string
) {
  console.log(JSON.stringify(payload))
  try {
    env.ANALYTICS?.writeDataPoint({
      blobs: aeBlobs,
      doubles: [1],
      indexes: [indexKey],
    })
  } catch {
    // Non-fatal if Analytics Engine binding is absent
  }
}

const TRACK_CORS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url)
    const cf = (request as Request & { cf?: CfProperties }).cf

    // Route /api/chat requests to the Digital Twin Edge AI handler
    if (url.pathname === '/api/chat' || url.pathname === '/api/chat/') {
      if (request.method === 'OPTIONS') {
        return onRequestOptions()
      }
      if (request.method === 'GET') {
        return onRequestGet()
      }
      if (request.method === 'POST') {
        writeTelemetry(
          env,
          {
            event: 'api_chat',
            country: cf?.country,
            city: cf?.city,
            colo: cf?.colo,
          },
          ['api_chat', cf?.country || 'XX', '/api/chat'],
          'api_chat'
        )
        const context = {
          request,
          functionPath: url.pathname,
          waitUntil: ctx.waitUntil.bind(ctx),
          passThroughOnException: () => {},
          next: () => Promise.resolve(new Response(null)),
          env,
          params: {},
          data: {},
        }
        return onRequestPost(context as any)
      }
      return new Response(JSON.stringify({ error: 'Method Not Allowed' }), {
        status: 405,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    // Route /api/contact requests to the Brevo email handler
    if (url.pathname === '/api/contact' || url.pathname === '/api/contact/') {
      if (request.method === 'OPTIONS') {
        return onRequestContactOptions()
      }
      if (request.method === 'POST') {
        writeTelemetry(
          env,
          {
            event: 'api_contact',
            country: cf?.country,
            city: cf?.city,
            colo: cf?.colo,
          },
          ['api_contact', cf?.country || 'XX', '/api/contact'],
          'api_contact'
        )
        return onRequestContactPost({ request, env })
      }
      return new Response(JSON.stringify({ error: 'Method Not Allowed' }), {
        status: 405,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    // Route /api/track requests for client-side SPA & conversion analytics
    if (url.pathname === '/api/track' || url.pathname === '/api/track/') {
      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: TRACK_CORS })
      }
      if (request.method === 'POST') {
        try {
          const body = (await request.json()) as Record<string, unknown>
          const eventName = String(body.event || 'unknown').slice(0, 64)
          const path = String(body.path || '/').slice(0, 200)
          const referrer = String(body.referrer || '').slice(0, 300)
          const referrerHost = parseReferrerHost(referrer || request.headers.get('referer'))
          const target = body.target ? String(body.target).slice(0, 120) : undefined
          const location = body.location ? String(body.location).slice(0, 64) : undefined
          const utmSource = body.utm_source ? String(body.utm_source).slice(0, 64) : undefined

          writeTelemetry(
            env,
            {
              event: `client_${eventName}`,
              path,
              referrerHost,
              referrer: referrer || undefined,
              target,
              location,
              utmSource,
              country: cf?.country,
              city: cf?.city,
              device: classifyDevice(request.headers.get('user-agent') || ''),
            },
            [`client_${eventName}`, path, referrerHost, cf?.country || 'XX', target || ''],
            eventName
          )
        } catch {
          // Ignore malformed tracking beacons
        }
        return new Response(null, { status: 204, headers: TRACK_CORS })
      }
      return new Response(JSON.stringify({ error: 'Method Not Allowed' }), {
        status: 405,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    // Log HTML page hits (skip static asset extensions to keep Observability clean)
    if (request.method === 'GET' && !STATIC_EXT_RE.test(url.pathname)) {
      const referer = request.headers.get('referer')
      const referrerHost = parseReferrerHost(referer)
      const ua = request.headers.get('user-agent') || ''
      const utmSource = url.searchParams.get('utm_source') || url.searchParams.get('ref') || undefined
      const utmMedium = url.searchParams.get('utm_medium') || undefined
      const utmCampaign = url.searchParams.get('utm_campaign') || undefined

      writeTelemetry(
        env,
        {
          event: 'edge_page_view',
          path: url.pathname,
          referrerHost,
          referer: referer || undefined,
          utmSource,
          utmMedium,
          utmCampaign,
          country: cf?.country,
          city: cf?.city,
          region: cf?.region,
          colo: cf?.colo,
          asOrg: cf?.asOrganization,
          device: classifyDevice(ua),
        },
        ['edge_page_view', url.pathname, referrerHost, cf?.country || 'XX', utmSource || ''],
        'edge_page_view'
      )
    }

    // Pass all other traffic to static assets (with SPA fallback)
    if (env.ASSETS) {
      const assetRes = await env.ASSETS.fetch(request)
      const contentType = assetRes.headers.get('content-type') || ''

      // Inject Cloudflare Web Analytics beacon if CF_WEB_ANALYTICS_TOKEN is configured
      if (env.CF_WEB_ANALYTICS_TOKEN && contentType.includes('text/html')) {
        const token = env.CF_WEB_ANALYTICS_TOKEN
        return new HTMLRewriter()
          .on('body', {
            element(el) {
              el.append(
                `<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='${JSON.stringify({ token })}'></script>`,
                { html: true }
              )
            },
          })
          .transform(assetRes)
      }
      return assetRes
    }
    return Response.redirect(`https://amitbhardwaj.co.uk${url.pathname}${url.search}`, 301)
  },
}
