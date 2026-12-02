# Atlas memory maintenance — December 2026

Scope: connection idle overhead, derived telemetry counts, and three redundant
telemetry indexes. No raw telemetry, catalog, account, party, or hosting records
are deleted or rewritten. Existing raw-event retention remains unchanged.

## Applied in Atlas

Removed the unused Search index `default` on `sample_mflix.movies` from Cluster0.
The sample documents remain. The application uses ordinary MongoDB queries and
`$text`, not Atlas Search. The removed definition can be recreated in Atlas:

```json
{"mappings":{"dynamic":true}}
```

It used `lucene.standard` for index/search analyzers, no explicit field mappings,
no stored source, no synonyms, and one partition. Before removal, the search
process used roughly 460–470 MiB per replica. Immediately after removal, the
Atlas host-memory charts fell by roughly 0.5 GiB on each node: the primary went
from about 1.9 GiB to 1.4 GiB, and secondaries from about 1.6 GiB to 1.1–1.2 GiB.
This is an initial observation, not a sustained-load or billing result.

## Application changes

- Each process still reuses one MongoClient. Its pool grows on demand to 20;
  `minPoolSize` is zero and idle application sockets expire after 120 seconds.
  Driver monitoring sockets remain. Keep measuring checkout latency as well as
  Atlas connections/memory; the previous idle floor was introduced to reduce
  handshake latency.
- One atomic rate-limit command replaces the ordinary two-command bucket path.
  The two telemetry buckets therefore use two commands rather than four. Limits,
  expiration, and concurrent admission remain enforced.
- Hourly telemetry maintenance fills missing UTC-day summaries more than 72h
  old. Events can arrive 48h late, so recent days always read the original rows.
  Each document contains hourly event/bot counts, not user identities. Empty
  days have explicit coverage; missing days fall back to raw reads. Partial-hour
  boundaries use raw rows for exact fractional timezone and rolling windows.
- The Analytics cards, date chart, event filter and simple telemetry period
  counts reuse summaries. Distinct-user/session and property-filtered reports
  retain their raw queries. Raw history stays authoritative. If older telemetry
  is deliberately corrected, rebuild the affected derived day summaries too.

## Narrow production maintenance

Run the **Telemetry maintenance** GitHub Action. Its default is preview-only.
With `apply=true` it creates only summary indexes/documents, verifies settled-day
counts against raw events with and without bots, and then removes only:

- `telemetryevents.event_1`, covered by `{event:1, createdAt:-1}`
- `telemetryevents.userId_1`, covered by `{userId:1, createdAt:-1}`
- `telemetryevents.isBot_1`, covered by `{isBot:1, createdAt:-1}`

Both indexes must be plain, non-unique, non-partial, non-sparse, non-TTL,
non-hidden and have matching collations. Coverage is rechecked before each
removal. Missing/different definitions are skipped. No blanket `syncIndexes`
or collection cleanup is used. These singles can be recreated with the original
field and ascending direction if rollback is necessary.

## Verification

Compare Atlas connections, MongoDB resident/cache memory, Search process memory,
and total system memory before/after under similar traffic. Check page response
times and `[db:slow-checkout]`/checkout failures. Avoid changing the cluster tier
until the new memory/latency trend is established. Summary storage is bounded to
100 days, and raw-history TTLs are untouched.
