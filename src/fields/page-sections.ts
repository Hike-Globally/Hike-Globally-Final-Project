import type { ArrayField } from 'payload'
import { array } from 'payload/shared'

import { defaultPageSections, validatePageSections } from '../lib/page-sections'
import { linkPreviewSectionFields } from './link-preview'
import { multiUrlPreviewFields } from './multi-url-preview'

/** Payload arrays provide persisted drag handles, move controls, and draft/live-preview support. */
export function pageSectionsField(options: { label: string; value: string }[]): ArrayField {
  return {
    name: 'pageSections',
    label: 'Page sections',
    type: 'array',
    localized: true,
    minRows: 1,
    maxRows: 60,
    labels: { singular: 'Page section', plural: 'Page sections' },
    defaultValue: defaultPageSections(options),
    hooks: {
      // Also populate the editor for documents saved before page layouts existed.
      // Payload invokes localized field hooks once per locale, even for locale=all.
      afterRead: [({ value }) => (value?.length ? value : defaultPageSections(options))],
    },
    validate: (value, args) => {
      const result = validatePageSections(value)
      return result === true ? array(value, args) : result
    },
    admin: {
      initCollapsed: true,
      description:
        'Drag rows to set the page order. Link preview and Multi-URL Preview rows are repeatable; empty sections stay hidden.',
      // `Field` builds every added row locally (`markAddedRowReady`), which is what keeps the new
      // row open: without it the next form-state request re-derives `collapsed` from
      // `initCollapsed` below and shuts the section the editor just started typing in.
      components: {
        Field: '@/components/admin/instant-trip-array',
        RowLabel: '@/components/admin/page-section-label',
      },
    },
    fields: [
      {
        name: 'kind',
        label: 'Section',
        type: 'select',
        required: true,
        defaultValue: 'html',
        options: [...options, { label: 'Custom HTML', value: 'html' }],
      },
      {
        name: 'heading',
        type: 'text',
        label: 'Section heading (optional)',
        admin: { condition: (_, siblingData) => siblingData.kind === 'html' },
      },
      {
        name: 'html',
        label: 'Custom HTML / code',
        type: 'code',
        required: true,
        admin: {
          language: 'html',
          condition: (_, siblingData) => siblingData.kind === 'html',
          description:
            'Published exactly as written: <script> tags, <style> blocks, iframes, forms and any other embed are kept and run on the public page. External scripts load in the order you paste them, so a widget’s loader can be followed by its init call. Only paste code you trust — it runs for every visitor with this site’s full rights. The optional heading above is the one thing rendered as plain text.',
        },
      },
      /* A Link preview row holds its own URL and card details, right here in the row. See
         src/fields/link-preview.ts. */
      ...linkPreviewSectionFields(),
      ...multiUrlPreviewFields(),
    ],
  }
}
