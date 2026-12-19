import { logger } from '../../utils/logger.js'
import type { RedisService } from './redis.service.js'

export interface ScheduledJobDefinition {
  name: string
  intervalMs: number
  lockTtlMs?: number
  handler: () => Promise<unknown>
}

export interface JobTelemetry {
  name: string
  intervalMs: number
  running: boolean
  runs: number
  successes: number
  failures: number
  skippedLocked: number
  lastRunAt: string | null
  lastDurationMs: number | null
  lastError: string | null
}

/**
 * Distributed-safe periodic background job runner.
 * - Uses Redis atomic locks when Redis is connected so multiple replicas never
 *   execute the same sweep concurrently.
 * - Uses in-process non-overlap guards so a slow tick never piles up on itself.
 * - Tracks in-flight job promises so graceful shutdown can drain active work cleanly.
 */
export class DistributedJobRunner {
  private readonly redis?: RedisService
  private readonly timers = new Map<string, NodeJS.Timeout>()
  private readonly telemetry = new Map<string, JobTelemetry>()
  private readonly inFlight = new Set<Promise<void>>()
  private stopped = false

  constructor(deps: { redis?: RedisService } = {}) {
    this.redis = deps.redis
  }

  register(job: ScheduledJobDefinition): void {
    if (this.timers.has(job.name)) {
      throw new Error(`Scheduled job "${job.name}" is already registered.`)
    }

    this.telemetry.set(job.name, {
      name: job.name,
      intervalMs: job.intervalMs,
      running: false,
      runs: 0,
      successes: 0,
      failures: 0,
      skippedLocked: 0,
      lastRunAt: null,
      lastDurationMs: null,
      lastError: null,
    })

    const timer = setInterval(() => {
      if (this.stopped) return
      const execution = this.runOnce(job)
      this.inFlight.add(execution)
      void execution.finally(() => {
        this.inFlight.delete(execution)
      })
    }, job.intervalMs)

    timer.unref()
    this.timers.set(job.name, timer)
  }

  async runOnce(job: ScheduledJobDefinition): Promise<void> {
    const stats = this.telemetry.get(job.name) ?? {
      name: job.name,
      intervalMs: job.intervalMs,
      running: false,
      runs: 0,
      successes: 0,
      failures: 0,
      skippedLocked: 0,
      lastRunAt: null,
      lastDurationMs: null,
      lastError: null,
    }
    this.telemetry.set(job.name, stats)

    if (stats.running || this.stopped) {
      stats.skippedLocked += 1
      return
    }

    let lockHandle: Awaited<ReturnType<RedisService['acquireLock']>> = null
    const lockTtlMs = job.lockTtlMs ?? Math.max(job.intervalMs - 1000, 15_000)

    if (this.redis?.isConnected()) {
      lockHandle = await this.redis.acquireLock(`job:${job.name}`, lockTtlMs)
      if (!lockHandle) {
        stats.skippedLocked += 1
        return
      }
    }

    stats.running = true
    stats.runs += 1
    const startedAt = Date.now()
    stats.lastRunAt = new Date(startedAt).toISOString()

    try {
      await job.handler()
      stats.successes += 1
      stats.lastError = null
    } catch (error) {
      stats.failures += 1
      stats.lastError = error instanceof Error ? error.message : 'Unknown job error'
      logger.error('Background job execution failed', {
        jobName: job.name,
        errorMessage: stats.lastError,
      })
    } finally {
      stats.running = false
      stats.lastDurationMs = Date.now() - startedAt
      if (lockHandle) {
        await lockHandle.release()
      }
    }
  }

  getTelemetry(): JobTelemetry[] {
    return Array.from(this.telemetry.values()).map((entry) => ({ ...entry }))
  }

  async stopAndDrain(timeoutMs = 10_000): Promise<void> {
    this.stopped = true
    for (const timer of this.timers.values()) {
      clearInterval(timer)
    }
    this.timers.clear()

    if (this.inFlight.size === 0) {
      return
    }

    logger.info('Draining in-flight background jobs', { count: this.inFlight.size })
    const allDone = Promise.allSettled(Array.from(this.inFlight))
    const timeout = new Promise<void>((resolve) => {
      const t = setTimeout(resolve, timeoutMs)
      t.unref()
    })
    await Promise.race([allDone, timeout])
  }
}
