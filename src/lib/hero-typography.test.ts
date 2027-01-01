import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { test } from 'node:test'

/**
 * The hero heading is one colour.
 *
 * `globals.css` gives every hero its `.hero-title` role and the `<i>` / `<em>` accent line its
 * Instrument Serif italic treatment, and deliberately declares no colour for either: the heading's
 * colour comes from the element (`text-white` over an image, `text-ink` without one), so the accent
 * line inherits it and always matches the line above. The homepage hero used to break that with a
 * `[data-homepage] .hero-title i { color: #C24B38 }` rule, which made "Adventures with Hike
 * Globally" a different colour from "Discover Global" — and put `--hg-red`, the destructive role
 * (docs/design/design-system.md), into a headline.
 *
 * Scope note: this guards rules written against the shared `.hero-title` role. A page can still
 * colour its own heading class — `/sitemap`'s `.ia-hero__title em` is a deliberate haze blue today
 * — so this is the floor, not a proof that no hero anywhere tints a line.
 */
const rootDir = process.cwd()

const collectCss = (dir: string): string[] =>
  readdirSync(dir).flatMap((entry) => {
    const full = path.join(dir, entry)
    if (statSync(full).isDirectory()) return entry === 'node_modules' ? [] : collectCss(full)
    // The Payload admin has its own theme; it has no hero.
    return entry.endsWith('.css') && !full.includes(`${path.sep}(payload)${path.sep}`) ? [full] : []
  })

const stylesheets = collectCss(path.join(rootDir, 'src')).map((file) => ({
  css: readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, ''),
  file: path.relative(rootDir, file),
}))

/** Every `selector { declarations }` pair in a sheet, in source order. */
function rulesOf(css: string): Array<[string, string]> {
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => [
    selector.replace(/\s+/g, ' ').trim(),
    body,
  ])
}

/** `color:` only in its own declaration, never as part of `background-color` etc. */
const COLOR_DECLARATION = /(?:^|[;{\s])color\s*:/

test('no stylesheet gives a hero heading line its own colour', () => {
  assert.ok(stylesheets.length > 10, 'the walk should find the site stylesheets')
  for (const { css, file } of stylesheets) {
    for (const [selector, body] of rulesOf(css)) {
      if (!selector.includes('.hero-title')) continue
      assert.equal(
        COLOR_DECLARATION.test(body),
        false,
        `${file}: "${selector}" sets a colour, so the hero's accent line stops matching its first line — the heading colour belongs on the element, not in a hero rule`,
      )
    }
  }
})

test('the shared accent role still carries its type treatment', () => {
  const globals = stylesheets.find(({ file }) => file.endsWith('globals.css'))
  assert.ok(globals, 'globals.css is part of the site stylesheets')
  const blocks = rulesOf(globals.css).filter(([selector]) => selector === '.hero-title :is(i, em)')
  assert.ok(blocks.length >= 1, 'the accent role is declared')
  const [, base] = blocks[0]
  for (const property of ['display', 'font-family', 'font-size', 'font-style']) {
    assert.match(
      base,
      new RegExp(`\\b${property}\\s*:`),
      `.hero-title :is(i, em) keeps ${property}`,
    )
  }
  // …and it gets the colour from the heading, which is what makes the two lines match.
  assert.equal(COLOR_DECLARATION.test(base), false)
})
