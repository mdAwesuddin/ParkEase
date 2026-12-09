import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  LocalPrivateDiskStorageProvider,
  detectPrivateDocumentBinary,
  sanitizeDocumentFileName,
} from '../../src/modules/media/privateDocument.storage.js'
import { parseRequiredDocCategories } from '../../src/modules/trust-ops/trustOps.validators.js'
import { SAMPLE_JPEG_BUFFER, SAMPLE_PDF_BUFFER, SAMPLE_PNG_BUFFER } from '../helpers.js'

describe('Phase 6 Unit — Private Document Binary Validation & Storage Security', () => {
  it('detects valid PDF, PNG, and JPEG magic bytes and rejects forged scripts', () => {
    expect(detectPrivateDocumentBinary(SAMPLE_PDF_BUFFER)?.mimeType).toBe('application/pdf')
    expect(detectPrivateDocumentBinary(SAMPLE_PNG_BUFFER)?.mimeType).toBe('image/png')
    expect(detectPrivateDocumentBinary(SAMPLE_JPEG_BUFFER)?.mimeType).toBe('image/jpeg')

    const forged = Buffer.from('<script>alert(1)</script>not-a-pdf', 'utf8')
    expect(detectPrivateDocumentBinary(forged)).toBeNull()
  })

  it('rejects path traversal scope IDs, oversized files, and bad extensions', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'parqorbit-priv-unit-'))
    const storage = new LocalPrivateDiskStorageProvider(tmpDir)

    await expect(
      storage.savePrivateDocument({
        namespace: 'owner-documents',
        ownerScopeId: '../escape',
        buffer: SAMPLE_PDF_BUFFER,
        originalFileName: 'license.pdf',
        maxBytes: 1024 * 1024,
      }),
    ).rejects.toThrow(/Invalid document scope/i)

    await expect(
      storage.savePrivateDocument({
        namespace: 'owner-documents',
        ownerScopeId: 'owner-1',
        buffer: SAMPLE_PDF_BUFFER,
        originalFileName: 'shell.exe',
        maxBytes: 1024 * 1024,
      }),
    ).rejects.toThrow(/Unsupported document extension/i)

    await expect(
      storage.savePrivateDocument({
        namespace: 'owner-documents',
        ownerScopeId: 'owner-1',
        buffer: SAMPLE_PDF_BUFFER,
        originalFileName: 'huge.pdf',
        maxBytes: 10,
      }),
    ).rejects.toThrow(/exceeds maximum/i)

    const stored = await storage.savePrivateDocument({
      namespace: 'owner-documents',
      ownerScopeId: 'owner-1',
      buffer: SAMPLE_PDF_BUFFER,
      originalFileName: 'business-reg.pdf',
      maxBytes: 1024 * 1024,
    })

    expect(stored.mimeType).toBe('application/pdf')
    const bytes = await storage.readPrivateDocument(stored.storageKey)
    expect(bytes.equals(SAMPLE_PDF_BUFFER)).toBe(true)

    await expect(storage.readPrivateDocument('../../etc/passwd')).rejects.toThrow()
    await fs.rm(tmpDir, { recursive: true, force: true })
  })

  it('sanitizes filenames and parses configurable required document categories', () => {
    expect(sanitizeDocumentFileName('../../evil/file name (1).pdf')).toBe('file name _1_.pdf')
    expect(parseRequiredDocCategories('')).toEqual([])
    expect(parseRequiredDocCategories('BUSINESS_REGISTRATION, IDENTITY_PROOF, INVALID')).toEqual([
      'BUSINESS_REGISTRATION',
      'IDENTITY_PROOF',
    ])
  })
})
