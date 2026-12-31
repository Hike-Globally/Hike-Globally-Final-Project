import assert from 'node:assert/strict'
import { test } from 'node:test'

import type { ArrayField, Field } from 'payload'

import { Blog } from '../collections/Blog'
import { Destinations } from '../collections/Destinations'
import { Media } from '../collections/Media'
import { News } from '../collections/News'
import { Pages } from '../collections/Pages'
import { Redirections } from '../collections/Redirections'
import { Trips } from '../collections/Trips'
import { Users } from '../collections/Users'
import { faqFields } from '../fields/faqs'
import { pageSectionsField } from '../fields/page-sections'
import { blogSectionOptions, tripSectionOptions } from './page-sections'
import { tripFaqCategories } from './trip-faqs'

const INSTANT_ARRAY = '@/components/admin/instant-trip-array'

const collections = [Users, Media, Destinations, Trips, Blog, News, Pages, Redirections]

/** Every array in a schema, looking through rows, groups, collapsibles, tabs and blocks. */
const arrays = (fields: Field[]): ArrayField[] =>
  fields.flatMap((field): ArrayField[] => {
    if (field.type === 'array') {
      return [field as ArrayField, ...arrays(field.fields as Field[])]
    }
    if (field.type === 'blocks') {
      return field.blocks.flatMap((block) => arrays(block.fields as Field[]))
    }
    if (field.type === 'tabs') {
      // Named tabs nest their data in the document, but their arrays still add rows the same way.
      return field.tabs.flatMap((tab) => arrays(tab.fields as Field[]))
    }
    if (field.type === 'row' || field.type === 'group' || field.type === 'collapsible') {
      return arrays(field.fields as Field[])
    }
    return []
  })

/** Arrays anywhere in the CMS, tagged with where they live so a failure names the field. */
const everyArray = collections.flatMap((collection) =>
  arrays(collection.fields).map((field) => ({ field, where: collection.slug })),
)

test('every array whose rows start folded builds its added row on the page', () => {
  // Payload's ADD_ROW records no `collapsed` value, so the form-state request that follows it
  // re-derives the value from `admin.initCollapsed` and shuts the row the editor just opened. A row
  // left `isLoading` is worse: ArrayRow renders a shimmer placeholder *instead of* the row's
  // fields, so the box the editor was typing into is not on the page at all. Only the instant row
  // component writes both decisions down (markAddedRowReady in src/lib/instant-trip-row.ts), so a
  // folded list has to use it. See docs/content/page-sections.md.
  const folded = everyArray.filter(({ field }) => field.admin?.initCollapsed === true)
  assert.ok(folded.length >= 20, 'the schema is expected to have folded arrays to protect')
  for (const { field, where } of folded) {
    assert.equal(
      field.admin?.components?.Field,
      INSTANT_ARRAY,
      `${where}.${field.name}: an initCollapsed array needs the instant row component, or an added row snaps shut`,
    )
  }
})

test('the item lists editors write content into build their rows instantly', () => {
  const instant = new Set(
    everyArray
      .filter(({ field }) => field.admin?.components?.Field === INSTANT_ARRAY)
      .map(({ field }) => field.name),
  )
  for (const name of [
    'contentSections',
    'highlights',
    'included',
    'itinerary',
    'keyTakeaways',
    'multiPreviewLinks',
    'notIncluded',
    'packingList',
    ...tripFaqCategories.map(({ field }) => field),
  ]) {
    assert.ok(instant.has(name), `${name}: rows are added on the page, without a round trip`)
  }
})

test('the shared field factories carry the component, so every collection inherits it', () => {
  for (const field of faqFields()) {
    assert.equal(field.admin?.components?.Field, INSTANT_ARRAY, `faqs.${field.name}`)
  }
  for (const options of [tripSectionOptions, blogSectionOptions]) {
    const field = pageSectionsField(options)
    assert.equal(field.admin?.components?.Field, INSTANT_ARRAY, 'pageSections')
    // The builder's own row label must survive the added Field component.
    assert.equal(field.admin?.components?.RowLabel, '@/components/admin/page-section-label')
  }
})

test('every collection with FAQ categories wires them from faqFields()', () => {
  const names = new Set<string>(tripFaqCategories.map(({ field }) => field))
  for (const collection of [Trips, Blog, News]) {
    const wired = arrays(collection.fields).filter(
      ({ name }) => (name as string | undefined) && names.has(name as string),
    )
    assert.equal(
      wired.length,
      names.size,
      `${collection.slug}: every FAQ category is a localized array from faqFields()`,
    )
  }
})
