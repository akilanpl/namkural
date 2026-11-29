import { describe, expect, it } from 'vitest'
import type { Activity, Draft, Field } from '../api/types'
import { computeMissing } from '../dialogue/missing'

const activities: Array<Activity | null> = [null, 'anc_visit', 'immunisation', 'follow_up', 'awareness', 'referral']

describe('required fields', () => {
  for (const activity of activities) {
    it(`checks all beneficiary, category and date combinations for ${activity}`, () => {
      for (const beneficiary_id of [null, 1]) {
        for (const category of [null, 'pregnant'] as const) {
          for (const next_visit_date of [null, '2026-12-08']) {
            const draft = { beneficiary_id, category, activity, next_visit_date } as Draft
            const expected: Field[] = []
            if (beneficiary_id === null) expected.push('beneficiary')
            if (category === null) expected.push('category')
            if (activity === null) expected.push('activity')
            if (next_visit_date === null && (activity === 'anc_visit' || activity === 'immunisation' || activity === 'follow_up')) {
              expected.push('next_visit_date')
            }
            expect(computeMissing(draft)).toEqual(expected)
          }
        }
      }
    })
  }
})
