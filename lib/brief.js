/**
 * Brief: the user's trip parameters, normalized once on the host so every
 * prompt and every derived number (rooms, budget, day window) agrees.
 */

const TRANSPORT = new Set(['self-drive', 'public'])
const FUEL = new Set(['ev', 'gas'])
const CAMPING = new Set(['none', 'camp', 'car'])
const PRIORITY = new Set(['stars', 'price'])
const CROWD = new Set(['student', 'worker', 'senior'])
const INTENSITY = new Set(['relaxed', 'balanced', 'packed'])

/** How each group changes what a good plan looks like. */
export const CROWD_LABELS = {
  student: '大学生 / 年轻人',
  worker: '上班族',
  senior: '中老年',
}

export const INTENSITY_LABELS = {
  relaxed: '松弛',
  balanced: '适中',
  packed: '紧凑',
}

const CROWD_RULES = {
  student: '预算敏感：优先学生票、青旅或经济型酒店、公共交通/拼车/夜车；可接受早起与长途大巴；不安排必须自驾或高消费的项目；吃饭以本地小吃和人均 40 元内为主。',
  worker: '假期有限：优先效率，少换酒店、少绕路，行程要塞得进请假天数；住宿要能睡好（隔音、可停车），周五晚或周六早出发、周日回；每天留出可压缩的弹性。',
  senior: '同行可能有 60 岁以上：单日驾驶不超过 250 km，不安排夜间行车，不连续两晚住在 2500 m 以上；住宿要有电梯、保暖、离卫生院/医院近；饮食清淡、少油少辣；高海拔景点只短时停留，不安排徒步强度大的项目；每 2 小时必须停车活动。',
}

const INTENSITY_RULES = {
  relaxed: '松弛：每天驾驶不超过 250 km，1–2 个景点，08:30–09:00 出发，中午留 1 小时休息，优先连住两晚，每天 16:30 前到落脚点。',
  balanced: '适中：每天驾驶不超过 350 km，2–3 个景点，08:00 左右出发，每天一顿正经午饭，不安排连夜赶路。',
  packed: '紧凑：每天驾驶不超过 450 km，3–4 个景点，07:00–07:30 出发，接受早出晚归，但必须保证 7 小时睡眠。',
}

function clampNumber(value, fallback, min, max) {
  const parsed = typeof value === 'number' ? value : Number.parseFloat(String(value ?? ''))
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(max, Math.max(min, parsed))
}

function text(value, limit = 400) {
  return String(value ?? '').trim().slice(0, limit)
}

function isoDate(value) {
  const match = /^\d{4}-\d{2}-\d{2}$/.exec(String(value ?? '').trim())
  return match ? match[0] : new Date().toISOString().slice(0, 10)
}

export function normalizeBrief(input) {
  const raw = input && typeof input === 'object' ? input : {}
  const rangeMode = raw.rangeMode === true
  let daysMin
  let daysMax
  if (rangeMode) {
    daysMin = clampNumber(raw.daysMin, 4, 1, 30)
    daysMax = Math.max(daysMin, clampNumber(raw.daysMax, daysMin, 1, 30))
  } else if (Number.isFinite(Number(raw.days)) && Number(raw.days) > 0) {
    daysMin = clampNumber(raw.days, 3, 1, 30)
    daysMax = daysMin
  } else {
    daysMin = clampNumber(raw.daysMin, 4, 1, 30)
    daysMax = Math.max(daysMin, clampNumber(raw.daysMax, daysMin, 1, 30))
  }
  const peopleTotal = Math.round(clampNumber(raw.peopleTotal, numOr(raw, ['male', 'female', 'child'], 2), 1, 30))
  const peopleMale = Math.round(clampNumber(raw.peopleMale, numOr(raw, ['male'], Math.ceil(peopleTotal / 2)), 0, peopleTotal))
  const peopleFemale = Math.min(peopleTotal - peopleMale, Math.round(clampNumber(raw.peopleFemale, numOr(raw, ['female'], peopleTotal - peopleMale), 0, peopleTotal)))
  const oneTimeRaw = raw.oneTime && typeof raw.oneTime === 'object' ? raw.oneTime : {}
  const dis = raw.dis && typeof raw.dis === 'object' ? raw.dis : {}
  const drive = raw.transport ? raw.transport === 'self-drive' : (raw.big === 'drive' || raw.small === 'drive')
  const ages = Array.isArray(raw.ages) ? raw.ages : []
  const crowd = CROWD.has(raw.crowd)
    ? raw.crowd
    : ages.includes('senior') ? 'senior' : ages.includes('youth') ? 'student' : 'worker'
  const routeRaw = raw.route && typeof raw.route === 'object' ? raw.route : null
  const routeCities = Array.isArray(routeRaw?.cities) ? routeRaw.cities.map((x) => text(x, 20)).filter(Boolean) : []
  const routeSpots = Array.isArray(routeRaw?.spots) ? routeRaw.spots.map((x) => text(x, 20)).filter(Boolean) : []
  const routeName = text(routeRaw?.name, 40)
  return {
    routeName,
    routeCities,
    routeSpots,
    routeHint: routeName
      ? `用户选择了成熟自驾路线「${routeName}」。请严格沿这条路线安排：途经 ${routeCities.slice(0, 10).join('、')}；核心景点 ${routeSpots.slice(0, 8).join('、')}。除非用户明确要求替换，不要改成其它路线或城市。`
      : '',
    destination: text(raw.destination ?? raw.to, 120),
    destinations: (() => {
      const rawText = text(raw.destination ?? raw.to, 120)
      return rawText.split(/[\s,，、;；/]+/).map((item) => item.trim()).filter(Boolean)
    })(),
    destFirst: text(raw.destFirst, 40),
    destLast: text(raw.destLast, 40),
    origin: text(raw.origin ?? raw.from, 120),
    startDate: isoDate(raw.startDate ?? raw.start),
    daysMin,
    daysMax,
    peopleTotal,
    peopleMale,
    peopleFemale,
    couples: Math.round(clampNumber(raw.couples, 0, 0, Math.floor(peopleTotal / 2))),
    transport: drive ? 'self-drive' : 'public',
    localMode: ['public', 'mix', 'drive', 'charter'].includes(raw.small) ? raw.small : (drive ? 'drive' : 'public'),
    bigMode: ['local', 'drive', 'flight', 'train'].includes(raw.big) ? raw.big : (drive ? 'drive' : 'public'),
    stayMode: raw.stayMode === 'friends' ? 'friends' : 'hotel',
    fuel: raw.car === 'ev' || raw.fuel === 'ev' ? 'ev' : 'gas',
    evRange: Math.round(clampNumber(raw.evRange, 450, 120, 1200)),
    camping: (raw.camp && raw.camp !== 'none') || raw.camping === 'camp' ? 'camp' : raw.camping === 'car' ? 'car' : 'none',
    lodgingStars: Math.round(clampNumber(raw.lodgingStars ?? raw.star, 3, 0, 5)),
    lodgingPrice: Math.round(clampNumber(raw.lodgingPrice ?? raw.priceCap, 400, 0, 6000)),
    lodgingPriority: raw.conflict === 'star' || raw.lodgingPriority === 'stars' ? 'stars' : 'price',
    budget: Math.round(clampNumber(raw.budget, 0, 0, 200000)),
    crowd,
    intensity: INTENSITY.has(raw.intensity) ? raw.intensity : 'balanced',
    photo: raw.photo === true,
    extra: text(raw.extra ?? raw.other, 600),
    oneTime: {
      underwear: Boolean(oneTimeRaw.underwear ?? dis.underwear),
      socks: Boolean(oneTimeRaw.socks ?? dis.socks),
      wipes: Boolean(oneTimeRaw.wipes ?? dis.wipes),
      mattress: Boolean(oneTimeRaw.mattress ?? dis.mattress),
    },
  }
}

function numOr(raw, keys, fallback) {
  for (const key of keys) {
    const value = Number(raw[key])
    if (Number.isFinite(value)) return value
  }
  return fallback
}

/** Rooms the group needs: each couple claims one, the rest pair up same-sex. */
export function roomsFor(brief) {
  const couples = Math.min(brief.couples, Math.floor(brief.peopleTotal / 2))
  const rest = Math.max(0, brief.peopleTotal - couples * 2)
  return Math.max(1, couples + Math.ceil(rest / 2))
}

export function extraNights(brief) {
  return brief.daysMax > brief.daysMin
}

/** A compact, readable description of the brief for the model. */
export function describeBrief(brief) {
  const rooms = roomsFor(brief)
  const lines = []
  if (brief.routeHint) lines.push(brief.routeHint)
  const dayRange = brief.daysMin === brief.daysMax
    ? `${brief.daysMin} 天`
    : `${brief.daysMin}–${brief.daysMax} 天（请给两个方案：${brief.daysMin} 天紧凑版和 ${brief.daysMax} 天舒适版）`
  if (brief.origin) lines.push(`出发地：${brief.origin}`)
  const destList = Array.isArray(brief.destinations) ? brief.destinations : []
  if (destList.length > 1) {
    const ordered = [brief.destFirst, ...destList, brief.destLast].filter(Boolean)
    const unique = ordered.filter((item, index) => ordered.indexOf(item) === index)
    lines.push(`目的地（多个，按顺序都要走到）：${unique.join(' → ')}`)
    lines.push(
      `硬性要求：出发地「${brief.origin || '未知'}」只作为起点和终点，不要把出发地城市本身当作游玩目的地；` +
      '行程必须覆盖上面每一个目的地，并在这些城市之间安排交通。'
    )
  } else {
    lines.push(`目的地：${destList[0] || brief.destination || '未填写，请按常见国内路线合理推荐'}`)
  }
  lines.push(`出发日期：${brief.startDate}`)
  const lateNight = /不要太晚|别太晚|早点休息|不要熬夜|早睡|晚上别太晚/.test(String(brief.extra || ''))
  lines.push('每日时间窗：活动安排在 07:00–21:30 之间，最晚不超过 22:00；不要安排凌晨或深夜的活动。' +
    (lateNight ? '用户明确说过不要太晚，请把每天的结束时间压到 21:00 前。' : ''))
  lines.push(`天数：${dayRange}`)
  lines.push(`人数：${brief.peopleTotal} 人（男 ${brief.peopleMale} / 女 ${brief.peopleFemale}${brief.couples ? `，其中情侣/夫妻 ${brief.couples} 对` : ''}），每晚需要 ${rooms} 间房`)
  lines.push(`出行人群：${CROWD_LABELS[brief.crowd]}。${CROWD_RULES[brief.crowd]}`)
  lines.push(`旅行强度：${INTENSITY_LABELS[brief.intensity]}。${INTENSITY_RULES[brief.intensity]}`)
  lines.push('强度与人群冲突时，以人群的限制为准（例如中老年选了紧凑，就压到中老年的上限，并在 warnings 里说明你压了哪一条）。')
  if (brief.bigMode === 'local') {
    lines.push('大交通：用户选择「不考虑大交通」——出发地到目的地不需要机票或火车票，不要安排城际交通，也不要在预算里计往返车票费用；行程直接从目的地当地开始。')
  } else if (brief.bigMode === 'flight' || brief.bigMode === 'train') {
    lines.push(`大交通：用户已选择${brief.bigMode === 'flight' ? '飞机' : '火车 / 高铁'}往返，只在第一天写一次班次与票价（预估），不要每天重复，也不要在当地交通里重复计费。`)
  }
  if (brief.transport === 'self-drive') {
    lines.push(brief.fuel === 'ev'
      ? `交通：自驾电动车，满电续航约 ${brief.evRange} km（请按可用 70% 规划充电点，并把充电时间算进行程）`
      : '交通：自驾燃油车（请给出过路费与油费估算）')
    lines.push('小交通：停车费、景区摆渡车、必要时打车的费用都要计入当天开支；按实际里程估算油费 / 电费。')
  } else {
    const mode = brief.localMode
    if (mode === 'mix') {
      lines.push('当地交通：公共交通 + 打车。请逐段决定用哪种，规则：①地铁/公交直达或 3 km 以内 → 公共交通；②距离 ≥3 km、公交需换乘 2 次以上、或公共交通耗时比打车多 30 分钟以上，且打车只比公共交通贵 30 元以内 → 打车；③每段都写明方式、里程、耗时与价格。')
    } else if (mode === 'charter') {
      lines.push('当地交通：全程包车（按天计价，给出车型、每天价格与是否含油费过路费；不要另外安排打车）。')
    } else {
      lines.push('当地交通：全程公共交通（地铁 / 公交 / 大巴 / 景区班车），不要安排打车；每段写明线路、里程、耗时与票价。')
    }
    lines.push('小交通同样要影响行程与预算：把每段的耗时算进时间线，把票价算进当天开支。')
  }
  lines.push(`住宿：${brief.stayMode === 'friends' ? '住朋友 / 亲戚家，不需要订酒店，房费按 0 计；不要推荐酒店，每天住哪由用户和亲友商量' : `${brief.lodgingStars ? `${brief.lodgingStars} 星及以上` : '不限星级'}，${brief.lodgingPrice > 0 ? `每间每晚不超过 ¥${brief.lodgingPrice}` : '单价不限'}；星级与价格冲突时优先${brief.lodgingPriority === 'stars' ? '保证星级' : '保证价格'}`}`)
  lines.push(brief.budget > 0 ? `人均预算：¥${brief.budget}（${brief.bigMode === 'local' ? '不含大交通' : '含往返大交通'}；超预算需在 warnings 里说明超了多少）` : '人均预算：未设定，按人群与住宿档次给合理估算，并在预算说明里写清口径')
  if (brief.photo) lines.push('旅拍：需要半天跟拍（按 ¥499 估算，写进预算与某一天的时间线）')
  lines.push(`露营/住车：${brief.camping === 'camp' ? '安排露营（需要营地或允许露营的点位，给出营地费用）' : brief.camping === 'car' ? '住车上（需要安全停车点与厕所/补给）' : '不安排'}`)
  const oneTime = []
  if (brief.oneTime.underwear) oneTime.push('一次性内衣裤')
  if (brief.oneTime.socks) oneTime.push('一次性袜子')
  if (brief.oneTime.wipes) oneTime.push('一次性酒精棉片')
  if (brief.oneTime.mattress) oneTime.push('一次性床垫')
  if (oneTime.length) lines.push(`须自带的一次性用品：${oneTime.join('、')}`)
  if (brief.extra) lines.push(`其他要求：${brief.extra}`)
  return lines.join('\n')
}
