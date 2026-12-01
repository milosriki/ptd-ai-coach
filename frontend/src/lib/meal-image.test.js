import { describe, expect, it } from 'vitest'
import { JPEG_QUALITY, MAX_EDGE, base64Bytes, fitWithin, normaliseMealPhoto, saveThumb, stripDataUrl, thumbOf } from './meal-image.js'

describe('the size a meal photo is sent at', () => {
  it('brings the longest edge to 1080 and keeps the shape', () => {
    expect(MAX_EDGE).toBe(1080)
    expect(JPEG_QUALITY).toBe(0.8)
    expect(fitWithin(4032, 3024)).toEqual({ width: 1080, height: 810 })
    expect(fitWithin(3024, 4032)).toEqual({ width: 810, height: 1080 })
    expect(fitWithin(2000, 2000)).toEqual({ width: 1080, height: 1080 })
  })
  it('never enlarges a small picture and survives nonsense', () => {
    expect(fitWithin(640, 480)).toEqual({ width: 640, height: 480 })
    expect(fitWithin(1080, 1080)).toEqual({ width: 1080, height: 1080 })
    expect(fitWithin(0, 0)).toEqual({ width: 1, height: 1 })
    expect(fitWithin(9000, 3)).toEqual({ width: 1080, height: 1 })
    expect(fitWithin(4032, 3024, 160)).toEqual({ width: 160, height: 120 })
  })
})

describe('base64 helpers', () => {
  it('takes the head off a data URL', () => {
    expect(stripDataUrl('data:image/jpeg;base64,QUJD')).toBe('QUJD')
    expect(stripDataUrl('QUJD')).toBe('')
    expect(stripDataUrl(null)).toBe('')
  })
  it('counts the bytes a string decodes to', () => {
    expect(base64Bytes('QUJD')).toBe(3)
    expect(base64Bytes('QUI=')).toBe(2)
    expect(base64Bytes('QQ==')).toBe(1)
    expect(base64Bytes('')).toBe(0)
  })
})

// A browser's worth of canvas, small enough to read: it records what it was asked to draw.
function fakeBrowser({ width = 4032, height = 3024, bitmapFails = false } = {}) {
  const drawn = []
  const document = {
    createElement: () => {
      const canvas = {
        width: 0, height: 0,
        getContext: (kind, opts) => ({
          set fillStyle(v) { canvas.fill = v },
          fillRect: () => {},
          drawImage: (...a) => drawn.push({ w: a[3], h: a[4], alpha: opts.alpha, fill: canvas.fill }),
        }),
        toDataURL: (mime, q) => { drawn.at(-1).mime = mime; drawn.at(-1).q = q; return 'data:image/jpeg;base64,' + 'A'.repeat(400) },
      }
      return canvas
    },
  }
  let closed = 0
  const createImageBitmap = async (file, opts) => {
    if (bitmapFails) throw new Error('no')
    return { width, height, orientation: opts.imageOrientation, close: () => { closed++ } }
  }
  class Image { set src(v) { this.naturalWidth = width; this.naturalHeight = height; queueMicrotask(() => this.onload()) } }
  const URL = { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }
  return { deps: { document, createImageBitmap, Image, URL }, drawn, closed: () => closed }
}

describe('normaliseMealPhoto', () => {
  it('sends an upright, opaque 1080 px JPEG at 0.8 with a small thumbnail beside it', async () => {
    const b = fakeBrowser()
    const out = await normaliseMealPhoto({ type: 'image/heic', name: 'IMG_1.HEIC' }, b.deps)
    expect(out).toMatchObject({ mimeType: 'image/jpeg', width: 1080, height: 810, bytes: 300 })
    expect(out.base64).toBe('A'.repeat(400))
    expect(b.drawn[0]).toMatchObject({ w: 1080, h: 810, alpha: false, fill: '#ffffff', mime: 'image/jpeg', q: 0.8 })
    expect(b.drawn[1]).toMatchObject({ w: 160, h: 120 })
    expect(out.thumb).toMatch(/^data:image\/jpeg/)
    expect(b.closed()).toBe(1)
  })
  it('falls back to an <img> where the browser has no bitmap decoder', async () => {
    const b = fakeBrowser({ width: 800, height: 600, bitmapFails: true })
    const out = await normaliseMealPhoto({ type: 'image/png', name: 'a.png' }, b.deps)
    expect([out.width, out.height]).toEqual([800, 600])
  })
  it('refuses what is not a picture, and says so when one cannot be opened', async () => {
    await expect(normaliseMealPhoto({ type: 'application/pdf', name: 'menu.pdf' }, fakeBrowser().deps)).rejects.toMatchObject({ code: 'not-image' })
    await expect(normaliseMealPhoto(null, fakeBrowser().deps)).rejects.toMatchObject({ code: 'not-image' })
    const broken = fakeBrowser({ width: 0, height: 0 })
    await expect(normaliseMealPhoto({ type: 'image/jpeg', name: 'x.jpg' }, broken.deps)).rejects.toMatchObject({ code: 'unreadable' })
  })
})

describe('thumbnails kept on the device', () => {
  const memory = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) } }
  it('remembers a meal\'s picture and forgets the oldest past forty', () => {
    const store = memory()
    expect(thumbOf('m1', store)).toBeNull()
    saveThumb('m1', 'data:one', store)
    expect(thumbOf('m1', store)).toBe('data:one')
    for (let i = 2; i <= 45; i++) saveThumb('m' + i, 'data:' + i, store)
    expect(Object.keys(JSON.parse(store.getItem('ptd_meal_thumbs'))).length).toBeLessThanOrEqual(40)
    expect(thumbOf('m45', store)).toBe('data:45')
  })
  it('does nothing without storage, an id or a picture, and survives a broken store', () => {
    expect(() => saveThumb('m1', 'x', null)).not.toThrow()
    expect(thumbOf('m1', null)).toBeNull()
    const full = { getItem: () => '{not json', setItem: () => { throw new Error('full') } }
    expect(() => saveThumb('m1', 'x', full)).not.toThrow()
    expect(thumbOf('m1', full)).toBeNull()
  })
})
