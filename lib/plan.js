/**
 * The three generation steps: route skeleton, one day, packing list.
 * Every value that reaches the page is normalized here, so the UI can trust
 * the shape even when the model drifts.
 */

import { generateJson } from './llm.js'
import { roomsFor } from './brief.js'
import {
  SKELETON_SYSTEM,
  DAY_SYSTEM,
  PACKING_SYSTEM,
  buildSkeletonPrompt,
  buildDayPrompt,
  buildPackingPrompt,
} from './prompts.js'

const num = (value, fallback = 0) => {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}
const str = (value, fallback = '') => (typeof value === 'string' && value.trim() ? value.trim() : fallback)
const arr = (value) => (Array.isArray(value) ? value : [])
const round = (value, digits = 1) => {
  const factor = 10 ** digits
  return Math.round(num(value) * factor) / factor
}

function normalizeLeg(leg, index) {
  const to = str(leg.to)
  const overnight = str(leg.overnight, to).replace(/[（(].*$/, '').trim() || to
  return {
    day: Math.round(num(leg.day, index + 1)),
    from: str(leg.from),
    to,
    km: Math.max(0, round(leg.km, 0)),
    hours: Math.max(0, round(leg.hours, 1)),
    overnight,
    highlight: str(leg.highlight),
  }
}

function normalizePlan(raw, brief) {
  const route = arr(raw.route).map(normalizeLeg).filter((leg) => leg.from || leg.to)
  route.forEach((leg, index) => { if (!leg.day) leg.day = index + 1 })
  route.sort((a, b) => a.day - b.day)
  const days = route.length
  return {
    label: str(raw.label, `${days} 天`),
    days,
    totalKm: Math.round(route.reduce((sum, leg) => sum + leg.km, 0)),
    maxAltitude: Math.max(0, round(raw.maxAltitude, 0)),
    summary: str(raw.summary),
    route,
    warnings: arr(raw.warnings).map((item) => str(item)).filter(Boolean).slice(0, 6),
  }
}

function validateSkeleton(value) {
  if (!value || typeof value !== 'object') return false
  return arr(value.plans).some((plan) => plan && arr(plan.route).length >= 1)
}

function normalizeSkeleton(raw, brief) {
  const plans = arr(raw.plans).map((plan) => normalizePlan(plan ?? {}, brief)).filter((plan) => plan.route.length > 0)
  if (!plans.length) throw new Error('模型没有给出可用的路线骨架')
  return {
    title: str(raw.title, brief.destination ? `${brief.destination} · ${plans[0].days} 天` : `${plans[0].days} 天行程`),
    plans: plans.slice(0, 3),
  }
}

export async function buildSkeleton(ctx, brief, signal) {
  let lastError = null
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const prompt = attempt === 0
      ? buildSkeletonPrompt(brief)
      : `${buildSkeletonPrompt(brief)}\n\n【再次强调】上一次你把目的地换掉了。目的地只能是「${brief.destination}」，请重写 JSON。`
    const raw = await generateJson(ctx, {
      system: SKELETON_SYSTEM,
      prompt,
      maxTokens: 9000,
      validate: validateSkeleton,
      signal,
    })
    const skeleton = normalizeSkeleton(raw, brief)
    try {
      guardDestination(skeleton, brief)
      return skeleton
    } catch (error) {
      lastError = error
    }
  }
  throw lastError || new Error('路线生成失败，请重试')
}

/**
 * 便宜/高速模型偶尔会自作主张换目的地。这里做一次语义校验：
 * 目的地（取前两个字，兼容「川西大环线」这类区域名）必须出现在路线里。
 */
function guardDestination(skeleton, brief) {
  const list = Array.isArray(brief.destinations) && brief.destinations.length
    ? brief.destinations
    : [brief.destination]
  const keys = [...new Set(list.map((item) => String(item || '').trim()).filter((item) => item.length >= 2))]
  if (!keys.length) return
  const haystack = JSON.stringify(skeleton)
  const missing = keys.filter((item) => !haystack.includes(item.slice(0, 2)))
  if (missing.length) {
    throw new Error(`模型漏掉了目的地「${missing.join('、')}」，请重试一次`)
  }
}

function validateDay(value) {
  if (!value || typeof value !== 'object') return false
  const detail = typeof value.transport?.detail === 'string' ? value.transport.detail : ''
  // 一段交通里塞进全天计划（厦门那条 08:00-09:00 塞了轮渡/往返/晚间）就是不合格
  if (detail.length > 140) return false
  const hasContent = str(value.title) || arr(value.stops).length > 0 || str(value.transport?.detail) || str(value.stay?.name)
  return Boolean(hasContent)
}

function normalizeDay(raw, dayIndex, brief) {
  const transportRaw = raw.transport && typeof raw.transport === 'object' ? raw.transport : {}
  const stayRaw = raw.stay && typeof raw.stay === 'object' ? raw.stay : {}
  const costRaw = raw.cost && typeof raw.cost === 'object' ? raw.cost : {}
  const sameAsPrevious = stayRaw.sameAsPrevious === true
  return {
    day: dayIndex,
    title: str(raw.title, `第 ${dayIndex} 天`),
    city: str(raw.city),
    lat: Number.isFinite(Number(raw.lat)) ? Math.round(Number(raw.lat) * 100) / 100 : null,
    lon: Number.isFinite(Number(raw.lon)) ? Math.round(Number(raw.lon) * 100) / 100 : null,
    altitude: Number.isFinite(Number(raw.altitude)) && Number(raw.altitude) > 0
      ? Math.round(Number(raw.altitude))
      : null,
    departure: {
      time: str(raw.departure?.time),
      reason: str(raw.departure?.reason),
    },
    transport: {
      mode: str(transportRaw.mode, '自驾'),
      detail: str(transportRaw.detail),
      km: Math.max(0, round(transportRaw.km, 0)),
      hours: Math.max(0, round(transportRaw.hours, 1)),
      cost: Math.max(0, round(transportRaw.cost, 0)),
      tolls: Math.max(0, round(transportRaw.tolls, 0)),
      estimate: transportRaw.estimate !== false,
      charging: arr(transportRaw.charging)
        .map((item) => ({
          place: str(item?.place),
          minutes: Math.max(0, round(item?.minutes, 0)),
          note: str(item?.note),
        }))
        .filter((item) => item.place),
    },
    stops: arr(raw.stops)
      .map((item) => ({
        name: str(item?.name),
        ticket: Math.max(0, round(item?.ticket, 0)),
        hours: Math.max(0, round(item?.hours, 1)),
        estimate: item?.estimate !== false,
        note: str(item?.note),
        booking: str(item?.booking),
      }))
      .filter((item) => item.name)
      .slice(0, 6),
    food: arr(raw.food)
      .map((item) => ({
        name: str(item?.name),
        meal: str(item?.meal),
        perPerson: Math.max(0, round(item?.perPerson, 0)),
        note: str(item?.note),
        estimate: item?.estimate !== false,
      }))
      .filter((item) => item.name)
      // 用户一开始就说过「不要太晚」：夜宵/深夜这类安排直接丢掉
      .filter((item) => !(/(不要太晚|别太晚|早点休息|不要熬夜|早睡|晚上别太晚)/.test(String(brief?.extra || '')) && /夜宵|宵夜|深夜|凌晨/.test(item.meal)))
      .slice(0, 5),
    stay: {
      city: str(stayRaw.city),
      name: str(stayRaw.name),
      pricePerRoom: Math.max(0, round(stayRaw.pricePerRoom, 0)),
      rooms: Math.max(0, Math.round(num(stayRaw.rooms, roomsFor(brief)))),
      nights: sameAsPrevious ? 0 : Math.max(0, Math.round(num(stayRaw.nights, 1))),
      reason: str(stayRaw.reason),
      estimate: stayRaw.estimate !== false,
      sameAsPrevious,
    },
    packing: arr(raw.packing).map((item) => str(item)).filter(Boolean).slice(0, 10),
    tips: arr(raw.tips).map((item) => str(item)).filter(Boolean).slice(0, 6),
    cost: {
      transport: Math.max(0, round(costRaw.transport, 0)),
      tickets: Math.max(0, round(costRaw.tickets, 0)),
      food: Math.max(0, round(costRaw.food, 0)),
      stay: Math.max(0, round(costRaw.stay, 0)),
      other: Math.max(0, round(costRaw.other, 0)),
    },
  }
}

export async function buildDay(ctx, brief, plan, dayIndex, signal) {
  const raw = await generateJson(ctx, {
    system: DAY_SYSTEM,
    prompt: buildDayPrompt(brief, plan, dayIndex),
    maxTokens: 7000,
    validate: validateDay,
    signal,
  })
  const day = normalizeDay(raw ?? {}, dayIndex, brief)
  if (!day.city) {
    const leg = arr(plan.route).find((item) => Number(item.day) === dayIndex)
    day.city = leg?.overnight ?? ''
  }
  return day
}

function validatePacking(value) {
  return Boolean(value && typeof value === 'object' && arr(value.groups).some((group) => arr(group?.items).length > 0))
}

export async function buildPacking(ctx, brief, plan, signal) {
  const raw = await generateJson(ctx, {
    system: PACKING_SYSTEM,
    prompt: buildPackingPrompt(brief, plan),
    maxTokens: 7000,
    validate: validatePacking,
    signal,
  })
  return {
    groups: arr(raw.groups)
      .map((group) => ({
        title: str(group?.title, '其他'),
        items: arr(group?.items)
          .map((item) => ({
            name: str(item?.name),
            qty: str(item?.qty),
            note: str(item?.note),
            essential: item?.essential === true,
          }))
          .filter((item) => item.name)
          .slice(0, 12),
      }))
      .filter((group) => group.items.length > 0)
      .slice(0, 8),
  }
}
