import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { fieldReducer as PayloadFieldReducer } from '@payloadcms/ui'
import type { FormState } from 'payload'
import { createElement, isValidElement } from 'react'

import { markAddedRowReady, prepareInstantTripRow } from './instant-trip-row'

// Load the installed Payload reducer directly: its barrel also imports browser-only styles.
const formModule = new URL('../../forms/Form/', import.meta.resolve('@payloadcms/ui'))
const { fieldReducer } = (await import(new URL('fieldReducer.js', formModule).href)) as {
  fieldReducer: typeof PayloadFieldReducer
}
const { mergeServerFormState } = (await import(
  new URL('mergeServerFormState.js', formModule).href
)) as {
  mergeServerFormState: (args: {
    acceptValues?: boolean
    currentState: FormState
    incomingState: FormState
  }) => FormState
}
const schemasModule = import.meta.resolve('@payloadcms/ui/forms/fieldSchemasToFormState')
const { isRowCollapsed } = (await import(new URL('isRowCollapsed.js', schemasModule).href)) as {
  isRowCollapsed: (args: {
    collapsedPrefs?: string[]
    field: { admin?: { initCollapsed?: boolean } }
    previousRow?: Record<string, unknown>
    row: { id: string }
  }) => boolean
}

const emptyText = { initialValue: null, value: null, valid: true }
const template: FormState = {
  heading: emptyText,
  content: {
    initialValue: { root: { children: [] } },
    value: { root: { children: [] } },
    valid: true,
    customComponents: { Field: createElement('div', { 'data-editor': 'lexical' }) },
  },
}

function addRow(state: FormState, rowIndex?: number, path = 'contentSections', row = template) {
  const index = rowIndex ?? state[path]?.rows?.length ?? 0
  const next = fieldReducer(state, {
    type: 'ADD_ROW',
    path,
    rowIndex: index,
    subFieldState: prepareInstantTripRow(row, path, index),
  })
  next[path].rows![index].isLoading = false
  next[path].rows![index].collapsed = false
  return next
}

test('first highlight, itinerary day and content section have editable state without a server response', () => {
  const templates: Record<string, FormState> = {
    highlights: { text: emptyText },
    itinerary: { day: emptyText, title: emptyText, description: emptyText, food: emptyText },
    departureDates: {
      startDate: emptyText,
      endDate: emptyText,
      status: { initialValue: 'available', value: 'available', valid: true },
      price: emptyText,
      note: emptyText,
    },
    contentSections: template,
    faqs: { question: emptyText, answer: emptyText },
    packingList: { item: emptyText, category: emptyText },
  }
  for (const [path, row] of Object.entries(templates)) {
    const next = addRow({}, 0, path, row)
    assert.equal(next[path].value, 1)
    assert.equal(next[path].rows![0].isLoading, false)
    assert.equal(next[path].rows![0].collapsed, false)
    assert.equal(next[`${path}.0.id`].value, next[path].rows![0].id)
    for (const name of Object.keys(row)) {
      assert.ok(next[`${path}.0.${name}`])
    }
  }
})

test('each new row gets independent values, a fresh ID and the correct editor path', () => {
  const next = addRow(addRow({}))
  assert.notEqual(next['contentSections.0.id'].value, next['contentSections.1.id'].value)
  assert.notEqual(next['contentSections.0.content'].value, next['contentSections.1.content'].value)
  const component = next['contentSections.1.content'].customComponents?.Field
  assert.ok(isValidElement<{ path: string }>(component))
  assert.equal(component.props.path, 'contentSections.1.content')
  assert.equal(next['contentSections.1.content'].lastRenderedPath, 'contentSections.1.content')
  assert.equal(template.content.lastRenderedPath, undefined)
})

test('inserting, moving, duplicating and removing rows preserves existing content and unrelated fields', () => {
  let state = addRow({ title: { value: 'Everest' } })
  state['contentSections.0.heading'].value = 'Existing section'
  const existingID = state['contentSections.0.id'].value
  state = addRow(state, 0)
  assert.equal(state['contentSections.1.heading'].value, 'Existing section')
  assert.equal(state['contentSections.1.id'].value, existingID)
  state = fieldReducer(state, {
    type: 'MOVE_ROW',
    path: 'contentSections',
    moveFromIndex: 1,
    moveToIndex: 0,
  })
  state = fieldReducer(state, { type: 'DUPLICATE_ROW', path: 'contentSections', rowIndex: 0 })
  assert.equal(state['contentSections.1.heading'].value, 'Existing section')
  assert.notEqual(state['contentSections.1.id'].value, existingID)
  state = fieldReducer(state, { type: 'REMOVE_ROW', path: 'contentSections', rowIndex: 1 })
  assert.equal(state['contentSections.0.heading'].value, 'Existing section')
  assert.equal(state.title.value, 'Everest')
  assert.equal(state.contentSections.value, 2)
})

test('background form validation does not overwrite text entered immediately after adding', () => {
  const current = addRow({})
  current['contentSections.0.heading'].value = 'Typed before server responds'
  const merged = mergeServerFormState({
    currentState: current,
    incomingState: {
      'contentSections.0.heading': { initialValue: null, value: null, valid: true },
      'contentSections.0.content': { valid: false, errorMessage: 'Required' },
    },
  })
  assert.equal(merged['contentSections.0.heading'].value, 'Typed before server responds')
  assert.equal(merged['contentSections.0.content'].valid, false)
  assert.ok(merged['contentSections.0.content'].customComponents?.Field)
})

/* --------------------------------------------------------------------------
   The reported flicker: a row added with "+" opens and then shuts itself.
   -------------------------------------------------------------------------- */

const faqRow = { question: emptyText, answer: emptyText }
const faqsField = { admin: { initCollapsed: true } }

/** What the admin sees as the row is added: Payload's own reducer output, untouched. */
function addRowTheDefaultWay(): FormState {
  return fieldReducer(
    { faqs: { value: 0, rows: [], valid: true } },
    {
      subFieldState: faqRow,
      path: 'faqs',
      rowIndex: 0,
      type: 'ADD_ROW',
    },
  )
}

test('ADD_ROW leaves `collapsed` off the new row, which is what lets the server decide it', () => {
  const state = addRowTheDefaultWay()
  const row = state.faqs.rows![0]
  assert.equal('collapsed' in row, false, 'Payload creates the row without the key')
  // isRowCollapsed only trusts the page when the key exists; otherwise it falls through to
  // preferences (which cannot know a row created a second ago) and then to initCollapsed.
  assert.equal(isRowCollapsed({ field: faqsField, previousRow: row, row: { id: row.id } }), true)
})

test('the next form-state merge therefore shuts the row the admin just opened', () => {
  const current = addRowTheDefaultWay()
  const { id } = current.faqs.rows![0]
  const merged = mergeServerFormState({
    currentState: current,
    incomingState: { faqs: { rows: [{ collapsed: true, id, isLoading: false }], value: 1 } },
  })
  assert.equal(merged.faqs.rows![0].collapsed, true)
})

test('markAddedRowReady pins the row open, so the server stops re-deriving it', () => {
  const state = markAddedRowReady(addRowTheDefaultWay(), 'faqs', 0)
  const row = state.faqs.rows![0]
  assert.equal(row.collapsed, false, 'the key is present, not merely falsy')
  assert.equal(row.isLoading, false, 'and it is editable without a round trip')
  assert.equal(isRowCollapsed({ field: faqsField, previousRow: row, row: { id: row.id } }), false)
})

test('a marked row survives the merge with its typed answer intact', () => {
  const current = markAddedRowReady(addRowTheDefaultWay(), 'faqs', 0)
  const { id } = current.faqs.rows![0]
  current['faqs.0.answer'] = { initialValue: null, valid: true, value: 'Diamox, and descend.' }

  // Build the server's row metadata the way fieldSchemasToFormState does, from the client's row:
  // `isRowCollapsed()` says false, and the emitter only writes the key when it is true.
  const collapsed = isRowCollapsed({
    field: faqsField,
    previousRow: current.faqs.rows![0],
    row: { id },
  })
  const serverRow = { ...(collapsed ? { collapsed: true } : {}), id, isLoading: false }

  const merged = mergeServerFormState({
    currentState: current,
    incomingState: {
      // Validation disagrees with the typed answer; it must not delete it either.
      'faqs.0.answer': {
        errorMessage: 'Required at save',
        initialValue: null,
        valid: false,
        value: null,
      },
      faqs: { rows: [serverRow], value: 1 },
    },
  })
  assert.equal(collapsed, false, 'the row is reported open, not re-derived from initCollapsed')
  assert.equal(merged.faqs.rows![0].collapsed, false)
  assert.equal(merged['faqs.0.answer'].value, 'Diamox, and descend.')
})

test('an explicit save (acceptValues) still trusts the client row, not initCollapsed', () => {
  const current = markAddedRowReady(addRowTheDefaultWay(), 'faqs', 0)
  const { id } = current.faqs.rows![0]
  const merged = mergeServerFormState({
    acceptValues: true,
    currentState: current,
    incomingState: { faqs: { rows: [{ id, isLoading: false }], value: 1 } },
  })
  assert.equal(merged.faqs.rows![0].collapsed, false)
})

test('markAddedRowReady ignores a row that is not there', () => {
  const state: FormState = { faqs: { rows: [], valid: true, value: 0 } }
  assert.equal(markAddedRowReady(state, 'faqs', 3), state, 'same object, untouched')
  const empty: FormState = {}
  assert.equal(markAddedRowReady(empty, 'missing', 0), empty)
})
