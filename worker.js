// Cloudflare Worker for Tor-Client.
//  • Serves the app itself at "/" (pulled live from GitHub, so app updates arrive automatically)
//  • Proxies the TorBox API at /v1/api/*   (your API key passes straight through; nothing is stored)
//  • Proxies the Torrents.csv search index at /tcsv/*
//  • /ping answers "ok" so you can check the Worker is running
//
// Setup: Cloudflare dashboard → Workers & Pages → your Worker → Edit code → paste this file → Deploy.
// Optional: Settings → Variables → ALLOWED_ORIGIN = https://<your-username>.github.io
//           (only needed if you also use the GitHub Pages copy of the app)

const TARGET = 'https://api.torbox.app'
const TCSV_TARGET = 'https://torrents-csv.com/service'
const APP_SOURCE = 'https://raw.githubusercontent.com/JuicyJimboSlice/Tor-Client/main/index.html'

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const origin = request.headers.get('Origin') || ''
    const norm = s => s.trim().toLowerCase().replace(/\/+$/, '')
    const allowed = (env.ALLOWED_ORIGIN || '').split(',').map(norm).filter(Boolean)
    const sameOrigin = !origin || norm(origin) === norm(url.origin) ||
                       request.headers.get('Sec-Fetch-Site') === 'same-origin'
    const ok = sameOrigin || allowed.length === 0 || allowed.includes(norm(origin))

    const cors = origin ? {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Max-Age': '86400',
      'Vary': 'Origin',
    } : {}

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })

    try {
      // Health check
      if (url.pathname === '/ping') {
        return new Response('ok - Tor-Client Worker is running', { headers: { 'Content-Type': 'text/plain', ...cors } })
      }

      // The app itself
      if (url.pathname === '/' || url.pathname === '/index.html') {
        const r = await fetch(APP_SOURCE, { cf: { cacheTtl: 60, cacheEverything: true } })
        if (!r.ok) return new Response('Could not load the app from GitHub (' + r.status + ')', { status: 502 })
        return new Response(r.body, { headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-cache',
          'Referrer-Policy': 'no-referrer',
        } })
      }

      if (!ok) return Response.json(
        { success: false, detail: `Proxy refused this site (${origin}). Set ALLOWED_ORIGIN in Cloudflare to: ${origin}` },
        { status: 403, headers: cors })

      let upstreamUrl
      if (url.pathname.startsWith('/v1/api/')) upstreamUrl = TARGET + url.pathname + url.search
      else if (url.pathname.startsWith('/tcsv/')) upstreamUrl = TCSV_TARGET + url.pathname.slice('/tcsv'.length) + url.search
      else return new Response('Not found', { status: 404, headers: cors })

      const toTorBox = upstreamUrl.startsWith(TARGET)
      const headers = { 'User-Agent': 'tor-client-proxy' }
      if (toTorBox && request.headers.get('Authorization')) headers['Authorization'] = request.headers.get('Authorization')
      if (request.headers.get('Content-Type')) headers['Content-Type'] = request.headers.get('Content-Type')

      const upstream = await fetch(upstreamUrl, {
        method: request.method,
        headers,
        body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body,
        redirect: 'follow',
      })

      const out = new Headers(upstream.headers)
      for (const [k, v] of Object.entries(cors)) out.set(k, v)
      out.delete('set-cookie')
      return new Response(upstream.body, { status: upstream.status, headers: out })
    } catch (e) {
      return new Response(JSON.stringify({ success: false, detail: 'Worker error: ' + (e && e.message) }),
        { status: 502, headers: { 'Content-Type': 'application/json', ...cors } })
    }
  },
}
