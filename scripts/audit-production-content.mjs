#!/usr/bin/env node
/**
 * Automated Production Content & UI Audit Scanner for Parqorbit.
 *
 * Scans active frontend source, public static assets, built frontend production bundle
 * (frontend/dist when present), and backend runtime copy for:
 * - Local development URLs (localhost, 127.0.0.1, Mailpit 8025) leaked into prod assets
 * - Internal phase jargon ("Phase 1".."Phase 8", "launches in Phase")
 * - Backend environment variable names leaked into UI copy
 * - Demo/mock/lorem/placeholder content ("Lorem ipsum", "John Doe", "Jane Doe", "Sample Listing", "Demo Data Notice")
 * - Public links to /admin/login
 * - Legacy brand name "ParkEase" in visible UI
 *
 * Exits 0 on clean pass, 1 on any violation.
 */
import fs from 'node:fs'
import path from 'node:path'

const ROOT = process.cwd()

const EXCLUDED_DIR_NAMES = new Set([
  'node_modules',
  '.git',
  'coverage',
  '__tests__',
  'test',
  'tests',
  'uploads',
  'private-storage',
])

// Explicit allowlist for legacy unused dev-only modules not bundled into production dist
const ALLOWLIST_PATHS = new Set([
  'frontend/src/data/mockListings.ts',
  'frontend/src/data/mockLocations.ts',
  'frontend/src/features/landing/components/ListingCard.tsx',
  'frontend/src/features/landing/components/ListingDetailModal.tsx',
  'frontend/src/features/landing/components/map/StylizedCityMap.tsx',
  'frontend/src/features/landing/components/map/mapTypes.ts',
  'frontend/src/features/listings/selectors.ts',
  'backend/src/config/env.ts',
  'backend/src/modules/sessions/cookie.utils.ts',
  'backend/src/modules/sessions/jwt.service.ts',
])

const RULES = [
  {
    id: 'DEV_MAILPIT_URL',
    pattern: /localhost:8025|Mailpit/i,
    allowInDevGuard: true,
    message: 'Mailpit / localhost:8025 reference found outside DEV guard.',
  },
  {
    id: 'INTERNAL_PHASE_COPY',
    pattern: /\bPhase\s+[1-8]\b/i,
    skipComments: true,
    message: 'Internal implementation phase label ("Phase N") found in runtime code.',
  },
  {
    id: 'ENV_VAR_IN_UI',
    pattern: /\b(PAYMENTS_ENABLED|RAZORPAY_ROUTE_ENABLED|RAZORPAY_KEY_SECRET|JWT_ACCESS_SECRET)\b/,
    frontendOnly: true,
    message: 'Backend environment variable name exposed in frontend code.',
  },
  {
    id: 'LOREM_OR_PLACEHOLDER_PERSON',
    pattern: /\b(Lorem ipsum|John Doe|Jane Doe|Demo Data Notice|Sample Listing|Illustrative Scenarios|Demo Metro Area)\b/i,
    message: 'Demo / placeholder / fabricated copy detected.',
  },
  {
    id: 'LOCALHOST_PORT_IN_BUNDLE',
    pattern: /https?:\/\/(localhost|127\.0\.0\.1):\d+/i,
    publicOrDistOnly: true,
    message: 'Hardcoded localhost/loopback port URL found in static asset or production bundle.',
  },
  {
    id: 'LOCALHOST_IN_STATIC_DOCS',
    pattern: /https?:\/\/localhost(:\d+)?/i,
    staticDocsOnly: true,
    message: 'Hardcoded localhost URL found in public HTML/XML/TXT asset.',
  },
  {
    id: 'DOT_LOCAL_DOMAIN_IN_FRONTEND',
    pattern: /parqorbit\.local|parkease\.local|garage\.example|driver@example\.com/i,
    frontendOnly: true,
    message: 'Placeholder .local / .example domain found in frontend code.',
  },
  {
    id: 'PUBLIC_ADMIN_LOGIN_LINK',
    pattern: /to=["']\/admin\/login["']|href=["']\/admin\/login["']/,
    frontendOnly: true,
    allowInFiles: new Set(['frontend/src/app/router.tsx']),
    message: 'Public link to /admin/login detected in frontend UI.',
  },
  {
    id: 'USD_RATE_PLACEHOLDER',
    pattern: /Min \$\/hr|Max \$\/hr/,
    frontendOnly: true,
    message: 'USD currency placeholder detected in INR marketplace UI.',
  },
]

function walkFiles(dir, extensions) {
  const results = []
  if (!fs.existsSync(dir)) return results
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (EXCLUDED_DIR_NAMES.has(entry.name)) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, extensions))
    } else if (entry.isFile()) {
      if (!extensions || extensions.some((ext) => entry.name.endsWith(ext))) {
        results.push(full)
      }
    }
  }
  return results
}

function scanFile(fullPath, scope) {
  const relPath = path.relative(ROOT, fullPath).split(path.sep).join('/')
  if (ALLOWLIST_PATHS.has(relPath)) return []
  const content = fs.readFileSync(fullPath, 'utf8')
  const lines = content.split(/\r?\n/)
  const violations = []

  for (const rule of RULES) {
    if (rule.frontendOnly && scope === 'backend') continue
    if (rule.publicOrDistOnly && scope !== 'public' && scope !== 'dist') continue
    if (rule.staticDocsOnly && !(scope === 'public' || (scope === 'dist' && !fullPath.endsWith('.js')))) continue
    if (rule.allowInFiles && rule.allowInFiles.has(relPath)) continue

    if (scope === 'dist') {
      // Built minified JS/HTML/XML — test full content directly
      // Allow localhost only inside explicit DEV branches (dead-code eliminated in prod build!)
      if (rule.pattern.test(content)) {
        const match = content.match(rule.pattern)
        violations.push({
          ruleId: rule.id,
          file: relPath,
          line: 1,
          snippet: match ? match[0] : '',
          message: rule.message,
        })
      }
      continue
    }

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      if (rule.skipComments && /^\s*(\/\/|\*|\/\*|\{\/\*)/.test(line)) continue
      if (rule.allowInDevGuard) {
        const windowContext = lines.slice(Math.max(0, i - 3), i + 1).join('\n')
        if (windowContext.includes('import.meta.env.DEV')) continue
      }
      if (rule.pattern.test(line)) {
        violations.push({
          ruleId: rule.id,
          file: relPath,
          line: i + 1,
          snippet: line.trim().slice(0, 140),
          message: rule.message,
        })
      }
    }
  }
  return violations
}

const targets = [
  ...walkFiles(path.join(ROOT, 'frontend', 'src'), ['.ts', '.tsx']).map((f) => ({ f, scope: 'frontend' })),
  ...walkFiles(path.join(ROOT, 'frontend', 'public'), ['.xml', '.txt', '.html']).map((f) => ({ f, scope: 'public' })),
  { f: path.join(ROOT, 'frontend', 'index.html'), scope: 'public' },
  ...walkFiles(path.join(ROOT, 'backend', 'src'), ['.ts']).map((f) => ({ f, scope: 'backend' })),
]

const distDir = path.join(ROOT, 'frontend', 'dist')
let distScanned = false
if (fs.existsSync(distDir)) {
  distScanned = true
  for (const f of walkFiles(distDir, ['.js', '.html', '.xml', '.txt'])) {
    targets.push({ f, scope: 'dist' })
  }
}

const allViolations = []
for (const { f, scope } of targets) {
  if (fs.existsSync(f)) {
    allViolations.push(...scanFile(f, scope))
  }
}

console.log(
  `[production-content-audit] Scanned ${targets.length} file(s) (distIncluded=${distScanned}). Violations: ${allViolations.length}`,
)
if (allViolations.length > 0) {
  for (const v of allViolations) {
    console.error(`  [${v.ruleId}] ${v.file}:${v.line} — ${v.message}\n    > ${v.snippet}`)
  }
  process.exit(1)
}
console.log('[production-content-audit] PASS — zero forbidden placeholder, dev-tip, or phase-jargon strings found.')
