import { describe, expect, it } from 'vitest'
import { draftFromMeal, draftFromProduct, isPackaged, makeRow, mealHealth, mealPayload, mealTotals, provenanceOf } from './nutrition-studio.js'
import { savedMealScore } from './ptd-badge-counts.js'

// One reading of a meal's health score, for a meal on the confirm sheet and the same meal in the
// day's feed: a packaged meal (barcode, nutrition label, or a reading that said so) is marked as
// such in both places.
const PACKED = [makeRow({ name: 'Protein bar', unit: 'serving', qty: 1, baseQty: 1, kcal: 210, protein_g: 30, carbs_g: 20, fat_g: 7, sugar_g: 5 })]

describe('mealHealth: one score for a draft and for a stored meal', () => {
  it('a packaged meal scores the same on the confirm sheet and in the feed', () => {
    const draft = { title: 'Protein bar', source: 'barcode', rows: PACKED }
    const stored = { id: 'm1', title: 'Protein bar', source: 'barcode', kcal: 210, protein_g: 30, carbs_g: 20, fat_g: 7,
      items: mealPayload(draft).items }
    expect(mealHealth(draft).score).toBe(8)
    expect(mealHealth(draftFromMeal(stored)).score).toBe(8)
    // the same rows unpackaged score higher: the packaged mark is what the feed used to drop
    expect(mealHealth({ ...draft, source: 'manual' }).score).toBe(9)
    // the badge count reads the same score as the feed
    expect(savedMealScore(stored)).toBe(8)
  })

  it('knows a packaged meal by its source or by a reading that said so', () => {
    expect(isPackaged({ source: 'barcode' })).toBe(true)
    expect(isPackaged({ source: 'label' })).toBe(true)
    expect(isPackaged({ source: 'label_ocr' })).toBe(true)
    expect(isPackaged({ source: 'photo_ai', labelBetter: true })).toBe(true)
    expect(isPackaged({ source: 'photo_ai' })).toBe(false)
    expect(isPackaged(null)).toBe(false)
    expect(provenanceOf('label_ocr')).toBe('label')
  })

  it('has no score for rows without sugar, salt or fibre, wherever it is read', () => {
    expect(mealHealth({ source: 'barcode', rows: [makeRow({ name: 'x', kcal: 100, protein_g: 5 })] }).score).toBeNull()
    expect(mealHealth({}).score).toBeNull()
  })
})

describe('draftFromProduct: a product found by barcode, ready to check on the confirm sheet', () => {
  const COLA = { barcode: '5449000000996', name: 'Cola Original', serving: '330 ml', serving_g: 330, kcal: 139, protein_g: 0, carbs_g: 35, fat_g: 0, fibre_g: 0, source: 'openfoodfacts' }

  it('is one row for the label serving, in grams when the label gives them, so the portion can be stepped', () => {
    const d = draftFromProduct(COLA, '5449000000996')
    expect(d).toMatchObject({ title: 'Cola Original', source: 'barcode', barcode: '5449000000996', coachTip: '', labelBetter: false })
    expect(d.rows).toHaveLength(1)
    expect(d.rows[0]).toMatchObject({ name: 'Cola Original (330 ml)', unit: 'g', qty: 330, baseQty: 330 })
    expect(mealTotals(d.rows)).toMatchObject({ kcal: 139, carbs_g: 35 })
    // what is stored when confirmed: the barcode goes with it
    expect(mealPayload(d)).toMatchObject({ source: 'barcode', barcode: '5449000000996', kcal: 139 })
  })

  it('a serving with no gram figure is one serving', () => {
    const d = draftFromProduct({ ...COLA, serving: '1 can', serving_g: null }, '5449000000996')
    expect(d.rows[0]).toMatchObject({ name: 'Cola Original (1 can)', unit: 'serving', qty: 1, baseQty: 1, kcal: 139 })
  })

  it('takes the typed code when the product carries none', () => {
    expect(draftFromProduct({ name: 'Bar', kcal: 200 }, '12345678').barcode).toBe('12345678')
  })
})
