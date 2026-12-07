# 即刻出发 · Set off now

**即刻出发** is a DeepSeek Harness plugin that turns a rough trip idea into an executable, day-by-day itinerary, then prints it as an A4 PDF you can carry.

It is built for domestic travel in mainland China, Hong Kong, Macao and Taiwan.

## What it does

1. **Collects only what changes the plan.** Destination, start date, day count, headcount (with a male/female split so room counts are right), self-drive or public transport, EV range or fuel car, camping or sleeping in the car, lodging stars versus price ceiling, per-person budget, **who is travelling** (students, workers, seniors) and **how hard the trip should be** (relaxed, balanced, packed), plus the small stuff: disposable underwear, socks, alcohol wipes, a disposable mattress.
2. **Proposes a route skeleton first.** For a day range it offers a tighter plan and a more comfortable one, each with per-leg distance, driving time, the highest overnight altitude, the town you sleep in, and warnings that actually matter: seasonal closures, permits, altitude, holiday traffic.
3. **Builds each day separately.** Departure time with a reason, the day's weather (from open-meteo), the day's overnight altitude, the least-detour transport with its cost, attractions with ticket prices and visit length, restaurants with per-person cost, lodging with room count and why it is there, and what to carry that day.
4. **Lets you edit day by day.** Rewrite a day, swap a stop, delete a row, edit any price, or lock a day so a later batch regeneration leaves it alone. Nothing leaves the page until every day is confirmed.
5. **Prints a clean edition.** One click opens a print-ready sheet: route overview, per-day sections, an explicit travel-reminder block, packing list, budget summary, and an estimate disclaimer. Use the browser's "Save as PDF". A trip exports as JSON and imports back the same way.

**Crowd and intensity are first-class inputs, not flavour text.** Students get student-ticket, hostel and public-transport bias; workers get fewer hotel changes and a schedule that fits a leave request; seniors cap the driving at 250 km a day, avoid consecutive nights above 2500 m, and get a per-day altitude warning with symptoms, an evacuation point and the nearest hospital. Picking senior plus packed tells you up front that the senior limits win.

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
