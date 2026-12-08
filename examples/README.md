# Sample trip

`sample-trip.json` is a complete trip document in the shape the page loads and saves (v2). It is the 5-day 川西大环线 demo you get from **载入示例行程**.

```json
{
  "stage": "summary",
  "basic": { "from": "成都", "to": "川西大环线", "start": "2026-12-20", "days": 5, "male": 1, "female": 1, "couples": 1, "big": "drive", "small": "drive", "car": "fuel", "star": 3, "priceCap": 400, "conflict": "price", "ages": ["middle"], "intensity": "balanced", "dis": {}, "other": "…" },
  "plans": [{ "label": "…", "days": 5, "maxAltitude": 3460, "route": [{ "day": 1, "from": "成都", "to": "康定", "km": 330, "hours": 4.5, "overnight": "康定" }] }],
  "planIndex": 0,
  "days": { "1": { "title": "…", "city": "康定", "altitude": 2560, "departure": {}, "transport": {}, "stops": [], "food": [], "stay": {}, "packing": [], "tips": [] } },
  "weather": {},
  "locks": {},
  "confirmed": { "1": true },
  "packing": { "groups": [] },
  "checked": {}
}
```

Weather is intentionally empty in the sample: a forecast for a fixed date would be wrong tomorrow. Open the sample and press **查天气** to fetch it for real.

Older documents that still have a `brief` field are read through a compatibility mapper, so an exported trip from the previous version still imports.

## Regenerate it

With the plugin enabled and the Harness Web GUI running, a small script outside the package can drive the API:

1. `POST /travel-guide/api/skeleton` with a `basic` object.
2. For every leg in `plans[0].route`, `POST /travel-guide/api/day` with `{ brief, plan, dayIndex }`.
3. `POST /travel-guide/api/packing` with `{ brief, plan }`.
4. Assemble the document above with `stage: "summary"` and every day confirmed.

Keep the sample under ~40 KB so the page stays instant.
