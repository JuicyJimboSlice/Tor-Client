// Cloudflare Worker for Tor-Client.
//  • Serves the app and its files (icons etc.) live from GitHub, so app updates arrive automatically
//  • Proxies the TorBox API at /v1/api/*   (your API key passes straight through; nothing is stored)
//  • Proxies the Torrents.csv search index at /tcsv/*
//  • /sub?url=… fetches subtitle files for the in-app player (only for the app itself)
//  • /file?url=… passes a downloaded file (e.g. a PDF/EPUB) through to the in-app reader (only for the app itself)
//  • /trakt/* talks to Trakt for watch-history sync, adding your Trakt app's keys (only for the app itself)
//  • /ping answers "ok" so you can check the Worker is running
//
// Setup: Cloudflare dashboard → Workers & Pages → your Worker → Edit code → paste this file → Deploy.
// Optional: Settings → Variables → ALLOWED_ORIGIN = https://<your-username>.github.io
//           (only needed if you also use the GitHub Pages copy of the app)
// Optional (Trakt sync): Settings → Variables and Secrets → add TRAKT_CLIENT_ID from your app at
//           https://trakt.tv/oauth/applications (new Trakt apps use PKCE and have no secret; older apps may
//           also add TRAKT_CLIENT_SECRET as a Secret). Set the app's Redirect URI to https://<this-worker>/

const TARGET = 'https://api.torbox.app'
const TCSV_TARGET = 'https://torrents-csv.com/service'
const REPO_RAW = 'https://raw.githubusercontent.com/JuicyJimboSlice/Tor-Client/main'
const TYPES = { html:'text/html; charset=utf-8', js:'text/javascript', css:'text/css', png:'image/png',
                svg:'image/svg+xml', ico:'image/x-icon', json:'application/json', webmanifest:'application/manifest+json' }

export default {
  async fetch(request, env) {
    // Tidy settings pasted on a phone (stray spaces or line breaks break sign-in)
    env = { ...env }
    for (const k of ['TRAKT_CLIENT_ID', 'TRAKT_CLIENT_SECRET', 'ALLOWED_ORIGIN']) if (typeof env[k] === 'string') env[k] = env[k].trim()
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

      // Subtitles for the player: fetch a .srt/.vtt from TorBox's download servers (same-origin callers only)
      if (url.pathname === '/sub') {
        if (!sameOrigin) return new Response('Forbidden', { status: 403 })
        const target = url.searchParams.get('url') || ''
        if (!/^https:\/\//i.test(target)) return new Response('Bad url', { status: 400 })
        const r = await fetch(target, { redirect: 'follow' })
        const len = +(r.headers.get('Content-Length') || 0)
        if (!r.ok || len > 5e6) return new Response('Subtitle unavailable', { status: 502 })
        const text = await r.text()
        if (text.length > 5e6) return new Response('Too large', { status: 413 })
        return new Response(text, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } })
      }

      // Book files for the in-app reader: stream a file from TorBox's download servers (same-origin callers only)
      if (url.pathname === '/file') {
        if (!sameOrigin) return new Response('Forbidden', { status: 403 })
        const target = url.searchParams.get('url') || ''
        if (!/^https:\/\//i.test(target)) return new Response('Bad url', { status: 400 })
        const r = await fetch(target, { redirect: 'follow' })
        if (!r.ok) return new Response('File unavailable (' + r.status + ')', { status: 502 })
        const h = new Headers({ 'Content-Type': r.headers.get('Content-Type') || 'application/octet-stream', 'Cache-Control': 'no-store' })
        if (r.headers.get('Content-Length')) h.set('Content-Length', r.headers.get('Content-Length'))
        return new Response(r.body, { headers: h })
      }

      // Trakt: is it set up?
      if (url.pathname === '/trakt-config') {
        // The Client ID is public (it appears in Trakt's sign-in link anyway); the secret, if any, never leaves here
        return Response.json({ configured: !!env.TRAKT_CLIENT_ID, client_id: env.TRAKT_CLIENT_ID || null })
      }
      // Trakt API, with this Worker adding the app keys so the secret never reaches the browser
      if (url.pathname.startsWith('/trakt/')) {
        if (!sameOrigin) return new Response('Forbidden', { status: 403 })
        if (!env.TRAKT_CLIENT_ID) return Response.json({ error: 'Trakt is not set up in the Worker' }, { status: 501 })
        const path = url.pathname.slice('/trakt'.length)
        let body = ['GET', 'HEAD'].includes(request.method) ? undefined : await request.text()
        if (path.startsWith('/oauth/')) {
          const j = body ? JSON.parse(body) : {}
          j.client_id = env.TRAKT_CLIENT_ID
          // PKCE apps have no secret; older apps that still have one keep sending it
          if (env.TRAKT_CLIENT_SECRET && path !== '/oauth/device/code') j.client_secret = env.TRAKT_CLIENT_SECRET
          body = JSON.stringify(j)
        }
        const h = { 'Content-Type': 'application/json', 'trakt-api-version': '2', 'trakt-api-key': env.TRAKT_CLIENT_ID, 'User-Agent': 'Tor-Client/1.0' }
        if (request.headers.get('Authorization')) h['Authorization'] = request.headers.get('Authorization')
        let r = await fetch('https://api.trakt.tv' + path + url.search, { method: request.method, headers: h, body })
        // Trakt also serves sign-in from auth.trakt.tv; try it if the API host doesn't handle the OAuth call
        if (path.startsWith('/oauth/') && (r.status === 404 || r.status === 405))
          r = await fetch('https://auth.trakt.tv' + path + url.search, { method: request.method, headers: h, body })
        return new Response(r.body, { status: r.status, headers: { 'Content-Type': r.headers.get('Content-Type') || 'application/json' } })
      }

      // The app and its files, straight from the GitHub repo
      if (request.method === 'GET' && !url.pathname.startsWith('/v1/api/') && !url.pathname.startsWith('/tcsv/')) {
        const path = url.pathname === '/' ? '/index.html' : url.pathname
        if (!/^\/[\w.-]+$/.test(path)) return new Response('Not found', { status: 404 })
        const r = await fetch(REPO_RAW + path, { cf: { cacheTtl: 60, cacheEverything: true } })
        if (!r.ok) return new Response(r.status === 404 ? 'Not found' : 'Could not load from GitHub (' + r.status + ')', { status: r.status === 404 ? 404 : 502 })
        const type = TYPES[path.split('.').pop().toLowerCase()] || 'application/octet-stream'
        return new Response(r.body, { headers: {
          'Content-Type': type,
          'Cache-Control': path === '/index.html' ? 'no-cache' : 'public, max-age=3600',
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
