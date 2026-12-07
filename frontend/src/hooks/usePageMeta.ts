import { useEffect } from 'react'

export const SITE_NAME = 'AISH'
const DEFAULT_TITLE = 'AISH — Moda & Belleza'
const DEFAULT_DESCRIPTION =
  'AISH — moda, belleza y accesorios seleccionados para ti. Envíos a todo el mundo y pago 100% seguro con Stripe.'

function setMeta(selector: string, attr: 'name' | 'property', key: string, content: string) {
  let el = document.head.querySelector<HTMLMetaElement>(selector)
  if (!el) {
    el = document.createElement('meta')
    el.setAttribute(attr, key)
    document.head.appendChild(el)
  }
  el.setAttribute('content', content)
}

/** Per-page <title> + meta description (and their Open Graph twins), restored
 * to the site defaults when the page unmounts. Google renders client-side
 * React, so this is what it indexes for each route. Pass `undefined` while
 * data is still loading to keep the defaults. */
export function usePageMeta(title?: string, description?: string): void {
  useEffect(() => {
    const fullTitle = title ? `${title} | ${SITE_NAME}` : DEFAULT_TITLE
    const desc = (description || DEFAULT_DESCRIPTION).replace(/\s+/g, ' ').trim().slice(0, 160)
    document.title = fullTitle
    setMeta('meta[name="description"]', 'name', 'description', desc)
    setMeta('meta[property="og:title"]', 'property', 'og:title', fullTitle)
    setMeta('meta[property="og:description"]', 'property', 'og:description', desc)
    return () => {
      document.title = DEFAULT_TITLE
      setMeta('meta[name="description"]', 'name', 'description', DEFAULT_DESCRIPTION)
      setMeta('meta[property="og:title"]', 'property', 'og:title', DEFAULT_TITLE)
      setMeta('meta[property="og:description"]', 'property', 'og:description', DEFAULT_DESCRIPTION)
    }
  }, [title, description])
}
