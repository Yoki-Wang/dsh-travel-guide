# 即刻出发 · Set off now

**即刻出发** is a DeepSeek Harness plugin that turns a rough trip idea into an executable, day-by-day itinerary, then prints it as an A4 PDF you can carry.

It is built for domestic travel in mainland China, Hong Kong, Macao and Taiwan.

## What it does

1. **Collects only what changes the plan.** One page, four groups: where and when; who and how many rooms (couples and same-sex pairing follow the PRD rule); how you travel (big transport, local transport, fuel or EV range, camping nights and site preference, free-highway toggle); and where you stay (stars, price ceiling, conflict priority) plus ages (senior / middle / youth / child), intensity, photo shoot and disposable items. Only the destination is required.
2. **Proposes a route skeleton first.** For a day range it offers a tighter plan and a more comfortable one, each with per-leg distance, driving time, the highest overnight altitude, the town you sleep in, and warnings that actually matter. It calls out legs over your intensity cap and senior nights above 2500 m.
3. **Builds each day separately.** Departure time with a reason, the day's weather (from open-meteo), the overnight altitude, the least-detour transport with its cost, attractions with ticket prices and visit length, restaurants with per-person cost, lodging with room count and why it is there, and what to carry that day.
4. **Lets you edit day by day.** A timeline on the left, a ticket-shaped card on the right. Rewrite any line, lock a day so batch regeneration leaves it alone, confirm when it reads right.
5. **Prints a clean edition.** One click opens an A4 road book: route table, per-day sections, travel reminders, packing, budget and the estimate disclaimer. A trip also exports as JSON and imports back the same way.

**Ages and intensity are first-class inputs.** Senior age caps the driving at 250 km, forbids late driving and turns any night above 2500 m into a warning block with symptoms, what to do that night, when to descend and the nearest hospital. Youth biases toward student tickets and public transport; children lower the default intensity. Intensity sets the daily distance and driving ceiling; when ages and intensity disagree, the ages win and the page says which rule it applied.

**Look.** Monochrome after the Tencent Hunyuan site: `#f9f9f9` paper, `#1a1a1a` ink, hairline borders, Inter / PingFang, tabular numbers, and motion only where it carries meaning — the road-style progress rail, ticket notches, the confirmed stamp, the packing strike-through.

Not sure where to start? **载入一份示例行程** on the first step loads a complete 5-day 川西大环线 itinerary from the package, without calling the model.

## Where it lives

A full page in the main panel, opened from the **即刻出发** icon in the sidebar's panel row, beside Plugins and Schedules. No iframe, no second server: it uses the host theme, light/dark mode and locale.

## Requirements

- A configured default model in **Settings → Models**. The plugin uses it; no extra API key.
- Network access for the weather lookup (open-meteo, no key). Generation still works without it, with the weather strip marked unavailable.

## Limits

- Ticket prices, opening hours and restaurant prices are model estimates unless marked otherwise. Every price carries an estimate badge, and the printed sheet says so.
- Weather is a forecast only within roughly 16 days; later dates are marked unavailable rather than invented.
- No booking, no live inventory, no embedded map, no multi-user collaboration.
- The itinerary is a starting point for a human decision. Check opening hours and prices before you go.

## Data

Trip state stays in the browser (`localStorage`), and can be exported as JSON. Nothing is uploaded by this plugin; only the model call and the weather lookup leave the machine.

## License

MIT. See [LICENSE](LICENSE).
