/**
 * Model access for the travel guide.
 *
 * The plugin borrows the user's default model, so it needs no key of its own.
 * Every generation is a plain completion asked for strict JSON; the caller
 * validates the shape and retries once with a repair instruction.
 */

/** Read the user's default model selection without assuming its field names. */
export function currentModel(ctx) {
  const selection = ctx.get('agentDefaultModel')?.currentSelection?.() ?? {}
  const provider = selection.provider ?? selection.providerId
  const model = selection.model ?? selection.modelId
  return { provider, model, reasoningEffort: selection.reasoningEffort }
}

/**
 * One streamed call, collected into text. Reasoning-heavy models can spend the
 * whole token budget thinking, so the caller also gets the finish reason and a
 * tally of chunk kinds for a useful failure message.
 */
async function streamOnce(ctx, llm, options) {
  const { provider, model, reasoningEffort } = currentModel(ctx)
  if (!provider || !model) {
    throw new Error('还没有选择默认模型。请先到「设置 → 模型」里选一个，再回来生成行程。')
  }
  const messages = [{ role: 'user', content: [{ type: 'text', text: String(options.prompt ?? '') }] }]
  const request = {
    provider,
    model,
    system: options.system,
    messages,
    maxTokens: options.maxTokens,
    temperature: options.temperature,
    signal: options.signal,
  }
  const effort = options.effort ?? reasoningEffort
  if (effort) request.reasoningEffort = effort

  let text = ''
  let blockText = ''
  let finish = ''
  let failure = ''
  const seen = new Map()
  for await (const chunk of llm.stream(request)) {
    if (!chunk || typeof chunk !== 'object') continue
    seen.set(chunk.type, (seen.get(chunk.type) ?? 0) + 1)
    if (chunk.type === 'text-delta' && typeof chunk.text === 'string') {
      text += chunk.text
      continue
    }
    if (chunk.type === 'block-end' && chunk.block && chunk.block.type === 'text' && typeof chunk.block.text === 'string') {
      blockText = chunk.block.text
      continue
    }
    if (chunk.type === 'finish' && chunk.reason) {
      finish = chunk.reason.kind || 'unknown'
      if (chunk.reason.kind === 'error' || chunk.reason.kind === 'aborted') {
        failure = chunk.reason.failure?.message || ''
      }
    }
  }
  return { text: text || blockText, finish, failure, seen }
}

async function completeText(ctx, options) {
  const llm = ctx.get('llm')
  if (!llm || typeof llm.stream !== 'function') {
    throw new Error('当前环境没有可用的模型服务，无法生成行程。')
  }
  const first = await streamOnce(ctx, llm, options)
  if (first.failure) throw new Error(first.failure || '模型调用失败，请稍后重试。')
  if (first.text.trim()) return first.text

  // Reasoning ate the whole budget: retry once with the cheapest effort.
  if (first.finish === 'max-tokens') {
    try {
      const lean = await streamOnce(ctx, llm, { ...options, effort: 'low', maxTokens: Math.max(options.maxTokens || 0, 8000) })
      if (lean.failure) throw new Error(lean.failure)
      if (lean.text.trim()) return lean.text
    } catch {
      /* fall through to the diagnostic error below */
    }
  }
  const tally = [...first.seen.entries()].map(([kind, count]) => `${kind}:${count}`).join(', ') || '无输出'
  throw new Error(`模型只输出了思考过程，没有正文（结束原因 ${first.finish || '未知'}；收到 ${tally}）。请在 设置 → 模型 里换一个模型，或把推理强度调低。`)
}

/** Tolerate a code fence or a chatty prefix, then parse the JSON object. */
export function parseLooseJson(text) {
  const trimmed = String(text ?? '').trim()
  const unfenced = trimmed.replace(/^```(?:json|JSON)?\s*/, '').replace(/```\s*$/, '').trim()
  try {
    return JSON.parse(unfenced)
  } catch {
    const start = unfenced.indexOf('{')
    const end = unfenced.lastIndexOf('}')
    if (start >= 0 && end > start) {
      return JSON.parse(unfenced.slice(start, end + 1))
    }
    throw new Error('模型没有返回合法 JSON')
  }
}

/**
 * Generate one JSON object. `validate` returns true when the shape is usable;
 * a failure triggers one repair attempt before the call gives up.
 */
export async function generateJson(ctx, options) {
  const attempts = options.attempts ?? 3
  let lastError = '未知原因'
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    const prompt = attempt === 0
      ? options.prompt
      : `${options.prompt}\n\n【重要】上一次的输出不是合法 JSON，或缺少必填字段。这一次只输出一个 JSON 对象本身，不要解释、不要 Markdown 代码块；字符串里不要出现未转义的换行、引号或注释。`
    const raw = await completeText(ctx, {
      system: options.system,
      prompt,
      maxTokens: options.maxTokens,
      temperature: attempt === 0 ? 0.6 : 0.2,
      signal: options.signal,
    })
    try {
      const value = parseLooseJson(raw)
      if (options.validate && !options.validate(value)) throw new Error('返回的 JSON 缺少必要字段')
      return value
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error)
    }
  }
  throw new Error(`模型输出无法解析：${lastError}`)
}
