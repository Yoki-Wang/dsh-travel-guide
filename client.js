window.__ModuleLoader__.load({
  id: 'dsh-travel-guide',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useState, useEffect, useRef, useCallback } = React

    const PANEL = 'travel-guide'
    const API = '/travel-guide/api'
    const STORE_KEY = 'dsh-travel-guide/trip/v2'
    const STEPS = ['基本信息', '路线骨架', '逐日确认', '出门清单', '总览打印']

    // ---------------------------------------------------------------- utils

    const pad2 = (value) => String(value).padStart(2, '0')
    const toISO = (date) => `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
    const todayISO = () => toISO(new Date())

    function addDays(iso, count) {
      const parts = String(iso || todayISO()).split('-').map(Number)
      const date = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1)
      date.setDate(date.getDate() + count)
      return toISO(date)
    }

    function diffDays(a, b) {
      const first = Date.parse(`${a}T00:00:00`)
      const second = Date.parse(`${b}T00:00:00`)
      if (!Number.isFinite(first) || !Number.isFinite(second)) return 0
      return Math.round((second - first) / 86400000)
    }

    function weekdayCN(iso) {
      const parts = String(iso || '').split('-').map(Number)
      if (parts.length !== 3) return ''
      return ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][new Date(parts[0], parts[1] - 1, parts[2]).getDay()] || ''
    }

    function cnDate(iso) {
      const parts = String(iso || '').split('-').map(Number)
      if (parts.length !== 3) return iso || ''
      return `${parts[1]} 月 ${parts[2]} 日`
    }

    const num = (value, fallback = 0) => {
      const parsed = typeof value === 'number' ? value : Number.parseFloat(String(value ?? ''))
      return Number.isFinite(parsed) ? parsed : fallback
    }

    const money = (value) => `¥${Math.round(num(value)).toLocaleString('zh-CN')}`

    function escapeHtml(value) {
      return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
    }

    function messageOf(error) {
      return error instanceof Error ? error.message : String(error)
    }

    // ---------------------------------------------------------------- model

    function defaultBasic() {
      return {
        from: '',
        to: '',
        start: todayISO(),
        end: addDays(todayISO(), 2),
        days: 3,
        rangeMode: false,
        daysMin: 3,
        daysMax: 5,
        male: 1,
        female: 1,
        child: 0,
        couples: 0,
        roomType: '双床房',
        big: 'local',
        small: 'public',
        carOwn: 'own',
        car: 'fuel',
        evRange: 500,
        fuelRange: 700,
        camp: 'none',
        campMin: 0,
        campMax: 0,
        campRun: 1,
        campPref: 'base',
        freeHighway: false,
        star: 0,
        priceCap: 0,
        priceCapAuto: true,
        conflict: 'price',
        ages: ['middle'],
        intensity: 'balanced',
        photo: false,
        dis: { underwear: false, socks: false, wipes: false, mattress: false },
        other: '',
      }
    }

    function emptyTrip() {
      return {
        stage: 'land',
        basic: defaultBasic(),
        title: '',
        plans: [],
        planIndex: null,
        days: {},
        weather: {},
        locks: {},
        confirmed: {},
        packing: null,
        checked: {},
        chat: [],
        updatedAt: '',
      }
    }

    const people = (basic) => Math.max(1, num(basic.male) + num(basic.female) + num(basic.child))
    const nightCount = (basic) => Math.max(1, dayCount(basic) - 1)

    function dayCount(basic) {
      if (basic.rangeMode) {
        return Math.max(1, Math.round(num(basic.daysMax, 5)))
      }
      return Math.max(1, Math.round(num(basic.days, 3)))
    }

    function roomsAuto(basic) {
      const males = Math.max(0, num(basic.male))
      const females = Math.max(0, num(basic.female))
      const couples = Math.min(num(basic.couples), males, females)
      const restMale = males - couples
      const restFemale = females - couples
      const rooms = couples + Math.ceil(restMale / 2) + Math.ceil(restFemale / 2)
      return Math.max(1, rooms)
    }

    function roomsTotal(basic) {
      return roomsAuto(basic)
    }

    const STAR_AVG = { 0: 380, 2: 220, 3: 380, 4: 620, 5: 950 }

    function hotelAvg(basic) {
      const avg = STAR_AVG[basic.star] ?? 380
      const cap = num(basic.priceCap)
      if (basic.star === 0) return cap > 0 ? cap : 380
      if (!cap) return avg
      return basic.conflict === 'star' ? avg : Math.min(avg, cap)
    }

    function nights(basic) {
      const total = nightCount(basic)
      const camp = campNights(basic)
      return Math.max(0, total - camp)
    }

    function campNights(basic) {
      if (basic.camp === 'none') return 0
      if (basic.camp === 'all') return nightCount(basic)
      const max = Math.min(nightCount(basic), Math.max(0, num(basic.campMax)))
      return max
    }

    function hasDrive(basic) {
      return basic.big === 'drive' || (basic.big !== 'drive' && basic.small === 'drive')
    }

    function modeWord(basic) {
      if (basic.small === 'drive') return basic.carOwn === 'rent' ? '租车自驾' : '自驾'
      if (basic.small === 'charter') return '包车'
      if (basic.small === 'mix') return '公共交通 + 打车'
      return '公共交通'
    }

    function bigWord(basic) {
      if (basic.big === 'drive') return '自驾前往'
      if (basic.big === 'flight') return '飞机'
      if (basic.big === 'train') return '火车'
      return '本地出发'
    }

    const AGE_OPTIONS = [
      { value: 'senior', label: '老年' },
      { value: 'middle', label: '中年' },
      { value: 'youth', label: '青年' },
      { value: 'child', label: '小孩' },
    ]

    const INTENSITY_OPTIONS = [
      { value: 'relaxed', label: '休闲游' },
      { value: 'balanced', label: '可紧可松' },
      { value: 'packed', label: '特种兵旅行' },
    ]

    function crowdWord(basic) {
      const ages = Array.isArray(basic.ages) ? basic.ages : []
      if (ages.includes('senior')) return '中老年'
      if (ages.includes('child')) return '亲子'
      if (ages.length === 1 && ages[0] === 'youth') return '大学生'
      return '上班族'
    }

    function intensityWord(basic) {
      const found = INTENSITY_OPTIONS.find((item) => item.value === basic.intensity)
      return found ? found.label : '可紧可松'
    }

    function priceTag(estimate) {
      return estimate === false ? '' : '（估算）'
    }

    function sanitizeBasic(raw) {
      const base = defaultBasic()
      const value = raw && typeof raw === 'object' ? raw : {}
      const merged = { ...base, ...value, dis: { ...base.dis, ...(value.dis || {}) } }
      merged.ages = Array.isArray(merged.ages) && merged.ages.length ? merged.ages.filter((age) => ['senior', 'middle', 'youth', 'child'].includes(age)) : base.ages
      if (!merged.ages.length) merged.ages = base.ages
      merged.star = [0, 2, 3, 4, 5].includes(num(merged.star)) ? num(merged.star) : 0
      merged.big = ['local', 'drive', 'flight', 'train'].includes(merged.big) ? merged.big : 'local'
      merged.small = ['public', 'mix', 'drive', 'charter'].includes(merged.small) ? merged.small : 'public'
      merged.car = ['fuel', 'ev', 'hybrid'].includes(merged.car) ? merged.car : 'fuel'
      merged.camp = ['none', 'partial', 'all'].includes(merged.camp) ? merged.camp : 'none'
      merged.intensity = ['relaxed', 'balanced', 'packed'].includes(merged.intensity) ? merged.intensity : 'balanced'
      merged.conflict = merged.conflict === 'star' ? 'star' : 'price'
      return merged
    }

    function loadTrip() {
      try {
        const raw = window.localStorage.getItem(STORE_KEY)
        if (!raw) return emptyTrip()
        const parsed = JSON.parse(raw)
        if (!parsed || typeof parsed !== 'object') return emptyTrip()
        const base = emptyTrip()
        return {
          ...base,
          ...parsed,
          basic: sanitizeBasic(parsed.basic),
          plans: Array.isArray(parsed.plans) ? parsed.plans : [],
          days: parsed.days && typeof parsed.days === 'object' ? parsed.days : {},
          weather: parsed.weather && typeof parsed.weather === 'object' ? parsed.weather : {},
          locks: parsed.locks && typeof parsed.locks === 'object' ? parsed.locks : {},
          confirmed: parsed.confirmed && typeof parsed.confirmed === 'object' ? parsed.confirmed : {},
          checked: parsed.checked && typeof parsed.checked === 'object' ? parsed.checked : {},
        }
      } catch {
        return emptyTrip()
      }
    }

    function saveTrip(trip) {
      try {
        window.localStorage.setItem(STORE_KEY, JSON.stringify(trip))
      } catch {
        /* storage disabled: keep working in memory */
      }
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
        throw new Error('连不上本地行程服务，刷新页面后再试一次。')
      }
      let data = null
      try {
        data = await response.json()
      } catch {
        throw new Error(`行程服务返回了无法解析的内容（HTTP ${response.status}）`)
      }
      if (!data || data.ok !== true) {
        throw new Error(data && data.error && data.error.message ? data.error.message : `请求失败（HTTP ${response.status}）`)
      }
      return data
    }

    // ---------------------------------------------------------------- styles

    const CSS = [
      '.tg-app{--ink:#1a1a1a;--ink2:#474747;--muted:#7a7a7a;--line:#e8e7e4;--line2:#f1f0ed;--bg:#f9f9f8;--panel:#fff;--soft:#f4f4f2;--accent:#1a1a1a;--ok:#0f766e;--warn:#b45309;--warnBg:#fff8ec;--danger:#b91c1c;--dangerBg:#fef2f2;--r:16px;--rs:11px;--shadow:0 1px 2px rgba(20,20,20,.04),0 12px 32px rgba(20,20,20,.05);color:var(--ink);background:var(--bg);height:100%;overflow-y:auto;font-family:Inter,"PingFang SC","Microsoft YaHei",-apple-system,sans-serif;font-size:14px;line-height:1.65;-webkit-font-smoothing:antialiased}',
      '.tg-app *{box-sizing:border-box}',
      '.tg-shell{max-width:1040px;margin:0 auto;padding:0 24px 140px}',
      '.tg-top{position:sticky;top:0;z-index:20;display:flex;align-items:center;gap:14px;padding:14px 0;background:rgba(249,249,248,.92);backdrop-filter:blur(12px);border-bottom:1px solid transparent;transition:border-color .2s}',
      '.tg-top[data-scrolled="true"]{border-bottom-color:var(--line)}',
      '.tg-brand{display:flex;align-items:center;gap:9px;font-weight:700;font-size:14.5px;letter-spacing:-.01em}',
      '.tg-mark{width:26px;height:26px;border-radius:8px;background:var(--ink);color:#fff;display:grid;place-items:center}',
      '.tg-top-spacer{flex:1}',
      '.tg-top-meta{font-size:12px;color:var(--muted);display:flex;gap:10px;flex-wrap:wrap}',
      '.tg-top-meta b{color:var(--ink);font-weight:600}',
      '.tg-ghost{border:1px solid var(--line);background:#fff;color:var(--ink2);height:34px;padding:0 13px;border-radius:999px;font:inherit;font-size:12.5px;cursor:pointer;transition:background .18s,border-color .18s,transform .18s}',
      '.tg-ghost:hover{background:var(--soft);border-color:#dcdad5}',
      '.tg-ghost:active{transform:scale(.98)}',
      '.tg-rail{position:relative;padding:18px 0 34px}',
      '.tg-rail-track{position:relative;height:2px;background:var(--line);border-radius:2px}',
      '.tg-rail-fill{position:absolute;left:0;top:0;height:2px;background:var(--ink);border-radius:2px;transition:width .55s cubic-bezier(.4,0,.2,1)}',
      '.tg-rail-car{position:absolute;top:-13px;transform:translateX(-50%);transition:left .55s cubic-bezier(.4,0,.2,1);background:var(--ink);color:#fff;border-radius:999px;padding:1px 7px;font-size:10px;line-height:18px;letter-spacing:.04em}',
      '.tg-rail-nodes{display:flex;justify-content:space-between;margin-top:10px}',
      '.tg-node{font-size:11.5px;color:var(--muted);display:flex;align-items:center;gap:6px;background:none;border:0;font:inherit;padding:0;cursor:default}',
      '.tg-node i{width:6px;height:6px;border-radius:50%;background:var(--line);display:block;transition:background .3s}',
      '.tg-node[data-state="done"]{color:var(--ink2);cursor:pointer}',
      '.tg-node[data-state="done"] i{background:var(--ink)}',
      '.tg-node[data-state="on"]{color:var(--ink);font-weight:600}',
      '.tg-node[data-state="on"] i{background:var(--ink);box-shadow:0 0 0 4px rgba(26,26,26,.08)}',
      '.tg-fade{animation:tgIn .4s cubic-bezier(.2,.7,.3,1) both}',
      '@keyframes tgIn{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:translateY(0)}}',
      '.tg-h1{font-size:40px;line-height:1.22;letter-spacing:-.03em;font-weight:800;margin:0}',
      '.tg-hero{padding:64px 0 10px;position:relative;overflow:hidden}',
      '.tg-hero::before{content:"";position:absolute;inset:-140px -80px auto;height:420px;background:radial-gradient(420px 220px at 18% 30%,rgba(120,140,255,.16),transparent 65%),radial-gradient(380px 200px at 72% 18%,rgba(255,176,110,.14),transparent 62%);filter:blur(6px);pointer-events:none}',
      '.tg-hero-in{position:relative;max-width:640px}',
      '.tg-hero p{margin:16px 0 0;color:var(--ink2);font-size:14.5px;line-height:1.9}',
      '.tg-hero-row{display:flex;gap:10px;margin-top:28px}',
      '.tg-input,.tg-select,.tg-textarea{width:100%;height:46px;padding:0 14px;border:1px solid var(--line);border-radius:var(--rs);background:#fff;color:var(--ink);font:inherit;font-size:14px;transition:border-color .18s,box-shadow .18s}',
      '.tg-input:hover,.tg-select:hover{border-color:#d8d6d1}',
      '.tg-input:focus,.tg-select:focus,.tg-textarea:focus{outline:none;border-color:var(--ink);box-shadow:0 0 0 3px rgba(26,26,26,.06)}',
      '.tg-textarea{height:auto;min-height:84px;padding:11px 14px;line-height:1.7;resize:vertical}',
      '.tg-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;height:46px;padding:0 22px;border:0;border-radius:var(--rs);background:var(--ink);color:#fff;font:inherit;font-size:14px;font-weight:600;cursor:pointer;transition:transform .16s,box-shadow .2s,background .2s}',
      '.tg-btn:hover{background:#000;box-shadow:0 10px 24px rgba(20,20,20,.14);transform:translateY(-1px)}',
      '.tg-btn:active{transform:translateY(0) scale(.99)}',
      '.tg-btn:disabled{opacity:.35;cursor:not-allowed;box-shadow:none;transform:none}',
      '.tg-btn-sm{height:36px;padding:0 14px;font-size:12.5px;font-weight:500;border-radius:9px}',
      '.tg-btn-ghost{background:#fff;color:var(--ink);border:1px solid var(--line)}',
      '.tg-btn-ghost:hover{background:var(--soft);box-shadow:none}',
      '.tg-chips{display:flex;flex-wrap:wrap;gap:8px}',
      '.tg-chip{border:1px solid var(--line);background:#fff;color:var(--ink2);height:34px;padding:0 14px;border-radius:999px;font:inherit;font-size:12.5px;cursor:pointer;transition:all .18s}',
      '.tg-chip:hover{border-color:#cfccc6;transform:translateY(-1px)}',
      '.tg-chip[data-on="true"]{background:var(--ink);border-color:var(--ink);color:#fff}',
      '.tg-card{background:var(--panel);border:1px solid var(--line);border-radius:var(--r);box-shadow:var(--shadow);padding:24px 26px;margin-bottom:16px;transition:transform .24s cubic-bezier(.2,.7,.3,1),box-shadow .24s}',
      '.tg-card:hover{transform:translateY(-2px);box-shadow:0 2px 4px rgba(20,20,20,.04),0 18px 44px rgba(20,20,20,.07)}',
      '.tg-card-head{display:flex;align-items:center;gap:12px;margin-bottom:6px;flex-wrap:wrap}',
      '.tg-no{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:12px;font-weight:700;color:var(--muted);letter-spacing:.08em}',
      '.tg-h2{font-size:17px;font-weight:700;letter-spacing:-.01em;margin:0}',
      '.tg-sub{font-size:12.5px;color:var(--muted);margin:0 0 20px}',
      '.tg-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px 22px}',
      '.tg-field{display:flex;flex-direction:column;gap:7px;min-width:0}',
      '.tg-field-full{grid-column:1/-1}',
      '.tg-label{font-size:12px;font-weight:600;color:var(--ink2);letter-spacing:.01em;display:flex;gap:6px;align-items:center}',
      '.tg-hint{font-size:11.5px;color:var(--muted);line-height:1.6}',
      '.tg-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}',
      '.tg-num{width:88px;height:42px;text-align:right;font-variant-numeric:tabular-nums}',
      '.tg-tag{display:inline-flex;align-items:center;height:22px;padding:0 8px;border-radius:6px;border:1px solid var(--line);font-size:11px;color:var(--muted);background:#fff}',
      '.tg-tag-ok{border-color:#cfe9e4;color:var(--ok);background:#f2fbf9}',
      '.tg-tag-warn{border-color:#f3ddb3;color:var(--warn);background:var(--warnBg)}',
      '.tg-tag-danger{border-color:#f5c9c9;color:var(--danger);background:var(--dangerBg)}',
      '.tg-note{display:flex;gap:10px;align-items:flex-start;border:1px solid var(--line);background:#fff;border-radius:12px;padding:12px 14px;font-size:12.5px;color:var(--ink2);line-height:1.7}',
      '.tg-note-warn{border-color:#f3ddb3;background:var(--warnBg)}',
      '.tg-note-danger{border-color:#f5c9c9;background:var(--dangerBg)}',
      '.tg-foot{display:flex;justify-content:flex-end;gap:10px;margin-top:18px;flex-wrap:wrap}',
      '.tg-plan{border:1px solid var(--line);border-radius:14px;padding:18px 20px;margin-top:14px;background:#fff;transition:border-color .2s,box-shadow .2s}',
      '.tg-plan[data-on="true"]{border-color:var(--ink);box-shadow:0 12px 30px rgba(20,20,20,.07)}',
      '.tg-table{width:100%;border-collapse:collapse;font-size:12.5px}',
      '.tg-table th,.tg-table td{text-align:left;padding:8px 6px;border-bottom:1px solid var(--line2)}',
      '.tg-table th{color:var(--muted);font-weight:500;font-size:11.5px;letter-spacing:.02em}',
      '.tg-table tr:last-child td{border-bottom:0}',
      '.tg-day{display:grid;grid-template-columns:200px minmax(0,1fr);gap:20px;align-items:start}',
      '.tg-timeline{display:flex;flex-direction:column;gap:6px;position:sticky;top:76px}',
      '.tg-tl-item{display:flex;align-items:center;gap:10px;padding:9px 11px;border:1px solid transparent;border-radius:10px;font-size:12.5px;color:var(--ink2);background:none;text-align:left;font:inherit;cursor:pointer;transition:background .18s,border-color .18s}',
      '.tg-tl-item:hover{background:#fff;border-color:var(--line)}',
      '.tg-tl-item[data-on="true"]{background:#fff;border-color:var(--ink);color:var(--ink);font-weight:600}',
      '.tg-tl-dot{width:7px;height:7px;border-radius:50%;background:var(--line);flex:none}',
      '.tg-tl-item[data-state="done"] .tg-tl-dot{background:var(--ok)}',
      '.tg-tl-item[data-state="locked"] .tg-tl-dot{background:var(--warn)}',
      '.tg-ticket{position:relative;background:#fff;border:1px solid var(--line);border-radius:16px;box-shadow:var(--shadow);overflow:hidden}',
      '.tg-ticket::before,.tg-ticket::after{content:"";position:absolute;top:76px;width:16px;height:16px;border-radius:50%;background:var(--bg);border:1px solid var(--line)}',
      '.tg-ticket::before{left:-9px}.tg-ticket::after{right:-9px}',
      '.tg-ticket-head{display:flex;align-items:center;gap:14px;padding:18px 22px;border-bottom:1px dashed var(--line)}',
      '.tg-day-badge{font-family:ui-monospace,Menlo,monospace;font-size:22px;font-weight:800;letter-spacing:-.02em}',
      '.tg-ticket-title{font-size:15px;font-weight:700}',
      '.tg-ticket-meta{font-size:12px;color:var(--muted);margin-top:2px}',
      '.tg-ticket-body{padding:18px 22px 22px;display:flex;flex-direction:column;gap:16px}',
      '.tg-sec{border-top:1px dashed var(--line);padding-top:14px}',
      '.tg-sec:first-child{border-top:0;padding-top:0}',
      '.tg-sec-title{font-size:11.5px;color:var(--muted);letter-spacing:.06em;margin-bottom:8px;display:flex;align-items:center;gap:8px}',
      '.tg-weather{display:flex;align-items:center;gap:12px;flex-wrap:wrap;background:var(--soft);border-radius:12px;padding:12px 14px;font-size:13px}',
      '.tg-edit{width:100%;border:1px solid transparent;border-radius:8px;background:transparent;padding:5px 8px;font:inherit;font-size:13.5px;color:var(--ink);transition:background .16s,border-color .16s}',
      '.tg-edit:hover{background:#fff;border-color:var(--line)}',
      '.tg-edit:focus{outline:none;background:#fff;border-color:var(--ink);box-shadow:0 0 0 3px rgba(26,26,26,.05)}',
      '.tg-stamp{position:absolute;right:18px;top:18px;border:1.5px solid var(--ok);color:var(--ok);border-radius:6px;font-size:11px;letter-spacing:.14em;padding:3px 8px;transform:rotate(-8deg);animation:tgStamp .5s cubic-bezier(.2,1.4,.4,1) both}',
      '@keyframes tgStamp{from{opacity:0;transform:rotate(-18deg) scale(1.4)}to{opacity:1;transform:rotate(-8deg) scale(1)}}',
      '.tg-check{display:flex;align-items:flex-start;gap:12px;padding:10px 12px;border-radius:10px;cursor:pointer;transition:background .16s}',
      '.tg-check:hover{background:var(--soft)}',
      '.tg-check input{width:16px;height:16px;margin-top:3px;accent-color:var(--ink);cursor:pointer}',
      '.tg-check-line{position:relative;display:inline-block}',
      '.tg-check-line::after{content:"";position:absolute;left:0;top:52%;height:1px;background:var(--muted);width:0;transition:width .24s ease}',
      '.tg-check[data-done="true"] .tg-check-line::after{width:100%}',
      '.tg-check[data-done="true"] .tg-check-text{color:var(--muted)}',
      '.tg-stat{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:14px}',
      '.tg-stat-item{background:#fff;border:1px solid var(--line);border-radius:12px;padding:14px 16px}',
      '.tg-stat-k{font-size:11.5px;color:var(--muted)}',
      '.tg-stat-v{font-size:22px;font-weight:800;letter-spacing:-.02em;margin-top:4px;font-variant-numeric:tabular-nums}',
      '.tg-budget-row{display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px solid var(--line2);font-size:13px}',
      '.tg-budget-row:last-child{border-bottom:0}',
      '.tg-budget-row b{font-variant-numeric:tabular-nums}',
      '.tg-empty{padding:48px 20px;text-align:center;color:var(--muted);font-size:13px}',
      '.tg-busy{display:inline-flex;align-items:center;gap:8px;color:var(--muted);font-size:12.5px}',
      '.tg-spin{width:14px;height:14px;border-radius:50%;border:2px solid var(--line);border-top-color:var(--ink);animation:tgSpin .8s linear infinite}',
      '@keyframes tgSpin{to{transform:rotate(360deg)}}',
      '.tg-link{border:0;background:none;color:var(--ink);font:inherit;font-size:12.5px;cursor:pointer;text-decoration:underline;text-underline-offset:3px;padding:0}',
      '.tg-kbd{font-family:ui-monospace,Menlo,monospace;font-size:11px;border:1px solid var(--line);border-radius:5px;padding:0 5px;color:var(--muted)}',
      '@media (max-width:860px){.tg-day{grid-template-columns:1fr}.tg-timeline{position:static;flex-direction:row;overflow-x:auto;padding-bottom:4px}.tg-tl-item{white-space:nowrap}.tg-h1{font-size:30px}.tg-grid{grid-template-columns:1fr}.tg-ticket::before,.tg-ticket::after{display:none}}',
      '@media (prefers-reduced-motion:reduce){.tg-app *{animation:none!important;transition:none!important}}',
      '.tg-app :focus-visible{outline:2px solid var(--ink);outline-offset:2px}',
    ].join('\n')

    // ---------------------------------------------------------------- atoms

    function Style() {
      return h('style', null, CSS)
    }

    function Mark({ size }) {
      return h('svg', {
        xmlns: 'http://www.w3.org/2000/svg',
        width: size || 16,
        height: size || 16,
        viewBox: '0 0 24 24',
        fill: 'none',
        'aria-hidden': 'true',
      },
      h('path', { d: 'M4 18V6l5-2 6 2 5-2v12l-5 2-6-2-5 2Z', stroke: 'currentColor', strokeWidth: 1.6, strokeLinejoin: 'round' }),
      h('path', { d: 'M9 4v12M15 6v12', stroke: 'currentColor', strokeWidth: 1.2, opacity: .7 }),
      h('circle', { cx: 12, cy: 9.5, r: 1.8, fill: 'currentColor' }))
    }

    function Btn({ children, onClick, disabled, ghost, sm, type, title }) {
      return h('button', {
        type: type || 'button',
        title,
        disabled,
        onClick,
        className: 'tg-btn' + (ghost ? ' tg-btn-ghost' : '') + (sm ? ' tg-btn-sm' : ''),
      }, children)
    }

    function Field({ label, hint, full, children }) {
      return h('label', { className: 'tg-field' + (full ? ' tg-field-full' : '') },
        h('span', { className: 'tg-label' }, label),
        children,
        hint ? h('span', { className: 'tg-hint' }, hint) : null)
    }

    function Seg({ value, options, onChange, disabled }) {
      return h('div', { className: 'tg-chips', role: 'group' },
        options.map((option) => h('button', {
          key: option.value,
          type: 'button',
          className: 'tg-chip',
          disabled,
          'data-on': String(option.value === value),
          'aria-pressed': option.value === value,
          onClick: () => onChange(option.value),
        }, option.label)))
    }

    function Num({ value, onChange, suffix, min, max, placeholder }) {
      return h('div', { className: 'tg-row' },
        h('input', {
          className: 'tg-input tg-num',
          type: 'number',
          inputMode: 'numeric',
          min,
          max,
          placeholder,
          value: value === 0 ? '0' : value || value === 0 ? String(value) : '',
          onChange: (event) => {
            const next = event.target.value === '' ? 0 : Number(event.target.value)
            onChange(Number.isFinite(next) ? next : 0)
          },
        }),
        suffix ? h('span', { className: 'tg-hint' }, suffix) : null)
    }

    function Rail({ stage, onJump }) {
      const order = ['basic', 'skeleton', 'days', 'packing', 'summary']
      const index = Math.max(0, order.indexOf(stage))
      const pct = (index / (order.length - 1)) * 100
      return h('div', { className: 'tg-rail' },
        h('div', { className: 'tg-rail-track' },
          h('div', { className: 'tg-rail-fill', style: { width: `${pct}%` } }),
          h('div', { className: 'tg-rail-car', style: { left: `${pct}%` } }, `0${index + 1}`)),
        h('div', { className: 'tg-rail-nodes' }, STEPS.map((label, stepIndex) => {
          const state = stepIndex === index ? 'on' : stepIndex < index ? 'done' : 'todo'
          return h('button', {
            key: label,
            type: 'button',
            className: 'tg-node',
            'data-state': state,
            disabled: state !== 'done',
            onClick: () => { if (state === 'done') onJump(stepIndex) },
          }, h('i'), label)
        })))
    }

    // ---------------------------------------------------------------- landing

    const ROUTE_IDEAS = ['青甘大环线', '川西大环线', '滇西北', '甘南', '北疆环线']

    function Landing({ trip, onStart, onLoadSample, busy }) {
      const [value, setValue] = useState(trip.basic.to || '')
      const start = () => {
        const to = value.trim()
        if (!to) return
        onStart(to)
      }
      return h('div', { className: 'tg-fade' },
        h('div', { className: 'tg-hero' },
          h('div', { className: 'tg-hero-in' },
            h('h1', { className: 'tg-h1' }, '想去哪玩，', h('br'), '让我来帮你做规划吧~'),
            h('p', null, '告诉我您的情况，一键做出全程攻略和预算。', h('br'), '给您一份能够直接照着走的行程单。'),
            h('div', { className: 'tg-hero-row' },
              h('input', {
                className: 'tg-input',
                placeholder: '城市、景区，或者「青甘大环线」这种大范围都行',
                value,
                onChange: (event) => setValue(event.target.value),
                onKeyDown: (event) => { if (event.key === 'Enter') start() },
              }),
              h(Btn, { onClick: start, disabled: !value.trim() || Boolean(busy) }, '开始规划')),
            h('div', { className: 'tg-hint', style: { marginTop: '14px' } }, '不知道去哪？点一个热门线路，或者'),
            h('div', { className: 'tg-chips', style: { marginTop: '10px' } },
              ROUTE_IDEAS.map((idea) => h('button', {
                key: idea,
                type: 'button',
                className: 'tg-chip',
                onClick: () => setValue(idea),
              }, idea)),
              h('button', { type: 'button', className: 'tg-chip', onClick: onLoadSample, disabled: Boolean(busy) }, '载入示例行程'))),
          busy ? h('div', { style: { marginTop: '18px' } }, h('span', { className: 'tg-busy' }, h('span', { className: 'tg-spin' }), '正在准备示例…')) : null),
        h('div', { style: { marginTop: '52px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(220px,1fr))', gap: '14px' } },
          [
            ['先骨架，后血肉', '先确认这几天怎么走，再逐天细化，不会一次性丢给你五千字。'],
            ['每一行都能改', '价格、时间、景点、住宿都能点开改，改过的天会锁住。'],
            ['能打印带走', '定稿后导出 A4 路书，没有信号也能照着走。'],
          ].map(([title, desc], index) => h('div', {
            key: title,
            className: 'tg-card',
            style: { animationDelay: `${index * 70}ms` },
          }, h('div', { style: { fontSize: '13.5px', fontWeight: 700, marginBottom: '6px' } }, title),
          h('div', { className: 'tg-hint' }, desc)))))
    }

    // ---------------------------------------------------------------- basic

    const BIG_OPTIONS = [
      { value: 'local', label: '本地出发' },
      { value: 'drive', label: '自驾前往' },
      { value: 'flight', label: '飞机' },
      { value: 'train', label: '火车' },
    ]

    const SMALL_OPTIONS = [
      { value: 'public', label: '公共交通为主' },
      { value: 'mix', label: '公交 + 打车' },
      { value: 'drive', label: '自驾' },
      { value: 'charter', label: '包车' },
    ]

    const STAR_OPTIONS = [
      { value: 0, label: '不限' },
      { value: 2, label: '经济型' },
      { value: 3, label: '三星' },
      { value: 4, label: '四星' },
      { value: 5, label: '五星' },
    ]

    const CAMP_OPTIONS = [
      { value: 'none', label: '不露营' },
      { value: 'partial', label: '部分夜晚' },
      { value: 'all', label: '全程露营' },
    ]

    const CAMP_PREF = [
      { value: 'base', label: '露营基地' },
      { value: 'free', label: '免费停车场' },
      { value: 'paid', label: '付费停车场' },
    ]

    function BasicScreen({ basic, onChange, onGenerate, busy, error }) {
      const set = (partial) => onChange({ ...basic, ...partial })
      const setDate = (field, value) => {
        if (field === 'start') {
          const next = value || todayISO()
          const end = addDays(next, dayCount(basic) - 1)
          set({ start: next, end })
        } else {
          const next = value || basic.end
          const count = Math.max(1, diffDays(basic.start, next) + 1)
          set({ end: next, days: count })
        }
      }
      const setDays = (count) => {
        const days = Math.max(1, Math.min(30, count))
        set({ days, end: addDays(basic.start, days - 1) })
      }
      const isDrive = basic.big === 'drive' || basic.small === 'drive'
      const showSmall = basic.big !== 'drive' && dayCount(basic) > 1
      const rooms = roomsTotal(basic)
      const peopleTotal = people(basic)
      const canGo = Boolean(basic.to.trim()) && peopleTotal >= 1

      return h('div', { className: 'tg-fade' },
        error ? h('div', { className: 'tg-note tg-note-danger', style: { marginBottom: '16px' } }, h('span', null, error)) : null,

        h('div', { className: 'tg-card' },
          h('div', { className: 'tg-card-head' },
            h('span', { className: 'tg-no' }, '01'),
            h('h2', { className: 'tg-h2' }, '去哪儿、什么时候'),
            h('span', { className: 'tg-top-spacer' }),
            h('span', { className: 'tg-tag' }, `${cnDate(basic.start)} → ${cnDate(basic.end)}`)),
          h('p', { className: 'tg-sub' }, '只有目的地是必填的，其余都能先用默认值。'),
          h('div', { className: 'tg-grid' },
            h(Field, { label: '出发地', hint: '用来估算往返大交通' },
              h('input', {
                className: 'tg-input',
                placeholder: '例如 上海',
                value: basic.from,
                onChange: (event) => set({ from: event.target.value }),
              })),
            h(Field, { label: '目的地' },
              h('input', {
                className: 'tg-input',
                placeholder: '城市、景区，或「川西大环线」',
                value: basic.to,
                onChange: (event) => set({ to: event.target.value }),
              })),
            h(Field, { label: '出发日期' },
              h('input', {
                className: 'tg-input',
                type: 'date',
                value: basic.start,
                onChange: (event) => setDate('start', event.target.value),
              })),
            h(Field, { label: '结束日期', hint: '和天数二选一，改一个另一个自动算' },
              h('input', {
                className: 'tg-input',
                type: 'date',
                value: basic.end,
                onChange: (event) => setDate('end', event.target.value),
              })),
            h(Field, { label: '天数', hint: basic.rangeMode ? '给紧凑版和舒适版两套方案' : '固定天数' },
              h('div', { className: 'tg-row' },
                h('button', {
                  type: 'button',
                  className: 'tg-chip',
                  'data-on': String(basic.rangeMode),
                  onClick: () => set({ rangeMode: !basic.rangeMode }),
                }, basic.rangeMode ? '天数范围' : '精确天数'),
                basic.rangeMode
                  ? h('div', { className: 'tg-row' },
                    h(Num, { value: basic.daysMin, min: 1, max: 30, onChange: (value) => set({ daysMin: Math.max(1, Math.min(value, basic.daysMax)) }), suffix: '天起' }),
                    h(Num, { value: basic.daysMax, min: 1, max: 30, onChange: (value) => set({ daysMax: Math.max(basic.daysMin, value) }), suffix: '天止' }))
                  : h(Num, { value: basic.days, min: 1, max: 30, onChange: setDays, suffix: '天' }))))),

        h('div', { className: 'tg-card' },
          h('div', { className: 'tg-card-head' },
            h('span', { className: 'tg-no' }, '02'),
            h('h2', { className: 'tg-h2' }, '几个人、怎么住'),
            h('span', { className: 'tg-top-spacer' }),
            h('span', { className: 'tg-tag' }, `${peopleTotal} 人 · ${rooms} 间房`)),
          h('div', { className: 'tg-grid' },
            h(Field, { label: '男 / 女 / 小孩' },
              h('div', { className: 'tg-row' },
                h(Num, { value: basic.male, min: 0, max: 20, onChange: (value) => set({ male: Math.max(0, value), couples: Math.min(basic.couples, value, basic.female) }), suffix: '男' }),
                h(Num, { value: basic.female, min: 0, max: 20, onChange: (value) => set({ female: Math.max(0, value), couples: Math.min(basic.couples, value, basic.male) }), suffix: '女' }),
                h(Num, { value: basic.child, min: 0, max: 10, onChange: (value) => set({ child: Math.max(0, value) }), suffix: '小孩' }))),
            h(Field, { label: '情侣 / 夫妻对数', hint: '每对独占 1 间，不拆房' },
              h(Num, { value: basic.couples, min: 0, max: Math.min(basic.male, basic.female), onChange: (value) => set({ couples: Math.max(0, Math.min(value, basic.male, basic.female)) }), suffix: '对' })),
            h(Field, { label: '房间数（自动算）', hint: `情侣 ${basic.couples} 间 + 同性拼房；可手动改房型` },
              h('div', { className: 'tg-row' },
                h('span', { style: { fontSize: '20px', fontWeight: 800, fontVariantNumeric: 'tabular-nums' } }, rooms),
                h('span', { className: 'tg-hint' }, '间'),
                h('select', {
                  className: 'tg-select',
                  style: { width: '150px', height: '38px' },
                  value: basic.roomType,
                  onChange: (event) => set({ roomType: event.target.value }),
                }, ['双床房', '大床房', '家庭房', '单人房'].map((type) => h('option', { key: type, value: type }, type))))),
            h(Field, { label: '每晚住几晚', hint: '住宿晚数 = 天数 − 1 − 露营晚数' },
              h('div', { className: 'tg-row' },
                h('span', { style: { fontSize: '20px', fontWeight: 800 } }, nights(basic)),
                h('span', { className: 'tg-hint' }, `晚（共 ${nightCount(basic)} 晚，露营 ${campNights(basic)} 晚）`))))),

        h('div', { className: 'tg-card' },
          h('div', { className: 'tg-card-head' },
            h('span', { className: 'tg-no' }, '03'),
            h('h2', { className: 'tg-h2' }, '怎么去、怎么玩'),
            h('span', { className: 'tg-top-spacer' }),
            h('span', { className: 'tg-tag' }, `${bigWord(basic)} · ${modeWord(basic)}`)),
          h('div', { className: 'tg-grid' },
            h(Field, { label: '大交通', full: true },
              h(Seg, { value: basic.big, options: BIG_OPTIONS, onChange: (value) => set({ big: value }) })),
            showSmall ? h(Field, { label: '当地交通', hint: '抵达后怎么玩' },
              h(Seg, { value: basic.small, options: SMALL_OPTIONS, onChange: (value) => set({ small: value }) })) : null,
            isDrive ? h(Field, { label: '车辆', hint: basic.big !== 'drive' ? '飞机/火车抵达后按租车计' : '自有车' },
              h('div', { className: 'tg-row' },
                h(Seg, { value: basic.car, options: [{ value: 'fuel', label: '油车' }, { value: 'ev', label: '电车' }, { value: 'hybrid', label: '混动' }], onChange: (value) => set({ car: value }) }),
                basic.car === 'ev' ? h(Num, { value: basic.evRange, min: 100, max: 1200, onChange: (value) => set({ evRange: Math.max(100, value) }), suffix: 'km 续航' }) : null)) : null,
            isDrive ? h(Field, { label: '高速免费', hint: '落在春节/清明/五一/国庆窗口时自动按 0 估算' },
              h('div', { className: 'tg-row' },
                h('button', {
                  type: 'button',
                  className: 'tg-chip',
                  'data-on': String(basic.freeHighway),
                  onClick: () => set({ freeHighway: !basic.freeHighway }),
                }, basic.freeHighway ? '按免费算' : '按收费算'))) : null,
            isDrive ? h(Field, { label: '露营 / 住车上', full: true },
              h('div', { className: 'tg-row', style: { marginBottom: '10px' } },
                h(Seg, { value: basic.camp, options: CAMP_OPTIONS, onChange: (value) => set({ camp: value, campMin: value === 'none' ? 0 : 1, campMax: value === 'all' ? nightCount(basic) : Math.min(nightCount(basic), 2) }) })),
              basic.camp === 'partial' ? h('div', { className: 'tg-row' },
                h('span', { className: 'tg-hint' }, '露营晚数'),
                h(Num, { value: basic.campMin, min: 0, max: nightCount(basic), onChange: (value) => set({ campMin: Math.max(0, Math.min(value, basic.campMax)) }), suffix: '晚到' }),
                h(Num, { value: basic.campMax, min: 0, max: nightCount(basic), onChange: (value) => set({ campMax: Math.max(basic.campMin, Math.min(value, nightCount(basic))) }), suffix: '晚' }),
                h('span', { className: 'tg-hint' }, '地点'),
                h(Seg, { value: basic.campPref, options: CAMP_PREF, onChange: (value) => set({ campPref: value }) })) : null) : null)),

        h('div', { className: 'tg-card' },
          h('div', { className: 'tg-card-head' },
            h('span', { className: 'tg-no' }, '04'),
            h('h2', { className: 'tg-h2' }, '住得怎么样、谁去'),
            h('span', { className: 'tg-top-spacer' }),
            h('span', { className: 'tg-tag' }, `${basic.star ? STAR_OPTIONS.find((item) => item.value === basic.star).label : '不限星级'} · ${hotelAvg(basic)} 元/间`)),
          h('div', { className: 'tg-grid' },
            h(Field, { label: '星级要求', full: true },
              h(Seg, { value: basic.star, options: STAR_OPTIONS, onChange: (value) => set({ star: value, priceCap: basic.priceCapAuto ? (STAR_AVG[value] || 0) : basic.priceCap }) })),
            h(Field, { label: '单间夜单价上限', hint: basic.star === 0 ? '不限星级时不需要填' : '空白表示按星级均价' },
              h(Num, { value: basic.priceCap, min: 0, max: 6000, onChange: (value) => set({ priceCap: Math.max(0, value), priceCapAuto: false }), suffix: '元', placeholder: '不限' })),
            h(Field, { label: '星级和价格打架时' },
              h(Seg, {
                value: basic.conflict,
                options: [{ value: 'price', label: '价格优先' }, { value: 'star', label: '星级优先' }],
                onChange: (value) => set({ conflict: value }),
              })),
            h(Field, { label: '出行年龄', hint: '多选；含老年时单日车程压到 250 km', full: true },
              h('div', { className: 'tg-chips' }, AGE_OPTIONS.map((option) => h('button', {
                key: option.value,
                type: 'button',
                className: 'tg-chip',
                'data-on': String(basic.ages.includes(option.value)),
                onClick: () => {
                  const next = basic.ages.includes(option.value)
                    ? basic.ages.filter((age) => age !== option.value)
                    : [...basic.ages, option.value]
                  set({ ages: next.length ? next : [option.value] })
                },
              }, option.label)))),
            h(Field, { label: '旅行强度' },
              h(Seg, { value: basic.intensity, options: INTENSITY_OPTIONS, onChange: (value) => set({ intensity: value }) })),
            h(Field, { label: '旅拍' },
              h(Seg, { value: basic.photo, options: [{ value: false, label: '不需要' }, { value: true, label: '需要跟拍' }], onChange: (value) => set({ photo: value }) })),
            h(Field, { label: '要带的一次性用品', full: true, hint: '数量按「天数 × 人数」算好' },
              h('div', { className: 'tg-chips' }, [
                ['underwear', '一次性内衣裤'],
                ['socks', '一次性袜子'],
                ['wipes', '酒精棉片'],
                ['mattress', '一次性床垫'],
              ].map(([key, label]) => h('button', {
                key,
                type: 'button',
                className: 'tg-chip',
                'data-on': String(basic.dis[key]),
                onClick: () => set({ dis: { ...basic.dis, [key]: !basic.dis[key] } }),
              }, label)))),
            h(Field, { label: '其他要求', full: true },
              h('textarea', {
                className: 'tg-textarea',
                placeholder: '例：带 3 岁小孩、想看日照金山、不吃辣、必须有一天纯休息',
                maxLength: 200,
                value: basic.other,
                onChange: (event) => set({ other: event.target.value }),
              })))) ,

        h('div', { className: 'tg-card', style: { display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' } },
          h('div', null,
            h('div', { style: { fontSize: '13px', fontWeight: 700 } }, `${basic.to || '还没填目的地'} · ${dayCount(basic)} 天 · ${peopleTotal} 人 · ${rooms} 间房`),
            h('div', { className: 'tg-hint' }, `${cnDate(basic.start)} 出发 · ${bigWord(basic)} · ${modeWord(basic)} · ${crowdWord(basic)} · ${intensityWord(basic)}`)),
          h('span', { className: 'tg-top-spacer' }),
          busy ? h('span', { className: 'tg-busy' }, h('span', { className: 'tg-spin' }), '正在排路线…') : null,
          h(Btn, { onClick: onGenerate, disabled: !canGo || Boolean(busy) }, basic.rangeMode ? '生成两套路线 →' : '生成路线骨架 →')))
    }

    // ---------------------------------------------------------------- skeleton

    function SkeletonScreen({ trip, onChoose, onRegenerate, busy, error }) {
      const plans = trip.plans || []
      const maxKmCap = trip.basic.ages.includes('senior') ? 250 : ({ relaxed: 250, balanced: 350, packed: 450 }[trip.basic.intensity] || 350)
      return h('div', { className: 'tg-fade' },
        error ? h('div', { className: 'tg-note tg-note-danger', style: { marginBottom: '16px' } }, h('span', null, error)) : null,
        h('div', { className: 'tg-card' },
          h('div', { className: 'tg-card-head' },
            h('span', { className: 'tg-no' }, '02'),
            h('h2', { className: 'tg-h2' }, trip.title || '路线骨架'),
            h('span', { className: 'tg-top-spacer' }),
            busy ? h('span', { className: 'tg-busy' }, h('span', { className: 'tg-spin' }), '正在重排…') : null,
            h(Btn, { ghost: true, sm: true, onClick: onRegenerate, disabled: Boolean(busy) }, '都不满意，重排')),
          h('p', { className: 'tg-sub' }, '先确认这几天怎么走：走哪几段、每晚落脚在哪、最高过夜海拔多少。'),
          plans.map((plan, index) => {
            const maxKm = (plan.route || []).reduce((max, leg) => Math.max(max, num(leg.km)), 0)
            const over = maxKm > maxKmCap
            const seniorHigh = trip.basic.ages.includes('senior') && num(plan.maxAltitude) >= 2500
            return h('div', { key: index, className: 'tg-plan', 'data-on': String(trip.planIndex === index) },
              h('div', { className: 'tg-row', style: { marginBottom: '8px' } },
                h('strong', { style: { fontSize: '14px' } }, plan.label),
                h('span', { className: 'tg-tag' }, `${plan.days} 天`),
                h('span', { className: 'tg-tag' }, `${plan.totalKm} km`),
                plan.maxAltitude ? h('span', { className: 'tg-tag' + (plan.maxAltitude >= 2500 ? ' tg-tag-warn' : '') }, `最高过夜 ${plan.maxAltitude} m`) : null,
                over ? h('span', { className: 'tg-tag tg-tag-warn' }, `最长一天 ${maxKm} km`) : null,
                h('span', { className: 'tg-top-spacer' }),
                h(Btn, { sm: true, ghost: trip.planIndex !== index, onClick: () => onChoose(index), disabled: Boolean(busy) },
                  trip.planIndex === index ? '已选这个方案' : '就用这个方案')),
              plan.summary ? h('div', { className: 'tg-hint', style: { marginBottom: '10px' } }, plan.summary) : null,
              h('table', { className: 'tg-table' },
                h('thead', null, h('tr', null,
                  ['天', '路段', '里程', '驾驶', '落脚', '看点'].map((title) => h('th', { key: title }, title)))),
                h('tbody', null, (plan.route || []).map((leg) => h('tr', { key: leg.day },
                  h('td', { style: { fontVariantNumeric: 'tabular-nums' } }, `D${leg.day}`),
                  h('td', null, `${leg.from} → ${leg.to}`),
                  h('td', { style: { fontVariantNumeric: 'tabular-nums' } }, `${leg.km} km`),
                  h('td', { style: { fontVariantNumeric: 'tabular-nums' } }, `${leg.hours} h`),
                  h('td', null, leg.overnight),
                  h('td', { className: 'tg-hint' }, leg.highlight))))),
              over ? h('div', { className: 'tg-note tg-note-warn', style: { marginTop: '10px' } },
                h('span', null, `最长一天 ${maxKm} km，超过「${intensityWord(trip.basic)}」的上限 ${maxKmCap} km。可以加一天，或接受这段赶路。`)) : null,
              seniorHigh ? h('div', { className: 'tg-note tg-note-danger', style: { marginTop: '10px' } },
                h('span', null, `最高过夜海拔约 ${plan.maxAltitude} m：同行有老人，建议把高海拔那晚换到 2500 m 以下，或出发前做一次高原评估。`)) : null,
              plan.warnings && plan.warnings.length ? h('div', { style: { marginTop: '10px' } },
                plan.warnings.map((warning, warningIndex) => h('div', { key: warningIndex, className: 'tg-hint' }, `· ${warning}`))) : null)
          }),
          plans.length === 0 && !busy ? h('div', { className: 'tg-empty' }, '还没有方案，点右上角重排一次。') : null))
    }

    // ---------------------------------------------------------------- days

    function Edit({ value, onChange, placeholder, type, style }) {
      return h('input', {
        className: 'tg-edit',
        type: type || 'text',
        value: value == null ? '' : String(value),
        placeholder: placeholder || '点击修改',
        style,
        onChange: (event) => onChange(event.target.value),
      })
    }

    function daySpent(day, basic) {
      const p = people(basic)
      const transport = num(day.transport && day.transport.cost) + num(day.transport && day.transport.tolls)
      const tickets = (day.stops || []).reduce((sum, stop) => sum + num(stop.ticket), 0) * p
      const meals = (day.food || []).reduce((sum, meal) => sum + num(meal.perPerson), 0) * p
      const stay = day.stay && day.stay.sameAsPrevious ? 0 : num(day.stay && day.stay.pricePerRoom) * Math.max(1, num(day.stay && day.stay.rooms, roomsTotal(basic))) * Math.max(0, num(day.stay && day.stay.nights, 1))
      return { transport, tickets, meals, stay, total: transport + tickets + meals + stay }
    }

    function DayCard({ index, day, date, basic, weather, locked, confirmed, busy, onChange, onRegenerate, onLock, onConfirm, onWeather }) {
      const patch = (partial) => onChange({ ...day, ...partial })
      const patchNested = (key, partial) => onChange({ ...day, [key]: { ...(day[key] || {}), ...partial } })
      const cost = daySpent(day, basic)
      const senior = basic.ages.includes('senior')
      return h('div', { className: 'tg-ticket tg-fade' },
        h('div', { className: 'tg-ticket-head' },
          h('div', { className: 'tg-day-badge' }, `DAY ${String(index).padStart(2, '0')}`),
          h('div', { style: { flex: 1, minWidth: 0 } },
            h('div', { className: 'tg-ticket-title' }, day.title || `第 ${index} 天`),
            h('div', { className: 'tg-ticket-meta' },
              [cnDate(date), day.city, day.altitude ? `海拔 ${day.altitude} m` : null, `当日约 ${money(cost.total)}`].filter(Boolean).join(' · '))),
          h('div', { className: 'tg-row' },
            h(Btn, { ghost: true, sm: true, onClick: onLock }, locked ? '已锁定' : '锁定'),
            h(Btn, { ghost: true, sm: true, onClick: onRegenerate, disabled: Boolean(busy) }, busy ? '重排中…' : '重排'),
            h(Btn, { sm: true, onClick: onConfirm }, confirmed ? '已确认' : '确认这天'))),
        confirmed ? h('div', { className: 'tg-stamp' }, 'CONFIRMED') : null,
        h('div', { className: 'tg-ticket-body' },
          h('div', { className: 'tg-sec' },
            h('div', { className: 'tg-weather' },
              weather && weather.available
                ? h('span', null, `${weather.emoji} ${weather.text}　${weather.tmin}° ~ ${weather.tmax}°　降水 ${weather.pop}%`)
                : h('span', { className: 'tg-hint' }, weather && weather.message ? weather.message : '天气未获取'),
              h('span', { className: 'tg-top-spacer' }),
              h('button', { type: 'button', className: 'tg-link', onClick: onWeather }, '查天气'))),

          h('div', { className: 'tg-sec' },
            h('div', { className: 'tg-sec-title' }, '出发'),
            h('div', { className: 'tg-row' },
              h(Edit, { value: day.departure && day.departure.time, onChange: (value) => patchNested('departure', { time: value }), style: { width: '96px', textAlign: 'center' } }),
              h(Edit, { value: day.departure && day.departure.reason, onChange: (value) => patchNested('departure', { reason: value }), placeholder: '为什么这个点出发' }))),

          h('div', { className: 'tg-sec' },
            h('div', { className: 'tg-sec-title' }, '怎么走'),
            h('div', { className: 'tg-row', style: { marginBottom: '6px' } },
              h(Edit, { value: day.transport && day.transport.mode, onChange: (value) => patchNested('transport', { mode: value }), style: { width: '120px' } }),
              h('span', { className: 'tg-hint' }, `${num(day.transport && day.transport.km)} km · ${num(day.transport && day.transport.hours)} h`),
              h('span', { className: 'tg-top-spacer' }),
              h('span', { className: 'tg-hint' }, `${money(num(day.transport && day.transport.cost) + num(day.transport && day.transport.tolls))}（估算）`)),
            h(Edit, { value: day.transport && day.transport.detail, onChange: (value) => patchNested('transport', { detail: value }), placeholder: '走哪条路、坐哪趟车、票价' })),

          h('div', { className: 'tg-sec' },
            h('div', { className: 'tg-sec-title' }, `景点 · 门票 ${money(cost.tickets)}（估算）`),
            (day.stops || []).map((stop, stopIndex) => h('div', { key: stopIndex, className: 'tg-row', style: { padding: '4px 0' } },
              h(Edit, { value: stop.name, onChange: (value) => patch({ stops: day.stops.map((item, i) => (i === stopIndex ? { ...item, name: value } : item)) }) }),
              h('span', { className: 'tg-hint' }, `${money(stop.ticket)}/人`),
              h('span', { className: 'tg-hint' }, `玩 ${stop.hours} h`),
              h(Edit, { value: stop.note, onChange: (value) => patch({ stops: day.stops.map((item, i) => (i === stopIndex ? { ...item, note: value } : item)) }), placeholder: '怎么玩 / 要预约吗', style: { flex: 1 } })))),

          h('div', { className: 'tg-sec' },
            h('div', { className: 'tg-sec-title' }, `吃饭 · 约 ${money(cost.meals)}（估算）`),
            (day.food || []).map((meal, mealIndex) => h('div', { key: mealIndex, className: 'tg-row', style: { padding: '4px 0' } },
              h('span', { className: 'tg-tag' }, meal.meal || '一餐'),
              h(Edit, { value: meal.name, onChange: (value) => patch({ food: day.food.map((item, i) => (i === mealIndex ? { ...item, name: value } : item)) }) }),
              h('span', { className: 'tg-hint' }, `人均 ${money(meal.perPerson)}`)))),

          h('div', { className: 'tg-sec' },
            h('div', { className: 'tg-sec-title' }, `住宿 · ${money(cost.stay)}（估算）`),
            h('div', { className: 'tg-row' },
              h(Edit, { value: day.stay && day.stay.name, onChange: (value) => patchNested('stay', { name: value }) }),
              h('span', { className: 'tg-hint' }, `${num(day.stay && day.stay.pricePerRoom)} 元/间 × ${num(day.stay && day.stay.rooms)} 间 × ${num(day.stay && day.stay.nights)} 晚`)),
            h(Edit, { value: day.stay && day.stay.reason, onChange: (value) => patchNested('stay', { reason: value }), placeholder: '为什么住这儿' })),

          senior && num(day.altitude) >= 2500 ? h('div', { className: 'tg-note tg-note-danger' },
            h('div', null,
              h('b', null, `高海拔提醒：今晚住 ${day.city || '这里'}，海拔约 ${day.altitude} m`),
              h('div', { className: 'tg-hint', style: { marginTop: '4px' } }, '当晚不洗澡、不饮酒、慢动作；备氧气罐。出现呕吐、意识模糊或呼吸困难，立即下撤到 2500 m 以下并就医。'))) : null,

          (day.packing || []).length ? h('div', { className: 'tg-sec' },
            h('div', { className: 'tg-sec-title' }, '今天要带'),
            h('div', { className: 'tg-chips' }, day.packing.map((item, packIndex) => h('span', { key: packIndex, className: 'tg-tag' }, item)))) : null,

          (day.tips || []).length ? h('div', { className: 'tg-sec' },
            h('div', { className: 'tg-sec-title' }, '小贴士'),
            day.tips.map((tip, tipIndex) => h('div', { key: tipIndex, className: 'tg-hint' }, `· ${tip}`))) : null))
    }

    function DaysScreen({ trip, plan, busy, error, onPatchDay, onLock, onConfirm, onRegenerate, onWeather, onGenerateAll, onStop, onNext, onBack }) {
      const [active, setActive] = useState(1)
      const legs = plan.route || []
      const confirmedCount = legs.filter((leg) => trip.confirmed[leg.day]).length
      const allConfirmed = legs.length > 0 && confirmedCount === legs.length
      const current = legs.find((leg) => leg.day === active) || legs[0]
      const index = current ? current.day : 1
      const day = trip.days[index]
      const date = addDays(trip.basic.start, index - 1)
      return h('div', { className: 'tg-fade' },
        error ? h('div', { className: 'tg-note tg-note-danger', style: { marginBottom: '16px' } }, h('span', null, error)) : null,
        h('div', { className: 'tg-card' },
          h('div', { className: 'tg-card-head' },
            h('span', { className: 'tg-no' }, '03'),
            h('h2', { className: 'tg-h2' }, `${trip.title || '行程'} · ${plan.label}`),
            h('span', { className: 'tg-top-spacer' }),
            h('span', { className: 'tg-tag' }, `${confirmedCount}/${legs.length} 已确认`),
            busy ? h(Btn, { ghost: true, sm: true, onClick: onStop }, '停止') : null,
            h(Btn, { ghost: true, sm: true, onClick: onGenerateAll, disabled: Boolean(busy) }, '生成未确认的天')),
          h('p', { className: 'tg-sub' }, '一天一张车票：改到满意就点「确认这天」，锁定的天不会被批量重排覆盖。')),
        h('div', { className: 'tg-day' },
          h('div', { className: 'tg-timeline' }, legs.map((leg) => {
            const state = trip.locks[leg.day] ? 'locked' : trip.confirmed[leg.day] ? 'done' : trip.days[leg.day] ? 'ready' : 'todo'
            return h('button', {
              key: leg.day,
              type: 'button',
              className: 'tg-tl-item',
              'data-on': String(leg.day === index),
              'data-state': state,
              onClick: () => setActive(leg.day),
            },
            h('span', { className: 'tg-tl-dot' }),
            h('span', null, `D${leg.day} ${leg.from} → ${leg.to}`))
          })),
          h('div', null,
            day
              ? h(DayCard, {
                index,
                day,
                date,
                basic: trip.basic,
                weather: trip.weather[index],
                locked: Boolean(trip.locks[index]),
                confirmed: Boolean(trip.confirmed[index]),
                busy: busy === `day:${index}`,
                onChange: (next) => onPatchDay(index, next),
                onRegenerate: () => onRegenerate(index),
                onLock: () => onLock(index),
                onConfirm: () => onConfirm(index),
                onWeather: () => onWeather(index),
              })
              : h('div', { className: 'tg-card tg-empty' },
                busy ? h('span', { className: 'tg-busy' }, h('span', { className: 'tg-spin' }), '正在排这一天…') : h('span', null, '这一天还没生成。'),
                !busy ? h('div', { style: { marginTop: '12px' } },
                  h(Btn, { sm: true, onClick: () => onRegenerate(index) }, '生成这一天')) : null))),
        h('div', { className: 'tg-foot' },
          h(Btn, { ghost: true, onClick: onBack }, '← 换个骨架'),
          h(Btn, { onClick: onNext, disabled: !allConfirmed }, allConfirmed ? '去看预算和清单 →' : `还有 ${legs.length - confirmedCount} 天没确认`)))
    }

    // ---------------------------------------------------------------- packing

    function oneTimeItems(basic) {
      const d = dayCount(basic)
      const p = people(basic)
      const items = []
      if (basic.dis.underwear) items.push({ name: '一次性内衣裤', qty: `${d} 套 × ${p} 人 = ${d * p} 件` })
      if (basic.dis.socks) items.push({ name: '一次性袜子', qty: `${d} 双 × ${p} 人 = ${d * p} 双` })
      if (basic.dis.wipes) items.push({ name: '一次性酒精棉片', qty: `${Math.max(10, Math.ceil((d * p) / 5) * 10)} 片` })
      if (basic.dis.mattress) items.push({ name: '一次性床垫', qty: `${p} 张` })
      return items
    }

    function PackingScreen({ trip, busy, onGenerate, onToggle, onBack, onNext }) {
      const groups = (trip.packing && trip.packing.groups) || []
      const extra = oneTimeItems(trip.basic)
      const total = groups.reduce((sum, group) => sum + group.items.length, 0) + extra.length
      const done = Object.values(trip.checked).filter(Boolean).length
      return h('div', { className: 'tg-fade' },
        h('div', { className: 'tg-card' },
          h('div', { className: 'tg-card-head' },
            h('span', { className: 'tg-no' }, '04'),
            h('h2', { className: 'tg-h2' }, '出门清单'),
            h('span', { className: 'tg-top-spacer' }),
            h('span', { className: 'tg-tag' }, `${done}/${total} 已备`),
            busy ? h('span', { className: 'tg-busy' }, h('span', { className: 'tg-spin' }), '正在列清单…') : h(Btn, { ghost: true, sm: true, onClick: onGenerate }, '重新生成')),
          h('p', { className: 'tg-sub' }, '勾选状态会保存；打印版会把整份清单附在最后。'),
          extra.length ? h('div', { style: { marginBottom: '14px' } },
            h('div', { className: 'tg-sec-title' }, '一次性用品（按天数 × 人数算好）'),
            extra.map((item, index) => {
              const key = `once:${index}`
              const checked = Boolean(trip.checked[key])
              return h('label', { key, className: 'tg-check', 'data-done': String(checked) },
                h('input', { type: 'checkbox', checked, onChange: () => onToggle(key) }),
                h('span', null, h('span', { className: 'tg-check-text tg-check-line' }, item.name), h('span', { className: 'tg-hint' }, ` · ${item.qty}`)))
            })) : null,
          groups.map((group, groupIndex) => h('div', { key: groupIndex, style: { marginBottom: '12px' } },
            h('div', { className: 'tg-sec-title' }, group.title),
            group.items.map((item, itemIndex) => {
              const key = `${groupIndex}:${itemIndex}`
              const checked = Boolean(trip.checked[key])
              return h('label', { key, className: 'tg-check', 'data-done': String(checked) },
                h('input', { type: 'checkbox', checked, onChange: () => onToggle(key) }),
                h('span', null,
                  h('span', { className: 'tg-check-text tg-check-line' }, item.name),
                  item.qty ? h('span', { className: 'tg-hint' }, ` · ${item.qty}`) : null,
                  item.note ? h('div', { className: 'tg-hint' }, item.note) : null))
            })))),
        h('div', { className: 'tg-foot' },
          h(Btn, { ghost: true, onClick: onBack }, '← 回去改行程'),
          h(Btn, { onClick: onNext, disabled: !trip.packing }, '看总览和打印 →')))
    }

    // ---------------------------------------------------------------- summary

    function budgetOf(trip) {
      const b = trip.basic
      const p = people(b)
      const d = dayCount(b)
      const rooms = roomsTotal(b)
      const stayNights = nights(b)
      const days = Object.keys(trip.days).map((key) => trip.days[key])
      const food = days.reduce((sum, day) => sum + (day.food || []).reduce((x, meal) => x + num(meal.perPerson), 0) * p, 0)
      const tickets = days.reduce((sum, day) => sum + (day.stops || []).reduce((x, stop) => x + num(stop.ticket), 0), 0) * p
      const totalKm = (trip.plans[trip.planIndex] ? trip.plans[trip.planIndex].route : []).reduce((sum, leg) => sum + num(leg.km), 0)
      const big = b.big === 'flight' ? 1200 * p * 2 : b.big === 'train' ? 450 * p * 2 : b.big === 'drive' ? 900 : 0
      const local = b.small === 'charter' ? 1600 * d : b.small === 'mix' ? 55 * p * d : b.small === 'public' ? 30 * p * d : 900 + (b.big !== 'drive' ? 380 * Math.ceil(p / 5) * d : 0)
      const lodging = rooms * stayNights * hotelAvg(b)
      const campFee = { base: 120, free: 0, paid: 40 }[b.campPref] || 120
      const camp = campNights(b) * Math.ceil(p / 2) * campFee
      const photo = b.photo ? 800 : 0
      const misc = Math.round((big + local + lodging + camp + food + tickets + photo) * 0.1)
      const total = big + local + lodging + camp + food + tickets + photo + misc
      return {
        big, local, lodging, camp, food, tickets, photo, misc, total,
        perPerson: Math.round(total / p),
        km: totalKm,
      }
    }

    function SummaryScreen({ trip, plan, busy, error, onPrint, onBack, onExport, onImport, onReset, onEditBasic }) {
      const b = trip.basic
      const budget = budgetOf(trip)
      const legs = plan.route || []
      const days = legs.map((leg) => trip.days[leg.day]).filter(Boolean)
      const highNights = days.filter((day) => num(day.altitude) >= 2500)
      const fileRef = useRef(null)
      return h('div', { className: 'tg-fade' },
        error ? h('div', { className: 'tg-note tg-note-danger', style: { marginBottom: '16px' } }, h('span', null, error)) : null,
        h('div', { style: { padding: '8px 0 20px' } },
          h('h2', { style: { fontSize: '26px', letterSpacing: '-.02em', margin: 0 } }, '先来看看我为您安排的行程吧'),
          h('p', { className: 'tg-hint', style: { marginTop: '6px' } }, `${b.to} · ${cnDate(b.start)} 出发 · ${dayCount(b)} 天 · ${people(b)} 人 · ${roomsTotal(b)} 间房`)),

        h('div', { className: 'tg-stat', style: { marginBottom: '16px' } },
          [['总预算', money(budget.total)], ['人均', money(budget.perPerson)], ['总里程', `${budget.km} km`], ['最高过夜海拔', `${plan.maxAltitude || '—'} m`]]
            .map(([label, value]) => h('div', { key: label, className: 'tg-stat-item' }, h('div', { className: 'tg-stat-k' }, label), h('div', { className: 'tg-stat-v' }, value)))),

        h('div', { className: 'tg-card' },
          h('div', { className: 'tg-card-head' }, h('h2', { className: 'tg-h2' }, '预算明细'), h('span', { className: 'tg-top-spacer' }), h('span', { className: 'tg-tag' }, '全部为估算')),
          [['大交通', budget.big], ['当地交通', budget.local], ['住宿', budget.lodging], ['露营', budget.camp], ['餐饮', budget.food], ['门票', budget.tickets], ['旅拍', budget.photo], ['机动预留 10%', budget.misc]]
            .filter(([, value]) => num(value) > 0)
            .map(([label, value]) => h('div', { key: label, className: 'tg-budget-row' }, h('span', null, label), h('b', null, money(value)))),
          h('div', { className: 'tg-budget-row', style: { paddingTop: '12px', fontWeight: 700 } },
            h('span', null, '合计'), h('b', null, money(budget.total)))),

        h('div', { className: 'tg-card' },
          h('div', { className: 'tg-card-head' }, h('h2', { className: 'tg-h2' }, '出行提醒')),
          h('div', { className: 'tg-hint' }, `人群：${crowdWord(b)} · 强度：${intensityWord(b)} · 交通：${bigWord(b)} / ${modeWord(b)}`),
          b.ages.includes('senior') && highNights.length ? h('div', { className: 'tg-note tg-note-danger', style: { marginTop: '10px' } },
            h('span', null, `有 ${highNights.length} 晚在 2500 m 以上：${highNights.map((day) => `D${day.day} ${day.city} ${day.altitude}m`).join('、')}。建议换到低海拔城镇，或出发前咨询医生。`)) : null,
          highNights.length && !b.ages.includes('senior') ? h('div', { className: 'tg-note tg-note-warn', style: { marginTop: '10px' } },
            h('span', null, `有 ${highNights.length} 晚在 2500 m 以上，注意第一晚别洗澡、别喝酒。`)) : null),

        h('div', { className: 'tg-card' },
          h('div', { className: 'tg-card-head' }, h('h2', { className: 'tg-h2' }, '逐日一览')),
          h('table', { className: 'tg-table' },
            h('thead', null, h('tr', null, ['天', '日期', '行程', '落脚', '花费'].map((title) => h('th', { key: title }, title)))),
            h('tbody', null, legs.map((leg) => {
              const day = trip.days[leg.day]
              return h('tr', { key: leg.day },
                h('td', null, `D${leg.day}`),
                h('td', null, cnDate(addDays(b.start, leg.day - 1))),
                h('td', null, day ? day.title : `${leg.from} → ${leg.to}`),
                h('td', null, (day && day.city) || leg.overnight),
                h('td', { style: { fontVariantNumeric: 'tabular-nums' } }, day ? money(daySpent(day, b).total) : '—'))
            })))),

        h('div', { className: 'tg-foot' },
          h(Btn, { ghost: true, sm: true, onClick: onEditBasic }, '改需求'),
          h(Btn, { ghost: true, sm: true, onClick: onReset }, '清空重来'),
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
          h(Btn, { ghost: true, sm: true, onClick: () => { if (fileRef.current) fileRef.current.click() } }, '导入 JSON'),
          h(Btn, { ghost: true, sm: true, onClick: onExport }, '导出 JSON'),
          h(Btn, { onClick: onPrint, disabled: days.length === 0 }, '打印 / 导出 PDF')),
        h('div', { className: 'tg-hint', style: { textAlign: 'center', marginTop: '14px' } }, '票价与房价为估算，出行前请以官方渠道为准。'))
    }

    // ---------------------------------------------------------------- print

    function buildPrintHtml(trip) {
      const b = trip.basic
      const plan = trip.plans[trip.planIndex]
      const budget = budgetOf(trip)
      const legs = (plan && plan.route) || []
      const days = legs.map((leg) => trip.days[leg.day]).filter(Boolean)
      const parts = []
      parts.push('<h1>' + escapeHtml(trip.title || `${b.to} 行程`) + '</h1>')
      parts.push('<p class="sub">' + escapeHtml(`${cnDate(b.start)} — ${cnDate(b.end)} · ${dayCount(b)} 天 · ${people(b)} 人 · ${roomsTotal(b)} 间房 · ${bigWord(b)} / ${modeWord(b)}`) + '</p>')
      parts.push('<h2>路线速览</h2><table><thead><tr><th>天</th><th>路段</th><th>里程</th><th>驾驶</th><th>当晚住</th></tr></thead><tbody>')
      legs.forEach((leg) => {
        parts.push('<tr><td>D' + escapeHtml(String(leg.day)) + '</td><td>' + escapeHtml(`${leg.from} → ${leg.to}`) + '</td><td>' + escapeHtml(String(leg.km)) + ' km</td><td>' + escapeHtml(String(leg.hours)) + ' h</td><td>' + escapeHtml(leg.overnight) + '</td></tr>')
      })
      parts.push('</tbody></table>')
      days.forEach((day) => {
        const date = addDays(b.start, day.day - 1)
        const weather = trip.weather[day.day]
        parts.push('<div class="day">')
        parts.push('<h3>DAY ' + String(day.day).padStart(2, '0') + ' · ' + escapeHtml(cnDate(date)) + ' · ' + escapeHtml(day.title) + (day.altitude ? ' · 海拔 ' + escapeHtml(String(day.altitude)) + ' m' : '') + '</h3>')
        parts.push('<div class="row"><span class="k">出发</span>' + escapeHtml((day.departure && day.departure.time) || '') + ' ' + escapeHtml((day.departure && day.departure.reason) || '') + '</div>')
        parts.push('<div class="row"><span class="k">天气</span>' + escapeHtml(weather && weather.available ? `${weather.text} ${weather.tmin}°~${weather.tmax}°，降水 ${weather.pop}%（预报）` : '暂无（超出预报窗口）') + '</div>')
        parts.push('<div class="row"><span class="k">交通</span>' + escapeHtml(day.transport && day.transport.mode || '') + ' · ' + escapeHtml(day.transport && day.transport.detail || '') + '</div>')
        if (day.stops && day.stops.length) {
          parts.push('<table><thead><tr><th>景点</th><th>门票</th><th>游玩</th><th>说明</th></tr></thead><tbody>')
          day.stops.forEach((stop) => parts.push('<tr><td>' + escapeHtml(stop.name) + '</td><td>' + (stop.ticket ? escapeHtml(money(stop.ticket)) + '/人' : '免费') + '</td><td>' + escapeHtml(String(stop.hours)) + ' h</td><td>' + escapeHtml(stop.note) + '</td></tr>'))
          parts.push('</tbody></table>')
        }
        if (day.food && day.food.length) parts.push('<div class="row"><span class="k">吃饭</span>' + escapeHtml(day.food.map((meal) => `${meal.meal || ''} ${meal.name}（人均 ${money(meal.perPerson)}）`).join('；')) + '</div>')
        parts.push('<div class="row"><span class="k">住宿</span>' + escapeHtml(day.stay && day.stay.name) + (day.stay && day.stay.sameAsPrevious ? '（连住，不再计费）' : `（${num(day.stay && day.stay.pricePerRoom)} 元/间 × ${num(day.stay && day.stay.rooms)} 间 × ${num(day.stay && day.stay.nights)} 晚）`) + '</div>')
        if (day.tips && day.tips.length) parts.push('<ul>' + day.tips.map((tip) => '<li>' + escapeHtml(tip) + '</li>').join('') + '</ul>')
        parts.push('</div>')
      })
      parts.push('<h2>出行提醒</h2><div class="row">人群：' + escapeHtml(crowdWord(b)) + ' · 强度：' + escapeHtml(intensityWord(b)) + '</div>')
      days.filter((day) => num(day.altitude) >= 2500).forEach((day) => parts.push('<div class="row">D' + day.day + ' 住 ' + escapeHtml(day.city || '') + '，海拔 ' + day.altitude + ' m</div>'))
      parts.push('<h2>预算（估算）</h2><table><tbody>')
      ;[['大交通', budget.big], ['当地交通', budget.local], ['住宿', budget.lodging], ['露营', budget.camp], ['餐饮', budget.food], ['门票', budget.tickets], ['旅拍', budget.photo], ['机动预留', budget.misc]]
        .filter(([, value]) => value > 0)
        .forEach(([label, value]) => parts.push('<tr><td>' + escapeHtml(label) + '</td><td class="num">' + escapeHtml(money(value)) + '</td></tr>'))
      parts.push('<tr><td><b>合计</b></td><td class="num"><b>' + escapeHtml(money(budget.total)) + '</b>（人均 ' + escapeHtml(money(budget.perPerson)) + '）</td></tr></tbody></table>')
      parts.push('<p class="foot">票价为估算，出行前请以官方渠道为准。天气为预报，可能变化。</p>')
      return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>' + escapeHtml(trip.title || '行程') + '</title><style>'
        + '@page{size:A4;margin:15mm 18mm}body{font-family:"PingFang SC","Microsoft YaHei",sans-serif;color:#111;font-size:10.5pt;line-height:1.5}'
        + 'h1{font-size:20pt;margin:0 0 4pt}h2{font-size:14pt;margin:16pt 0 6pt;border-bottom:1px solid #222;padding-bottom:3pt}h3{font-size:11pt;margin:0 0 5pt}'
        + '.sub{color:#555;font-size:9.5pt}.row{margin:2pt 0}.k{color:#666;display:inline-block;min-width:48pt}'
        + 'table{width:100%;border-collapse:collapse;font-size:9.5pt;margin:4pt 0}td,th{text-align:left;border-bottom:1px solid #ddd;padding:3pt 4pt}th{color:#666;font-weight:500}'
        + '.num{text-align:right}.day{break-inside:avoid;border:1px solid #ddd;border-radius:3pt;padding:8pt 10pt;margin-bottom:8pt}'
        + 'ul{margin:3pt 0 0 14pt;padding:0;color:#555}.foot{color:#777;font-size:9pt;margin-top:14pt}'
        + '</style></head><body>' + parts.join('') + '</body></html>'
    }

    function openPrint(trip) {
      const html = buildPrintHtml(trip)
      const win = window.open('', '_blank')
      if (!win) {
        const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = '即刻出发-行程.html'
        link.click()
        URL.revokeObjectURL(url)
        throw new Error('浏览器拦截了打印窗口，已下载 HTML，用浏览器打开后按 Ctrl+P 打印。')
      }
      win.document.open()
      win.document.write(html)
      win.document.close()
      win.focus()
      setTimeout(() => { try { win.print() } catch { /* window keeps its own print */ } }, 400)
    }

    // ---------------------------------------------------------------- page

    function legacyBasic(doc) {
      const brief = doc && doc.brief ? doc.brief : {}
      if (!brief || !brief.destination) return null
      return sanitizeBasic({
        from: brief.origin || '',
        to: brief.destination,
        start: brief.startDate,
        days: brief.daysMax || brief.daysMin || 3,
        rangeMode: brief.daysMin !== brief.daysMax,
        daysMin: brief.daysMin,
        daysMax: brief.daysMax,
        male: brief.peopleMale,
        female: brief.peopleFemale,
        couples: brief.couples,
        big: brief.transport === 'self-drive' ? 'drive' : 'local',
        small: brief.transport === 'self-drive' ? 'drive' : 'public',
        car: brief.fuel === 'ev' ? 'ev' : 'fuel',
        star: brief.lodgingStars,
        priceCap: brief.lodgingPrice,
        conflict: brief.lodgingPriority === 'stars' ? 'star' : 'price',
        ages: brief.crowd === 'senior' ? ['senior'] : brief.crowd === 'student' ? ['youth'] : ['middle'],
        intensity: brief.intensity,
        other: brief.extra || '',
        dis: brief.oneTime || {},
      })
    }

    function TravelGuidePage({ onBack }) {
      const [trip, setTrip] = useState(loadTrip)
      const [busy, setBusy] = useState('')
      const [error, setError] = useState('')
      const [notice, setNotice] = useState('')
      const tripRef = useRef(trip)
      const epochRef = useRef(0)
      const abortRef = useRef(null)
      const packRef = useRef(false)

      useEffect(() => {
        tripRef.current = trip
        saveTrip(trip)
      }, [trip])

      const patch = useCallback((updater) => {
        setTrip((prev) => {
          const next = typeof updater === 'function' ? updater(prev) : { ...prev, ...updater }
          return { ...next, updatedAt: new Date().toISOString() }
        })
      }, [])

      const bump = useCallback(() => {
        epochRef.current += 1
        const controller = abortRef.current
        abortRef.current = null
        if (controller) controller.abort()
        return epochRef.current
      }, [])

      const setStage = useCallback((stage) => patch({ stage }), [patch])

      const start = (to) => {
        patch((prev) => ({ ...prev, stage: 'basic', basic: { ...prev.basic, to } }))
      }

      const loadSample = useCallback(async () => {
        setBusy('sample')
        setError('')
        try {
          const response = await fetch(API + '/sample')
          if (!response.ok) throw new Error('示例行程读取失败')
          const data = await response.json()
          const doc = data.doc || data
          const basic = doc && doc.basic ? sanitizeBasic(doc.basic) : legacyBasic(doc)
          if (!basic) throw new Error('示例数据不完整')
          const next = {
            ...emptyTrip(),
            ...doc,
            basic,
            stage: 'summary',
          }
          setTrip(next)
          setNotice('已载入示例行程，可以直接看确认页和打印效果。')
        } catch (failure) {
          setError(messageOf(failure))
        } finally {
          setBusy('')
        }
      }, [])

      const generateSkeleton = useCallback(async () => {
        const snapshot = tripRef.current
        if (!snapshot.basic.to.trim()) {
          setError('先填一个目的地，比如「川西大环线」。')
          return
        }
        bump()
        const epoch = epochRef.current
        const controller = new AbortController()
        abortRef.current = controller
        setBusy('skeleton')
        setError('')
        setNotice('')
        packRef.current = false
        try {
          const data = await callApi('/skeleton', { brief: snapshot.basic }, controller.signal)
          if (epoch !== epochRef.current) return
          setTrip((prev) => ({
            ...prev,
            title: data.title,
            plans: data.plans || [],
            planIndex: null,
            days: {},
            weather: {},
            locks: {},
            confirmed: {},
            packing: null,
            checked: {},
            stage: 'skeleton',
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
      }, [bump])

      const runDay = useCallback(async (index, plan, options) => {
        const opts = options || {}
        const epoch = epochRef.current
        setBusy(opts.batch ? 'all' : `day:${index}`)
        setError('')
        try {
          const data = await callApi('/day', { brief: tripRef.current.basic, plan, dayIndex: index }, opts.signal)
          if (epoch !== epochRef.current) return
          const date = addDays(tripRef.current.basic.start, index - 1)
          setTrip((prev) => ({ ...prev, days: { ...prev.days, [index]: { ...(data.day || {}), date } }, updatedAt: new Date().toISOString() }))
          try {
            const weather = await callApi('/weather', { city: data.day.city, date, lat: data.day.lat, lon: data.day.lon }, opts.signal)
            if (epoch !== epochRef.current) return
            setTrip((prev) => ({ ...prev, weather: { ...prev.weather, [index]: { ...weather.weather, date } } }))
          } catch {
            /* weather is optional */
          }
        } catch (failure) {
          if (epoch !== epochRef.current) return
          if (failure && failure.name === 'AbortError') return
          setError(messageOf(failure))
        } finally {
          if (!opts.batch && epoch === epochRef.current) setBusy('')
        }
      }, [])

      const runAll = useCallback(async (plan) => {
        if (!plan) return
        bump()
        const epoch = epochRef.current
        const controller = new AbortController()
        abortRef.current = controller
        setBusy('all')
        setError('')
        try {
          for (const leg of plan.route) {
            if (epoch !== epochRef.current) break
            const snapshot = tripRef.current
            if (snapshot.confirmed[leg.day] || snapshot.locks[leg.day]) continue
            if (snapshot.days[leg.day]) continue
            await runDay(leg.day, plan, { batch: true, signal: controller.signal })
          }
        } finally {
          if (abortRef.current === controller) abortRef.current = null
          if (epoch === epochRef.current) setBusy('')
        }
      }, [bump, runDay])

      const choosePlan = useCallback((index) => {
        const snapshot = tripRef.current
        const plan = snapshot.plans[index]
        if (!plan) return
        bump()
        packRef.current = false
        setTrip((prev) => ({ ...prev, planIndex: index, stage: 'days', days: {}, weather: {}, locks: {}, confirmed: {}, packing: null, checked: {}, updatedAt: new Date().toISOString() }))
        setTimeout(() => { void runAll(plan) }, 60)
      }, [bump, runAll])

      const generatePacking = useCallback(async () => {
        const snapshot = tripRef.current
        const plan = snapshot.plans[snapshot.planIndex]
        if (!plan) return
        bump()
        const epoch = epochRef.current
        const controller = new AbortController()
        abortRef.current = controller
        setBusy('packing')
        setError('')
        try {
          const data = await callApi('/packing', { brief: snapshot.basic, plan }, controller.signal)
          if (epoch !== epochRef.current) return
          setTrip((prev) => ({ ...prev, packing: { groups: data.groups || [] }, checked: {}, updatedAt: new Date().toISOString() }))
        } catch (failure) {
          if (epoch !== epochRef.current) return
          if (failure && failure.name === 'AbortError') return
          setError(messageOf(failure))
        } finally {
          if (abortRef.current === controller) abortRef.current = null
          if (epoch === epochRef.current) setBusy('')
        }
      }, [bump])

      useEffect(() => {
        if (trip.stage !== 'packing' || trip.packing || packRef.current) return
        packRef.current = true
        void generatePacking()
      }, [trip.stage, trip.packing, generatePacking])

      const refreshWeather = useCallback(async (index) => {
        const snapshot = tripRef.current
        const day = snapshot.days[index]
        if (!day) return
        const date = addDays(snapshot.basic.start, index - 1)
        setBusy(`weather:${index}`)
        try {
          const data = await callApi('/weather', { city: day.city, date, lat: day.lat, lon: day.lon })
          setTrip((prev) => ({ ...prev, weather: { ...prev.weather, [index]: { ...data.weather, date } } }))
        } catch (failure) {
          setError(messageOf(failure))
        } finally {
          setBusy('')
        }
      }, [])

      const handlePrint = () => {
        try {
          openPrint(tripRef.current)
        } catch (failure) {
          setError(messageOf(failure))
        }
      }

      const handleExport = () => {
        const blob = new Blob([JSON.stringify(tripRef.current, null, 2)], { type: 'application/json' })
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = '即刻出发-行程.json'
        link.click()
        URL.revokeObjectURL(url)
      }

      const handleImport = async (file) => {
        try {
          const text = await file.text()
          const parsed = JSON.parse(text)
          const doc = parsed.doc || parsed
          const basic = doc && doc.basic ? sanitizeBasic(doc.basic) : legacyBasic(doc)
          if (!basic) throw new Error('文件不是一份行程')
          setTrip({ ...emptyTrip(), ...doc, basic, stage: 'summary' })
          setNotice('已导入行程。')
          setError('')
        } catch (failure) {
          setError(`导入失败：${messageOf(failure)}`)
        }
      }

      const handleReset = () => {
        if (!window.confirm('清空当前行程，重新开一份？')) return
        bump()
        packRef.current = false
        setTrip(emptyTrip())
        setError('')
        setNotice('')
      }

      const stage = trip.stage
      const plan = trip.planIndex != null ? trip.plans[trip.planIndex] : null
      const stageIndex = ['basic', 'skeleton', 'days', 'packing', 'summary'].indexOf(stage)
      const canJump = (target) => target < stageIndex

      return h('div', { className: 'tg-app' },
        Style(),
        h('div', { className: 'tg-shell' },
          h('div', { className: 'tg-top' },
            h('div', { className: 'tg-brand' }, h('span', { className: 'tg-mark' }, h(Mark, { size: 15 })), '即刻出发'),
            h('div', { className: 'tg-top-spacer' }),
            h('div', { className: 'tg-top-meta' },
              trip.basic.to ? h('span', null, h('b', null, trip.basic.to)) : null,
              trip.basic.to ? h('span', null, `${dayCount(trip.basic)} 天 · ${people(trip.basic)} 人 · ${roomsTotal(trip.basic)} 间房`) : null),
            h('button', { type: 'button', className: 'tg-ghost', onClick: onBack }, '回到对话')),

          stage !== 'land' ? h(Rail, {
            stage,
            onJump: (target) => {
              if (target < stageIndex) setStage(['basic', 'skeleton', 'days', 'packing', 'summary'][target])
            },
          }) : null,

          error ? h('div', { className: 'tg-note tg-note-danger', style: { marginBottom: '14px' } },
            h('span', { style: { flex: 1 } }, error),
            h('button', { type: 'button', className: 'tg-link', onClick: () => setError('') }, '知道了')) : null,
          notice ? h('div', { className: 'tg-note', style: { marginBottom: '14px' } },
            h('span', { style: { flex: 1 } }, notice),
            h('button', { type: 'button', className: 'tg-link', onClick: () => setNotice('') }, '知道了')) : null,

          stage === 'land' ? h(Landing, { trip, onStart: start, onLoadSample: loadSample, busy }) : null,
          stage === 'basic' ? h(BasicScreen, {
            basic: trip.basic,
            onChange: (basic) => patch({ basic }),
            onGenerate: generateSkeleton,
            busy,
            error: '',
          }) : null,
          stage === 'skeleton' ? h(SkeletonScreen, {
            trip,
            onChoose: choosePlan,
            onRegenerate: generateSkeleton,
            busy,
            error: '',
          }) : null,
          stage === 'days' && plan ? h(DaysScreen, {
            trip,
            plan,
            busy,
            onPatchDay: (index, next) => patch((prev) => ({ ...prev, days: { ...prev.days, [index]: next } })),
            onLock: (index) => patch((prev) => ({ ...prev, locks: { ...prev.locks, [index]: !prev.locks[index] } })),
            onConfirm: (index) => patch((prev) => ({ ...prev, confirmed: { ...prev.confirmed, [index]: !prev.confirmed[index] } })),
            onRegenerate: (index) => { void runDay(index, plan) },
            onWeather: (index) => { void refreshWeather(index) },
            onGenerateAll: () => { void runAll(plan) },
            onStop: () => { bump(); setBusy(''); setNotice('已停止生成，已完成的天会保留。') },
            onNext: () => setStage('packing'),
            onBack: () => setStage('skeleton'),
          }) : null,
          stage === 'packing' ? h(PackingScreen, {
            trip,
            busy: busy === 'packing',
            onGenerate: () => { void generatePacking() },
            onToggle: (key) => patch((prev) => ({ ...prev, checked: { ...prev.checked, [key]: !prev.checked[key] } })),
            onBack: () => setStage('days'),
            onNext: () => setStage('summary'),
          }) : null,
          stage === 'summary' && plan ? h(SummaryScreen, {
            trip,
            plan,
            busy,
            onPrint: handlePrint,
            onExport: handleExport,
            onImport: handleImport,
            onReset: handleReset,
            onEditBasic: () => setStage('basic'),
          }) : null,

          h('div', { className: 'tg-hint', style: { textAlign: 'center', marginTop: '26px' } }, '价格为估算，出行前请核实；天气只覆盖未来约 16 天。')))
    }

    // ---------------------------------------------------------------- launch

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
          () => h(TravelGuidePage, { onBack: () => show(null) })
        ))
        ctx.slots.inject('sidebar.panellist', () => ctx.slots.register(
          { name: 'sidebar.panellist', id: PANEL, order: 30, label: () => '即刻出发' },
          (owner) => h(Mark, { size: owner && owner.size ? owner.size : 18 })
        ))
      },
    }
  },
})
