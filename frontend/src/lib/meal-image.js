// A meal photo, made ready to send (views/FoodStudio.jsx): turned upright, shrunk so its longest
// edge is at most 1080 px, flattened onto white (a JPEG has no transparency) and saved as a JPEG
// at quality 0.8. A phone photo of several megabytes becomes one or two hundred kilobytes, which
// is all a reading needs and what the server's size cap expects. The picture never leaves the
// device any larger than that. The sizes are pure and tested; the drawing needs a browser.

export const MAX_EDGE = 1080
export const JPEG_QUALITY = 0.8
export const THUMB_EDGE = 160

/** The size a w x h picture is drawn at so its longest edge is at most `max`. Never enlarged. */
export function fitWithin(w, h, max = MAX_EDGE) {
  const W = Math.max(1, Math.round(Number(w) || 0)), H = Math.max(1, Math.round(Number(h) || 0))
  const k = Math.min(1, max / Math.max(W, H))
  return { width: Math.max(1, Math.round(W * k)), height: Math.max(1, Math.round(H * k)) }
}

/** The base64 of a data URL, without its "data:image/jpeg;base64," head. '' for anything else. */
export function stripDataUrl(dataUrl) {
  const m = /^data:[^;,]+;base64,(.*)$/s.exec(String(dataUrl || ''))
  return m ? m[1] : ''
}

/** How many bytes a base64 string decodes to. */
export function base64Bytes(b64) {
  const s = String(b64 || '')
  if (!s) return 0
  const pad = s.endsWith('==') ? 2 : s.endsWith('=') ? 1 : 0
  return Math.floor(s.length * 3 / 4) - pad
}

const isImage = file => !!file && (/^image\//.test(file.type || '') || /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name || ''))

// The picture as something a canvas can draw, already upright where the browser can tell.
async function decode(file, deps) {
  const bitmap = deps.createImageBitmap || globalThis.createImageBitmap
  if (typeof bitmap === 'function') {
    try { return await bitmap(file, { imageOrientation: 'from-image' }) } catch { /* fall through to <img> */ }
  }
  const URLx = deps.URL || globalThis.URL
  const Img = deps.Image || globalThis.Image
  const src = URLx.createObjectURL(file)
  try {
    return await new Promise((resolve, reject) => {
      const img = new Img()
      img.onload = () => resolve(img)
      img.onerror = () => reject(new Error('unreadable'))
      img.src = src
    })
  } finally { URLx.revokeObjectURL(src) }
}

function draw(source, size, quality, deps) {
  const doc = deps.document || globalThis.document
  const canvas = doc.createElement('canvas')
  canvas.width = size.width; canvas.height = size.height
  // alpha: false and a white ground: a transparent PNG must not come out black.
  const ctx = canvas.getContext('2d', { alpha: false })
  if (!ctx) throw new Error('unreadable')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, size.width, size.height)
  ctx.drawImage(source, 0, 0, size.width, size.height)
  return canvas.toDataURL('image/jpeg', quality)
}

/**
 * A photo file into what is sent: { base64, mimeType, width, height, bytes, thumb }. `thumb` is a
 * small data URL for the meal list on this device. Rejects with code 'not-image' for anything that
 * is not a picture and 'unreadable' for one that cannot be opened.
 */
export async function normaliseMealPhoto(file, deps = {}) {
  if (!isImage(file)) throw Object.assign(new Error('not an image'), { code: 'not-image' })
  let source
  try { source = await decode(file, deps) } catch { throw Object.assign(new Error('unreadable'), { code: 'unreadable' }) }
  try {
    const w = source.naturalWidth || source.width, h = source.naturalHeight || source.height
    if (!w || !h) throw new Error('unreadable')
    const size = fitWithin(w, h, MAX_EDGE)
    const dataUrl = draw(source, size, JPEG_QUALITY, deps)
    const base64 = stripDataUrl(dataUrl)
    if (!base64) throw new Error('unreadable')
    const thumb = draw(source, fitWithin(w, h, THUMB_EDGE), 0.7, deps)
    return { base64, mimeType: 'image/jpeg', width: size.width, height: size.height, bytes: base64Bytes(base64), dataUrl, thumb }
  } catch (e) {
    throw Object.assign(new Error('unreadable'), { code: e.code || 'unreadable' })
  } finally { source.close?.() }
}

// ---- thumbnails of the meals this device photographed (the server keeps no pictures) ----
const KEY = 'ptd_meal_thumbs'
const KEEP = 40
const read = store => { try { const v = JSON.parse(store.getItem(KEY) || '{}'); return v && typeof v === 'object' ? v : {} } catch { return {} } }

/** Remember a meal's thumbnail on this device. The oldest go once there are more than forty. */
export function saveThumb(mealId, thumb, store = globalThis.localStorage) {
  if (!mealId || !thumb || !store) return
  const all = read(store)
  all[mealId] = { t: thumb, at: Date.now() }
  const ids = Object.keys(all).sort((a, b) => (all[a].at || 0) - (all[b].at || 0))
  for (const id of ids.slice(0, Math.max(0, ids.length - KEEP))) delete all[id]
  try { store.setItem(KEY, JSON.stringify(all)) } catch { /* storage full or switched off: the list shows no picture */ }
}
export function thumbOf(mealId, store = globalThis.localStorage) {
  if (!mealId || !store) return null
  return read(store)[mealId]?.t || null
}
