/**
 * Host half of 即刻出发: the product page plus its local API.
 * The page itself is served verbatim from web/app.html; the API generates
 * itineraries, looks up weather and exposes the sample trip.
 */

import { readFile } from 'node:fs/promises'
import { API_PREFIX, handleNodeRequest } from './lib/routes.js'

const PAGE_PREFIX = '/travel-guide/app'
const FONT_PREFIX = '/travel-guide/fonts'

export function apply(ctx) {
  ctx.inject(['webServer'], (scope) => {
    scope.effect(() => scope.webServer.register({
      kind: 'prefix',
      path: API_PREFIX,
      handler: (req, res) => handleNodeRequest(req, res, ctx),
    }))
    scope.effect(() => scope.webServer.register({
      kind: 'prefix',
      path: PAGE_PREFIX,
      resource: async () => {
        const html = await readFile(new URL('./web/app.html', import.meta.url), 'utf8')
        return new Response(html, {
          headers: {
            'content-type': 'text/html; charset=utf-8',
            'cache-control': 'no-store',
          },
        })
      },
    }))
    scope.effect(() => scope.webServer.register({
      kind: 'prefix',
      path: FONT_PREFIX,
      resource: async (request) => {
        const url = new URL(request.url)
        const name = decodeURIComponent(url.pathname.slice(FONT_PREFIX.length + 1))
        if (!/^[A-Za-z0-9._-]+\.(ttf|woff2|otf)$/.test(name)) {
          return new Response('not found', { status: 404 })
        }
        const bytes = await readFile(new URL(`./web/fonts/${name}`, import.meta.url))
        const type = name.endsWith('.woff2') ? 'font/woff2' : name.endsWith('.otf') ? 'font/otf' : 'font/ttf'
        return new Response(bytes, {
          headers: {
            'content-type': type,
            'cache-control': 'public, max-age=31536000, immutable',
          },
        })
      },
    }))
  })
}
