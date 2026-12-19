/**
 * Safe, non-destructive migration script for moving local development/staging
 * media uploads and private documents into S3-compatible object storage.
 *
 * - Verifies every uploaded object via HeadObject ContentLength before reporting success.
 * - NEVER deletes local files automatically.
 * - Supports --dry-run to inspect keys without uploading.
 *
 * Usage:
 *   npx tsx scripts/migrate-local-storage-to-s3.ts --dry-run
 *   npx tsx scripts/migrate-local-storage-to-s3.ts
 */
import 'dotenv/config'
import fs from 'node:fs/promises'
import path from 'node:path'
import { HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3'

const isDryRun = process.argv.includes('--dry-run')

async function walkFiles(dir: string, baseDir = dir): Promise<Array<{ fullPath: string; key: string }>> {
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => [])
  const out: Array<{ fullPath: string; key: string }> = []
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      out.push(...(await walkFiles(fullPath, baseDir)))
    } else if (entry.isFile()) {
      const rel = path.relative(baseDir, fullPath).split(path.sep).join('/')
      out.push({ fullPath, key: rel })
    }
  }
  return out
}

function guessContentType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase()
  switch (ext) {
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg'
    case '.png':
      return 'image/png'
    case '.webp':
      return 'image/webp'
    case '.pdf':
      return 'application/pdf'
    default:
      return 'application/octet-stream'
  }
}

async function migrateDirectory(params: {
  client: S3Client
  localDir: string
  bucket: string
  isPrivate: boolean
}) {
  const files = await walkFiles(params.localDir)
  console.log(`[migrate] Scanning ${params.localDir} -> s3://${params.bucket} (${files.length} file(s))`)

  let uploaded = 0
  let verified = 0
  for (const file of files) {
    const buffer = await fs.readFile(file.fullPath)
    if (isDryRun) {
      console.log(`  [dry-run] Would upload ${file.key} (${buffer.length} bytes)`)
      continue
    }

    await params.client.send(
      new PutObjectCommand({
        Bucket: params.bucket,
        Key: file.key,
        Body: buffer,
        ContentType: guessContentType(file.fullPath),
        ...(params.isPrivate
          ? {
              ServerSideEncryption: 'AES256',
              CacheControl: 'private, no-store, max-age=0',
            }
          : {
              CacheControl: 'public, max-age=31536000, immutable',
            }),
      }),
    )
    uploaded += 1

    const head = await params.client.send(
      new HeadObjectCommand({
        Bucket: params.bucket,
        Key: file.key,
      }),
    )
    if (head.ContentLength !== buffer.length) {
      throw new Error(
        `Integrity mismatch for ${file.key}: expected ${buffer.length} bytes, S3 reported ${head.ContentLength}`,
      )
    }
    verified += 1
  }

  console.log(
    `[migrate] Completed ${params.bucket}: uploaded=${uploaded}, verified=${verified}, localFilesRetained=${files.length}`,
  )
}

async function main() {
  const region = process.env.S3_REGION
  const publicBucket = process.env.S3_PUBLIC_BUCKET
  const privateBucket = process.env.S3_PRIVATE_BUCKET

  if (!region || !publicBucket || !privateBucket) {
    throw new Error('S3_REGION, S3_PUBLIC_BUCKET, and S3_PRIVATE_BUCKET must be set.')
  }

  const client = new S3Client({
    region,
    ...(process.env.S3_ENDPOINT ? { endpoint: process.env.S3_ENDPOINT } : {}),
    ...(process.env.S3_FORCE_PATH_STYLE === 'true' ? { forcePathStyle: true } : {}),
    ...(process.env.S3_ACCESS_KEY_ID && process.env.S3_SECRET_ACCESS_KEY
      ? {
          credentials: {
            accessKeyId: process.env.S3_ACCESS_KEY_ID,
            secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
          },
        }
      : {}),
  })

  const publicDir = path.resolve(process.cwd(), process.env.UPLOAD_DIR || 'uploads')
  const privateDir = path.resolve(process.cwd(), process.env.PRIVATE_UPLOAD_DIR || 'private-storage')

  await migrateDirectory({ client, localDir: publicDir, bucket: publicBucket, isPrivate: false })
  await migrateDirectory({ client, localDir: privateDir, bucket: privateBucket, isPrivate: true })
  console.log('[migrate] Done. Local files were preserved intact; remove them manually only after full verification.')
}

main().catch((err) => {
  console.error('[migrate] Failed:', err instanceof Error ? err.message : err)
  process.exit(1)
})
