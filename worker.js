// Cloudflare Worker: a small private proxy so your GitHub Pages site can call the TorBox API.
// It stores nothing. Your API key passes straight through to TorBox.
//
// Setup: Cloudflare dashboard → Workers & Pages → Create → Worker → paste this file → Deploy.
// Then under Settings → Variables, add ALLOWED_ORIGIN = https://<your-username>.github.io

const TARGET = 'https://api.torbox.app'
const TCSV_TARGET = 'https://torrents-csv.com/service'  // public torrent index used for search

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || ''
    const norm = s => s.trim().toLowerCase().replace(/\/+$/, '')
    const allowed = (env.ALLOWED_ORIGIN || '').split(',').map(norm).filter(Boolean)
    const ok = allowed.length === 0 || allowed.includes(norm(origin))

    const cors = {
      // Echo the origin even when refused, so the app can show the real error message
      'Access-Control-Allow-Origin': origin || '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Max-Age': '86400',
      'Vary': 'Origin',
    }

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    if (!ok) return Response.json(
      { success: false, detail: `Proxy refused this site (${origin}). Set ALLOWED_ORIGIN in Cloudflare to exactly: ${origin}` },
      { status: 403, headers: cors })

    const url = new URL(request.url)
    let upstreamUrl
    if (url.pathname.startsWith('/v1/api/')) upstreamUrl = TARGET + url.pathname + url.search
    else if (url.pathname.startsWith('/tcsv/')) upstreamUrl = TCSV_TARGET + url.pathname.slice('/tcsv'.length) + url.search
    else return new Response('Not found', { status: 404, headers: cors })

    let upstream
    try {
    upstream = await fetch(upstreamUrl, {
      method: request.method,
      headers: {
        ...(upstreamUrl.startsWith(TARGET) ? { 'Authorization': request.headers.get('Authorization') || '' } : { 'User-Agent': 'tor-client-proxy' }),
        ...(request.headers.get('Content-Type') ? { 'Content-Type': request.headers.get('Content-Type') } : {}),
      },
      body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body,
      redirect: 'follow',
    })
    } catch (e) {
      // Return a readable error (with CORS headers) instead of a blank failure
      return Response.json({ success: false, detail: 'Proxy could not reach ' + new URL(upstreamUrl).host + ': ' + e.message },
        { status: 502, headers: cors })
    }

    const headers = new Headers(upstream.headers)
    for (const [k, v] of Object.entries(cors)) headers.set(k, v)
    headers.delete('set-cookie')
    return new Response(upstream.body, { status: upstream.status, headers })
  },
}
