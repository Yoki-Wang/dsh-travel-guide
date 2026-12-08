# 即刻出发 · dsh-travel-guide

[中文](README.zh.md) | English

A [DeepSeek Harness](https://github.com/deepseek-ai) plugin that turns a rough trip idea into an **executable, day-by-day itinerary**, then prints it as an A4 PDF you can carry.

Built for domestic travel in mainland China, Hong Kong, Macao and Taiwan.

> 价格为估算，出行前请核实。The planner is a starting point for a human decision, not a booking engine.

## Why this exists

Travel advice on the internet is either an endless vlog recap or a list of "must-see spots". What you actually need at 6 a.m. on day three is a line that says: *leave at 07:30 because the drive is 2.5 hours, the pass closes in snow, tickets are ¥100 each, lunch costs about ¥60 a head, and tonight you sleep in town X.*

即刻出发 produces exactly that, one day at a time, and lets you fix any line before it goes on paper.

## The five steps

| Step | What you get |
| --- | --- |
| 1. 基础信息 | One page, four groups. **Where and when**: origin, destination, start/end date, exact days or a range. **Who and how you sleep**: men / women / children, couples, room count computed the PRD way (couples get their own room, same-sex pairs share). **How you go**: big transport (local / drive / flight / train), local transport (public / public+taxi / drive / charter), car fuel or EV range, camping nights and site preference, free-highway toggle. **Where you stay and who is travelling**: star rating and price ceiling with a priority switch, multi-select ages (senior / middle / youth / child), intensity, photo shoot, disposable items, free text. Only the destination is required. |
| 2. Skeleton | One plan for a fixed day count, two for a range. Per-leg distance, driving time, highest overnight altitude, the town you sleep in, warnings, and a call-out when a leg breaks your intensity cap or a senior night sits above 2500 m. |
| 3. Days | A ticket per day: departure time with a reason, weather, overnight altitude, transport with cost, attractions with ticket prices and visit length, meals with per-person cost, lodging with room count and why, what to carry, and a running day cost. Every line is editable; lock a day to protect it; confirm when it reads right. A timeline rail on the left shows each day's state. |
| 4. Packing | A grouped checklist plus the disposable items computed from your own choices (`days × people`). Checked state survives a reload, and the line strikes through as you tick. |
| 5. Summary | Total and per-person budget by category, travel reminders (ages, intensity, every night above 2500 m), a day-by-day table, and a print button that opens an A4 road book. |

### Crowd and intensity change the answers

- **老年 / 中年 / 青年 / 小孩** are multi-select; including 老年 caps the daily drive at 250 km, forbids late driving, and turns every night above 2500 m into a warning block with symptoms, what to do that night, and when to descend.
- **青年** biases toward student tickets, hostels and public transport; **小孩** lowers the default intensity; **上班族** keeps the itinerary inside a leave request.
- **休闲游 / 可紧可松 / 特种兵旅行** sets the daily distance and driving ceiling and the number of stops. When the ages and the intensity disagree, the ages win, and the page says which rule it applied.

### Look and feel

Monochrome and quiet, after the Tencent Hunyuan site: `#f9f9f9` paper, `#1a1a1a` ink, hairline borders, Inter / PingFang, tabular numbers. The only decorations are functional — the road-style progress rail, the ticket notches and `DAY 03` badge on each day, the confirmed stamp, and the 200 ms strike-through when you tick a packing item. All motion respects `prefers-reduced-motion`.

## Install

1. Copy or clone this directory somewhere on the machine that runs DeepSeek Harness.
2. Open **Plugins → Add plugin** in the Harness Web GUI and choose the `dsh-travel-guide` directory.
3. Enable the bundle. A **即刻出发** icon appears in the sidebar's panel row, beside Plugins and Schedules.
4. Click it. The page opens in the main panel, beside the conversation.

Requirements:

- A default model configured in **Settings → Models**. The plugin borrows it; there is no second API key.
- Network access for the weather lookup (open-meteo, no key). Without it, days still generate and the weather strip says why it is empty.

## How it works

```
Browser (client.js)                      Host (index.js)
┌─────────────────────────┐   fetch    ┌──────────────────────────────┐
│ main-panel page          │ ─────────► │ POST /travel-guide/api/*     │
│ 5-step wizard, print     │            │  /skeleton  /day  /packing   │
│ state in localStorage    │ ◄───────── │  /weather                    │
└─────────────────────────┘   JSON     └──────────────┬───────────────┘
                                                      │
                                    ctx.llm.stream ───┤ user's default model
                                    open-meteo ───────┤ free forecast API
```

- The page talks to its own package's host half over a local HTTP prefix route (`webServer.register`), so no RPC plumbing, no extra server, no iframe. It inherits the host theme, light/dark mode and layout.
- Generation runs through `ctx.llm.stream` with the user's default model, asking for strict JSON against a fixed schema. The host normalizes every field before the page sees it, and retries once when the model returns prose instead of JSON.
- Weather comes from [open-meteo](https://open-meteo.com) using coordinates supplied by the itinerary itself, with a geocoder fallback. Outside the ~16-day forecast window the plugin says so instead of inventing a forecast.
- Ticket, hotel and restaurant prices are model estimates. Every one is labelled, and the print sheet carries the disclaimer.

## API (for development)

The prefix route is `/travel-guide/api`. All generation routes are `POST` with a JSON body.

```bash
curl -s http://127.0.0.1:PORT/travel-guide/api/health

curl -s -X POST http://127.0.0.1:PORT/travel-guide/api/skeleton \
  -H 'content-type: application/json' \
  -d '{"brief":{"destination":"川西大环线","origin":"成都","startDate":"2026-12-20","daysMin":5,"daysMax":5,"peopleTotal":2,"peopleMale":1,"peopleFemale":1,"transport":"self-drive","fuel":"gas","budget":4000}}'

curl -s -X POST http://127.0.0.1:PORT/travel-guide/api/weather \
  -H 'content-type: application/json' \
  -d '{"city":"四姑娘山镇","date":"2026-12-16","lat":30.99,"lon":102.83}'
```

`PORT` is the port of your Harness Web GUI.

## Files

```
index.js              Host entry: registers the local API prefix
lib/routes.js         Route dispatch, POST body handling, sample trip read
lib/plan.js           Skeleton / day / packing generation + normalization
lib/prompts.js        Chinese prompts and JSON schemas
lib/llm.js            Model access, JSON repair, reasoning-budget fallback
lib/weather.js        open-meteo forecast + geocoding fallback
lib/brief.js          Brief normalization, room math, prompt summary
client.js             The whole page: wizard, editors, print sheet
locale/*.json         Plugin title and description for Plugin Manager
docs/DETAIL.md        The bundle's detail document
examples/sample-trip.json  A complete generated trip used by 载入示例 and 导入 JSON
scripts/render-check.mjs  Render smoke test: fails if any component leaves the panel blank
scripts/secret-scan.mjs  Fails when a tracked file contains a token-shaped string
.github/workflows/check.yml  Syntax, manifest, render and secret checks for pushes
```

## Sample trip

`examples/sample-trip.json` is a real, complete 5-day 川西大环线 itinerary generated by this plugin through its own API: route skeleton, five day cards, and the packing list. It is what the page looks like when everything is filled in.

Two ways to use it:

- Click **载入一份示例行程** on the first step. The page loads it straight from the package. Nothing is sent to the model.
- Or, on the last step, use **导入 JSON** and pick the file. A trip you exported earlier imports the same way.

## Data and privacy

Trip state lives in the browser's `localStorage` and can be exported as JSON. The plugin sends nothing anywhere except:

- the model request (to whatever provider your default model uses), and
- the forecast and geocoding lookups (open-meteo / Nominatim) with a city name and date.

No account, no telemetry, no key of its own.

## Limits

- Ticket prices, opening hours and restaurant prices are estimates; check them before you go.
- Weather is a forecast only within roughly 16 days.
- No booking, no live inventory, no embedded map, no multi-user editing. Flight/train lookup is not built in either; ask for it in the itinerary (the model will suggest times and prices, marked as estimates).
- The UI is Chinese-only for now; the plugin metadata ships in English and Chinese.

## Roadmap

- Day-level "swap this stop for a similar one" quick action.
- Optional Amap/Tencent key for real driving distance, tolls and charging stations.
- Share a read-only itinerary link.
- English UI.

## License

MIT. See [LICENSE](LICENSE).
