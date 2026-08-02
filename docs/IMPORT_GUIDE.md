# Import Guide — Products & Customers

You can bring your existing product list and customer list into the app from almost any other
software (Tally, Busy, Vyapar, a shop POS, an old Excel sheet, or Google Sheets). You do **not**
need to reformat your data first — the importer lets you **map your columns to ours**, so whatever
your column names are, they just work.

Open **Settings → Import Data**.

## 1. What you can bring in

- **Products** — your item master (name, price, GST %, HSN, stock, etc.)
- **Customers** — your party/customer list (name, mobile, GSTIN, balance, etc.)

## 2. Two ways to give it your data

- **Upload a CSV file** — in Excel or Google Sheets, use *File → Save As / Download → CSV*, then
  click **Upload CSV file**.
- **Paste a table** — select your rows in Excel/Google Sheets (including the header row), copy, and
  paste into the box. Tab-separated paste is detected automatically.

The **first row must be your column headings** (e.g. `Item Name, Rate, GST`). Everything below it is
treated as data.

## 3. Map your columns

After reading your data, you'll see one dropdown per app field. The app **auto-guesses** the match
from your header names (e.g. a `Rate` or `MRP` column maps to **Sale Price**). Fix anything that's
wrong, and set a field to **"— none —"** to skip it.

### Product fields

| App field         | Required | Accepts headers like                          |
|-------------------|----------|-----------------------------------------------|
| Product Name      | **Yes**  | name, product, item, description              |
| Category          | no       | category, group, type (created if new)        |
| HSN/SAC           | no       | hsn, sac, hsn code                            |
| Unit              | no       | unit, uom (default: Pcs)                      |
| Sale Price        | no       | price, rate, mrp, selling price               |
| Purchase Price    | no       | cost, cost price, buy price                   |
| GST %             | no       | gst, tax, tax rate                            |
| Opening Stock     | no       | stock, qty, quantity, on hand                 |
| Min Stock Level   | no       | min stock, reorder level                      |

### Customer fields

| App field         | Required | Accepts headers like                          |
|-------------------|----------|-----------------------------------------------|
| Customer Name     | **Yes**  | name, customer, party                         |
| Mobile            | no       | mobile, phone, contact                        |
| Email             | no       | email, mail                                   |
| GSTIN             | no       | gstin, gst no                                 |
| State             | no       | state                                         |
| Address           | no       | address, city, location                       |
| Opening Balance   | no       | balance, outstanding, due                     |
| Credit Limit      | no       | credit limit, limit                           |

Numbers are cleaned up automatically — `₹1,250`, `1,250.50` and `5%` all import correctly.

## 4. Preview and import

You'll see a preview of the first few mapped rows and a valid-row count. Click **Import**.

- **Re-importing is safe.** A product with the same **name**, or a customer with the same
  **name + mobile**, is **updated** rather than duplicated. So you can fix your sheet and import
  again without creating copies.
- Rows without a name are skipped and listed in the result.

## 5. Sample template

Not sure of the format? Click **Download sample template** on the Import screen to get a ready-made
CSV with the right headings and one example row. Fill it in and import it back.
