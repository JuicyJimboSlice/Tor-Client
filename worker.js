// Cloudflare Worker: a small private proxy so your GitHub Pages site can call the TorBox API.
// It stores nothing. Your API key passes straight through to TorBox.
//
// Setup: Cloudflare dashboard → Workers & Pages → Create → Worker → paste this file → Deploy.
// Then under Settings → Variables, add ALLOWED_ORIGIN = https://<your-username>.github.io

const TARGET = 'https://api.torbox.app'

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || ''
    const allowed = (env.ALLOWED_ORIGIN || '').split(',').map(s => s.trim()).filter(Boolean)
    const ok = allowed.length === 0 || allowed.includes(origin)

    const cors = {
      'Access-Control-Allow-Origin': ok ? origin || '*' : 'null',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Access-Control-Max-Age': '86400',
      'Vary': 'Origin',
    }

    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    if (!ok) return new Response('Origin not allowed', { status: 403, headers: cors })

    const url = new URL(request.url)
    if (!url.pathname.startsWith('/v1/api/')) return new Response('Not found', { status: 404, headers: cors })

    const upstream = await fetch(TARGET + url.pathname + url.search, {
      method: request.method,
      headers: {
        'Authorization': request.headers.get('Authorization') || '',
        ...(request.headers.get('Content-Type') ? { 'Content-Type': request.headers.get('Content-Type') } : {}),
      },
      body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body,
      redirect: 'manual',
    })

    const headers = new Headers(upstream.headers)
    for (const [k, v] of Object.entries(cors)) headers.set(k, v)
    headers.delete('set-cookie')
    return new Response(upstream.body, { status: upstream.status, headers })
  },
}
