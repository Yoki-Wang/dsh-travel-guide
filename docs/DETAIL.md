# 即刻出发 · Set off now

**即刻出发** is a DeepSeek Harness plugin that turns a rough trip idea into an executable, day-by-day itinerary, then prints it as an A4 road book you can carry.

Built for domestic travel in mainland China, Hong Kong, Macao and Taiwan.

> Author / 版权人：**Yoki-Wang** · <ado_yoki@163.com>
> 优化需求和建议可直接联系作者。Feature requests and suggestions are welcome — contact the author directly.

Current version: **v0.5.0** (first production release).

## What it does

1. **Collects only what changes the plan.** Origin (auto-detected down to city / district, falling back to the destination), destination with **multi-destination support** (space / comma / 顿号, plus first-stop and last-stop pickers), start and end date (each with a *not decided yet* button), and the number of days.
2. **Validates before it plans.** Cities, provinces, region aliases (川渝 = 四川 + 重庆, 云贵川 = 云南 + 贵州 + 四川, 江浙沪 …) and 30+ built-in driving loops are recognised. Anything unresolved blocks the next step instead of producing nonsense. Past dates, out-of-range day counts and insufficient room capacity are rejected too.
3. **Generates for real.** `POST /travel-guide/api/generate` builds the route skeleton, then each day (two at a time), then the packing list, and enriches every day with a live forecast. Progress is pollable, the dialog shows which day is being written, and the request retries on connection loss.
4. **Prints a clean edition.** One click opens an A4 preview: cover, route overview, per-day tables (time / content / cost), merged packing list and the estimate disclaimer.
5. **Keeps your work.** Form state, generated itinerary and the current step live in `localStorage`; the 🏠 button next to the logo clears everything and reloads, so a new plugin version is picked up immediately.

## What makes it different

- **Mature driving routes** — 30+ loops (川西大环线 / 青甘大环线 / 川藏南线 / 独库公路 / 海南环岛 / 甘南川北 …), each with its cities and signature sights. Unknown route names are analysed online by the model and cached.
- **Ticket timing** — every ticketed sight says whether it must be booked days ahead, bought on site, or reserved free.
- **Destination-aware pricing** — the hotel reference price adapts to the destination's city tier instead of using one flat number.
- **Camping that follows the calendar** — camping nights are bound to the trip length (7 days ⇒ at most 5 camping nights); *都可以* hands the decision to the AI.
- **Room capacity check** — a double room holds 2 adults + 1 child; the page tells you when the configuration does not fit and can allocate rooms by headcount in one click.
- **Bundled typography** — Noto Sans SC (Source Han Sans) ships with the plugin, so the layout holds on machines without a Chinese font.

## Look

A warm, paper-like design system: cream background, glass cards, a single orange accent, a road-style progress rail with a small car, and a hero scene on the first screen. Every motion is functional and respects `prefers-reduced-motion`.

## Where it lives

A full page in the main panel, opened from the **即刻出发** icon in the sidebar's panel row. The host half serves the page, the bundled font and the JSON API; the UI itself lives in `web/app.html`.

## Requirements

- A configured default model in **Settings → Models**. The plugin borrows it; no extra API key.
- Network access for generation, weather and geocoding. Without it the plugin says what failed and keeps the sample trip visible.

## Limits

- Ticket prices, opening hours, hotel and restaurant prices are model estimates, labelled **（估算）** everywhere, including the printed sheet.
- Weather is only available within roughly 16 days of today.
- No booking, no live inventory, no map tiles; driving distance is estimated unless a map API key is added.
- Generation takes roughly 1–3 minutes depending on the model.
- The UI is Chinese-only for now; the plugin metadata ships in English and Chinese.

## Roadmap

- **Next version: a multilingual edition for foreign visitors travelling in China** — English UI and itineraries, plus payment / SIM / visa notes.
- Day-level "swap this stop for a similar one" action.
- Optional Amap / Tencent map key for real driving distance, tolls and charging stations.
- Share a read-only itinerary link.

## Feedback and contact

优化需求、路线补充、UI 建议，直接联系作者即可：

- **Author / 版权人：Yoki-Wang**
- **Email：ado_yoki@163.com**
- Issues: <https://github.com/Yoki-Wang/dsh-travel-guide/issues>

If a well-known driving route is missing, send the route name and its usual stops — it will be added.

## Data

Trip state stays in the browser (`localStorage`). Nothing is uploaded by this plugin; only the model call, the forecast / geocoding lookups and the IP-location lookup leave the machine.

## License

MIT. See [LICENSE](LICENSE).

Copyright © 2026 **Yoki-Wang** · <ado_yoki@163.com>
