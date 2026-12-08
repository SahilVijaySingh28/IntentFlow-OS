import { describe, expect, it } from 'vitest'
import { runBoundedRead } from './readConcurrency.js'

describe('process read limit', () => {
  it('keeps independent read operations within the process cap', async () => {
    let active = 0, maximum = 0
    const values = await Promise.all(Array.from({ length: 12 }, (_, index) => runBoundedRead(async () => {
      active += 1
      maximum = Math.max(maximum, active)
      await new Promise((resolve) => setTimeout(resolve, 15))
      active -= 1
      return index
    })))
    expect(values).toEqual(Array.from({ length: 12 }, (_, index) => index))
    expect(maximum).toBe(6)
    expect(active).toBe(0)
  })
})
