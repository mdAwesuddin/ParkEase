#!/usr/bin/env node
/**
 * Parqorbit Realistic Workload & Concurrency Load Test Script
 * Exercises discovery/PostGIS search, readiness probes, offers/coupons,
 * dynamic sitemap, and listing detail endpoints concurrently against a running
 * backend instance, reporting latency percentiles (p50, p95, p99), RPS, and errors.
 *
 * Usage:
 *   node backend/scripts/load-test.mjs --base-url http://127.0.0.1:4000 --concurrency 12 --requests 120
 */

const args = process.argv.slice(2)
function getArg(name, fallback) {
  const idx = args.indexOf(name)
  return idx >= 0 && args[idx + 1] ? args[idx + 1] : fallback
}

const BASE_URL = getArg('--base-url', 'http://127.0.0.1:4000').replace(/\/+$/, '')
const CONCURRENCY = Number(getArg('--concurrency', '12'))
const TOTAL_REQUESTS = Number(getArg('--requests', '120'))

function percentile(sorted, p) {
  if (sorted.length === 0) return 0
  const idx = Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))
  return Number(sorted[idx].toFixed(2))
}

async function runScenario(name, url, opts = {}) {
  const latencies = []
  let ok = 0
  let rateLimited = 0
  let failed = 0
  let completed = 0
  const startedAt = performance.now()

  async function worker() {
    while (true) {
      const current = completed++
      if (current >= TOTAL_REQUESTS) break
      const t0 = performance.now()
      try {
        const res = await fetch(url, opts)
        await res.text()
        const dt = performance.now() - t0
        latencies.push(dt)
        if (res.status >= 200 && res.status < 300) ok += 1
        else if (res.status === 429) rateLimited += 1
        else failed += 1
      } catch {
        latencies.push(performance.now() - t0)
        failed += 1
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()))
  const elapsedSec = (performance.now() - startedAt) / 1000
  latencies.sort((a, b) => a - b)

  return {
    name,
    requests: TOTAL_REQUESTS,
    concurrency: CONCURRENCY,
    ok,
    rateLimited,
    failed,
    rps: Number((TOTAL_REQUESTS / Math.max(0.001, elapsedSec)).toFixed(1)),
    p50Ms: percentile(latencies, 50),
    p95Ms: percentile(latencies, 95),
    p99Ms: percentile(latencies, 99),
  }
}

async function main() {
  console.log(`[load-test] Target=${BASE_URL} concurrency=${CONCURRENCY} requests/scenario=${TOTAL_REQUESTS}`)

  const scenarios = [
    { name: 'Health Readiness Probe (/health/ready)', url: `${BASE_URL}/health/ready` },
    {
      name: 'PostGIS Spatial Parking Search (/api/v1/parking/search)',
      url: `${BASE_URL}/api/v1/parking/search?lat=17.4401&lng=78.3489&radiusKm=15`,
    },
    { name: 'Public Offers & Coupons (/api/v1/coupons/available)', url: `${BASE_URL}/api/v1/coupons/available` },
    { name: 'Dynamic XML Sitemap (/api/v1/seo/sitemap.xml)', url: `${BASE_URL}/api/v1/seo/sitemap.xml` },
  ]

  const results = []
  for (const s of scenarios) {
    const r = await runScenario(s.name, s.url)
    results.push(r)
    console.log(
      `  • ${r.name}: ok=${r.ok}, 429=${r.rateLimited}, err=${r.failed}, rps=${r.rps}, p50=${r.p50Ms}ms, p95=${r.p95Ms}ms, p99=${r.p99Ms}ms`,
    )
  }

  const totalErrors = results.reduce((acc, r) => acc + r.failed, 0)
  if (totalErrors > 0) {
    console.error(`[load-test] FAILED with ${totalErrors} non-2xx/429 error(s).`)
    process.exit(1)
  }
  console.log('[load-test] PASS — zero unexpected 5xx/network failures across all scenarios.')
}

main().catch((err) => {
  console.error('[load-test] Fatal error:', err)
  process.exit(1)
})
