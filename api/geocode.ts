// Same-origin proxy for place search (Photon). The browser calls THIS (its own
// origin), and Vercel's server fetches Photon — so it works even when the user's
// network/browser can't reach photon.komoot.io directly (regional block, privacy
// blocker, etc.). No key needed.

const PHOTON = 'https://photon.komoot.io/api/'

export default async function handler(req: any, res: any) {
  res.setHeader('Access-Control-Allow-Origin', process.env.ALLOW_ORIGIN || '*')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS')
  if (req.method === 'OPTIONS') return res.status(204).end()

  const q = (req.query?.q ?? '').toString().trim()
  if (!q) return res.status(400).json({ ok: false, error: 'missing q' })

  const params = new URLSearchParams({ q, limit: (req.query?.limit ?? '10').toString() })
  const lat = req.query?.lat
  const lon = req.query?.lon
  if (lat != null && lon != null && lat !== '' && lon !== '') {
    params.set('lat', String(lat))
    params.set('lon', String(lon))
  }

  try {
    const r = await fetch(`${PHOTON}?${params.toString()}`, {
      headers: { 'User-Agent': 'travel-journal (personal trip planner)', Accept: 'application/json' },
    })
    if (!r.ok) return res.status(502).json({ ok: false, error: `Photon ${r.status}` })
    const data = await r.json()
    // Results are stable enough to cache briefly at the edge.
    res.setHeader('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800')
    return res.status(200).json(data)
  } catch (e: any) {
    return res.status(502).json({ ok: false, error: e?.message ?? 'geocode proxy failed' })
  }
}
