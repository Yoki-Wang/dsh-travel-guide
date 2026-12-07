/**
 * The plugin's local HTTP API. The page calls it with fetch() from the same
 * origin, so no RPC plumbing or extra server is involved.
 *
 * The Web carrier answers resource routes with GET/HEAD only, so this API
 * registers a raw request handler and speaks Node's HTTP directly.
 */

import { readFile } from 'node:fs/promises'
import { ApiError, withTimeout } from './http.js'
import { normalizeBrief } from './brief.js'
import { currentModel } from './llm.js'
import { buildDay, buildPacking, buildSkeleton } from './plan.js'
import { lookupWeather } from './weather.js'

export const API_PREFIX = '/travel-guide/api'
export const VERSION = '0.1.0'

const GENERATION_TIMEOUT_MS = 240000
const WEATHER_TIMEOUT_MS = 30000
const BODY_LIMIT = 512 * 1024

function modelLabel(ctx) {
  const { provider, model } = currentModel(ctx)
  return provider && model ? `${provider} / ${model}` : null
}

function send(res, status, data) {
  const text = JSON.stringify(data)
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(text)
}

async function readNodeBody(req) {
  const chunks = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > BODY_LIMIT) throw new ApiError('body-too-large', '请求内容过大')
    chunks.push(chunk)
  }
  const text = Buffer.concat(chunks).toString('utf8')
  if (!text.trim()) return {}
  try {
    return JSON.parse(text)
  } catch {
    throw new ApiError('bad-json', '请求内容不是合法 JSON')
  }
}

async function dispatch({ method, path, body, signal }, ctx) {
  if (method === 'GET' && (path === '/' || path === '/health')) {
    return { status: 200, data: { ok: true, version: VERSION, model: modelLabel(ctx) } }
  }
  if (method === 'GET' && path === '/sample') {
    try {
      const text = await readFile(new URL('../examples/sample-trip.json', import.meta.url), 'utf8')
      return { status: 200, data: { ...JSON.parse(text), ok: true } }
    } catch (error) {
      throw new ApiError('no-sample', `示例行程读取失败：${error instanceof Error ? error.message : String(error)}`, 404)
    }
  }
  if (method !== 'POST') {
    return { status: 405, data: { ok: false, error: { code: 'method-not-allowed', message: '这个接口只接受 POST' } } }
  }
  if (path === '/skeleton') {
    const brief = normalizeBrief(body.brief)
    if (!brief.destination) throw new ApiError('missing-destination', '先告诉我目的地，哪怕是「青甘大环线」这样的大范围。')
    const skeleton = await buildSkeleton(ctx, brief, withTimeout(GENERATION_TIMEOUT_MS, signal))
    return { status: 200, data: { ok: true, model: modelLabel(ctx), ...skeleton } }
  }
  if (path === '/day') {
    const brief = normalizeBrief(body.brief)
    const plan = body.plan && typeof body.plan === 'object' ? body.plan : null
    const dayIndex = Math.round(Number(body.dayIndex))
    if (!plan || !Array.isArray(plan.route) || plan.route.length === 0) {
      throw new ApiError('missing-plan', '缺少路线骨架，请先回到上一步选择方案。')
    }
    if (!Number.isFinite(dayIndex) || dayIndex < 1 || dayIndex > 30) {
      throw new ApiError('bad-day', '天数不合法')
    }
    const day = await buildDay(ctx, brief, plan, dayIndex, withTimeout(GENERATION_TIMEOUT_MS, signal))
    return { status: 200, data: { ok: true, day } }
  }
  if (path === '/packing') {
    const brief = normalizeBrief(body.brief)
    const plan = body.plan && typeof body.plan === 'object' ? body.plan : null
    const packing = await buildPacking(ctx, brief, plan, withTimeout(GENERATION_TIMEOUT_MS, signal))
    return { status: 200, data: { ok: true, ...packing } }
  }
  if (path === '/weather') {
    const weather = await lookupWeather(body.city, body.date, {
      lat: body.lat,
      lon: body.lon,
      signal: withTimeout(WEATHER_TIMEOUT_MS, signal),
    })
    return { status: 200, data: { ok: true, weather } }
  }
  throw new ApiError('not-found', `没有这个接口：${path}`, 404)
}

export async function handleNodeRequest(req, res, ctx) {
  const url = new URL(req.url || '/', 'http://127.0.0.1')
  const path = url.pathname.startsWith(API_PREFIX) ? url.pathname.slice(API_PREFIX.length) || '/' : url.pathname
  try {
    const body = req.method === 'POST' ? await readNodeBody(req) : {}
    const result = await dispatch({ method: req.method, path, body }, ctx)
    send(res, result.status, result.data)
  } catch (error) {
    if (error instanceof ApiError) {
      send(res, error.status, { ok: false, error: { code: error.code, message: error.message } })
    } else {
      const message = error instanceof Error ? error.message : String(error)
      send(res, 200, { ok: false, error: { code: 'internal', message } })
    }
  }
}
