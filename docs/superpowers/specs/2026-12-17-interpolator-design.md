# Interpolator — design

Date: 2026-12-17
Status: approved in conversation, awaiting review of this document

## Purpose

A home-screen web app (PWA) for iPhone and Android that interpolates values read
from a printed performance table, such as a holding table (TQ %, KG/H/ENG, IAS by
weight and flight level). The user types the table values on either side of the
point they want; the app gives the interpolated result. It must work with no
internet connection, in flight.

The app stores no tables. Everything comes from what the user types, so it never
needs updating when the manual changes.

## Screen

One screen, laid out like the user's spreadsheet sketch:

```
x = [      ]
y = [      ]

              Y   [ Y1   ] [ Y2   ]
     X  [ X1 ]    [ c11  ] [ c12  ]
        [ X2 ]    [ c21  ] [ c22  ]

Result = 68.39  366.8  171.4                [Clear]

Ready offline
```

- The second row (X2, c21, c22) and the second column (Y2, c12, c22) are optional.
  While empty they are drawn slightly grey, so they read as optional but still
  fillable. A field turns normal as soon as it holds text.
- **Clear** empties every field.
- Colours follow the phone's light or dark mode, so the screen is not bright
  white at night.
- A small status line at the bottom says **Ready offline** once the app's files
  are stored on the phone, or **Open once with internet to use offline** if not.

## Input rules

- **x, y, X1, X2, Y1, Y2** hold one number each and open the number pad
  (`inputmode="decimal"`).
- **Cells** hold one or more numbers separated by spaces, and open the normal
  keyboard (it has a space key). Example: `65.0 365 171`.
- In every field, a comma is read as a decimal point (`65,0` = 65.0), because
  some phone locales show a comma on the number pad. Spaces at the start or end
  are ignored; several spaces in a row count as one separator.
- Numbers may be negative (`-10`) and may have a leading `+`. Known limitation:
  the iPhone number pad has no minus key, so a negative x, y or axis value cannot
  be typed there. Cells use the normal keyboard, so negative cell values work.

## Calculation

Let `tx = (x − X1) / (X2 − X1)` and `ty = (y − Y1) / (Y2 − Y1)`.
Each cell is a list of numbers; the formula is applied position by position, so
three numbers per cell give three results.

| What is filled | Method | Result at position i |
|---|---|---|
| Both rows and both columns | bilinear | `(1−tx)(1−ty)·c11 + (1−tx)·ty·c12 + tx·(1−ty)·c21 + tx·ty·c22` |
| First row only (second row empty) | linear along Y | `c11 + ty·(c12 − c11)` |
| First column only (second column empty) | linear along X | `c11 + tx·(c21 − c11)` |
| First row and first column only | — | grey hint: "Fill the second row or the second column" |

Required fields:

- Bilinear: x, y, X1, X2, Y1, Y2, c11, c12, c21, c22.
- Linear along Y: y, Y1, Y2, c11, c12. x and X1 are optional (see below).
- Linear along X: x, X1, X2, c11, c21. y and Y1 are optional (see below).

"Second row empty" means X2, c21 and c22 are all empty. As soon as any of them is
filled, the second row is in use and all three are required. Same for the second
column.

When the second row is empty, x and X1 are optional, but once x is filled X1 is
required and x must equal it, otherwise the app shows "x 22.1 is not 22: fill the second row to interpolate
along X". This stops a forgotten row from silently giving the wrong answer.
The same rule applies to y and Y1 when the second column is empty.

Axis values may be in either order (X1 > X2 is fine).

### Rounding

Each result is shown with one more decimal place than the most precise corner
value used at that position, counting decimals as typed (`65.0` has one).
For the 22.1 t / FL80 example, the TQ corners have 1 decimal, so TQ shows 2 (`68.39`); fuel and IAS
corners have 0, so they show 1 (`366.8`, `171.4`).

## When there is no result

Messages name fields as they appear on screen: x, y, first X, second X, first Y,
second Y, top-left cell, top-right cell, bottom-left cell, bottom-right cell.

While required fields are empty, or hold a number still being typed (`-`, `.`),
the result line shows `—` with a grey hint naming them ("Fill in: x, bottom-right
cell"). This is not an error: nothing turns red just because typing is unfinished.
With nothing typed, the hint is "Enter the values from the table"; with only the
first row and column, it is "Fill the second row or the second column".

Once fields are filled, the result line shows `—` and a red message when:

- x is outside the range between X1 and X2, or y outside Y1–Y2
  ("x 23.4 is outside 22–23"). The app never extrapolates.
- X1 equals X2, or Y1 equals Y2 (when both are used).
- A field holds something that is not a number. That field is outlined in red.
- The cells in use do not all hold the same count of numbers ("Each cell needs
  the same number of values: top-left cell has 3, bottom-right cell has 2").
- x ≠ X1 with the second row empty, or y ≠ Y1 with the second column empty.

If several problems exist, the first in this order is shown: unreadable number,
missing fields (grey hint), equal axis values, x/y out of range or mismatched,
cell count mismatch.

## Memory

Every field is saved to the phone (`localStorage`) on each change and restored
when the app opens. **Clear** empties the fields and the saved copy.

## Offline

- `sw.js` (service worker) stores every app file on the phone the first time the
  app is opened with internet, under a versioned cache name (`interpolator-v1`).
  After that, every request is answered from the phone first, and the network
  is only used for files not stored.
- Updating: changing any app file means bumping the cache version. The phone
  downloads the new version the next time the app is opened with internet and
  uses it from the following launch. The old cache is deleted.
- iPhone: a home-screen app keeps its own storage, separate from Safari. After
  "Add to Home Screen", open it once **from the home-screen icon** with internet.
- The math runs on the phone; nothing is ever sent anywhere.
- Before relying on it in flight: open it once in airplane mode to confirm.

## Files

```
index.html             the screen
style.css              layout and the grey optional row/column
app.js                 reads fields, calls the math, shows result or message,
                       saves/restores fields, shows the offline status
interpolate.js         the math only, no screen code: parse, check, interpolate,
                       round. Exports one function, compute(fields) →
                       { values: string[] } or { error: string, field?: string }
                       or { incomplete: true }
manifest.webmanifest   name "Interpolator", icons, display "standalone"
sw.js                  offline storage (see Offline)
icons/                 180 px (iPhone), 192 px and 512 px (Android)
tools/make_icons.py    draws the icons (Python + Pillow)
tests/interpolate.test.js
```

`interpolate.js` is written so it runs both in the browser and in Node, so the
same file is tested and shipped.

## Testing

Automatic, with Node's built-in test runner (`node --test`), on `interpolate.js`:

- The 22.1 t / FL80 example gives `68.39 366.8 171.4`.
- Exact table points return the corner values.
- Linear along Y only and along X only.
- Axes given in descending order.
- Comma as decimal point; extra spaces; negative cell values.
- Every "no result" case above, including which message wins when several apply.
- Incomplete input gives `incomplete`, not an error.

By hand, in a browser at phone size: layout, grey optional row and column,
result updating while typing, Clear, values restored after reload, the offline
status line, and the app loading with the network turned off.

## Hosting

GitHub Pages, from a public repository, at
`https://<github-name>.github.io/interpolator/`. Claude prepares the files and
the git repository; the user signs in to GitHub and publishes. All paths in the
app are relative so it works under the `/interpolator/` sub-path.

Install: iPhone → Safari → Share → Add to Home Screen. Android → Chrome →
Install app.

## Out of scope

- Storing tables in the app.
- Extrapolation.
- Grids larger than 2 × 2.
- App Store / Google Play distribution.
