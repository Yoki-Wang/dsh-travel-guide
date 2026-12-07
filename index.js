/**
 * Host half of 即刻出发: one local HTTP API for the page.
 * The Client module owns the rendering; nothing here registers tools or
 * writes session events, so the plugin stays invisible to the model.
 */

import { API_PREFIX, handleNodeRequest } from './lib/routes.js'

export function apply(ctx) {
  ctx.inject(['webServer'], (scope) => {
    scope.effect(() => scope.webServer.register({
      kind: 'prefix',
      path: API_PREFIX,
      handler: (req, res) => handleNodeRequest(req, res, ctx),
    }))
  })
}
