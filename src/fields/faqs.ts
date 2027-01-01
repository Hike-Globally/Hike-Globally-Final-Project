import type { ArrayField } from 'payload'

import { tripFaqCategories } from '../lib/trip-faqs'

/**
 * One localized question/answer list per FAQ category (General Questions, Best Time To Trek, …).
 *
 * Shared by Trips and Blog so both collections store FAQs in the same shape and both pages render
 * the same "Frequently Asked Questions" section (`FaqSection`). The categories, their order and
 * their headings come from `tripFaqCategories`, so a heading changed there changes in the CMS and
 * on every page at once.
 *
 * `initCollapsed` keeps these long lists tidy, which is exactly why the instant row component is
 * required here: Payload's `ADD_ROW` leaves `collapsed` off the new row, so the next background
 * form-state request re-derives it from `initCollapsed` and shuts the row the admin just opened.
 * See `markAddedRowReady()` in src/lib/instant-trip-row.ts.
 */
export function faqFields(): ArrayField[] {
  return tripFaqCategories.map(({ field, heading }) => ({
    name: field,
    type: 'array',
    localized: true,
    label: heading,
    labels: { singular: 'FAQ', plural: 'FAQs' },
    admin: {
      initCollapsed: true,
      components: { Field: '@/components/admin/instant-trip-array' },
      // Payload's default array add waits for a server-rendered row. On large localized forms that
      // response can arrive after the editor has started typing, collapsing the row and replacing
      // its local state. Build the row synchronously so it stays open and its content is retained.
      components: { Field: '@/components/admin/instant-trip-array' },
      initCollapsed: true,
    },
    fields: [
      { name: 'question', type: 'text', required: true },
      { name: 'answer', type: 'textarea', required: true },
    ],
  }))
}
