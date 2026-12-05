import { describe, expect, it } from 'vitest'
import { NominatimGeocodingProvider } from '../../src/modules/geocoding/geocoding.provider.js'
import { assertSafeStorageKey } from '../../src/modules/media/media.storage.js'
import {
  detectImageMagicBytes,
  validateUploadedImageBuffer,
} from '../../src/modules/media/media.upload.js'
import {
  isOvernightRange,
  operatingHoursInputSchema,
} from '../../src/modules/parking/parking.validators.js'
import { SAMPLE_JPEG_BUFFER, SAMPLE_PNG_BUFFER } from '../helpers.js'

describe('Phase 3 unit tests – media validation, storage keys, operating hours & geocoding', () => {
  it('validates PNG, JPEG, and WebP magic bytes and rejects disguised SVG/HTML payloads', () => {
    expect(detectImageMagicBytes(SAMPLE_PNG_BUFFER)).toEqual({
      mimeType: 'image/png',
      extension: 'png',
    })
    expect(detectImageMagicBytes(SAMPLE_JPEG_BUFFER)).toEqual({
      mimeType: 'image/jpeg',
      extension: 'jpg',
    })

    const webpHeader = Buffer.from([
      0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    ])
    expect(detectImageMagicBytes(webpHeader)).toEqual({
      mimeType: 'image/webp',
      extension: 'webp',
    })

    const fakeSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')
    expect(detectImageMagicBytes(fakeSvg)).toBeNull()
    expect(() => validateUploadedImageBuffer(fakeSvg, 'image/png', 1024 * 1024)).toThrow(
      /signature does not match/i,
    )
    expect(() => validateUploadedImageBuffer(SAMPLE_PNG_BUFFER, 'image/svg+xml', 1024 * 1024)).toThrow(
      /Only JPEG, PNG, and WebP/i,
    )
    expect(() => validateUploadedImageBuffer(SAMPLE_PNG_BUFFER, 'image/png', 10)).toThrow(
      /exceeds maximum allowed size/i,
    )
  })

  it('rejects path traversal in media storage keys', () => {
    expect(assertSafeStorageKey('listings/abc/file.png')).toBe('listings/abc/file.png')
    expect(() => assertSafeStorageKey('../../etc/passwd')).toThrow(/Invalid media storage key/i)
    expect(() => assertSafeStorageKey('listings\\..\\secret.png')).toThrow(/Invalid media storage key/i)
  })

  it('supports overnight operating hours and rejects conflicting closed/24h rules', () => {
    expect(isOvernightRange('20:00', '06:00')).toBe(true)
    expect(isOvernightRange('07:00', '22:00')).toBe(false)

    const overnightValid = operatingHoursInputSchema.safeParse({
      dayOfWeek: 5,
      isClosed: false,
      is24Hours: false,
      openTime: '20:00',
      closeTime: '06:00',
    })
    expect(overnightValid.success).toBe(true)

    const invalidConflict = operatingHoursInputSchema.safeParse({
      dayOfWeek: 1,
      isClosed: true,
      is24Hours: true,
    })
    expect(invalidConflict.success).toBe(false)
  })

  it('returns empty results gracefully when geocoding provider is disabled', async () => {
    const provider = new NominatimGeocodingProvider({
      baseUrl: 'https://nominatim.openstreetmap.org',
      userAgent: 'ParkEase-Test/1.0',
      enabled: false,
    })
    expect(await provider.searchDestination('Seattle Downtown')).toEqual([])
  })
})
