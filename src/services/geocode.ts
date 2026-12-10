// Place search via Photon (https://photon.komoot.io) — free, no key, OSM-based.
// Better than raw Nominatim for this app: fuzzy / partial / typo-tolerant matching,
// POI-friendly ranking, and a PROXIMITY bias (lat/lon) that ranks nearby results
// higher WITHOUT excluding far ones — which is what a multi-city roadtrip needs.

import type { Category } from '../types'
import { getCloudApi } from './cloud'

export interface GeoResult {
  name: string
  lat: number
  lng: number
  address?: string
  category: Category
}

/** A point to bias results toward (ranking only — far places still show). */
export interface Proximity {
  lat: number
  lng: number
}

// Map Photon's osm_key / osm_value to our sticker categories.
function guessCategory(key = '', value = ''): Category {
  const s = `${key} ${value}`.toLowerCase()
  if (/aeroway|airport/.test(s)) return 'transport'
  if (/hotel|hostel|motel|guest_house|camp_site|caravan/.test(s)) return 'lodging'
  if (/restaurant|cafe|fast_food|bar|pub|food_court|bakery|ice_cream|biergarten|food/.test(s))
    return 'food'
  if (/stadium|sports|theatre|cinema|arts_centre|events|nightclub|casino/.test(s)) return 'event'
  if (/railway|station|subway|tram|bus|platform|aerialway|ferry|fuel|charging/.test(s))
    return 'transport'
  if (
    /museum|attraction|viewpoint|monument|memorial|artwork|gallery|zoo|aquarium|theme_park|park|garden|tourism|peak|volcano|beach|bay|waterfall|cliff|nature_reserve|castle|ruins|place_of_worship/.test(
      s,
    )
  )
    return 'sight'
  return 'other'
}

function toResult(f: any): GeoResult | null {
  const p = f?.properties ?? {}
  const coords = f?.geometry?.coordinates
  if (!Array.isArray(coords) || coords.length < 2) return null
  const [lng, lat] = coords
  const name =
    p.name ||
    [p.housenumber, p.street].filter(Boolean).join(' ') ||
    p.city ||
    p.town ||
    p.village ||
    'Unnamed place'
  // Concise secondary line: street (if it isn't already the name), locality, region, country.
  const street = [p.housenumber, p.street].filter(Boolean).join(' ')
  const locality = p.city || p.town || p.village || p.county
  const address = [street && street !== name ? street : null, locality, p.state, p.country]
    .filter(Boolean)
    .join(', ')
  return {
    name,
    lat: Number(lat),
    lng: Number(lng),
    address: address || undefined,
    category: guessCategory(p.osm_key, p.osm_value),
  }
}

async function fetchFeatures(qs: string): Promise<any[]> {
  const read = async (url: string) => {
    const res = await fetch(url, { headers: { Accept: 'application/json' } })
    if (!res.ok) throw new Error(`Search failed (${res.status})`)
    return ((await res.json())?.features ?? []) as any[]
  }
  // Prefer the same-origin proxy (works even when the browser can't reach Photon
  // directly — regional block / privacy blocker); fall back to Photon directly.
  try {
    return await read(`${getCloudApi()}/api/geocode?${qs}`)
  } catch {
    return await read(`https://photon.komoot.io/api/?${qs}`)
  }
}

export async function searchPlaces(query: string, near?: Proximity): Promise<GeoResult[]> {
  const params = new URLSearchParams({ q: query, limit: '10' })
  // Bias ranking toward the trip (nearby first), but don't restrict the area.
  if (near && Number.isFinite(near.lat) && Number.isFinite(near.lng)) {
    params.set('lat', String(near.lat))
    params.set('lon', String(near.lng))
  }
  const results = (await fetchFeatures(params.toString()))
    .map(toResult)
    .filter((r): r is GeoResult => !!r)

  // De-dupe near-identical hits (same name + ~same spot).
  const seen = new Set<string>()
  return results.filter((r) => {
    const key = `${r.name.toLowerCase()}|${r.lat.toFixed(3)}|${r.lng.toFixed(3)}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}
