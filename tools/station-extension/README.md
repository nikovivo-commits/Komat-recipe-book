# Komat station

A Chrome extension for the one computer that stays on in the restaurant. It answers the Refresh buttons of the
Komat books: it reads the page that is already open and signed in on that computer, and hands what it read to the
book's page in the next tab. It does nothing unless a manager presses Refresh.

| Refresh in | reads | off | files |
|---|---|---|---|
| the floor book, Guests | the reservations | the open Reservation.Tools tab | `hook.js`, `tool.js` |
| the back office, Today | the sales lines of the day | the open Hype back office tab | `hook.js`, `hype.js` |
| the back office, Stock | every product with its quantity | the same Hype tab | `hook.js`, `hype.js` |

`app.js` runs on the books' pages and passes requests and answers along; `background.js` finds the right tab.
The packed copy people install is `floor/station/komat-station.zip` (the same files in a folder called
`komat-station`); `floor/station/index.html` is the set-up page.

## Hype: what is done and what is not

The reading of Hype was written without sight of Hype, and tried only against a made-up stand-in. Three things
have to be put right on the real pages before Refresh in the back office works:

1. **Hype's address.** `manifest.json` names `http://hype.invalid/*` in three places. Replace it with the address
   of Hype's back office as the address bar shows it, ending in `/*`.
2. **The page that lists the sales lines.** `PAGES.sales.hash` at the top of `hype.js` is empty. Until it is
   filled in, a request for the sales is answered with a plain reason and nothing is saved.
3. **The days of that report.** `setDays(from, to)` in `hype.js` does nothing yet: the report is read as it stands.

These can be worked out on any computer whose Chrome is signed in to Hype: load this folder there as an unpacked
extension, open the back office, switch on "The restaurant computer" in its Settings for the time of the trial, and
press Refresh in that same browser. Switch it off again afterwards. The restaurant's own computer only ever needs
the finished folder.

The stock page is the Products page (`#/back-office/products-section/products`), read screen by screen through
its own "next page" button. Whether that works on the real page as it did on the stand-in has to be seen once.

Rules the reading keeps, and any change to it should keep: read-only; only the page's own buttons, at the pace a
page loads; no password is typed and no sign-in is attempted; no request is sent to Hype other than the ones the
page itself makes; half a list is refused, not saved. Hype's terms of use speak against automated reading of its
software. Whether reading the restaurant's own numbers this way is acceptable is for the restaurant to settle
with Hype.

## What the back office needs

**Sales: one row for every article sold** (a line of a bill), not totals. The first row is the headings. Hype's
own Bulgarian headings are understood; where the reader builds the rows itself, these plain names are the safest:

| heading | what | needed |
|---|---|---|
| `date` | the day it was rung up: `2026-12-09` or `09.12.2026`; the time may sit in the same cell | yes |
| `time` | `21:38` | yes, here or in `date` |
| `bill` | the bill's number: lines of one bill share it | yes |
| `article` | the article's name as Hype has it | yes |
| `quantity` | how many; below zero for a line taken back | yes |
| `total` | what the line came to, with VAT, after discounts | yes (or `price`) |
| `price` | the price of one, with VAT | no |
| `waiter` | the operator who rang it up | yes, for sales per waiter |
| `group` | the article's group or category in Hype: it tells food from drinks | no, but it helps |
| `table` | the table | no |
| `customer` | the customer's name, where a bill has one | no |
| `payment` | cash, card, … | no |
| `cost` | what the line cost to buy, where Hype knows it | no |

**Stock: one row for every product**, headings first: `name`, `warehouse`, `quantity` (a number, or Hype's own
text such as `7.280 бр.`), `unit`, `category`, `barcode`. All products may be sent; the books show the drinks.

Rows may be a table (`[[headings], [cells], …]`), records (`[{…}, …]`, nested one level), or for the sales the
text of an export file (`{ csv: '…' }`).

## The messages

On the back office's page (`…/office/`), in the page's own window:

- the page asks: `{ type: 'komat-hype-fetch', id, want: { sales: { from, to } | null, stock: true | false } }`
  (`from` and `to` are calendar days);
- the extension answers: `{ type: 'komat-hype', station: true, id, sales: { rows, error }, stock: { rows, error }, error, diag }`.
  `diag` is a few lines of headings and counts for the "What the last refresh saw" box: never a sale or a name;
- on the way: `{ type: 'komat-hype-progress', id, text }`, shown on the phone that asked.

## Handing rows over by hand

With the back office open and signed in as a manager, from the page's own console or a page script:

    await K.takeHype({ sales: { rows }, stock: { rows }, save: true })

It answers with what it understood, in numbers only: `{ ok, errors, sales: { lines, days, from, to }, stock: { products, drinks } }`.
Without `save`, the sales open on the "Check what was read" page for a manager to look at and save. A day that is
already in the book is replaced for the hours the new lines cover, so reading a day twice doubles nothing.

With no script at all: copy the rows (headings included) from a table or a sheet, open **Bring in sales from Hype**
in the back office and paste (Ctrl+V). They are read like a file and shown for checking before Save.

To try it without touching the restaurant's numbers, use the demo: `…/office/?demo`. It lives in that browser only.
