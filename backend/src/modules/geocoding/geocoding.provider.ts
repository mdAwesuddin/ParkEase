export interface GeocodingResult {
  displayName: string
  latitude: number
  longitude: number
  city?: string
  state?: string
  country?: string
  source: 'nominatim' | 'cache' | 'fallback'
}

/**
 * Replaceable server-side geocoding provider abstraction.
 * Keeps browser clients off direct third-party Nominatim endpoints and isolates
 * caching, rate limiting, and graceful offline fallbacks.
 */
export interface GeocodingProvider {
  searchDestination(query: string): Promise<GeocodingResult[]>
}

interface CacheEntry {
  results: GeocodingResult[]
  expiresAt: number
}

interface NominatimRawItem {
  display_name?: string
  lat?: string
  lon?: string
  address?: {
    city?: string
    town?: string
    village?: string
    state?: string
    country?: string
  }
}

export class NominatimGeocodingProvider implements GeocodingProvider {
  private readonly baseUrl: string
  private readonly userAgent: string
  private readonly enabled: boolean
  private readonly cacheTtlMs: number
  private readonly minIntervalMs: number
  private readonly cache = new Map<string, CacheEntry>()
  private lastRequestAt = 0

  constructor(options: {
    baseUrl: string
    userAgent: string
    enabled?: boolean
    cacheTtlMs?: number
    minIntervalMs?: number
  }) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, '')
    this.userAgent = options.userAgent
    this.enabled = options.enabled ?? true
    this.cacheTtlMs = options.cacheTtlMs ?? 15 * 60 * 1000
    this.minIntervalMs = options.minIntervalMs ?? 1100
  }

  async searchDestination(rawQuery: string): Promise<GeocodingResult[]> {
    const query = rawQuery.trim()
    if (query.length < 2) return []

    const cacheKey = query.toLowerCase()
    const now = Date.now()
    const cached = this.cache.get(cacheKey)
    if (cached && cached.expiresAt > now) {
      return cached.results.map((item) => ({ ...item, source: 'cache' as const }))
    }

    if (!this.enabled) {
      return []
    }

    // Respect Nominatim usage policy (max 1 req/sec)
    const elapsed = now - this.lastRequestAt
    if (elapsed < this.minIntervalMs && this.lastRequestAt > 0) {
      await new Promise((resolve) => setTimeout(resolve, this.minIntervalMs - elapsed))
    }
    this.lastRequestAt = Date.now()

    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), 4000)

    try {
      const url = new URL(`${this.baseUrl}/search`)
      url.searchParams.set('q', query)
      url.searchParams.set('format', 'jsonv2')
      url.searchParams.set('addressdetails', '1')
      url.searchParams.set('limit', '5')

      const response = await fetch(url.toString(), {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': this.userAgent,
        },
        signal: controller.signal,
      })

      if (!response.ok) {
        return []
      }

      const payload = (await response.json()) as unknown
      if (!Array.isArray(payload)) {
        return []
      }

      const results: GeocodingResult[] = []
      for (const item of payload as NominatimRawItem[]) {
        const lat = Number(item.lat)
        const lon = Number(item.lon)
        if (!Number.isFinite(lat) || !Number.isFinite(lon) || !item.display_name) {
          continue
        }
        results.push({
          displayName: item.display_name,
          latitude: lat,
          longitude: lon,
          city: item.address?.city ?? item.address?.town ?? item.address?.village,
          state: item.address?.state,
          country: item.address?.country,
          source: 'nominatim',
        })
      }

      // Bounded LRU eviction
      if (this.cache.size >= 250) {
        const firstKey = this.cache.keys().next().value
        if (firstKey) this.cache.delete(firstKey)
      }
      this.cache.set(cacheKey, { results, expiresAt: Date.now() + this.cacheTtlMs })

      return results
    } catch {
      // Graceful fallback when network or Nominatim is unavailable; callers can still match DB text
      return []
    } finally {
      clearTimeout(timeout)
    }
  }
}
