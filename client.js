window.__ModuleLoader__.load({
  id: 'dsh-travel-guide',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useRef, useCallback } = React

    const PANEL = 'travel-guide'
    const API = '/travel-guide/api'
    const STORE_KEY = 'dsh-travel-guide/trip/v1'
    const STEP_LABELS = ['基础信息', '路线骨架', '逐日确认', '出门清单', '总览打印']

    // ---------------------------------------------------------------- utils

    function pad2(value) {
      return String(value).padStart(2, '0')
    }

    function toISO(date) {
      return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
    }

    function todayISO() {
      return toISO(new Date())
    }

    function addDays(iso, count) {
      const parts = String(iso || todayISO()).split('-').map(Number)
      const date = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1)
      date.setDate(date.getDate() + count)
      return toISO(date)
    }

    function weekdayCN(iso) {
      const parts = String(iso || '').split('-').map(Number)
      if (parts.length !== 3) return ''
      const names = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
      return names[new Date(parts[0], parts[1] - 1, parts[2]).getDay()] || ''
    }

    function prettyDate(iso) {
      const parts = String(iso || '').split('-').map(Number)
      if (parts.length !== 3) return iso || ''
      return `${parts[1]} 月 ${parts[2]} 日 ${weekdayCN(iso)}`
    }

    function num(value, fallback = 0) {
      const parsed = typeof value === 'number' ? value : Number.parseFloat(String(value ?? ''))
      return Number.isFinite(parsed) ? parsed : fallback
    }

    function money(value) {
      return `¥${Math.round(num(value)).toLocaleString('zh-CN')}`
    }

    function roomCount(brief) {
      const couples = Math.min(num(brief.couples, 0), Math.floor(num(brief.peopleTotal, 2) / 2))
      const rest = Math.max(0, num(brief.peopleTotal, 2) - couples * 2)
      return Math.max(1, couples + Math.ceil(rest / 2))
    }

    function dayDate(brief, index) {
      return addDays(brief.startDate, index - 1)
    }

    function dayCost(day, brief) {
      const people = Math.max(1, num(brief.peopleTotal, 2))
      const transport = num(day?.transport?.cost) + num(day?.transport?.tolls)
      const tickets = (day?.stops || []).reduce((sum, stop) => sum + num(stop.ticket) * people, 0)
      const food = (day?.food || []).reduce((sum, meal) => sum + num(meal.perPerson) * people, 0)
      const stay = day?.stay?.sameAsPrevious
        ? 0
        : num(day?.stay?.pricePerRoom) * Math.max(1, num(day?.stay?.rooms, roomCount(brief))) * Math.max(0, num(day?.stay?.nights, 1))
      return { transport, tickets, food, stay, total: transport + tickets + food + stay }
    }

    function emptyBrief() {
      return {
        destination: '',
        origin: '',
        startDate: addDays(todayISO(), 10),
        daysMin: 6,
        daysMax: 8,
        peopleTotal: 2,
        peopleMale: 1,
        peopleFemale: 1,
        couples: 0,
        transport: 'self-drive',
        fuel: 'gas',
        evRange: 450,
        camping: 'none',
        lodgingStars: 3,
        lodgingPrice: 400,
        lodgingPriority: 'stars',
        budget: 4000,
        crowd: 'worker',
        intensity: 'balanced',
        extra: '',
        oneTime: { underwear: true, socks: true, wipes: true, mattress: false },
      }
    }

    function emptyDoc() {
      return {
        version: 1,
        step: 1,
        brief: emptyBrief(),
        title: '',
        plans: [],
        planIndex: null,
        days: {},
        weather: {},
        locks: {},
        confirmed: {},
        packing: null,
        packingChecked: {},
        updatedAt: '',
      }
    }

    function sanitizeDay(day, index) {
      if (!day || typeof day !== 'object') return null
      const transport = day.transport && typeof day.transport === 'object' ? day.transport : {}
      const stay = day.stay && typeof day.stay === 'object' ? day.stay : {}
      return {
        ...day,
        day: num(day.day, index),
        title: typeof day.title === 'string' ? day.title : `第 ${index} 天`,
        city: typeof day.city === 'string' ? day.city : '',
        lat: day.lat == null || day.lat === '' || !Number.isFinite(Number(day.lat)) ? null : Number(day.lat),
        lon: day.lon == null || day.lon === '' || !Number.isFinite(Number(day.lon)) ? null : Number(day.lon),
        altitude: Number.isFinite(Number(day.altitude)) && Number(day.altitude) > 0 ? Math.round(Number(day.altitude)) : null,
        departure: { time: String(day.departure?.time ?? ''), reason: String(day.departure?.reason ?? '') },
        transport: {
          ...transport,
          mode: String(transport.mode ?? ''),
          detail: String(transport.detail ?? ''),
          km: num(transport.km),
          hours: num(transport.hours),
          cost: num(transport.cost),
          tolls: num(transport.tolls),
          estimate: transport.estimate !== false,
          charging: Array.isArray(transport.charging)
            ? transport.charging.filter((stop) => stop && typeof stop === 'object')
            : [],
        },
        stops: Array.isArray(day.stops) ? day.stops.filter((stop) => stop && typeof stop === 'object') : [],
        food: Array.isArray(day.food) ? day.food.filter((meal) => meal && typeof meal === 'object') : [],
        stay: {
          ...stay,
          name: String(stay.name ?? ''),
          city: String(stay.city ?? ''),
          pricePerRoom: num(stay.pricePerRoom),
          rooms: Math.max(1, num(stay.rooms, 1)),
          nights: num(stay.nights, 1),
          reason: String(stay.reason ?? ''),
          estimate: stay.estimate !== false,
          sameAsPrevious: stay.sameAsPrevious === true,
        },
        packing: Array.isArray(day.packing) ? day.packing.filter((item) => typeof item === 'string') : [],
        tips: Array.isArray(day.tips) ? day.tips.filter((item) => typeof item === 'string') : [],
        cost: {
          transport: num(day.cost?.transport),
          tickets: num(day.cost?.tickets),
          food: num(day.cost?.food),
          stay: num(day.cost?.stay),
          other: num(day.cost?.other),
        },
      }
    }

    function sanitizeDoc(parsed) {
      const base = emptyDoc()
      const plans = Array.isArray(parsed.plans)
        ? parsed.plans
          .filter((entry) => entry && typeof entry === 'object' && Array.isArray(entry.route) && entry.route.length > 0)
          .map((entry) => {
            const seen = new Set()
            const route = []
            entry.route.forEach((leg, index) => {
              if (!leg || typeof leg !== 'object') return
              const day = Math.max(1, Math.round(Number(leg.day) || index + 1))
              if (seen.has(day)) return
              seen.add(day)
              route.push({ ...leg, day })
            })
            route.sort((left, right) => left.day - right.day)
            return {
              label: typeof entry.label === 'string' && entry.label ? entry.label : `${route.length} 天`,
              days: route.length,
              totalKm: route.reduce((sum, leg) => sum + num(leg.km), 0),
              maxAltitude: num(entry.maxAltitude),
              summary: typeof entry.summary === 'string' ? entry.summary : '',
              route,
              warnings: Array.isArray(entry.warnings) ? entry.warnings.filter((warning) => typeof warning === 'string') : [],
            }
          })
          .filter((plan) => plan.route.length > 0)
        : []
      const days = {}
      const rawDays = parsed.days && typeof parsed.days === 'object' ? parsed.days : {}
      Object.keys(rawDays).forEach((key) => {
        const index = Number(key)
        if (!Number.isFinite(index)) return
        const clean = sanitizeDay(rawDays[key], index)
        if (clean) days[index] = clean
      })
      const planIndex = Number.isInteger(parsed.planIndex) && parsed.planIndex >= 0 && parsed.planIndex < plans.length
        ? parsed.planIndex
        : null
      const plan = planIndex != null ? plans[planIndex] : null
      let step = Number(parsed.step)
      if (!Number.isFinite(step) || step < 1 || step > 5) step = 1
      if (step > 1 && plans.length === 0) step = 1
      if (step > 2 && planIndex == null) step = plans.length ? 2 : 1
      if (plan) {
        const allConfirmed = plan.route.length > 0
          && plan.route.every((leg) => parsed.confirmed && parsed.confirmed[leg.day])
        if (!allConfirmed && step > 3) step = 3
        if (step > 4 && !parsed.packing) step = 4
      }
      const packing = parsed.packing && typeof parsed.packing === 'object' && Array.isArray(parsed.packing.groups)
        ? {
          groups: parsed.packing.groups
            .filter((group) => group && typeof group === 'object')
            .map((group) => ({
              title: String(group.title ?? '其他'),
              items: Array.isArray(group.items)
                ? group.items.filter((item) => item && typeof item === 'object')
                : [],
            }))
            .filter((group) => group.items.length > 0),
        }
        : null
      return {
        ...base,
        ...parsed,
        title: typeof parsed.title === 'string' ? parsed.title : '',
        step,
        plans,
        planIndex,
        days,
        packing,
        weather: parsed.weather && typeof parsed.weather === 'object' ? parsed.weather : {},
        locks: parsed.locks && typeof parsed.locks === 'object' ? parsed.locks : {},
        confirmed: parsed.confirmed && typeof parsed.confirmed === 'object' ? parsed.confirmed : {},
        packingChecked: parsed.packingChecked && typeof parsed.packingChecked === 'object' ? parsed.packingChecked : {},
        briefKey: typeof parsed.briefKey === 'string' ? parsed.briefKey : '',
        brief: {
          ...base.brief,
          ...(parsed.brief || {}),
          oneTime: { ...base.brief.oneTime, ...((parsed.brief && parsed.brief.oneTime) || {}) },
        },
      }
    }

    function loadDoc() {
      try {
        const raw = window.localStorage.getItem(STORE_KEY)
        if (!raw) return emptyDoc()
        const parsed = JSON.parse(raw)
        if (!parsed || typeof parsed !== 'object') return emptyDoc()
        return sanitizeDoc(parsed)
      } catch {
        return emptyDoc()
      }
    }

    function saveDoc(doc) {
      try {
        window.localStorage.setItem(STORE_KEY, JSON.stringify(doc))
      } catch {
        /* storage full or disabled: the page still works in memory */
      }
    }

    function messageOf(error) {
      if (!error) return '未知错误'
      return error instanceof Error ? error.message : String(error)
    }

    async function callApi(path, payload, signal) {
      let response
      try {
        response = await fetch(API + path, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(payload || {}),
          signal,
        })
      } catch (error) {
        if (error && error.name === 'AbortError') throw error
        throw new Error('连不上本地行程服务，插件可能还没加载完成，刷新页面再试。')
      }
      let data = null
      try {
        data = await response.json()
      } catch {
        throw new Error(`行程服务返回了无法解析的内容（HTTP ${response.status}）`)
      }
      if (!data || data.ok !== true) {
        const message = data && data.error && data.error.message ? data.error.message : `请求失败（HTTP ${response.status}）`
        throw new Error(message)
      }
      return data
    }

    function escapeHtml(value) {
      return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
    }

    function downloadText(text, filename, mime) {
      const blob = new Blob([text], { type: mime || 'text/plain;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = filename
      link.style.display = 'none'
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 2000)
    }

    // ---------------------------------------------------------------- styles

    const CSS = [
      '.tg-root{position:relative;height:100%;overflow-y:auto;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-size:var(--dsh-content-font-size,14px);line-height:1.5}',
      '.tg-shell{max-width:1080px;margin:0 auto;padding:22px 24px 120px}',
      '.tg-top{display:flex;align-items:center;gap:12px;position:sticky;top:0;z-index:6;background:var(--dsw-alias-bg-base);padding:6px 0 8px}',
      '.tg-mark{width:38px;height:38px;flex:none;display:grid;place-items:center;border-radius:12px;background:var(--dsw-alias-bg-layer-2);border:1px solid var(--dsw-alias-border-l1)}',
      '.tg-toptext{display:flex;flex-direction:column;gap:1px;min-width:0}',
      '.tg-h1{font-size:18px;font-weight:600;margin:0}',
      '.tg-muted{color:var(--dsw-alias-label-secondary);font-size:12.5px}',
      '.tg-spacer{flex:1}',
      '.tg-steps{display:flex;gap:8px;flex-wrap:wrap;margin:18px 0 16px}',
      '.tg-step{display:inline-flex;align-items:center;gap:7px;padding:6px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12.5px;cursor:pointer}',
      ".tg-step[data-active='true']{border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-1)}",
      '.tg-step:disabled{opacity:.5;cursor:not-allowed}',
      '.tg-step-dot{width:16px;height:16px;border-radius:50%;display:inline-grid;place-items:center;font-size:10px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary)}',
      ".tg-step[data-active='true'] .tg-step-dot{background:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-base)}",
      ".tg-step[data-done='true'] .tg-step-dot{background:var(--dsw-alias-state-success-primary);color:var(--dsw-alias-bg-base)}",
      '.tg-card{border:1px solid var(--dsw-alias-border-l2);border-radius:16px;background:var(--dsw-alias-bg-layer-1);padding:18px;margin-bottom:14px}',
      '.tg-card-head{display:flex;align-items:center;gap:10px;margin-bottom:14px;flex-wrap:wrap}',
      '.tg-h2{font-size:15px;font-weight:600;margin:0}',
      '.tg-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:14px}',
      '.tg-field{display:flex;flex-direction:column;gap:6px;min-width:0}',
      '.tg-field-label{font-size:12.5px;color:var(--dsw-alias-label-secondary)}',
      '.tg-field-hint{font-size:11.5px;color:var(--dsw-alias-label-secondary);opacity:.85}',
      '.tg-input,.tg-textarea,.tg-select{width:100%;box-sizing:border-box;padding:8px 10px;border-radius:10px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:.95em}',
      '.tg-textarea{min-height:66px;resize:vertical}',
      '.tg-input:focus,.tg-textarea:focus,.tg-select:focus{outline:none;border-color:var(--dsw-alias-brand-primary)}',
      '.tg-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}',
      '.tg-seg{display:inline-flex;padding:3px;gap:3px;border-radius:10px;background:var(--dsw-alias-bg-base);border:1px solid var(--dsw-alias-border-l1);flex-wrap:wrap}',
      '.tg-seg-item{border:0;background:transparent;color:var(--dsw-alias-label-secondary);padding:5px 10px;border-radius:7px;font:inherit;font-size:13px;cursor:pointer}',
      ".tg-seg-item[data-active='true']{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}",
      '.tg-chips{display:flex;flex-wrap:wrap;gap:8px}',
      '.tg-chip{border:1px dashed var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-secondary);padding:6px 12px;border-radius:999px;font:inherit;font-size:12.5px;cursor:pointer}',
      ".tg-chip[data-active='true']{border-style:solid;border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary)}",
      '.tg-btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:9px 16px;border-radius:10px;border:1px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);font:inherit;font-size:.95em;cursor:pointer}',
      '.tg-btn:hover{border-color:var(--dsw-alias-border-l2)}',
      '.tg-btn[disabled]{opacity:.55;cursor:not-allowed}',
      '.tg-btn-primary{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-base)}',
      '.tg-btn-ghost{background:transparent}',
      '.tg-mini{border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12.5px;cursor:pointer;padding:4px 7px;border-radius:6px}',
      '.tg-mini:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}',
      '.tg-mini-primary{color:var(--dsw-alias-brand-primary)}',
      '.tg-mini[disabled]{opacity:.5;cursor:not-allowed}',
      '.tg-error{border:1px solid var(--dsw-alias-state-error-primary);color:var(--dsw-alias-state-error-primary);border-radius:10px;padding:10px 12px;font-size:13px;margin-bottom:14px}',
      '.tg-notice{display:flex;gap:10px;align-items:center;flex-wrap:wrap;border:1px solid var(--dsw-alias-state-warn-primary);color:var(--dsw-alias-label-primary);border-radius:10px;padding:9px 12px;font-size:13px;margin-bottom:14px}',
      '.tg-footer{display:flex;gap:10px;flex-wrap:wrap;align-items:center;justify-content:flex-end;margin-top:16px}',
      '.tg-summary-line{display:flex;flex-wrap:wrap;gap:6px 18px;font-size:13px;color:var(--dsw-alias-label-secondary)}',
      '.tg-summary-line b{color:var(--dsw-alias-label-primary);font-weight:600}',
      '.tg-day{padding:0;overflow:hidden}',
      '.tg-day-head{display:flex;align-items:center;gap:12px;padding:13px 16px;border-bottom:1px solid var(--dsw-alias-border-l1);flex-wrap:wrap}',
      '.tg-day-badge{width:40px;height:40px;flex:none;border-radius:12px;display:grid;place-items:center;font-weight:600;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-brand-primary)}',
      '.tg-day-titles{min-width:0;flex:1}',
      '.tg-day-title{font-weight:600;font-size:15px}',
      '.tg-day-meta{font-size:12px;color:var(--dsw-alias-label-secondary);margin-top:2px}',
      '.tg-day-actions{display:flex;gap:2px;flex-wrap:wrap}',
      '.tg-day-body{padding:14px 16px 16px;display:flex;flex-direction:column;gap:13px}',
      ".tg-day[data-confirmed='true'] .tg-day-badge{background:var(--dsw-alias-state-success-primary);color:var(--dsw-alias-bg-base)}",
      '.tg-sec{border-top:1px dashed var(--dsw-alias-border-l1);padding-top:12px}',
      '.tg-sec:first-child{border-top:0;padding-top:0}',
      '.tg-sec-label{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--dsw-alias-label-secondary);margin-bottom:8px;letter-spacing:.03em}',
      '.tg-weather{display:flex;align-items:center;gap:10px;padding:8px 12px;border-radius:10px;background:var(--dsw-alias-bg-base);border:1px solid var(--dsw-alias-border-l1);font-size:13px;flex-wrap:wrap}',
      '.tg-weather-empty{color:var(--dsw-alias-label-secondary);font-size:12.5px}',
      '.tg-weather-emoji{font-size:16px;line-height:1}',
      '.tg-weather-temp{font-variant-numeric:tabular-nums}',
      '.tg-weather-src{margin-left:auto;font-size:11px;color:var(--dsw-alias-label-secondary)}',
      '.tg-list{display:flex;flex-direction:column;gap:8px}',
      '.tg-item{display:flex;gap:6px;align-items:center;flex-wrap:wrap}',
      '.tg-item .tg-input{flex:1 1 150px;width:auto}',
      '.tg-num{width:82px;flex:none;text-align:right}',
      '.tg-x{border:0;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;font-size:16px;line-height:1;padding:4px 6px;border-radius:6px}',
      '.tg-x:hover{color:var(--dsw-alias-state-error-primary)}',
      '.tg-add{align-self:flex-start;border:1px dashed var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-secondary);border-radius:8px;padding:5px 10px;font:inherit;font-size:12.5px;cursor:pointer}',
      '.tg-add:hover{color:var(--dsw-alias-label-primary)}',
      '.tg-tag{display:inline-flex;align-items:center;padding:0 6px;border-radius:5px;font-size:11px;border:1px solid var(--dsw-alias-border-l1);color:var(--dsw-alias-label-secondary);line-height:1.6}',
      '.tg-tag-est{border-color:var(--dsw-alias-state-warn-primary);color:var(--dsw-alias-state-warn-primary)}',
      '.tg-kv{display:flex;flex-wrap:wrap;gap:6px 18px;font-size:13px}',
      '.tg-kv b{font-weight:600}',
      '.tg-plan{border:1px solid var(--dsw-alias-border-l1);border-radius:14px;padding:14px;background:var(--dsw-alias-bg-base);margin-bottom:12px}',
      ".tg-plan[data-active='true']{border-color:var(--dsw-alias-brand-primary)}",
      '.tg-route{width:100%;border-collapse:collapse;font-size:12.5px;margin-top:8px}',
      '.tg-route th,.tg-route td{text-align:left;padding:5px 6px;border-bottom:1px dashed var(--dsw-alias-border-l1)}',
      '.tg-route th{color:var(--dsw-alias-label-secondary);font-weight:500}',
      '.tg-warn{margin:8px 0 0;padding-left:18px;font-size:12.5px;color:var(--dsw-alias-label-secondary)}',
      '.tg-total{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px}',
      '.tg-stat{border:1px solid var(--dsw-alias-border-l1);border-radius:12px;padding:12px;background:var(--dsw-alias-bg-base)}',
      '.tg-stat-k{font-size:12px;color:var(--dsw-alias-label-secondary)}',
      '.tg-stat-v{font-size:20px;font-weight:600;margin-top:4px;font-variant-numeric:tabular-nums}',
      '.tg-check{display:flex;align-items:flex-start;gap:10px;padding:6px 8px;border-radius:8px;cursor:pointer}',
      '.tg-check:hover{background:var(--dsw-alias-bg-base)}',
      '.tg-check input{accent-color:var(--dsw-alias-brand-primary);margin-top:3px}',
      '.tg-busy{display:inline-flex;align-items:center;gap:8px;font-size:12.5px;color:var(--dsw-alias-label-secondary)}',
      '.tg-spin{width:14px;height:14px;border-radius:50%;border:2px solid var(--dsw-alias-border-l2);border-top-color:var(--dsw-alias-brand-primary);animation:tg-spin .8s linear infinite}',
      '@keyframes tg-spin{to{transform:rotate(360deg)}}',
      '.tg-launch{display:flex;align-items:center;gap:8px;width:100%;padding:7px 9px;border-radius:8px;border:0;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:13px;cursor:pointer;text-align:left}',
      '.tg-launch:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}',
      '.tg-launch-rail{width:34px;height:34px;justify-content:center;padding:0;margin:0 auto}',
      '.tg-altitude{border:1px solid var(--dsw-alias-state-warn-primary);border-radius:10px;padding:10px 12px;font-size:12.5px;line-height:1.6;display:flex;flex-direction:column;gap:4px}',
      '.tg-hint{font-size:12px;color:var(--dsw-alias-label-secondary)}',
    ].join('\n')

    // ---------------------------------------------------------------- atoms

    function Mark({ size }) {
      return h('svg', {
        xmlns: 'http://www.w3.org/2000/svg',
        width: size || 22,
        height: size || 22,
        viewBox: '0 0 36 36',
        'aria-hidden': 'true',
        focusable: 'false',
      },
      h('path', {
        d: 'M5 10.4 L12.6 7.5 L23 10.4 L30.8 7.5 V25.6 L23 28.5 L12.6 25.6 L5 28.5 Z',
        fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinejoin: 'round', opacity: 0.45,
      }),
      h('path', {
        d: 'M8.2 24.6 C11.4 22.6 12.4 19.4 15.6 18.4 C18.6 17.5 19.7 15.6 21.9 14.2',
        fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeDasharray: '2.4 2',
      }),
      h('circle', { cx: 24.4, cy: 11.4, r: 2.9, fill: 'var(--dsw-alias-brand-primary)' }))
    }

    function Style() {
      return h('style', null, CSS)
    }

    function Field({ label, hint, children }) {
      return h('label', { className: 'tg-field' },
        h('span', { className: 'tg-field-label' }, label),
        children,
        hint ? h('span', { className: 'tg-field-hint' }, hint) : null)
    }

    function Segmented({ value, options, onChange }) {
      return h('div', { className: 'tg-seg', role: 'group' }, options.map((option) => h('button', {
        key: option.value,
        type: 'button',
        className: 'tg-seg-item',
        'data-active': String(option.value === value),
        'aria-pressed': option.value === value,
        onClick: () => onChange(option.value),
      }, option.label)))
    }

    function Chip({ active, onClick, children }) {
      return h('button', {
        type: 'button',
        className: 'tg-chip',
        'data-active': String(Boolean(active)),
        'aria-pressed': Boolean(active),
        onClick,
      }, children)
    }

    function Stepper({ step, maxStep, onJump }) {
      return h('div', { className: 'tg-steps' }, STEP_LABELS.map((label, index) => {
        const number = index + 1
        return h('button', {
          key: label,
          type: 'button',
          className: 'tg-step',
          'data-active': String(number === step),
          'data-done': String(number < step),
          'aria-current': number === step ? 'step' : undefined,
          title: number > maxStep ? '完成上一步后解锁' : undefined,
          disabled: number > maxStep,
          onClick: () => onJump(number),
        },
        h('span', { className: 'tg-step-dot' }, number < step ? '✓' : String(number)),
        label)
      }))
    }

    function Busy({ text }) {
      return h('span', { className: 'tg-busy' }, h('span', { className: 'tg-spin' }), text)
    }

    function NumInput({ value, onChange, placeholder, suffix }) {
      return h('span', { className: 'tg-row' },
        h('input', {
          className: 'tg-input tg-num',
          type: 'number',
          inputMode: 'decimal',
          value: value === 0 || value ? String(value) : '',
          placeholder: placeholder || '',
          onChange: (event) => onChange(event.target.value === '' ? 0 : Number(event.target.value)),
        }),
        suffix ? h('span', { className: 'tg-hint' }, suffix) : null)
    }

    // ---------------------------------------------------------------- step 1

    const DESTINATION_IDEAS = [
      '青甘大环线', '川西大环线', '滇西北', '甘南', '北疆环线', '海南环岛',
      '西藏经典线', '黔东南', '呼伦贝尔', '福建海岸线',
    ]

    const CROWD_OPTIONS = [
      { value: 'student', label: '大学生 / 年轻人' },
      { value: 'worker', label: '上班族' },
      { value: 'senior', label: '中老年' },
    ]

    const INTENSITY_OPTIONS = [
      { value: 'relaxed', label: '松弛' },
      { value: 'balanced', label: '适中' },
      { value: 'packed', label: '紧凑' },
    ]

    const CROWD_TEXT = { student: '大学生', worker: '上班族', senior: '中老年' }
    const INTENSITY_TEXT = { relaxed: '松弛', balanced: '适中', packed: '紧凑' }

    const CROWD_HINT = {
      student: '预算优先：学生票、青旅或经济型酒店、公共交通或拼车，可以早起赶路。',
      worker: '假期有限：少换酒店、少绕路，周五晚或周六早出发，周日回。',
      senior: '同行可能有 60 岁以上：单日 ≤250 km、不夜间行车、2500 m 以上不连住、酒店要电梯。',
    }

    const INTENSITY_HINT = {
      relaxed: '每天 ≤250 km，1–2 个景点，08:30 后出发，倾向连住。',
      balanced: '每天 ≤350 km，2–3 个景点，08:00 左右出发。',
      packed: '每天 ≤450 km，3–4 个景点，07:00 出发，早出晚归。',
    }

    function altitudeLevel(meters) {
      const value = Number(meters)
      if (!Number.isFinite(value) || value <= 0) return 0
      if (value >= 4000) return 3
      if (value >= 3000) return 2
      if (value >= 2500) return 1
      return 0
    }

    function planNotices(plan, brief) {
      const notes = []
      const legs = plan && Array.isArray(plan.route) ? plan.route : []
      const maxKm = legs.reduce((max, leg) => Math.max(max, num(leg.km)), 0)
      const caps = { relaxed: 250, balanced: 350, packed: 450 }
      const cap = brief.crowd === 'senior' ? 250 : caps[brief.intensity] || 350
      if (maxKm > cap) {
        notes.push(`最长一天 ${maxKm} km，超过你选的强度上限 ${cap} km，建议加一天或换个方案。`)
      }
      const maxAlt = num(plan && plan.maxAltitude)
      if (brief.crowd === 'senior' && maxAlt >= 2500) {
        notes.push(`最高过夜海拔约 ${maxAlt} m：中老年同行建议把高海拔那晚换到 2500 m 以下，或出发前做一次高原适应评估。`)
      }
      return notes
    }

    function AltitudeWarning({ altitude, city }) {
      if (!altitude || altitude < 2500) return null
      const level = altitudeLevel(altitude)
      const tone = level >= 2 ? 'var(--dsw-alias-state-error-primary)' : 'var(--dsw-alias-state-warn-primary)'
      return h('div', { className: 'tg-altitude', style: { borderColor: tone } },
        h('b', null, `高海拔提醒：今晚住 ${city || '这里'}，海拔约 ${altitude} 米`),
        h('div', null, '同行有中老年时按这里做：当天慢走不爬坡、第一晚不洗澡不饮酒、睡觉垫高上半身；备红景天与便携氧气；出现持续头痛、呕吐、心慌或走路不稳，立刻下撤到 2500 米以下并就医。'),
        h('div', { className: 'tg-hint' }, '这一天的「小贴士」里应该有最近卫生院/医院；出发前把这段念给同行的人听。'))
    }

    function BriefStep({ brief, onChange, onGenerate, onLoadSample, busy }) {
      const set = (partial) => onChange({ ...brief, ...partial })
      const setOneTime = (key, value) => onChange({ ...brief, oneTime: { ...brief.oneTime, [key]: value } })
      const rooms = roomCount(brief)
      const flexible = brief.daysMax !== brief.daysMin
      const ready = Boolean(String(brief.destination || '').trim())

      return h('div', null,
        Style(),

        h('div', { className: 'tg-card' },
          h('div', { className: 'tg-card-head' }, h('h2', { className: 'tg-h2' }, '去哪，什么时候') , h('span', { className: 'tg-spacer' }), h('span', { className: 'tg-hint' }, '只有目的地是必填')),
          h('div', { className: 'tg-grid' },
            h('div', { className: 'tg-field' },
              h('span', { className: 'tg-field-label' }, '目的地'),
              h('input', {
                className: 'tg-input',
                value: brief.destination,
                placeholder: '城市、景区，或「青甘大环线」这样的大范围',
                onChange: (event) => set({ destination: event.target.value }),
              }),
              h('div', { className: 'tg-chips', style: { marginTop: '8px' } },
                DESTINATION_IDEAS.map((idea) => h(Chip, {
                  key: idea,
                  active: brief.destination === idea,
                  onClick: () => set({ destination: idea }),
                }, idea)))),
            h(Field, { label: '出发地', hint: '影响大交通与第一天的出发时间' },
              h('input', {
                className: 'tg-input',
                value: brief.origin,
                placeholder: '例如 上海',
                onChange: (event) => set({ origin: event.target.value }),
              })),
            h(Field, { label: '出发日期', hint: '出发前 16 天内才看得到天气预报' },
              h('input', {
                className: 'tg-input',
                type: 'date',
                value: brief.startDate,
                onChange: (event) => set({ startDate: event.target.value || todayISO() }),
              })),
            h(Field, { label: '天数', hint: flexible ? '两个数字不同 = 给我紧凑和舒适两个方案' : '相同 = 固定天数' },
              h('div', { className: 'tg-row' },
                h(NumInput, { value: brief.daysMin, onChange: (value) => set({ daysMin: Math.max(1, value), daysMax: Math.max(Math.max(1, value), brief.daysMax) }), suffix: '天起' }),
                h(NumInput, { value: brief.daysMax, onChange: (value) => set({ daysMax: Math.max(brief.daysMin, value) }), suffix: '天止' })))
          )),

        h('div', { className: 'tg-card' },
          h('div', { className: 'tg-card-head' }, h('h2', { className: 'tg-h2' }, '人 · 车')),
          h('div', { className: 'tg-grid' },
            h(Field, { label: '总人数' },
              h(NumInput, { value: brief.peopleTotal, onChange: (value) => {
                const total = Math.max(1, value)
                const male = Math.min(brief.peopleMale, total)
                const female = Math.min(brief.peopleFemale, total - male)
                set({ peopleTotal: total, peopleMale: male, peopleFemale: female })
              }, suffix: '人' })),
            h(Field, { label: '男 / 女', hint: '用来算房间数' },
              h('div', { className: 'tg-row' },
                h(NumInput, { value: brief.peopleMale, onChange: (value) => set({ peopleMale: Math.min(brief.peopleTotal, Math.max(0, value)) }), suffix: '男' }),
                h(NumInput, { value: brief.peopleFemale, onChange: (value) => set({ peopleFemale: Math.min(brief.peopleTotal, Math.max(0, value)) }), suffix: '女' }))),
            h(Field, { label: '其中情侣 / 夫妻', hint: '每对单独一间房' },
              h(NumInput, { value: brief.couples, onChange: (value) => set({ couples: Math.min(Math.floor(brief.peopleTotal / 2), Math.max(0, value)) }), suffix: '对' })),
            h(Field, { label: '交通方式' },
              h(Segmented, {
                value: brief.transport,
                options: [{ value: 'self-drive', label: '自驾' }, { value: 'public', label: '公共交通' }],
                onChange: (value) => set({ transport: value }),
              })),
            brief.transport === 'self-drive' ? h(Field, { label: '车' },
              h('div', { className: 'tg-row' },
                h(Segmented, {
                  value: brief.fuel,
                  options: [{ value: 'gas', label: '燃油车' }, { value: 'ev', label: '纯电车' }],
                  onChange: (value) => set({ fuel: value }),
                }),
                brief.fuel === 'ev' ? h(NumInput, { value: brief.evRange, onChange: (value) => set({ evRange: Math.max(120, value) }), suffix: 'km 续航' }) : null)) : null,
            h(Field, { label: '露营 / 住车上' },
              h(Segmented, {
                value: brief.camping,
                options: [{ value: 'none', label: '不安排' }, { value: 'camp', label: '露营' }, { value: 'car', label: '住车上' }],
                onChange: (value) => set({ camping: value }),
              }))
          )),

        h('div', { className: 'tg-card' },
          h('div', { className: 'tg-card-head' },
            h('h2', { className: 'tg-h2' }, '谁去 · 什么节奏'),
            h('span', { className: 'tg-hint' }, '人群决定底线，强度决定每天怎么排')),
          h('div', { className: 'tg-grid' },
            h(Field, { label: '出行人群', hint: CROWD_HINT[brief.crowd] },
              h(Segmented, {
                value: brief.crowd,
                options: CROWD_OPTIONS,
                onChange: (value) => set({ crowd: value }),
              })),
            h(Field, { label: '旅行强度', hint: INTENSITY_HINT[brief.intensity] },
              h(Segmented, {
                value: brief.intensity,
                options: INTENSITY_OPTIONS,
                onChange: (value) => set({ intensity: value }),
              }))),
          brief.crowd === 'senior' ? h('div', { className: 'tg-notice', style: { marginTop: '12px', marginBottom: 0 } },
            h('span', { style: { flex: 1 } }, '中老年模式：每天车程压到 250 km 以内、避免 2500 米以上连住；高海拔那晚会单独给预警和最近卫生院。')) : null,
          brief.crowd === 'senior' && brief.intensity === 'packed' ? h('div', { className: 'tg-notice', style: { marginTop: '8px', marginBottom: 0 } },
            h('span', { style: { flex: 1 } }, '「中老年 + 紧凑」会按中老年的上限排，实际强度会更接近适中。')) : null),

        h('div', { className: 'tg-card' },
          h('div', { className: 'tg-card-head' }, h('h2', { className: 'tg-h2' }, '住 · 钱')),
          h('div', { className: 'tg-grid' },
            h(Field, { label: '住宿星级' },
              h('select', {
                className: 'tg-select',
                value: String(brief.lodgingStars),
                onChange: (event) => set({ lodgingStars: Number(event.target.value) }),
              },
              h('option', { value: '0' }, '不限星级'),
              [3, 4, 5].map((star) => h('option', { key: star, value: String(star) }, `${star} 星及以上`)))),
            h(Field, { label: '每间每晚不超过' },
              h(NumInput, { value: brief.lodgingPrice, onChange: (value) => set({ lodgingPrice: Math.max(80, value) }), suffix: '元' })),
            h(Field, { label: '星级和价格打架时' },
              h(Segmented, {
                value: brief.lodgingPriority,
                options: [{ value: 'stars', label: '先保星级' }, { value: 'price', label: '先保价格' }],
                onChange: (value) => set({ lodgingPriority: value }),
              })),
            h(Field, { label: '人均预算', hint: '含往返大交通' },
              h(NumInput, { value: brief.budget, onChange: (value) => set({ budget: Math.max(200, value) }), suffix: '元/人' }))
          )),

        h('div', { className: 'tg-card' },
          h('div', { className: 'tg-card-head' }, h('h2', { className: 'tg-h2' }, '小东西')),
          h('div', { className: 'tg-grid' },
            h(Field, { label: '要带的一次性用品', hint: '会按人数 × 天数算数量，写进清单' },
              h('div', { className: 'tg-chips' },
                [['underwear', '一次性内衣裤'], ['socks', '一次性袜子'], ['wipes', '酒精棉片'], ['mattress', '一次性床垫']].map(([key, label]) => h(Chip, {
                  key,
                  active: brief.oneTime[key],
                  onClick: () => setOneTime(key, !brief.oneTime[key]),
                }, label)))),
            h(Field, { label: '其他要求', hint: '例如「带 5 岁小孩，每天别超过 4 小时车程」' },
              h('textarea', {
                className: 'tg-textarea',
                value: brief.extra,
                placeholder: '想避开人多的景点、想拍星空、有人晕车……',
                onChange: (event) => set({ extra: event.target.value }),
              })))
        ),

        h('div', { className: 'tg-card' },
          h('div', { className: 'tg-summary-line' },
            h('span', null, '出发 ', h('b', null, prettyDate(brief.startDate))),
            h('span', null, '天数 ', h('b', null, flexible ? `${brief.daysMin}–${brief.daysMax} 天` : `${brief.daysMin} 天`)),
            h('span', null, '人数 ', h('b', null, `${brief.peopleTotal} 人 · ${rooms} 间房`)),
            h('span', null, '交通 ', h('b', null, brief.transport === 'self-drive' ? (brief.fuel === 'ev' ? '电车自驾' : '油车自驾') : '公共交通')),
            h('span', null, '人群 ', h('b', null, CROWD_TEXT[brief.crowd])),
            h('span', null, '强度 ', h('b', null, INTENSITY_TEXT[brief.intensity])),
            h('span', null, '人均预算 ', h('b', null, money(brief.budget)))),
          h('div', { className: 'tg-footer' },
            busy === 'skeleton' ? h(Busy, { text: '正在翻地图、排路线…' }) : null,
            h('button', {
              className: 'tg-btn tg-btn-primary',
              disabled: !ready || Boolean(busy),
              onClick: onGenerate,
            }, flexible ? '生成两个路线方案 →' : '生成路线骨架 →')),
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '10px', gap: '10px', flexWrap: 'wrap' } },
            h('button', { type: 'button', className: 'tg-mini', disabled: Boolean(busy), onClick: onLoadSample }, '没有头绪？载入一份示例行程看看 →'),
            !ready ? h('span', { className: 'tg-hint' }, '先填一个目的地') : null))
      )
    }

    // ---------------------------------------------------------------- step 2

    function SkeletonStep({ doc, onRegenerate, onChoose, busy, error }) {
      const plans = Array.isArray(doc.plans) ? doc.plans : []
      return h('div', null,
        Style(),
        h('div', { className: 'tg-card' },
          h('div', { className: 'tg-card-head' },
            h('h2', { className: 'tg-h2' }, doc.title || '路线骨架'),
            h('span', { className: 'tg-spacer' }),
            busy === 'skeleton' ? h(Busy, { text: '重新排路线…' }) : null,
            h('button', { className: 'tg-btn tg-btn-ghost', disabled: Boolean(busy), onClick: onRegenerate }, '换一个骨架')),
          h('div', { className: 'tg-hint' }, '先确认大方向：走哪几段、每天落脚在哪。细节下一步再填。'),
          plans.map((plan, index) => h('div', { key: index, className: 'tg-plan', 'data-active': String(doc.planIndex === index), style: { marginTop: '12px' } },
            h('div', { className: 'tg-row' },
              h('strong', null, plan.label),
              h('span', { className: 'tg-tag' }, `${plan.days} 天`),
              h('span', { className: 'tg-tag' }, `约 ${plan.totalKm} km`),
              plan.maxAltitude ? h('span', { className: 'tg-tag' }, `最高过夜 ${plan.maxAltitude} m`) : null,
              h('span', { className: 'tg-spacer' }),
              h('button', {
                className: doc.planIndex === index ? 'tg-btn tg-btn-primary' : 'tg-btn',
                disabled: Boolean(busy),
                onClick: () => onChoose(index),
              }, doc.planIndex === index ? '已选这个方案' : '用这个方案')),
            plan.summary ? h('div', { className: 'tg-hint', style: { marginTop: '6px' } }, plan.summary) : null,
            h('table', { className: 'tg-route' },
              h('thead', null, h('tr', null,
                h('th', null, '天'), h('th', null, '路段'), h('th', null, '里程'), h('th', null, '驾驶'), h('th', null, '落脚'), h('th', null, '看点'))),
              h('tbody', null, plan.route.map((leg) => h('tr', { key: leg.day },
                h('td', null, `D${leg.day}`),
                h('td', null, `${leg.from} → ${leg.to}`),
                h('td', null, `${leg.km} km`),
                h('td', null, `${leg.hours} h`),
                h('td', null, leg.overnight),
                h('td', null, leg.highlight))))),
            plan.warnings && plan.warnings.length ? h('ul', { className: 'tg-warn' },
              plan.warnings.map((warning, warningIndex) => h('li', { key: warningIndex }, warning))) : null,
            planNotices(plan, doc.brief).map((note, noteIndex) => h('div', {
              key: `notice-${noteIndex}`,
              className: 'tg-notice',
              style: { marginTop: '8px', marginBottom: 0 },
            }, h('span', { style: { flex: 1 } }, note))))),
          plans.length === 0 && busy !== 'skeleton' ? h('div', { className: 'tg-hint', style: { marginTop: '12px' } }, '还没有方案，点「换一个骨架」重试。') : null)
      )
    }

    // ---------------------------------------------------------------- editors

    function StringsEditor({ items, onChange, placeholder, addLabel }) {
      const list = Array.isArray(items) ? items : []
      return h('div', { className: 'tg-list' },
        list.map((item, index) => h('div', { className: 'tg-item', key: index },
          h('input', {
            className: 'tg-input',
            value: item,
            placeholder,
            onChange: (event) => onChange(list.map((entry, entryIndex) => (entryIndex === index ? event.target.value : entry))),
          }),
          h('button', { type: 'button', className: 'tg-x', title: '删掉', onClick: () => onChange(list.filter((entry, entryIndex) => entryIndex !== index)) }, '×'))),
        h('button', { type: 'button', className: 'tg-add', onClick: () => onChange([...list, '']) }, addLabel || '+ 加一条'))
    }

    function StopsEditor({ stops, onChange, people }) {
      const list = Array.isArray(stops) ? stops : []
      const update = (index, partial) => onChange(list.map((stop, stopIndex) => (stopIndex === index ? { ...stop, ...partial } : stop)))
      return h('div', { className: 'tg-list' },
        list.map((stop, index) => h('div', { className: 'tg-item', key: index },
          h('input', { className: 'tg-input', value: stop.name, placeholder: '景点名', onChange: (event) => update(index, { name: event.target.value }) }),
          h('span', { className: 'tg-row' },
            h('input', { className: 'tg-input tg-num', type: 'number', value: String(stop.ticket ?? 0), onChange: (event) => update(index, { ticket: Number(event.target.value) }) }),
            h('span', { className: 'tg-hint' }, `元/人 ×${people}`)),
          h('span', { className: 'tg-row' },
            h('input', { className: 'tg-input tg-num', type: 'number', value: String(stop.hours ?? 0), onChange: (event) => update(index, { hours: Number(event.target.value) }) }),
            h('span', { className: 'tg-hint' }, '小时')),
          h('input', { className: 'tg-input', value: stop.note || '', placeholder: '怎么玩 / 注意什么', onChange: (event) => update(index, { note: event.target.value }) }),
          h('button', { type: 'button', className: 'tg-x', title: '删掉', onClick: () => onChange(list.filter((entry, entryIndex) => entryIndex !== index)) }, '×'))),
        h('button', {
          type: 'button',
          className: 'tg-add',
          onClick: () => onChange([...list, { name: '', ticket: 0, hours: 1, estimate: true, note: '', booking: '' }]),
        }, '+ 加一个景点'))
    }

    function FoodEditor({ food, onChange, people }) {
      const list = Array.isArray(food) ? food : []
      const update = (index, partial) => onChange(list.map((meal, mealIndex) => (mealIndex === index ? { ...meal, ...partial } : meal)))
      return h('div', { className: 'tg-list' },
        list.map((meal, index) => h('div', { className: 'tg-item', key: index },
          h('input', { className: 'tg-input', value: meal.name, placeholder: '店名或吃什么', onChange: (event) => update(index, { name: event.target.value }) }),
          h('input', { className: 'tg-input', style: { flex: '0 1 90px' }, value: meal.meal || '', placeholder: '午饭', onChange: (event) => update(index, { meal: event.target.value }) }),
          h('span', { className: 'tg-row' },
            h('input', { className: 'tg-input tg-num', type: 'number', value: String(meal.perPerson ?? 0), onChange: (event) => update(index, { perPerson: Number(event.target.value) }) }),
            h('span', { className: 'tg-hint' }, `元/人 ×${people}`)),
          h('input', { className: 'tg-input', value: meal.note || '', placeholder: '招牌菜 / 排队情况', onChange: (event) => update(index, { note: event.target.value }) }),
          h('button', { type: 'button', className: 'tg-x', title: '删掉', onClick: () => onChange(list.filter((entry, entryIndex) => entryIndex !== index)) }, '×'))),
        h('button', {
          type: 'button',
          className: 'tg-add',
          onClick: () => onChange([...list, { name: '', meal: '', perPerson: 50, note: '', estimate: true }]),
        }, '+ 加一顿'))
    }

    function ChargingEditor({ charging, onChange }) {
      const list = Array.isArray(charging) ? charging : []
      const update = (index, partial) => onChange(list.map((stop, stopIndex) => (stopIndex === index ? { ...stop, ...partial } : stop)))
      return h('div', { className: 'tg-list' },
        list.map((stop, index) => h('div', { className: 'tg-item', key: index },
          h('input', { className: 'tg-input', value: stop.place, placeholder: '充电/加油位置', onChange: (event) => update(index, { place: event.target.value }) }),
          h('span', { className: 'tg-row' },
            h('input', { className: 'tg-input tg-num', type: 'number', value: String(stop.minutes ?? 0), onChange: (event) => update(index, { minutes: Number(event.target.value) }) }),
            h('span', { className: 'tg-hint' }, '分钟')),
          h('button', { type: 'button', className: 'tg-x', title: '删掉', onClick: () => onChange(list.filter((entry, entryIndex) => entryIndex !== index)) }, '×'))),
        h('button', {
          type: 'button',
          className: 'tg-add',
          onClick: () => onChange([...list, { place: '', minutes: 30, note: '' }]),
        }, '+ 加一个补能点'))
    }

    // ---------------------------------------------------------------- step 3

    function WeatherStrip({ weather, date, onRefresh }) {
      const retry = onRefresh
        ? h('button', { type: 'button', className: 'tg-mini', style: { marginLeft: 'auto' }, onClick: onRefresh }, '查天气')
        : null
      if (!weather) {
        return h('div', { className: 'tg-weather tg-weather-empty' },
          h('span', null, `${prettyDate(date)} · 天气未获取`),
          retry)
      }
      if (!weather.available) {
        return h('div', { className: 'tg-weather tg-weather-empty' },
          h('span', null, `${prettyDate(date)} · ${weather.message || '暂无天气'}`),
          retry)
      }
      return h('div', { className: 'tg-weather' },
        h('span', { className: 'tg-weather-emoji' }, weather.emoji),
        h('span', null, weather.text),
        weather.tmin != null && weather.tmax != null ? h('span', { className: 'tg-weather-temp' }, `${weather.tmin}° ~ ${weather.tmax}°`) : null,
        weather.pop != null ? h('span', { className: 'tg-hint' }, `降水 ${weather.pop}%`) : null,
        weather.wind != null ? h('span', { className: 'tg-hint' }, `风 ${weather.wind} km/h`) : null,
        h('span', { className: 'tg-weather-src' }, `${weather.resolved || weather.city} · open-meteo`))
    }

    function DayCard({ index, day, date, brief, weather, locked, confirmed, busy, batchRunning, onChange, onRegenerate, onToggleLock, onConfirm, onRefreshWeather }) {
      const [open, setOpen] = useState(true)
      if (!day) {
        return h('div', { className: 'tg-card tg-day' },
          h('div', { className: 'tg-day-head' },
            h('div', { className: 'tg-day-badge' }, `D${index}`),
            h('div', { className: 'tg-day-titles' },
              h('div', { className: 'tg-day-title' }, `第 ${index} 天 · ${prettyDate(date)}`),
              h('div', { className: 'tg-day-meta' }, '还在生成…')),
            busy ? h(Busy, { text: '正在排这一天' }) : h('button', { className: 'tg-btn', disabled: Boolean(batchRunning), onClick: onRegenerate }, '生成这一天')))
      }
      const patch = (partial) => onChange({ ...day, ...partial })
      const patchNested = (key, partial) => onChange({ ...day, [key]: { ...(day[key] || {}), ...partial } })
      const cost = dayCost(day, brief)
      return h('div', { className: 'tg-card tg-day', 'data-confirmed': String(Boolean(confirmed)) },
        h('div', { className: 'tg-day-head' },
          h('div', { className: 'tg-day-badge' }, `D${index}`),
          h('div', { className: 'tg-day-titles' },
            h('div', { className: 'tg-day-title' }, day.title || `第 ${index} 天`),
            h('div', { className: 'tg-day-meta' },
              [prettyDate(date), day.city, day.altitude ? `海拔 ${day.altitude} m` : null, `当日花费 ${money(cost.total)}`, locked ? '已锁定' : null].filter(Boolean).join(' · '))),
          h('div', { className: 'tg-day-actions' },
            h('button', { className: 'tg-mini', onClick: () => setOpen(!open) }, open ? '收起' : '展开'),
            h('button', { className: 'tg-mini', onClick: onToggleLock }, locked ? '🔒 已锁定' : '🔓 锁定'),
            h('button', { className: 'tg-mini', disabled: Boolean(busy) || Boolean(batchRunning), onClick: onRegenerate }, '⟳ 重写'),
            h('button', { className: 'tg-mini tg-mini-primary', onClick: onConfirm }, confirmed ? '✓ 已确认' : '确认这一天'))),
        open ? h('div', { className: 'tg-day-body' },
          h('div', { className: 'tg-sec' }, h(WeatherStrip, {
            weather,
            date,
            onRefresh: batchRunning ? undefined : onRefreshWeather,
          })),

          brief.crowd === 'senior' ? h('div', { className: 'tg-sec' },
            h(AltitudeWarning, { altitude: day.altitude, city: day.city })) : null,

          h('div', { className: 'tg-sec' },
            h('div', { className: 'tg-sec-label' }, '出发'),
            h('div', { className: 'tg-row' },
              h('input', {
                className: 'tg-input', style: { flex: '0 0 96px', textAlign: 'center' }, value: day.departure.time,
                placeholder: '07:30',
                onChange: (event) => patchNested('departure', { time: event.target.value }),
              }),
              h('input', {
                className: 'tg-input', value: day.departure.reason, placeholder: '为什么这个点出发',
                onChange: (event) => patchNested('departure', { reason: event.target.value }),
              }))),

          h('div', { className: 'tg-sec' },
            h('div', { className: 'tg-sec-label' }, '怎么走 ', day.transport.estimate ? h('span', { className: 'tg-tag tg-tag-est' }, '估算') : null),
            h('div', { className: 'tg-row', style: { marginBottom: '8px' } },
              h('input', {
                className: 'tg-input', style: { flex: '0 0 110px' }, value: day.transport.mode, placeholder: '自驾 / 高铁',
                onChange: (event) => patchNested('transport', { mode: event.target.value }),
              }),
              h('span', { className: 'tg-row' },
                h('input', { className: 'tg-input tg-num', type: 'number', value: String(day.transport.km), onChange: (event) => patchNested('transport', { km: Number(event.target.value) }) }),
                h('span', { className: 'tg-hint' }, 'km')),
              h('span', { className: 'tg-row' },
                h('input', { className: 'tg-input tg-num', type: 'number', value: String(day.transport.hours), onChange: (event) => patchNested('transport', { hours: Number(event.target.value) }) }),
                h('span', { className: 'tg-hint' }, '小时')),
              h('span', { className: 'tg-row' },
                h('span', { className: 'tg-hint' }, '车/电费'),
                h('input', { className: 'tg-input tg-num', type: 'number', value: String(day.transport.cost), onChange: (event) => patchNested('transport', { cost: Number(event.target.value) }) })),
              h('span', { className: 'tg-row' },
                h('span', { className: 'tg-hint' }, '过路费'),
                h('input', { className: 'tg-input tg-num', type: 'number', value: String(day.transport.tolls), onChange: (event) => patchNested('transport', { tolls: Number(event.target.value) }) }))),
            h('textarea', {
              className: 'tg-textarea', value: day.transport.detail, placeholder: '走哪条路、坐哪趟车、票价',
              onChange: (event) => patchNested('transport', { detail: event.target.value }),
            }),
            day.transport.charging.length ? h('div', { style: { marginTop: '8px' } },
              h('div', { className: 'tg-hint', style: { marginBottom: '6px' } }, '补能点'),
              h(ChargingEditor, { charging: day.transport.charging, onChange: (charging) => patchNested('transport', { charging }) })) : null),

          h('div', { className: 'tg-sec' },
            h('div', { className: 'tg-sec-label' }, '玩什么 ',
              h('span', { className: 'tg-tag' }, `门票合计 ${money(cost.tickets)}`)),
            h(StopsEditor, { stops: day.stops, people: brief.peopleTotal, onChange: (stops) => patch({ stops }) })),

          h('div', { className: 'tg-sec' },
            h('div', { className: 'tg-sec-label' }, '吃什么 ',
              h('span', { className: 'tg-tag' }, `餐费 ${money(cost.food)}`)),
            h(FoodEditor, { food: day.food, people: brief.peopleTotal, onChange: (food) => patch({ food }) })),

          h('div', { className: 'tg-sec' },
            h('div', { className: 'tg-sec-label' }, '住哪儿 ',
              h('span', { className: 'tg-tag' }, `住宿 ${money(cost.stay)}`)),
            h('div', { className: 'tg-row', style: { marginBottom: '8px' } },
              h('input', { className: 'tg-input', value: day.stay.name, placeholder: '酒店或区域', onChange: (event) => patchNested('stay', { name: event.target.value }) }),
              h('input', { className: 'tg-input', style: { flex: '0 0 120px' }, value: day.stay.city, placeholder: '城市', onChange: (event) => patchNested('stay', { city: event.target.value }) })),
            h('div', { className: 'tg-row', style: { marginBottom: '8px' } },
              h('span', { className: 'tg-row' },
                h('span', { className: 'tg-hint' }, '每间'),
                h('input', { className: 'tg-input tg-num', type: 'number', value: String(day.stay.pricePerRoom), onChange: (event) => patchNested('stay', { pricePerRoom: Number(event.target.value) }) })),
              h('span', { className: 'tg-row' },
                h('span', { className: 'tg-hint' }, '间数'),
                h('input', { className: 'tg-input tg-num', type: 'number', value: String(day.stay.rooms), onChange: (event) => patchNested('stay', { rooms: Number(event.target.value) }) })),
              h('span', { className: 'tg-row' },
                h('span', { className: 'tg-hint' }, '住几晚'),
                h('input', { className: 'tg-input tg-num', type: 'number', value: String(day.stay.nights), onChange: (event) => patchNested('stay', { nights: Number(event.target.value) }) })),
              h('label', { className: 'tg-check', style: { padding: 0 } },
                h('input', { type: 'checkbox', checked: Boolean(day.stay.sameAsPrevious), onChange: (event) => patchNested('stay', { sameAsPrevious: event.target.checked, nights: event.target.checked ? 0 : Math.max(1, day.stay.nights) }) }),
                h('span', { className: 'tg-hint' }, '和前一天同一家（不重复计费）'))),
            h('input', { className: 'tg-input', value: day.stay.reason, placeholder: '为什么住这里', onChange: (event) => patchNested('stay', { reason: event.target.value }) })),

          day.packing.length ? h('div', { className: 'tg-sec' },
            h('div', { className: 'tg-sec-label' }, '今天要带'),
            h(StringsEditor, { items: day.packing, placeholder: '防晒霜', addLabel: '+ 加一件', onChange: (packing) => patch({ packing }) })) : null,

          day.tips.length ? h('div', { className: 'tg-sec' },
            h('div', { className: 'tg-sec-label' }, '小贴士'),
            h(StringsEditor, { items: day.tips, placeholder: '第一晚别洗澡', addLabel: '+ 加一条', onChange: (tips) => patch({ tips }) })) : null,

          h('div', { className: 'tg-sec' },
            h('div', { className: 'tg-kv' },
              h('span', null, '交通 ', h('b', null, money(cost.transport))),
              h('span', null, '门票 ', h('b', null, money(cost.tickets))),
              h('span', null, '吃饭 ', h('b', null, money(cost.food))),
              h('span', null, '住宿 ', h('b', null, money(cost.stay))),
              h('span', { className: 'tg-spacer' }),
              h('span', null, '当天合计 ', h('b', null, money(cost.total))))))
        : null)
    }

    function DayStep({ doc, plan, busy, error, onGenerateAll, onGenerateDay, onPatchDay, onToggleLock, onConfirm, onBack, onNext, onRefreshWeather }) {
      const total = plan.route.length
      const confirmedCount = plan.route.filter((leg) => doc.confirmed[leg.day]).length
      const allConfirmed = confirmedCount === total && total > 0
      return h('div', null,
        Style(),
        h('div', { className: 'tg-card' },
          h('div', { className: 'tg-card-head' },
            h('h2', { className: 'tg-h2' }, `${doc.title || '行程'} · ${plan.label}`),
            h('span', { className: 'tg-tag' }, `${confirmedCount}/${total} 已确认`),
            h('span', { className: 'tg-tag' }, `${CROWD_TEXT[doc.brief.crowd] || ''} · ${INTENSITY_TEXT[doc.brief.intensity] || ''}`),
            h('span', { className: 'tg-spacer' }),
            h('button', { className: 'tg-btn tg-btn-ghost', onClick: onBack, disabled: Boolean(busy) }, '← 换骨架'),
            h('button', { className: 'tg-btn', onClick: onGenerateAll, disabled: Boolean(busy) }, '生成未确认的天')),
          h('div', { className: 'tg-hint' }, '每天都可以改：改完点「确认这一天」。锁定的天不会被批量重写。')),
        plan.route.map((leg) => {
          const date = dayDate(doc.brief, leg.day)
          const stored = doc.weather[leg.day]
          const weather = stored && stored.date === date ? stored : undefined
          return h(DayCard, {
            key: leg.day,
            index: leg.day,
            day: doc.days[leg.day],
            date,
            brief: doc.brief,
            weather,
            locked: Boolean(doc.locks[leg.day]),
            confirmed: Boolean(doc.confirmed[leg.day]),
            busy: busy === `day:${leg.day}` || busy === `weather:${leg.day}`,
            batchRunning: busy === 'all',
            onChange: (next) => onPatchDay(leg.day, next),
            onRegenerate: () => onGenerateDay(leg.day),
            onToggleLock: () => onToggleLock(leg.day),
            onConfirm: () => onConfirm(leg.day),
            onRefreshWeather: () => onRefreshWeather(leg.day),
          })
        }),
        h('div', { className: 'tg-footer' },
          busy ? h(Busy, { text: '模型正在排行程…' }) : null,
          h('button', { className: 'tg-btn tg-btn-primary', disabled: !allConfirmed, onClick: onNext }, allConfirmed ? '去生成出门清单 →' : `还有 ${total - confirmedCount} 天没确认`)))
    }

    // ---------------------------------------------------------------- step 4

    function oneTimeItems(brief, plan) {
      const days = Math.max(1, Number(plan?.days) || 1)
      const people = Math.max(1, num(brief.peopleTotal, 2))
      const items = []
      if (brief.oneTime.underwear) items.push({ name: '一次性内衣裤', qty: `${days} 套 × ${people} 人 = ${days * people} 件`, note: '每天一套，最后一天不用留' })
      if (brief.oneTime.socks) items.push({ name: '一次性袜子', qty: `${days} 双 × ${people} 人 = ${days * people} 双`, note: '徒步日可以多带一双' })
      if (brief.oneTime.wipes) items.push({ name: '一次性酒精棉片', qty: `${Math.max(10, Math.ceil((days * people) / 5) * 10)} 片`, note: '擦手、擦餐具、消毒伤口都能用' })
      if (brief.oneTime.mattress) items.push({ name: '一次性床垫', qty: `${people} 张`, note: '露营或住车上时铺一层，隔潮隔脏' })
      return items
    }

    function PackingStep({ doc, plan, brief, busy, error, onGenerate, onToggle, onBack, onNext }) {
      const groups = (doc.packing && doc.packing.groups) || []
      const extra = oneTimeItems(brief, plan)
      const allItems = groups.reduce((sum, group) => sum + group.items.length, 0) + extra.length
      const checkedCount = Object.values(doc.packingChecked || {}).filter(Boolean).length
      return h('div', null,
        Style(),
        h('div', { className: 'tg-card' },
          h('div', { className: 'tg-card-head' },
            h('h2', { className: 'tg-h2' }, '出门清单'),
            h('span', { className: 'tg-tag' }, `${checkedCount}/${allItems} 已打勾`),
            h('span', { className: 'tg-spacer' }),
            busy === 'packing' ? h(Busy, { text: '正在列清单…' }) : null,
            h('button', { className: 'tg-btn tg-btn-ghost', disabled: Boolean(busy), onClick: onGenerate }, '重新生成')),
          h('div', { className: 'tg-hint' }, '一次性用品按天数和人数自动算好了；全部条目都会进打印版，打勾只是方便你出门前核对。')),

        extra.length ? h('div', { className: 'tg-card' },
          h('div', { className: 'tg-card-head' }, h('h2', { className: 'tg-h2' }, '一次性用品（按你的选择算好了）')),
          h('div', { className: 'tg-pack' }, extra.map((item, index) => {
            const key = `once:${index}`
            return h('label', { className: 'tg-check', key },
              h('input', { type: 'checkbox', checked: Boolean(doc.packingChecked[key]), onChange: () => onToggle(key) }),
              h('span', null,
                h('b', null, item.name),
                h('span', { className: 'tg-hint' }, ` · ${item.qty}`),
                h('div', { className: 'tg-hint' }, item.note)))
          }))) : null,

        groups.map((group, groupIndex) => h('div', { className: 'tg-card', key: groupIndex },
          h('div', { className: 'tg-card-head' }, h('h2', { className: 'tg-h2' }, group.title)),
          h('div', { className: 'tg-pack' }, group.items.map((item, itemIndex) => {
            const key = `${groupIndex}:${itemIndex}`
            return h('label', { className: 'tg-check', key },
              h('input', { type: 'checkbox', checked: Boolean(doc.packingChecked[key]), onChange: () => onToggle(key) }),
              h('span', null,
                h('b', null, item.name),
                item.qty ? h('span', { className: 'tg-hint' }, ` · ${item.qty}`) : null,
                item.essential ? h('span', { className: 'tg-tag', style: { marginLeft: '6px' } }, '必带') : null,
                item.note ? h('div', { className: 'tg-hint' }, item.note) : null))
          })))),

        h('div', { className: 'tg-footer' },
          h('button', { className: 'tg-btn tg-btn-ghost', onClick: onBack }, '← 回去改行程'),
          h('button', { className: 'tg-btn tg-btn-primary', disabled: !doc.packing || Boolean(busy), onClick: onNext }, '看总览并打印 →')))
    }

    // ---------------------------------------------------------------- step 5

    function SummaryStep({ doc, plan, brief, onPrint, onExport, onImport, onReset, onBack }) {
      const fileRef = useRef(null)
      const legs = Array.isArray(plan?.route) ? plan.route : []
      const days = legs.map((leg) => doc.days[leg.day]).filter(Boolean)
      const total = days.reduce((sum, day) => sum + dayCost(day, brief).total, 0)
      const perPerson = total / Math.max(1, num(brief.peopleTotal, 2))
      const diff = brief.budget - perPerson
      const totalKm = legs.reduce((sum, leg) => sum + num(leg.km), 0)
      const groups = (doc.packing && doc.packing.groups) || []
      const highAltitudeDays = days.filter((day) => altitudeLevel(day.altitude) >= 1)
      return h('div', null,
        Style(),
        days.length === 0 ? h('div', { className: 'tg-error', role: 'alert' }, '还没有生成任何一天。回到第 3 步生成并确认每天，再来打印。') : null,
        h('div', { className: 'tg-card' },
          h('div', { className: 'tg-card-head' },
            h('h2', { className: 'tg-h2' }, doc.title || '行程总览'),
            h('span', { className: 'tg-spacer' }),
            h('button', { className: 'tg-btn tg-btn-ghost', onClick: onBack }, '← 出门清单')),
          h('div', { className: 'tg-total' },
            h('div', { className: 'tg-stat' }, h('div', { className: 'tg-stat-k' }, '全程花费（估算）'), h('div', { className: 'tg-stat-v' }, money(total))),
            h('div', { className: 'tg-stat' }, h('div', { className: 'tg-stat-k' }, '人均'), h('div', { className: 'tg-stat-v' }, money(perPerson))),
            h('div', { className: 'tg-stat' }, h('div', { className: 'tg-stat-k' }, diff >= 0 ? '人均还余' : '人均超支'), h('div', { className: 'tg-stat-v' }, money(Math.abs(diff)))),
            h('div', { className: 'tg-stat' }, h('div', { className: 'tg-stat-k' }, '总里程'), h('div', { className: 'tg-stat-v' }, `${Math.round(totalKm)} km`))),
          h('div', { className: 'tg-hint', style: { marginTop: '10px' } },
            '门票、住宿、吃饭都是估算价，出行前请核实；天气只覆盖未来约 16 天。')),

        h('div', { className: 'tg-card' },
          h('div', { className: 'tg-card-head' }, h('h2', { className: 'tg-h2' }, '出行提醒')),
          h('div', { className: 'tg-summary-line', style: { marginBottom: '6px' } },
            h('span', null, '人群 ', h('b', null, CROWD_TEXT[brief.crowd])),
            h('span', null, '强度 ', h('b', null, INTENSITY_TEXT[brief.intensity])),
            h('span', null, '最高过夜海拔 ', h('b', null, plan.maxAltitude ? `${plan.maxAltitude} m` : '未标注'))),
          planNotices(plan, brief).map((note, index) => h('div', { key: `note-${index}`, className: 'tg-hint' }, `· ${note}`)),
          highAltitudeDays.length > 0 ? h('div', { style: { marginTop: '8px' } },
            h('div', { className: 'tg-hint' }, '海拔 ≥ 2500 m 的夜晚：'),
            h('div', { className: 'tg-chips', style: { marginTop: '6px' } },
              highAltitudeDays.map((day) => h('span', { key: day.day, className: 'tg-tag' }, `D${day.day} ${day.city || ''} ${day.altitude} m`)))) : null,
          brief.crowd === 'senior' && highAltitudeDays.length > 0 ? h('div', { className: 'tg-notice', style: { marginTop: '10px', marginBottom: 0 } },
            h('span', { style: { flex: 1 } }, '中老年 + 高海拔：建议把这几晚换到 2500 米以下，或出发前咨询医生、带上便携氧气与红景天；行程中一旦出现持续头痛、呕吐或意识模糊，立刻下撤。')) : null),

        h('div', { className: 'tg-card' },
          h('div', { className: 'tg-card-head' }, h('h2', { className: 'tg-h2' }, '逐日一览')),
          h('table', { className: 'tg-route' },
            h('thead', null, h('tr', null,
              h('th', null, '天'), h('th', null, '日期'), h('th', null, '行程'), h('th', null, '落脚'), h('th', null, '花费'))),
            h('tbody', null, legs.map((leg) => {
              const day = doc.days[leg.day]
              const cost = day ? dayCost(day, brief) : null
              return h('tr', { key: leg.day },
                h('td', null, `D${leg.day}`),
                h('td', null, prettyDate(dayDate(brief, leg.day))),
                h('td', null, day ? day.title : `${leg.from} → ${leg.to}`),
                h('td', null, (day && day.city) || leg.overnight),
                h('td', null, cost ? money(cost.total) : '—'))
            })))),
        h('div', { className: 'tg-footer' },
          h('input', {
            ref: fileRef,
            type: 'file',
            accept: 'application/json,.json',
            style: { display: 'none' },
            onChange: (event) => {
              const file = event.target.files && event.target.files[0]
              event.target.value = ''
              if (file) onImport(file)
            },
          }),
          h('button', { className: 'tg-btn tg-btn-ghost', onClick: onReset }, '清空重来'),
          h('button', { className: 'tg-btn', onClick: () => { if (fileRef.current) fileRef.current.click() } }, '导入 JSON'),
          h('button', { className: 'tg-btn', onClick: onExport }, '导出 JSON'),
          h('button', { className: 'tg-btn tg-btn-primary', onClick: onPrint }, '打印 / 存为 PDF')))
    }

    // ---------------------------------------------------------------- print

    const PRINT_CSS = [
      '@page{size:A4;margin:14mm 13mm}',
      '*{box-sizing:border-box}',
      'body{margin:0;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;color:#1b1b1b;font-size:11.5px;line-height:1.55;background:#fff}',
      'h1{font-size:20px;margin:0 0 3px}',
      '.sub{color:#666;font-size:11px;margin:0 0 10px}',
      '.meta{display:flex;flex-wrap:wrap;gap:4px 16px;border:1px solid #d8d8d8;border-radius:6px;padding:7px 10px;margin-bottom:12px}',
      'h2{font-size:13.5px;margin:14px 0 6px;border-bottom:1px solid #333;padding-bottom:3px}',
      '.day{page-break-inside:avoid;break-inside:avoid;border:1px solid #d8d8d8;border-radius:6px;padding:9px 11px;margin-bottom:9px}',
      '.day h3{font-size:13px;margin:0 0 5px}',
      '.row{margin:2px 0}',
      '.k{color:#666;display:inline-block;min-width:54px}',
      'table{width:100%;border-collapse:collapse;font-size:10.5px;margin:4px 0}',
      'th,td{text-align:left;border-bottom:1px solid #ececec;padding:3px 4px}',
      'th{color:#666;font-weight:500}',
      '.tag{font-size:9.5px;color:#8a5a00;border:1px solid #e2c79a;border-radius:3px;padding:0 3px;white-space:nowrap}',
      'ul{margin:2px 0 2px 16px;padding:0}',
      'li{margin:1px 0}',
      '.tip{color:#555}',
      '.warn{border:1px solid #c99a5a;background:#fff8ec;border-radius:5px;padding:6px 9px;margin:5px 0;font-size:10.5px;color:#6b4a12}',
      '.footer{margin-top:14px;border-top:1px dashed #ccc;padding-top:7px;font-size:10px;color:#777}',
      '.toolbar{position:fixed;right:14px;top:14px;display:flex;gap:8px}',
      '.toolbar button{font:inherit;font-size:12px;padding:6px 12px;border-radius:6px;border:1px solid #bbb;background:#fff;cursor:pointer}',
      '@media print{.toolbar{display:none}}',
    ].join('')

    function buildPrintHtml(doc) {
      const brief = doc.brief
      const plan = doc.plans[doc.planIndex]
      if (!plan) throw new Error('还没有选定路线方案')
      const legs = plan.route
      const days = legs.map((leg) => doc.days[leg.day]).filter(Boolean)
      const total = days.reduce((sum, day) => sum + dayCost(day, brief).total, 0)
      const perPerson = total / Math.max(1, num(brief.peopleTotal, 2))
      const rooms = roomCount(brief)
      const parts = []

      parts.push('<h1>' + escapeHtml(doc.title || '旅行行程') + '</h1>')
      parts.push('<p class="sub">即刻出发 · 生成于 ' + escapeHtml(new Date().toLocaleString('zh-CN')) + '</p>')
      parts.push('<div class="meta">'
        + '<span>出发：' + escapeHtml(prettyDate(brief.startDate)) + '</span>'
        + '<span>天数：' + escapeHtml(String(plan.days)) + ' 天</span>'
        + '<span>人数：' + escapeHtml(String(brief.peopleTotal)) + ' 人 · ' + escapeHtml(String(rooms)) + ' 间房</span>'
        + '<span>人群 / 强度：' + escapeHtml(CROWD_TEXT[brief.crowd] || '') + ' · ' + escapeHtml(INTENSITY_TEXT[brief.intensity] || '') + '</span>'
        + '<span>交通：' + escapeHtml(brief.transport === 'self-drive' ? (brief.fuel === 'ev' ? '电动车自驾' : '燃油车自驾') : '公共交通') + '</span>'
        + '<span>人均预算：' + escapeHtml(money(brief.budget)) + '</span>'
        + '<span>最高过夜海拔：' + escapeHtml(plan.maxAltitude ? `${plan.maxAltitude} m` : '未标注') + '</span>'
        + '<span>全程估算：' + escapeHtml(money(total)) + '（人均 ' + escapeHtml(money(perPerson)) + '）</span>'
        + '</div>')

      parts.push('<h2>路线概览</h2>')
      parts.push('<table><thead><tr><th>天</th><th>路段</th><th>里程</th><th>驾驶</th><th>落脚</th></tr></thead><tbody>')
      legs.forEach((leg) => {
        parts.push('<tr><td>D' + escapeHtml(String(leg.day)) + '</td><td>'
          + escapeHtml(leg.from + ' → ' + leg.to) + '</td><td>' + escapeHtml(String(leg.km)) + ' km</td><td>'
          + escapeHtml(String(leg.hours)) + ' h</td><td>' + escapeHtml(leg.overnight) + '</td></tr>')
      })
      parts.push('</tbody></table>')

      days.forEach((day) => {
        const cost = dayCost(day, brief)
        const date = dayDate(brief, day.day)
        const stored = doc.weather[day.day]
        const weather = stored && stored.date === date ? stored : null
        parts.push('<div class="day">')
        parts.push('<h3>D' + escapeHtml(String(day.day)) + ' · ' + escapeHtml(prettyDate(date)) + ' · ' + escapeHtml(day.title)
          + (day.altitude ? ' · 海拔 ' + escapeHtml(String(day.altitude)) + ' m' : '') + '</h3>')
        parts.push('<div class="row"><span class="k">天气</span>' + escapeHtml(weather && weather.available
          ? `${weather.emoji} ${weather.text} ${weather.tmin}°~${weather.tmax}° 降水 ${weather.pop}%（open-meteo）`
          : (weather && weather.message) || '暂无预报') + '</div>')
        parts.push('<div class="row"><span class="k">出发</span>' + escapeHtml(day.departure.time || '') + ' ' + escapeHtml(day.departure.reason || '') + '</div>')
        parts.push('<div class="row"><span class="k">交通</span>' + escapeHtml(day.transport.mode) + ' · ' + escapeHtml(day.transport.detail)
          + '（' + escapeHtml(String(day.transport.km)) + ' km / ' + escapeHtml(String(day.transport.hours)) + ' h）'
          + (day.transport.estimate ? ' <span class="tag">估算</span>' : '') + '</div>')
        if (day.transport.charging && day.transport.charging.length) {
          parts.push('<div class="row tip">补能：' + escapeHtml(day.transport.charging.map((stop) => `${stop.place}（${stop.minutes} 分钟）`).join('；')) + '</div>')
        }
        if (day.stops.length) {
          parts.push('<table><thead><tr><th>景点</th><th>门票</th><th>游玩</th><th>说明</th></tr></thead><tbody>')
          day.stops.forEach((stop) => {
            parts.push('<tr><td>' + escapeHtml(stop.name) + '</td><td>' + (stop.ticket ? escapeHtml(money(stop.ticket)) + '/人' : '免费')
              + (stop.estimate && stop.ticket ? ' <span class="tag">估算</span>' : '') + '</td><td>' + escapeHtml(String(stop.hours)) + ' h</td><td>'
              + escapeHtml([stop.note, stop.booking].filter(Boolean).join('；')) + '</td></tr>')
          })
          parts.push('</tbody></table>')
        }
        if (day.food.length) {
          parts.push('<div class="row"><span class="k">吃饭</span>' + escapeHtml(day.food.map((meal) => `${meal.meal || ''} ${meal.name}（人均 ${money(meal.perPerson)}）`).join('；')) + '</div>')
        }
        parts.push('<div class="row"><span class="k">住宿</span>' + escapeHtml(day.stay.name)
          + (day.stay.sameAsPrevious ? '（与前一天同住，不再计费）' : `（${escapeHtml(String(day.stay.pricePerRoom))} 元/间 × ${escapeHtml(String(day.stay.rooms))} 间 × ${escapeHtml(String(day.stay.nights))} 晚）`)
          + (day.stay.sameAsPrevious ? '' : (day.stay.estimate ? ' <span class="tag">估算</span>' : ''))
          + (day.stay.reason ? ' · ' + escapeHtml(day.stay.reason) : '') + '</div>')
        if (day.packing.length) parts.push('<div class="row tip">今天带：' + escapeHtml(day.packing.join('、')) + '</div>')
        if (day.tips.length) {
          parts.push('<ul class="tip">' + day.tips.map((tip) => '<li>' + escapeHtml(tip) + '</li>').join('') + '</ul>')
        }
        parts.push('<div class="row tip">当日估算：' + escapeHtml(money(cost.total)) + '</div>')
        parts.push('</div>')
      })

      const highAltitudeDays = days.filter((day) => altitudeLevel(day.altitude) >= 1)
      parts.push('<h2>出行提醒</h2>')
      parts.push('<div class="row"><b>人群 / 强度</b>：' + escapeHtml(CROWD_TEXT[brief.crowd] || '') + ' · ' + escapeHtml(INTENSITY_TEXT[brief.intensity] || '') + '</div>')
      planNotices(plan, brief).forEach((note) => parts.push('<div class="row tip">· ' + escapeHtml(note) + '</div>'))
      if (highAltitudeDays.length) {
        parts.push('<div class="row"><b>海拔 ≥ 2500 m 的夜晚</b>：' + escapeHtml(highAltitudeDays.map((day) => `D${day.day} ${day.city || ''} ${day.altitude} m`).join('、')) + '</div>')
      }
      if (brief.crowd === 'senior' && highAltitudeDays.length) {
        parts.push('<div class="warn">中老年 + 高海拔：建议把这几晚换到 2500 米以下，或出发前咨询医生、带上便携氧气与红景天；行程中出现持续头痛、呕吐或意识模糊，立刻下撤并就医。</div>')
      }

      const packed = { groups: (doc.packing && doc.packing.groups) || [], extra: oneTimeItems(brief, plan) }
      parts.push('<h2>出门清单</h2>')
      if (packed.extra.length) {
        parts.push('<div class="row"><b>一次性用品</b>：' + escapeHtml(packed.extra.map((item) => `${item.name} ${item.qty}`).join('；')) + '</div>')
      }
      packed.groups.forEach((group) => {
        parts.push('<div class="row"><b>' + escapeHtml(group.title) + '</b>：'
          + escapeHtml(group.items.map((item) => item.qty ? `${item.name}（${item.qty}）` : item.name).join('、')) + '</div>')
      })

      parts.push('<div class="footer">价格为模型估算，门票与营业时间请在出发前核实；天气来自 open-meteo，仅覆盖未来约 16 天。行程仅供规划参考。</div>')
      return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>'
        + escapeHtml(doc.title || '旅行行程') + '</title><style>' + PRINT_CSS + '</style></head><body>'
        + '<div class="toolbar"><button onclick="window.print()">打印 / 存为 PDF</button></div>'
        + parts.join('\n') + '</body></html>'
    }

    function openPrint(doc) {
      const html = buildPrintHtml(doc)
      const name = `即刻出发-${doc.brief.destination || '行程'}.html`
      const win = window.open('', '_blank')
      if (!win) {
        downloadText(html, name, 'text/html;charset=utf-8')
        throw new Error('浏览器拦截了打印窗口，已下载打印版 HTML：用浏览器打开后按 Ctrl+P 打印即可。')
      }
      win.document.open()
      win.document.write(html)
      win.document.close()
      win.focus()
      setTimeout(() => {
        try { win.print() } catch { /* the window keeps its own print button */ }
      }, 400)
    }

    // ---------------------------------------------------------------- page

    function TravelGuidePage({ onBack }) {
      const [doc, setDoc] = useState(loadDoc)
      const [busy, setBusy] = useState('')
      const [error, setError] = useState('')
      const [notice, setNotice] = useState('')
      const docRef = useRef(doc)
      const packingRef = useRef(false)
      const epochRef = useRef(0)
      const abortRef = useRef(null)

      useEffect(() => {
        docRef.current = doc
        saveDoc(doc)
      }, [doc])

      const patch = useCallback((updater) => {
        setDoc((prev) => {
          const next = typeof updater === 'function' ? updater(prev) : { ...prev, ...updater }
          return { ...next, updatedAt: new Date().toISOString() }
        })
      }, [])

      const plan = doc.planIndex != null ? doc.plans[doc.planIndex] : null
      const legs = plan && Array.isArray(plan.route) ? plan.route : []
      const allConfirmed = legs.length > 0 && legs.every((leg) => Boolean(doc.confirmed[leg.day]))
      const maxStep = !doc.plans.length ? 1 : doc.planIndex == null ? 2 : !allConfirmed ? 3 : doc.packing ? 5 : 4
      const stale = Boolean(doc.briefKey) && doc.briefKey !== JSON.stringify(doc.brief)

      useEffect(() => {
        if (doc.step > maxStep) patch({ step: maxStep })
      }, [doc.step, maxStep, patch])

      const bumpEpoch = useCallback(() => {
        epochRef.current += 1
        const controller = abortRef.current
        abortRef.current = null
        if (controller) controller.abort()
        return epochRef.current
      }, [])

      const stopGeneration = useCallback(() => {
        bumpEpoch()
        setBusy('')
        setError('')
        setNotice('已停止生成。已经生成好的天会保留，随时可以再点「生成未确认的天」。')
      }, [bumpEpoch])

      const generateSkeleton = useCallback(async () => {
        const brief = docRef.current.brief
        if (!String(brief.destination || '').trim()) {
          setError('先填一个目的地，比如「川西大环线」。')
          return
        }
        const snapshot = docRef.current
        const hasWork = Object.keys(snapshot.days || {}).length > 0
          || Object.keys(snapshot.confirmed || {}).some((key) => snapshot.confirmed[key])
        if (hasWork && !window.confirm('重新生成路线会清空已经生成和确认的行程，确定吗？')) return
        bumpEpoch()
        const epoch = epochRef.current
        const controller = new AbortController()
        abortRef.current = controller
        setBusy('skeleton')
        setError('')
        setNotice('')
        packingRef.current = false
        try {
          const data = await callApi('/skeleton', { brief }, controller.signal)
          if (epoch !== epochRef.current) return
          setDoc((prev) => ({
            ...prev,
            title: data.title,
            plans: data.plans || [],
            planIndex: null,
            days: {},
            weather: {},
            locks: {},
            confirmed: {},
            packing: null,
            packingChecked: {},
            briefKey: JSON.stringify(brief),
            step: 2,
            updatedAt: new Date().toISOString(),
          }))
        } catch (failure) {
          if (epoch !== epochRef.current) return
          if (failure && failure.name === 'AbortError') return
          setError(messageOf(failure))
        } finally {
          if (abortRef.current === controller) abortRef.current = null
          if (epoch === epochRef.current) setBusy('')
        }
      }, [bumpEpoch])

      const runDay = useCallback(async (index, planArg, options) => {
        if (!planArg) return
        const batch = Boolean(options && options.batch)
        const signal = options && options.signal
        const epoch = epochRef.current
        const snapshot = docRef.current
        setBusy(batch ? 'all' : `day:${index}`)
        setError('')
        setNotice('')
        try {
          const data = await callApi('/day', { brief: snapshot.brief, plan: planArg, dayIndex: index }, signal)
          if (epoch !== epochRef.current) return
          const date = dayDate(snapshot.brief, index)
          const day = { ...(data.day || {}), date }
          setDoc((prev) => ({
            ...prev,
            days: { ...prev.days, [index]: day },
            updatedAt: new Date().toISOString(),
          }))
          try {
            const weather = await callApi('/weather', {
              city: day.city,
              date,
              lat: day.lat,
              lon: day.lon,
            }, signal)
            if (epoch !== epochRef.current) return
            setDoc((prev) => ({ ...prev, weather: { ...prev.weather, [index]: { ...weather.weather, date } } }))
          } catch (weatherFailure) {
            if (epoch !== epochRef.current) return
            if (weatherFailure && weatherFailure.name === 'AbortError') return
            setDoc((prev) => ({
              ...prev,
              weather: { ...prev.weather, [index]: { available: false, date, message: messageOf(weatherFailure) } },
            }))
          }
        } catch (failure) {
          if (epoch !== epochRef.current) return
          if (failure && failure.name === 'AbortError') return
          setError(messageOf(failure))
        } finally {
          if (!batch && epoch === epochRef.current) setBusy('')
        }
      }, [])

      const runAll = useCallback(async (planArg, options) => {
        if (!planArg) return
        const force = Boolean(options && options.force)
        const ignoreBlocks = Boolean(options && options.ignoreBlocks)
        bumpEpoch()
        const epoch = epochRef.current
        const controller = new AbortController()
        abortRef.current = controller
        setBusy('all')
        setError('')
        setNotice('')
        try {
          for (const leg of planArg.route) {
            if (epoch !== epochRef.current) break
            const snapshot = docRef.current
            if (!ignoreBlocks && snapshot.confirmed[leg.day]) continue
            if (!ignoreBlocks && snapshot.locks[leg.day]) continue
            if (!force && snapshot.days[leg.day]) continue
            await runDay(leg.day, planArg, { batch: true, signal: controller.signal })
          }
        } finally {
          if (abortRef.current === controller) abortRef.current = null
          if (epoch === epochRef.current) setBusy('')
        }
      }, [runDay, bumpEpoch])

      const choosePlan = useCallback((index) => {
        const snapshot = docRef.current
        const chosen = snapshot.plans[index]
        if (!chosen) return
        const generated = Object.keys(snapshot.days || {}).length
        const confirmed = Object.keys(snapshot.confirmed || {}).filter((key) => snapshot.confirmed[key]).length
        if (generated > 0 || confirmed > 0) {
          const ok = window.confirm(`换方案会清空已经生成的 ${generated} 天${confirmed ? `（其中 ${confirmed} 天已确认）` : ''}，确定吗？`)
          if (!ok) return
        }
        bumpEpoch()
        packingRef.current = false
        setNotice('')
        setDoc((prev) => ({
          ...prev,
          planIndex: index,
          step: 3,
          days: {},
          weather: {},
          locks: {},
          confirmed: {},
          packing: null,
          packingChecked: {},
          updatedAt: new Date().toISOString(),
        }))
        setTimeout(() => { void runAll(chosen, { force: true, ignoreBlocks: true }) }, 60)
      }, [runAll, bumpEpoch])

      const generatePacking = useCallback(async () => {
        const snapshot = docRef.current
        const currentPlan = snapshot.planIndex != null ? snapshot.plans[snapshot.planIndex] : null
        if (!currentPlan) return
        bumpEpoch()
        const epoch = epochRef.current
        const controller = new AbortController()
        abortRef.current = controller
        setBusy('packing')
        setError('')
        setNotice('')
        try {
          const data = await callApi('/packing', { brief: snapshot.brief, plan: currentPlan }, controller.signal)
          if (epoch !== epochRef.current) return
          setDoc((prev) => ({
            ...prev,
            packing: { groups: data.groups || [] },
            packingChecked: {},
            updatedAt: new Date().toISOString(),
          }))
        } catch (failure) {
          if (epoch !== epochRef.current) return
          if (failure && failure.name === 'AbortError') return
          setError(messageOf(failure))
        } finally {
          if (abortRef.current === controller) abortRef.current = null
          if (epoch === epochRef.current) setBusy('')
        }
      }, [bumpEpoch])

      const refreshWeather = useCallback(async (index) => {
        const snapshot = docRef.current
        const day = snapshot.days[index]
        if (!day) return
        const date = dayDate(snapshot.brief, index)
        const epoch = epochRef.current
        const controller = new AbortController()
        abortRef.current = controller
        setBusy(`weather:${index}`)
        setError('')
        try {
          const data = await callApi('/weather', {
            city: day.city,
            date,
            lat: day.lat,
            lon: day.lon,
          }, controller.signal)
          if (epoch !== epochRef.current) return
          setDoc((prev) => ({ ...prev, weather: { ...prev.weather, [index]: { ...data.weather, date } } }))
        } catch (failure) {
          if (epoch !== epochRef.current) return
          if (failure && failure.name === 'AbortError') return
          setError(messageOf(failure))
        } finally {
          if (abortRef.current === controller) abortRef.current = null
          if (epoch === epochRef.current) setBusy((current) => (current === `weather:${index}` ? '' : current))
        }
      }, [])

      useEffect(() => {
        if (doc.step !== 4) return
        if (doc.packing) return
        if (packingRef.current) return
        packingRef.current = true
        void generatePacking()
      }, [doc.step, doc.packing, generatePacking])

      const handlePrint = () => {
        const snapshot = docRef.current
        if (Object.keys(snapshot.days || {}).length === 0) {
          setError('还没有生成任何一天的内容。回到第 3 步生成并确认每天，再来打印。')
          return
        }
        try {
          openPrint(snapshot)
        } catch (failure) {
          setError(messageOf(failure))
        }
      }

      const handleExport = () => {
        try {
          downloadText(
            JSON.stringify(docRef.current, null, 2),
            `即刻出发-${docRef.current.brief.destination || '行程'}.json`,
            'application/json;charset=utf-8'
          )
        } catch (failure) {
          setError(messageOf(failure))
        }
      }

      const handleReset = () => {
        if (!window.confirm('清空当前行程，重新开一份？')) return
        bumpEpoch()
        packingRef.current = false
        setDoc(emptyDoc())
        setBusy('')
        setError('')
        setNotice('')
      }

      const handleBack = () => {
        if (busy && !window.confirm('模型还在生成，现在回到对话会丢掉正在生成的那一天。确定离开？')) return
        onBack()
      }

      const handleBriefChange = (brief) => {
        const previous = docRef.current.brief
        const dateChanged = previous.startDate !== brief.startDate
        patch((state) => ({ ...state, brief, ...(dateChanged ? { weather: {} } : {}) }))
      }

      const loadSample = useCallback(async () => {
        const snapshot = docRef.current
        const busyWork = Object.keys(snapshot.days || {}).length > 0 || snapshot.plans.length > 0
        if (busyWork && !window.confirm('载入示例会覆盖当前行程，确定吗？')) return
        setBusy('sample')
        setError('')
        try {
          const response = await fetch(API + '/sample')
          if (!response.ok) throw new Error(`示例行程读取失败（HTTP ${response.status}）`)
          const data = await response.json()
          const next = sanitizeDoc(data)
          setDoc({ ...next, step: 5, updatedAt: new Date().toISOString() })
          setNotice('已载入示例行程：可以直接看逐日卡、总览和打印效果，也可以用「清空重来」回到空白。')
        } catch (failure) {
          setError(messageOf(failure))
        } finally {
          setBusy('')
        }
      }, [])

      const handleImport = useCallback(async (file) => {
        try {
          const text = await file.text()
          const parsed = JSON.parse(text)
          if (!parsed || typeof parsed !== 'object') throw new Error('文件内容不是一份行程')
          const next = sanitizeDoc(parsed)
          setDoc({ ...next, updatedAt: new Date().toISOString() })
          setNotice('已导入行程。')
          setError('')
        } catch (failure) {
          setError(`导入失败：${messageOf(failure)}`)
        }
      }, [])

      const gotoStep = (step) => {
        if (step > maxStep) return
        patch({ step })
      }

      const busyText = (value) => {
        if (value === 'all') return '正在一天一天排…'
        if (value === 'skeleton') return '正在排路线…'
        if (value === 'packing') return '正在列清单…'
        if (value === 'sample') return '正在载入示例…'
        const match = /^(day|weather):(\d+)$/.exec(String(value))
        if (match) return match[1] === 'weather' ? `正在查第 ${match[2]} 天天气…` : `正在排第 ${match[2]} 天…`
        return '模型工作中…'
      }

      return h('div', { className: 'tg-root' },
        Style(),
        h('div', { className: 'tg-shell' },
          h('div', { className: 'tg-top' },
            h('div', { className: 'tg-mark' }, h(Mark, { size: 24 })),
            h('div', { className: 'tg-toptext' },
              h('h1', { className: 'tg-h1' }, '即刻出发'),
              h('div', { className: 'tg-muted' }, doc.title || '把一趟旅行拆成能照着走的行程单')),
            h('div', { className: 'tg-spacer' }),
            busy ? h(Busy, { text: busyText(busy) }) : null,
            busy ? h('button', { className: 'tg-btn tg-btn-ghost', onClick: stopGeneration }, '停止生成') : null,
            h('button', { className: 'tg-btn tg-btn-ghost', onClick: handleBack }, '回到对话')),

          h(Stepper, { step: doc.step, maxStep, onJump: gotoStep }),

          error ? h('div', { className: 'tg-error', role: 'alert', style: { display: 'flex', gap: '10px', alignItems: 'center' } },
            h('span', { style: { flex: 1 } }, error),
            h('button', { className: 'tg-mini', onClick: () => setError('') }, '知道了')) : null,

          notice ? h('div', { className: 'tg-notice' },
            h('span', { style: { flex: 1 } }, notice),
            h('button', { className: 'tg-mini', onClick: () => setNotice('') }, '知道了')) : null,

          stale && doc.step >= 2 ? h('div', { className: 'tg-notice' },
            h('span', { style: { flex: 1 } }, '基础信息改过了，现在这份路线是按旧信息排的。'),
            h('button', { className: 'tg-btn', onClick: generateSkeleton }, '按新信息重新生成')) : null,

          doc.step === 1 ? h(BriefStep, {
            brief: doc.brief,
            onChange: handleBriefChange,
            onGenerate: generateSkeleton,
            onLoadSample: loadSample,
            busy,
          }) : null,

          doc.step === 2 ? h(SkeletonStep, {
            doc,
            onRegenerate: generateSkeleton,
            onChoose: choosePlan,
            busy,
          }) : null,

          doc.step === 3 && plan ? h(DayStep, {
            doc,
            plan,
            busy,
            onGenerateAll: () => { void runAll(plan) },
            onGenerateDay: (index) => { void runDay(index, plan) },
            onPatchDay: (index, next) => patch((prev) => ({ ...prev, days: { ...prev.days, [index]: next } })),
            onToggleLock: (index) => patch((prev) => ({ ...prev, locks: { ...prev.locks, [index]: !prev.locks[index] } })),
            onConfirm: (index) => patch((prev) => ({ ...prev, confirmed: { ...prev.confirmed, [index]: !prev.confirmed[index] } })),
            onBack: () => patch({ step: 2 }),
            onNext: () => patch({ step: 4 }),
            onRefreshWeather: (index) => { void refreshWeather(index) },
          }) : null,

          doc.step === 4 && plan ? h(PackingStep, {
            doc,
            plan,
            brief: doc.brief,
            busy,
            onGenerate: () => { void generatePacking() },
            onToggle: (key) => patch((prev) => ({ ...prev, packingChecked: { ...prev.packingChecked, [key]: !prev.packingChecked[key] } })),
            onBack: () => patch({ step: 3 }),
            onNext: () => patch({ step: 5 }),
          }) : null,

          doc.step === 5 && plan ? h(SummaryStep, {
            doc,
            plan,
            brief: doc.brief,
            onPrint: handlePrint,
            onExport: handleExport,
            onImport: handleImport,
            onReset: handleReset,
            onBack: () => patch({ step: 4 }),
          }) : null,

          h('div', { className: 'tg-hint', style: { marginTop: '20px', textAlign: 'center' } },
            '价格为模型估算，出行前请核实；天气只覆盖未来约 16 天。')))
    }

    // ---------------------------------------------------------------- launch

    class SlotBoundary extends React.Component {
      constructor(props) {
        super(props)
        this.state = { error: null }
      }

      static getDerivedStateFromError(error) {
        return { error }
      }

      componentDidCatch(error) {
        console.error('[travel-guide] render failed', error)
      }

      render() {
        if (this.state.error) {
          const message = this.state.error && this.state.error.message ? this.state.error.message : String(this.state.error)
          return h('div', { className: 'tg-root' },
            Style(),
            h('div', { className: 'tg-shell' },
              h('div', { className: 'tg-error', role: 'alert', style: { display: 'block' } },
                h('b', null, '页面渲染出错'),
                h('div', { style: { margin: '6px 0' } }, message),
                h('button', { className: 'tg-btn', onClick: () => this.setState({ error: null }) }, '重试'))))
        }
        return this.props.children
      }
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        const show = (panel) => {
          const layout = ctx.get('layout')
          if (!layout || typeof layout.selectPanel !== 'function') return
          try {
            layout.selectPanel(panel)
          } catch {
            layout.selectPanel(null)
          }
        }
        ctx.slots.inject('main', () => ctx.slots.register(
          { name: 'main', key: PANEL },
          () => h(SlotBoundary, null, h(TravelGuidePage, { onBack: () => show(null) }))
        ))
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register(
          { name: 'sidebar.panellist', id: PANEL, order: 30, label: () => '即刻出发' },
          (owner) => h(Mark, { size: owner && owner.size ? owner.size : 18 })
        ))
      },
    }
  },
})
