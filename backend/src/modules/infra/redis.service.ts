import crypto from 'node:crypto'
import { Redis, type RedisOptions } from 'ioredis'
import type { AppEnv } from '../../config/env.js'
import { logger } from '../../utils/logger.js'

export interface DistributedLockHandle {
  key: string
  token: string
  release: () => Promise<boolean>
}

export interface RedisHealthStatus {
  enabled: boolean
  status: 'disabled' | 'connected' | 'disconnected'
  latencyMs?: number
}

const RELEASE_LOCK_LUA = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
else
  return 0
end
`

const INCREMENT_WINDOW_LUA = `
local current = redis.call("INCR", KEYS[1])
if current == 1 then
  redis.call("PEXPIRE", KEYS[1], ARGV[1])
end
local ttl = redis.call("PTTL", KEYS[1])
if ttl < 0 then
  redis.call("PEXPIRE", KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
return {current, ttl}
`

function sanitizeRedisUrlForLog(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl)
    if (parsed.password) {
      parsed.password = '***'
    }
    return parsed.toString()
  } catch {
    return '[invalid-redis-url]'
  }
}

/**
 * Managed Redis client service supporting distributed rate limiting,
 * Socket.IO cross-instance pub/sub, response caching, notification deduplication,
 * and distributed locks with safe degraded-mode behavior on outages.
 */
export class RedisService {
  private readonly config: AppEnv
  private readonly keyPrefix: string
  private client: Redis | null = null
  private extraClients: Redis[] = []
  private connected = false
  private closed = false

  constructor(config: AppEnv) {
    this.config = config
    const prefix = config.REDIS_KEY_PREFIX.trim()
    this.keyPrefix = prefix.endsWith(':') ? prefix : `${prefix}:`
  }

  isEnabled(): boolean {
    return this.config.REDIS_ENABLED && Boolean(this.config.REDIS_URL)
  }

  isConnected(): boolean {
    return this.connected && this.client !== null && this.client.status === 'ready'
  }

  prefixKey(key: string): string {
    return `${this.keyPrefix}${key}`
  }

  private buildOptions(label: string): RedisOptions {
    const useTls = this.config.REDIS_TLS || this.config.REDIS_URL.startsWith('rediss://')
    return {
      lazyConnect: true,
      enableReadyCheck: true,
      maxRetriesPerRequest: 2,
      connectTimeout: 5000,
      commandTimeout: 3000,
      retryStrategy: (times) => {
        if (this.closed) return null
        // Bounded exponential backoff capped at 5s so outages recover without log storms
        return Math.min(times * 250, 5000)
      },
      ...(useTls ? { tls: { rejectUnauthorized: this.config.NODE_ENV === 'production' } } : {}),
      connectionName: `parqorbit-${label}`,
    }
  }

  private attachLifecycleListeners(instance: Redis, label: string): void {
    instance.on('ready', () => {
      if (label === 'primary') {
        this.connected = true
      }
      logger.info('Redis client ready', {
        label,
        target: sanitizeRedisUrlForLog(this.config.REDIS_URL),
      })
    })
    instance.on('close', () => {
      if (label === 'primary') {
        this.connected = false
      }
    })
    instance.on('error', (error) => {
      if (label === 'primary') {
        this.connected = false
      }
      logger.warn('Redis client error', {
        label,
        errorMessage: error.message,
      })
    })
  }

  async connect(): Promise<boolean> {
    if (!this.isEnabled()) {
      return false
    }
    if (this.client && this.client.status === 'ready') {
      this.connected = true
      return true
    }

    if (!this.client) {
      this.client = new Redis(this.config.REDIS_URL, this.buildOptions('primary'))
      this.attachLifecycleListeners(this.client, 'primary')
    }

    try {
      await this.client.connect()
      await this.client.ping()
      this.connected = true
      return true
    } catch (error) {
      this.connected = false
      logger.warn('Redis initial connection failed; operating in degraded local fallback mode', {
        errorMessage: error instanceof Error ? error.message : 'Unknown error',
      })
      return false
    }
  }

  getClient(): Redis | null {
    return this.client
  }

  async createDuplicateClient(label: string): Promise<Redis | null> {
    if (!this.isEnabled()) return null
    const dup = new Redis(this.config.REDIS_URL, this.buildOptions(label))
    this.attachLifecycleListeners(dup, label)
    try {
      await dup.connect()
      this.extraClients.push(dup)
      return dup
    } catch (error) {
      logger.warn('Failed to connect duplicate Redis client', {
        label,
        errorMessage: error instanceof Error ? error.message : 'Unknown error',
      })
      dup.disconnect()
      return null
    }
  }

  async ping(): Promise<RedisHealthStatus> {
    if (!this.isEnabled()) {
      return { enabled: false, status: 'disabled' }
    }
    if (!this.client) {
      return { enabled: true, status: 'disconnected' }
    }
    const start = Date.now()
    try {
      const pong = await this.client.ping()
      const ok = pong === 'PONG'
      this.connected = ok
      return {
        enabled: true,
        status: ok ? 'connected' : 'disconnected',
        latencyMs: Date.now() - start,
      }
    } catch {
      this.connected = false
      return { enabled: true, status: 'disconnected' }
    }
  }

  async getJson<T>(key: string): Promise<T | null> {
    if (!this.isConnected() || !this.client) return null
    try {
      const raw = await this.client.get(this.prefixKey(key))
      if (!raw) return null
      return JSON.parse(raw) as T
    } catch {
      return null
    }
  }

  async setJson(key: string, value: unknown, ttlSeconds: number): Promise<boolean> {
    if (!this.isConnected() || !this.client) return false
    try {
      const payload = JSON.stringify(value)
      await this.client.set(this.prefixKey(key), payload, 'EX', Math.max(1, Math.round(ttlSeconds)))
      return true
    } catch {
      return false
    }
  }

  async setNxWithTtl(key: string, value: string, ttlMs: number): Promise<boolean | null> {
    if (!this.isConnected() || !this.client) return null
    try {
      const res = await this.client.set(
        this.prefixKey(key),
        value,
        'PX',
        Math.max(100, Math.round(ttlMs)),
        'NX',
      )
      return res === 'OK'
    } catch {
      return null
    }
  }

  async acquireLock(lockName: string, ttlMs: number): Promise<DistributedLockHandle | null> {
    if (!this.isConnected() || !this.client) return null
    const fullKey = this.prefixKey(`lock:${lockName}`)
    const token = crypto.randomUUID()
    try {
      const res = await this.client.set(fullKey, token, 'PX', Math.max(500, Math.round(ttlMs)), 'NX')
      if (res !== 'OK') {
        return null
      }
      const client = this.client
      return {
        key: fullKey,
        token,
        release: async () => {
          try {
            const released = await client.eval(RELEASE_LOCK_LUA, 1, fullKey, token)
            return Number(released) === 1
          } catch {
            return false
          }
        },
      }
    } catch {
      return null
    }
  }

  async incrementRateLimitWindow(
    key: string,
    windowMs: number,
  ): Promise<{ totalHits: number; ttlMs: number } | null> {
    if (!this.isConnected() || !this.client) return null
    try {
      const result = (await this.client.eval(
        INCREMENT_WINDOW_LUA,
        1,
        this.prefixKey(`rl:${key}`),
        String(Math.max(1000, Math.round(windowMs))),
      )) as [number | string, number | string]
      return {
        totalHits: Number(result[0]),
        ttlMs: Math.max(1, Number(result[1])),
      }
    } catch {
      return null
    }
  }

  async decrementKey(key: string): Promise<void> {
    if (!this.isConnected() || !this.client) return
    try {
      await this.client.decr(this.prefixKey(`rl:${key}`))
    } catch {
      // Non-fatal during degraded mode
    }
  }

  async deleteKey(key: string): Promise<void> {
    if (!this.isConnected() || !this.client) return
    try {
      await this.client.del(this.prefixKey(`rl:${key}`))
    } catch {
      // Non-fatal
    }
  }

  async close(): Promise<void> {
    this.closed = true
    this.connected = false

    const clients = [...this.extraClients, ...(this.client ? [this.client] : [])]
    this.extraClients = []
    this.client = null

    await Promise.allSettled(
      clients.map(async (c) => {
        try {
          if (c.status === 'ready' || c.status === 'connect') {
            await c.quit()
          } else {
            c.disconnect()
          }
        } catch {
          c.disconnect()
        }
      }),
    )
  }
}
