/** Small HTTP helpers shared by the travel-guide API routes. */

export class ApiError extends Error {
  constructor(code, message, status = 200) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
  }
}

const JSON_HEADERS = {
  'content-type': 'application/json; charset=utf-8',
  'cache-control': 'no-store',
}

/** A JSON response the page can always parse, whatever happened. */
export function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: JSON_HEADERS })
}

/** Read a bounded JSON body; an empty body reads as {}. */
export async function readJsonBody(request, limit = 512 * 1024) {
  let text = ''
  try {
    text = await request.text()
  } catch {
    throw new ApiError('body-unreadable', '无法读取请求内容')
  }
  if (text.length > limit) throw new ApiError('body-too-large', '请求内容过大')
  if (!text.trim()) return {}
  try {
    return JSON.parse(text)
  } catch {
    throw new ApiError('bad-json', '请求内容不是合法 JSON')
  }
}

/** One signal that aborts on caller cancellation or on timeout. */
export function withTimeout(ms, signal) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(new Error('请求超时')), ms)
  if (typeof timer.unref === 'function') timer.unref()
  const settle = () => {
    clearTimeout(timer)
    if (signal) signal.removeEventListener('abort', onAbort)
  }
  const onAbort = () => {
    settle()
    controller.abort(signal && signal.reason)
  }
  if (signal) {
    if (signal.aborted) controller.abort(signal.reason)
    else signal.addEventListener('abort', onAbort, { once: true })
  }
  controller.signal.addEventListener('abort', settle, { once: true })
  return controller.signal
}
