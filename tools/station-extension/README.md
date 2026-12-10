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

## Hype: what the reading rests on

Hype's pages were looked at by hand on 10 December 2026 and described in words; `hype.js` was written from that
description and tried against a stand-in built from it. Version 1.2 was then run against Hype itself: the sales
lines came out equal to Hype's own export; the products did not, because Hype draws that list empty, with
"0 от 0" under it, before its data arrives. Version 1.3 waits for the page's requests to come back and the rows to
stop changing before it believes an empty list; that has been tried against the stand-in only. What the reader
relies on:

- **Hype's address.** Hype is read at its own servers (`*.athype.net`, any port) and, inside the restaurant, at the till's address on the local network (192.168.x.x, 10.x.x.x, 172.16–31.x.x). A manifest cannot name "any local address", so `manifest.json` names every plain-http page and `hook.js`, `hype.js` and `background.js` leave every other page alone. The
  restaurant's own server is not named anywhere in this project.
- **The sales lines** are the report Информация > "Детайлни данни за продажби"
  (`#/back-office/information-section/reports/table-account-elements-detailed`): one row for every article sold,
  newest first, fifty to a screen. It opens on the current month.
- **Its days** are two text boxes, "Период от" and "Период до", holding `DD.MM.YYYY HH:MM`. Typing a whole date
  and time into one makes the list load again by itself about two seconds later. The reader types the days asked
  for, waits for the list to load again, and checks every row it reads against those days.
- **The products** are the Products page (`#/back-office/products-section/products`), twenty to a screen.
- **Under both lists** sits the same group: a counter such as `1 - 50 от 125` and the buttons "Назад" and
  "Напред", each switched off at its end of the list.

- **Whose day a line is.** The report chooses bills by when they were closed and shows each line by when it was
  rung up, so a list for some days can hold lines of an earlier day (a bill opened the evening before). Version
  1.4 takes those as part of the list; 1.3 stopped there.
- **Which Hype tab.** Hype may be open in several tabs, and a tab that is loaded afresh loses what somebody was
  typing in it. So the station keeps to one tab: the one it read last time, to begin with the one opened first.
  That tab shows a small mark in its corner, "Komat station reads this tab", with a button "Not this tab" that
  sends the station to another Hype tab.

The lists are found by Angular Material's names where the page has them (`mat-row`, `.mat-paginator-range-label`)
and otherwise by what the page says about itself: table rows and cells, the buttons' names, the counter's
wording, the boxes' names. Those names are at the top of `hype.js` (`PAGES`, `BOX`, `NAMES`).

To try a change, load this folder as an unpacked extension on any computer whose Chrome is signed in to Hype, open
the back office, switch on "The restaurant computer" in its Settings for the time of the trial, and press Refresh
in that same browser. Switch it off again afterwards. The restaurant's own computer only ever needs the finished
folder. When a reading fails, the phone says why, and "What the last refresh saw" in that Settings box lists the
headings and counts.

Rules the reading keeps, and any change to it should keep: read-only; only a list's own page buttons and the
report's two date boxes, at the pace a page loads; no password is typed and no sign-in is attempted; no request is
sent to Hype other than the ones the page itself makes; half a list, or a list showing other days than the ones
asked for, is refused, not saved. Hype's terms of use speak against automated reading of its software. Whether
reading the restaurant's own numbers this way is acceptable is for the restaurant to settle with Hype.

## What the back office needs

**Sales: one row for every article sold** (a line of a bill), not totals. The first row is the headings. Hype's
own headings are understood as they stand, on the screen and in the report's CSV:

| Hype's heading | read as |
|---|---|
| Дата и час | the date and the time |
| Артикул (Рецепта in the CSV) | the article |
| Количество (`1 бр.`, `5.100 бр.` is 5.1) | the quantity |
| Меню категория | the group: it tells food from drinks |
| Продажна цена с ДДС | **the sum of the line**, quantity times price, not the price of one |
| Продажна цена без ДДС | not used |
| Себестойност | the cost of the line |
| Оператор | the waiter |
| Номер на сметка | the bill |
| Клиент | the customer |
| Работно място, Валута | not used |

The report has no table and no way of paying in it, so the back office shows neither for days read from it. The
CSV's first line (the period) is passed over. Where a reader builds the rows itself, these plain names are the
safest:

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
