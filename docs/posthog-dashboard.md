# Starter PostHog dashboard

A first dashboard for the play statistics (README.md, "Play statistics"). In PostHog: **Dashboards**, **New
dashboard**, name it "Empire of the Infantry", then add each insight below with **Add insight**. The SQL ones are
**SQL** insights (Product analytics, New insight, SQL); paste the query and pick the chart type given.

Every match sends one `match ended` event (from the page in single player, from the game server online), so counts of
`match ended` are counts of matches. `player match ended` is the same match seen by each online player.

## 1. Matches a day, by mode (Trends)

Event `match ended`, total count, breakdown by `mode`, last 30 days, daily, stacked bars.

## 2. How long matches last (SQL, bar chart)

```sql
SELECT multiIf(m < 5, '0-5', m < 10, '5-10', m < 20, '10-20', m < 30, '20-30', m < 45, '30-45', '45+') AS minutes, count() AS matches
FROM (SELECT toFloat64OrNull(toString(properties.game_minutes)) AS m FROM events
      WHERE event = 'match ended' AND properties.end_reason != 'abandoned' AND timestamp > now() - INTERVAL 30 DAY)
GROUP BY minutes ORDER BY min(m)
```

## 3. Win rate by side and mode (SQL, table)

```sql
SELECT properties.mode AS mode, count() AS matches,
       round(countIf(properties.winner = 'west') / count() * 100) AS west_won_pct,
       round(countIf(properties.winner = 'east') / count() * 100) AS east_won_pct,
       round(countIf(properties.winner = 'none') / count() * 100) AS nobody_pct
FROM events
WHERE event = 'match ended' AND properties.end_reason NOT IN ('abandoned', 'server restart', 'server error')
  AND timestamp > now() - INTERVAL 30 DAY
GROUP BY mode ORDER BY matches DESC
```

In single player you are the west, so `west_won_pct` there is the player's win rate against the computer.

## 4. How matches end (Trends)

Event `match ended`, total count, breakdown by `end_reason`, pie chart. A big `abandoned` slice means players quit
mid-battle.

## 5. Most played maps (SQL, table)

```sql
SELECT properties.seed AS seed, count() AS matches, countIf(properties.winner = 'west') AS west_won,
       round(avg(toFloat64OrNull(toString(properties.game_minutes))), 1) AS average_minutes
FROM events WHERE event = 'match ended' AND timestamp > now() - INTERVAL 30 DAY
GROUP BY seed ORDER BY matches DESC LIMIT 20
```

Open the heat map of any of them in [heat-maps.html](https://kleinbs.github.io/GreatWar/heat-maps.html).

## 6. Players by country (Trends)

Event `game opened`, unique users, breakdown by `Country` (`$geoip_country_name`), world map chart.

## 7. Browsers and devices (Trends)

Event `game opened`, unique users, breakdown by `Browser`, pie chart. A second one broken down by `Device type`.

## 8. From opening the game to a finished match (Funnel)

Steps: `game opened` → `new battle screen opened` → `match started` → `match ended`, conversion window 1 day,
by unique users.

## 9. Play a friend funnel (Funnel)

Steps: `play a friend opened` → `room created` → `player match started` → `player match ended`. Add `invite opened`
→ `room joined` → `player match started` as a second funnel for the friend who was invited. `lobby abandoned` and
`game server unreachable` (Trends, count) show where it goes wrong.

## 10. How maps are picked (Trends)

Event `match started`, breakdown by `seed_source` (random, typed, saved, link, same map again).

## 11. Server health (Trends)

Events `player dropped`, `player rejoined`, `computer took over`, `server lag`, total count, daily. And `server
load`, property `concurrent_matches`, maximum, daily.

## 12. Errors (Trends)

Event `game error`, total count, breakdown by `message`, table.
