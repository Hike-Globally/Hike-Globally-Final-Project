import type { FormState } from 'payload'
import { cloneElement, isValidElement } from 'react'

/**
 * Mark the row that was just inserted as ready and open.
 *
 * Payload's `ADD_ROW` reducer creates the row as `{ id, isLoading: true }` — with **no `collapsed`
 * key at all**. That omission is what makes a freshly added row snap shut on its own: when the
 * admin's next background form-state request returns, the server rebuilds the row through
 * `isRowCollapsed()`, which only trusts the client when the key is present
 * (`if (previousRow && 'collapsed' in previousRow)`). Without it, it falls through to preferences —
 * which do not know a row that was created a second ago — and finally to the field's
 * `admin.initCollapsed`. For any array with `initCollapsed: true` (the FAQ lists, the page-section
 * builder) that is `true`, so the row the admin just opened is closed again ~250 ms later by
 * `mergeServerFormState`, which merges server rows over client rows.
 *
 * Writing `collapsed: false` here is therefore not cosmetic: it puts the key in place, the server
 * stops guessing, and the row stays open with whatever the admin has already typed in it.
 *
 * Mutates the state returned by `fieldReducer` (a fresh object, not the live form state).
 */
export function markAddedRowReady(state: FormState, path: string, rowIndex: number): FormState {
  const row = state[path]?.rows?.[rowIndex]
  if (row) {
    // The row's field state was built locally from the template, so it needs no server round trip.
    row.isLoading = false
    // The invariant `isRowCollapsed()` reads — see above.
    row.collapsed = false
  }
  return state
}

/** Bind the reusable empty row to its insertion path without sharing mutable field values. */
export function prepareInstantTripRow(
  template: FormState,
  path: string,
  rowIndex: number,
): FormState {
  return Object.fromEntries(
    Object.entries(template).map(([name, field]) => {
      const fieldPath = `${path}.${rowIndex}.${name}`
      const { customComponents, ...state } = field
      const component = customComponents?.Field
      return [
        name,
        {
          ...structuredClone(state),
          // The component is already rendered; background validation must not replace it
          // (or treat this field as newly added and overwrite text entered while it runs).
          lastRenderedPath: fieldPath,
          ...(customComponents
            ? {
                customComponents: {
                  ...customComponents,
                  Field: isValidElement<{ path: string }>(component)
                    ? cloneElement(component, { path: fieldPath })
                    : component,
                },
              }
            : {}),
        },
      ]
    }),
  )
}
