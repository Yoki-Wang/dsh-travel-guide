# 即刻出发 · dsh-travel-guide

[中文](README.zh.md) | English

A [DeepSeek Harness](https://github.com/deepseek-ai) plugin that turns a rough trip idea into an **executable, day-by-day itinerary**, then prints it as an A4 road book you can carry.

Built for domestic travel in mainland China, Hong Kong, Macao and Taiwan.

> 价格为估算，出行前请核实。The planner is a starting point for a human decision, not a booking engine.

**Current version: `v0.5.1` (first production release)** — the page, the generation pipeline and the print sheet are now wired end to end, and you can actually plan a real trip with it.

## Screenshots

![Itinerary page](docs/screenshots/confirm.png)

*The generated itinerary: route at a glance, budget, and the per-day plan.*

![Print preview](docs/screenshots/print.png)

*The printable A4 road book: cover, route overview, every day, packing list.*

## What it does

You type a destination (a city, a province, a region or a well-known driving loop), answer four short steps, and the plugin generates a real itinerary on the fly: which road to take, when to leave, what to see, how much the tickets cost, what to eat, where to sleep, what the weather will be, and what to pack.

It is not a static demo. The 0.5.0 page calls the host's generation API and fills the itinerary with freshly generated content.

## The four steps + itinerary

| Step | What you fill in |
| --- | --- |
| 1. 基础信息 | Origin (auto-detected to city/district level, fallback = destination), destination **with multi-destination support** (space / comma / 顿号 separated, plus first-stop / last-stop pickers), start and end date (each with a **我还没想好** button), number of days |
| 2. 交通与露营 | Big transport (skipped automatically when origin = destination), **目的地出行方式**, fuel / EV / hybrid range, camping mode with multi-select camping sites, camping nights bound to the trip length (7 days ⇒ at most 5 camping nights), **都可以** options that hand the decision to the AI |
| 3. 住宿与同行 | Hotel star / price ceiling with a priority switch, **price reference that adapts to the destination's city tier**, travel ages (with **没想好** = no restriction), intensity, photo shoot, disposable items (with **我不带一次性用品**) |
| 4. 人数与房型 | **出行几人没想好** (defaults to 2 people), men / women / children, room configuration **validated against capacity** (a double room holds 2 adults + 1 child), one-click auto room allocation |

Then:

- **Itinerary page** — a 7:5 two-column overview (route at a glance + budget), a floating composer for changes, and one detailed table per day: weather, today's plan, today's food, lodging, and an hour-by-hour timeline with **time / content / cost** columns.
- **Print preview** — an A4 road book: cover, route overview, every day, packing list (merged by category), and a disclaimer.

## Highlights

- **Real generation** — `POST /travel-guide/api/generate` builds the route skeleton, then each day, then the packing list, then enriches every day with a live weather forecast. Progress is pollable (`/api/progress`) and the loading dialog shows which day is being written.
- **Mature driving routes** — 30+ built-in loops (川西大环线 / 青甘大环线 / 川藏南线 / 独库公路 / 海南环岛 / 甘南川北 …), each with its cities and signature sights. Unknown route names are analysed online by the model and cached.
- **Destination validation** — cities, provinces, region aliases (川渝 = 四川 + 重庆, 云贵川 = 云南 + 贵州 + 四川, 江浙沪 …) and route names are all accepted. Anything that cannot be resolved blocks the next step instead of silently producing nonsense.
- **Hot destinations** — the home page tries to fetch a live list from a travel site and falls back to a built-in list when the network is unavailable.
- **Ticket timing** — every ticketed sight says whether it must be booked days in advance, bought on site, or reserved for free.
- **Inputs are validated** — past dates are rejected, days must be 1–30, room capacity is checked, and the itinerary cannot be generated from empty or garbage destinations.
- **Nothing is lost** — form state, generated itinerary and the current step are persisted in `localStorage`; the 🏠 button next to the logo clears everything and reloads the page (so a new version is picked up).
- **Typography** — ships with Noto Sans SC (Source Han Sans) as a variable font, so the layout looks the same on machines without a Chinese font installed.

## Install

1. Copy or clone this directory somewhere on the machine that runs DeepSeek Harness.
2. Open **Plugins → Add plugin** in the Harness Web GUI and choose the `dsh-travel-guide` directory.
3. Enable the bundle. A **即刻出发** icon appears in the sidebar's panel row.
4. Click it. The page opens in the main panel.

Requirements:

- A default model configured in **Settings → Models**. The plugin borrows it; there is no second API key.
- Network access for generation, weather and geocoding. Without it the plugin says what failed and keeps the sample trip visible.

## How it works

```
Browser (client.js)                     Host (index.js + lib/)
┌──────────────────────────┐   fetch   ┌────────────────────────────────┐
│ iframe → /travel-guide/app│ ────────► │ POST /travel-guide/api/generate │
│ wizard, itinerary, print  │           │ GET  /health /progress /hot     │
│ state in localStorage     │ ◄──────── │      /route /validate /locate   │
└──────────────────────────┘   JSON    └───────────────┬────────────────┘
                                                        │
                                      ctx.llm.stream ───┤ user's default model
                                      open-meteo ───────┤ free forecast API
                                      Nominatim ────────┤ reverse geocoding
```

- `index.js` serves the page (`web/app.html`), the bundled font (`/travel-guide/fonts/*`) and the JSON API from the plugin's own host half — no extra server.
- `web/app.html` is the whole UI: design-system CSS, wizard, itinerary, print sheet and the request/AI dialog.
- Generation asks the model for strict JSON against a fixed schema; the host normalizes every field before the page sees it, and retries when the model returns invalid JSON.
- Weather comes from [open-meteo](https://open-meteo.com), with a built-in coordinate table for common small towns (康定 / 新都桥 / 丹巴 / 四姑娘山镇 …) and a geocoder fallback. Outside the ~16-day window it explains why instead of inventing a forecast.
- Ticket, hotel and restaurant prices are model estimates; the page and the print sheet both label them **（估算）**.

## API (for development)

Base prefix: `/travel-guide/api`.

```bash
curl -s http://127.0.0.1:PORT/travel-guide/api/health
curl -s http://127.0.0.1:PORT/travel-guide/api/hot
curl -s "http://127.0.0.1:PORT/travel-guide/api/validate?name=川渝"
curl -s "http://127.0.0.1:PORT/travel-guide/api/route?name=新疆环线"
curl -s "http://127.0.0.1:PORT/travel-guide/api/locate"
curl -s http://127.0.0.1:PORT/travel-guide/api/progress

curl -s -X POST http://127.0.0.1:PORT/travel-guide/api/generate \
  -H 'content-type: application/json' \
  -d '{"brief":{"destination":"川西小环线","origin":"成都","start":"2026-12-16","days":3,"male":1,"female":1,
"big":"drive","small":"drive","car":"fuel","fuelRange":600,"star":"三星","priceCap":380,"conflict":"price","ages":["中年","青年"],"intensity":"balanced"}}'
```

`PORT` is the port of your Harness Web GUI.

## Files

```
index.js                     Host entry: page, font and API routes
lib/routes.js                Route dispatch + generation/fetch orchestration
lib/plan.js                  Skeleton / day / packing generation + normalization
lib/prompts.js               Prompts and JSON schemas (destination hard constraints)
lib/llm.js                   Model access, JSON repair, reasoning-budget fallback
lib/weather.js               open-meteo forecast + coordinate table + geocoding
lib/brief.js                 Brief normalization, room math, prompt summary
client.js                    Client shell: registers the main-panel page
web/app.html                 The whole UI (design system, wizard, itinerary, print)
web/fonts/NotoSansSC-VF.ttf  Bundled variable font (Source Han Sans)
examples/sample-trip.json    Sample trip used by the demo/fallback
scripts/render-check.mjs     Render smoke test
scripts/secret-scan.mjs      Rejects token-shaped strings in tracked files
```

## Data and privacy

Trip state lives in the browser's `localStorage`. Nothing is uploaded except:

- the model request (to the provider of your default model), and
- forecast / geocoding / IP-location lookups (open-meteo, Nominatim, ipwho.is / pconline) with a city name, date or IP.

No account, no telemetry, no key of its own.

## Limits

- Ticket prices, opening hours and hotel/restaurant prices are **estimates**; verify before you go.
- Weather is only available within roughly 16 days of today.
- No booking, no live inventory, no map tiles. Driving distance is estimated unless you plug in a map API yourself.
- Generation takes roughly **1–3 minutes** depending on the model; the dialog shows progress and retries on connection loss.
- The UI is Chinese-only for now (the plugin metadata ships in English and Chinese).

## Roadmap

- **Next version: a multilingual edition for foreign visitors travelling in China** — English (and more) UI, international payment / SIM / visa notes, and itineraries written for travellers who do not read Chinese.
- Day-level "swap this stop for a similar one" action.
- Optional Amap / Tencent map key for real driving distance, tolls and charging stations.
- Share a read-only itinerary link.

## Feedback and feature requests

This plugin is built around real trip-planning habits, so feedback is genuinely welcome — including "this is not how I would plan it".

- Open an issue on [GitHub](https://github.com/Yoki-Wang/dsh-travel-guide/issues) with the destination, the step and a screenshot. Tell us **what you expected** and **what you got**.
- Or email the author directly: **ado_yoki@163.com**.
- If a well-known driving route is missing from the built-in list, send the route name and its usual stops — we will add it.
- Feature requests, complaints about the UI, and "AI planned something unreasonable" reports are all useful.

## License

MIT. See [LICENSE](LICENSE).

Copyright © 2026 **Yoki-Wang** · <ado_yoki@163.com>
