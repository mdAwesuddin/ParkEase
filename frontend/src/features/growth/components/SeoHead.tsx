import { useEffect } from 'react'

interface SeoHeadProps {
  title: string
  description: string
  canonicalPath?: string
  ogType?: 'website' | 'article'
  jsonLd?: Record<string, unknown> | Array<Record<string, unknown>>
}

function upsertMeta(attrName: 'name' | 'property', key: string, content: string) {
  let el = document.querySelector<HTMLMetaElement>(`meta[${attrName}="${key}"]`)
  if (!el) {
    el = document.createElement('meta')
    el.setAttribute(attrName, key)
    document.head.appendChild(el)
  }
  el.setAttribute('content', content)
}

/**
 * Sets search-engine-friendly page title, meta description, canonical URL, Open Graph,
 * Twitter Card metadata, and optional real-data-only JSON-LD structured data.
 */
export function SeoHead({
  title,
  description,
  canonicalPath,
  ogType = 'website',
  jsonLd,
}: SeoHeadProps) {
  useEffect(() => {
    const fullTitle = title.includes('Parqorbit') ? title : `${title} | Parqorbit`
    document.title = fullTitle

    const configuredOrigin = (import.meta.env.VITE_PUBLIC_SITE_URL as string | undefined)?.replace(/\/+$/, '') || ''
    const origin =
      typeof window !== 'undefined' ? window.location.origin : configuredOrigin
    const canonicalUrl = canonicalPath
      ? `${origin}${canonicalPath.startsWith('/') ? canonicalPath : `/${canonicalPath}`}`
      : typeof window !== 'undefined'
        ? `${origin}${window.location.pathname}`
        : origin

    upsertMeta('name', 'description', description)
    upsertMeta('property', 'og:title', fullTitle)
    upsertMeta('property', 'og:description', description)
    upsertMeta('property', 'og:type', ogType)
    upsertMeta('property', 'og:url', canonicalUrl)
    upsertMeta('name', 'twitter:card', 'summary_large_image')
    upsertMeta('name', 'twitter:title', fullTitle)
    upsertMeta('name', 'twitter:description', description)

    let canonicalEl = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')
    if (!canonicalEl) {
      canonicalEl = document.createElement('link')
      canonicalEl.setAttribute('rel', 'canonical')
      document.head.appendChild(canonicalEl)
    }
    canonicalEl.setAttribute('href', canonicalUrl)

    const existingScript = document.getElementById('parqorbit-json-ld')
    if (jsonLd) {
      let script = existingScript as HTMLScriptElement | null
      if (!script) {
        script = document.createElement('script')
        script.id = 'parqorbit-json-ld'
        script.type = 'application/ld+json'
        document.head.appendChild(script)
      }
      script.textContent = JSON.stringify(jsonLd)
    } else if (existingScript) {
      existingScript.remove()
    }

    return () => {
      const s = document.getElementById('parqorbit-json-ld')
      if (s && jsonLd) {
        s.remove()
      }
    }
  }, [title, description, canonicalPath, ogType, jsonLd])

  return null
}
