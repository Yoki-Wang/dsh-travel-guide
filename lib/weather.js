/**
 * Weather from open-meteo: a free, key-less forecast API.
 * Coordinates come from the itinerary itself when it supplies them; otherwise
 * a geocoder resolves the town name. A lookup never invents data: outside the
 * forecast window it answers `available: false` with a reason the page prints.
 */

const GEOCODE_URL = 'https://geocoding-api.open-meteo.com/v1/search'
const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search'
const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast'
const FORECAST_WINDOW_DAYS = 15

const WEATHER_CODES = {
  0: ['晴', '☀️'],
  1: ['晴间多云', '🌤'],
  2: ['多云', '⛅'],
  3: ['阴', '☁️'],
  45: ['雾', '🌫'],
  48: ['雾凇', '🌫'],
  51: ['小毛毛雨', '🌦'],
  53: ['毛毛雨', '🌦'],
  55: ['大毛毛雨', '🌦'],
  56: ['冻毛毛雨', '🌧'],
  57: ['冻毛毛雨', '🌧'],
  61: ['小雨', '🌧'],
  63: ['中雨', '🌧'],
  65: ['大雨', '🌧'],
  66: ['冻雨', '🌧'],
  67: ['冻雨', '🌧'],
  71: ['小雪', '🌨'],
  73: ['中雪', '🌨'],
  75: ['大雪', '❄️'],
  77: ['雪粒', '🌨'],
  80: ['阵雨', '🌦'],
  81: ['强阵雨', '🌧'],
  82: ['暴雨', '⛈'],
  85: ['阵雪', '🌨'],
  86: ['强阵雪', '❄️'],
  95: ['雷阵雨', '⛈'],
  96: ['雷雨冰雹', '⛈'],
  99: ['强雷雨冰雹', '⛈'],
}

function describeCode(code) {
  const entry = WEATHER_CODES[code]
  return { text: entry ? entry[0] : '未知天气', emoji: entry ? entry[1] : '🌡' }
}

async function fetchJson(url, signal, timeoutMs = 8000) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(new Error('天气服务超时')), timeoutMs)
  if (typeof timer.unref === 'function') timer.unref()
  const onAbort = () => controller.abort(signal && signal.reason)
  if (signal) {
    if (signal.aborted) controller.abort(signal.reason)
    else signal.addEventListener('abort', onAbort, { once: true })
  }
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        'user-agent': 'dsh-travel-guide/0.1 (https://github.com/Yoki-Wang/dsh-travel-guide)',
        accept: 'application/json',
      },
    })
    if (!response.ok) {
      const error = new Error(`天气服务返回 ${response.status}`)
      error.status = response.status
      throw error
    }
    return await response.json()
  } finally {
    clearTimeout(timer)
    if (signal) signal.removeEventListener('abort', onAbort)
  }
}

function daysUntil(dateText) {
  const target = Date.parse(`${dateText}T00:00:00Z`)
  if (!Number.isFinite(target)) return 0
  const today = new Date()
  const start = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())
  return Math.round((target - start) / 86400000)
}

function pickPlace(results, city) {
  if (!Array.isArray(results) || results.length === 0) return undefined
  const domestic = results.filter((item) => item && item.country_code === 'CN')
  const pool = domestic.length ? domestic : results
  const exact = pool.find((item) => item.name === city)
  return exact ?? pool[0]
}

function simplifyCity(city) {
  return city.replace(/(特别行政区|自治州|地区|市|县|区|镇|乡)$/u, '').trim() || city
}

function coordPlace(city, options) {
  if (options.lat == null || options.lon == null) return null
  if (options.lat === '' || options.lon === '') return null
  const lat = Number(options.lat)
  const lon = Number(options.lon)
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null
  return { latitude: lat, longitude: lon, name: city, admin1: '' }
}

async function geocodeOpenMeteo(city, signal) {
  try {
    const query = new URLSearchParams({ name: city, count: '5', language: 'zh', format: 'json' })
    const data = await fetchJson(`${GEOCODE_URL}?${query}`, signal)
    return pickPlace(data?.results, city) ?? null
  } catch {
    return null
  }
}

async function geocodeNominatim(city, signal) {
  try {
    const query = new URLSearchParams({ q: city, format: 'jsonv2', limit: '1', 'accept-language': 'zh-CN' })
    const data = await fetchJson(`${NOMINATIM_URL}?${query}`, signal, 6000)
    const first = Array.isArray(data) ? data[0] : null
    if (!first) return null
    const latitude = Number(first.lat)
    const longitude = Number(first.lon)
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null
    return { latitude, longitude, name: city, admin1: '' }
  } catch {
    return null
  }
}

function resolvedLabel(place, city) {
  const name = place.name || city
  return place.admin1 ? `${name} · ${place.admin1}` : name
}

export async function lookupWeather(cityInput, date, options = {}) {
  const city = String(cityInput ?? '').trim()
  if (!city) return { available: false, reason: 'no-city', message: '这一天还没有确定落脚点' }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date ?? ''))) {
    return { available: false, reason: 'no-date', message: '日期不合法' }
  }
  const offset = daysUntil(date)
  if (offset > FORECAST_WINDOW_DAYS) {
    return { available: false, reason: 'too-far', message: `距今 ${offset} 天，超出 16 天预报范围` }
  }
  if (offset < -2) return { available: false, reason: 'past', message: '日期已过去' }

  const signal = options.signal
  let place = coordPlace(city, options)
  if (!place) place = await geocodeOpenMeteo(city, signal)
  if (!place) place = await geocodeOpenMeteo(simplifyCity(city), signal)
  if (!place) place = await geocodeNominatim(city, signal)
  if (!place) {
    return { available: false, reason: 'no-location', message: `没找到「${city}」的坐标，天气暂时查不到` }
  }

  try {
    const query = new URLSearchParams({
      latitude: String(place.latitude),
      longitude: String(place.longitude),
      daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max',
      timezone: 'Asia/Shanghai',
      start_date: date,
      end_date: date,
    })
    const forecast = await fetchJson(`${FORECAST_URL}?${query}`, signal)
    const daily = forecast?.daily
    if (!daily || !Array.isArray(daily.time) || daily.time.length === 0) {
      return { available: false, reason: 'no-data', message: '天气服务没有返回这一天' }
    }
    const found = daily.time.indexOf(date)
    const index = found >= 0 ? found : 0
    const code = Number(daily.weather_code?.[index] ?? -1)
    const shape = describeCode(code)
    return {
      available: true,
      city,
      resolved: resolvedLabel(place, city),
      date,
      code,
      text: shape.text,
      emoji: shape.emoji,
      tmax: roundOrNull(daily.temperature_2m_max?.[index]),
      tmin: roundOrNull(daily.temperature_2m_min?.[index]),
      pop: roundOrNull(daily.precipitation_probability_max?.[index]),
      wind: roundOrNull(daily.wind_speed_10m_max?.[index]),
      source: 'open-meteo',
    }
  } catch (error) {
    const status = error && error.status
    if (status === 400) return { available: false, reason: 'too-far', message: '超出预报范围（约 16 天）' }
    return { available: false, reason: 'forecast-failed', message: `天气查询失败：${messageOf(error)}` }
  }
}

function messageOf(error) {
  return error instanceof Error ? error.message : String(error)
}

function roundOrNull(value) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? Math.round(parsed) : null
}
