import QRCode from 'qrcode';
import { formatCurrency, formatDate, numberToWords } from './formatters';
import { stateCode, buildHsnSummary } from './gstCalc';

// This HTML is only ever loaded into an isolated, preload-less hidden BrowserWindow purely for
// printing (see electron/print.js) — but escaping user-entered text (company/customer/product
// names) before splicing it into markup is still the correct default, not optional.
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Company print-section toggles default to ON — an unset/null/undefined column (fresh row before
// migration, or a boolean coming back as null) must not hide something that's always been shown.
// Only an explicit 0 turns a section off.
function isOn(value) {
  return value !== 0 && value !== false;
}

const DEFAULT_BRAND = '#00A97A'; // deep dairy green-teal — matches the app's default accent

// #RRGGBB → "r, g, b" so we can build rgba() tints from a single brand colour.
function hexToRgb(hex) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(String(hex || '').trim());
  if (!m) return '0, 169, 122';
  return `${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)}`;
}

// Perceived luminance → pick black or white text that stays readable on the brand colour band.
function contrastText(hex) {
  const [r, g, b] = hexToRgb(hex).split(',').map((n) => parseInt(n, 10));
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return lum > 0.62 ? '#111' : '#fff';
}

const PAPER_CSS = {
  a4: 'width: 190mm; font-size: 12.5px;',
  a5: 'width: 130mm; font-size: 11.5px;',
  thermal_80: 'width: 76mm; font-size: 11px;',
  thermal_58: 'width: 54mm; font-size: 10px;',
};

const COPY_LABELS = {
  original: 'ORIGINAL FOR RECIPIENT',
  duplicate: 'DUPLICATE FOR SUPPLIER',
  transport: 'TRANSPORTATION COPY',
  office: 'OFFICE COPY',
};

async function buildUpiQr(company, invoice) {
  if (!company.upi_id || !isOn(company.show_upi_qr)) return null;
  const uri = `upi://pay?pa=${encodeURIComponent(company.upi_id)}&pn=${encodeURIComponent(company.name || '')}&am=${invoice.total}&tn=${encodeURIComponent(invoice.invoice_number)}`;
  try {
    return await QRCode.toDataURL(uri, { width: 120, margin: 1 });
  } catch (e) {
    return null;
  }
}

function docStyles(paperSize, isThermal, templateStyle, brand) {
  const colored = templateStyle !== 'classic'; // 'classic' = plain B&W; anything else = branded colour
  const rgb = hexToRgb(brand);
  const onBrand = contrastText(brand);
  const bandBg = colored ? brand : '#1a1a2e';
  const bandText = colored ? onBrand : '#fff';
  const tint = colored ? `rgba(${rgb}, 0.08)` : '#f2f2f7';
  const rule = colored ? brand : '#1a1a2e';
  return `
    @page { size: auto; margin: 8mm; }
    @media print { .totals, .signature, .hsn-summary, .doc-foot { break-inside: avoid; } }
    * { box-sizing: border-box; }
    body { font-family: 'Segoe UI', 'Inter', Arial, sans-serif; margin: 0; padding: ${isThermal ? '3mm' : '0'}; color: #1a1a2e; }
    .doc { ${PAPER_CSS[paperSize] || PAPER_CSS.a4}; margin: 0 auto; }
    .muted { color: #666; font-size: 0.9em; }
    .strong { font-weight: 700; }

    /* Letterhead band */
    .band { background: ${bandBg}; color: ${bandText}; padding: ${isThermal ? '8px' : '12px 16px'}; display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; border-radius: ${isThermal ? '0' : '6px 6px 0 0'}; }
    .band .co { display: flex; gap: 12px; align-items: center; }
    .band img { max-width: 58px; max-height: 58px; object-fit: contain; background: #fff; border-radius: 6px; padding: 3px; }
    .band h1 { font-size: ${isThermal ? '15px' : '22px'}; margin: 0 0 2px; letter-spacing: 0.3px; }
    .band .co-lines { font-size: 0.82em; opacity: 0.95; line-height: 1.45; }
    .band .title { text-align: right; }
    .band .title .t { font-size: ${isThermal ? '13px' : '17px'}; font-weight: 800; letter-spacing: 1px; }
    .copy-badge { display: inline-block; margin-top: 4px; padding: 2px 8px; font-size: 0.7em; font-weight: 700; letter-spacing: 0.04em; background: rgba(255,255,255,0.22); border: 1px solid rgba(255,255,255,0.5); border-radius: 3px; }

    /* Meta row: bill-to + invoice details */
    .meta { display: flex; gap: 12px; border: 1px solid ${colored ? `rgba(${rgb},0.35)` : '#ddd'}; border-top: none; }
    .meta > div { flex: 1; padding: 8px 12px; font-size: 0.9em; line-height: 1.5; }
    .meta .divider { border-left: 1px solid ${colored ? `rgba(${rgb},0.25)` : '#eee'}; }
    .meta .label { font-size: 0.72em; text-transform: uppercase; letter-spacing: 0.05em; color: ${colored ? brand : '#888'}; font-weight: 700; margin-bottom: 2px; }

    table { width: 100%; border-collapse: collapse; }
    .items { margin-top: 10px; }
    .items th { text-align: left; padding: 6px 7px; font-size: 0.78em; text-transform: uppercase; letter-spacing: 0.02em; background: ${bandBg}; color: ${bandText}; }
    .items td { text-align: left; padding: 5px 7px; border-bottom: 1px solid #eee; font-size: 0.92em; }
    .items tbody tr:nth-child(even) { background: ${tint}; }
    td.num, th.num { text-align: right; }
    tfoot td { font-weight: 700; border-top: 2px solid ${rule}; }

    .lower { display: flex; gap: 14px; margin-top: 10px; flex-wrap: wrap; }
    .lower .left { flex: 1.1; min-width: 45%; }
    .lower .right { flex: 1; min-width: 40%; }

    .amount-words { margin: 6px 0; font-size: 0.9em; background: ${tint}; padding: 6px 10px; border-radius: 4px; }
    .totals { width: 100%; }
    .totalline { display: flex; justify-content: space-between; padding: 3px 0; font-size: 0.92em; }
    .totalline.grand { font-weight: 800; font-size: 1.12em; background: ${bandBg}; color: ${bandText}; padding: 7px 10px; border-radius: 4px; margin-top: 5px; }

    .hsn-summary { margin-top: 10px; }
    .hsn-summary th, .hsn-summary td { border: 1px solid ${colored ? `rgba(${rgb},0.3)` : '#ccc'}; padding: 4px 6px; font-size: 0.8em; }
    .hsn-summary th { background: ${tint}; text-align: right; }
    .hsn-summary th:first-child { text-align: left; }

    .bank-details { font-size: 0.85em; line-height: 1.5; }
    .bank-details .label { color: ${colored ? brand : '#888'}; font-weight: 700; text-transform: uppercase; font-size: 0.8em; }
    .qr { text-align: center; }
    .terms { margin-top: 10px; font-size: 0.8em; color: #555; }
    .terms .label { color: ${colored ? brand : '#888'}; font-weight: 700; text-transform: uppercase; font-size: 0.85em; }
    .signature { margin-top: 8px; text-align: right; font-size: 0.9em; }
    .signature .line { margin-top: 34px; border-top: 1px solid #999; display: inline-block; padding-top: 4px; min-width: 170px; text-align: center; }
    .doc-foot { margin-top: 12px; padding-top: 6px; border-top: 1px solid ${rule}; font-size: 0.8em; color: #777; text-align: center; }
  `;
}

function bankDetailsHtml(company) {
  if (!isOn(company.show_bank_details)) return '';
  const rows = [
    ['Bank', company.bank_name],
    ['A/c Name', company.bank_account_name],
    ['A/c No.', company.bank_account_number],
    ['IFSC', company.bank_ifsc],
    ['Branch', company.bank_branch],
  ].filter(([, v]) => v);
  if (!rows.length) return '';
  return `
    <div class="bank-details">
      <div class="label">Bank Details</div>
      ${rows.map(([label, v]) => `<div><strong>${escapeHtml(label)}:</strong> ${escapeHtml(v)}</div>`).join('')}
    </div>`;
}

// HSN/SAC-wise tax summary — the compliant place for the CGST/SGST/IGST split, grouped by HSN
// and rate. Skipped for non-GST invoices and thermal rolls (too narrow).
function hsnSummaryHtml(invoice, isThermal) {
  if (invoice.invoice_type !== 'gst' || isThermal) return '';
  const { rows, totals } = buildHsnSummary(invoice.items);
  if (!rows.length) return '';
  const isIgst = totals.igst > 0;
  const head = isIgst
    ? '<th>HSN/SAC</th><th class="num">Taxable</th><th class="num">IGST</th><th class="num">Total Tax</th>'
    : '<th>HSN/SAC</th><th class="num">Taxable</th><th class="num">CGST</th><th class="num">SGST</th><th class="num">Total Tax</th>';
  const body = rows.map((r) => {
    const tax = isIgst ? r.igst : r.cgst + r.sgst;
    return isIgst
      ? `<tr><td>${escapeHtml(r.hsn)}</td><td class="num">${formatCurrency(r.taxable)}</td><td class="num">${formatCurrency(r.igst)}</td><td class="num">${formatCurrency(tax)}</td></tr>`
      : `<tr><td>${escapeHtml(r.hsn)}</td><td class="num">${formatCurrency(r.taxable)}</td><td class="num">${formatCurrency(r.cgst)}</td><td class="num">${formatCurrency(r.sgst)}</td><td class="num">${formatCurrency(tax)}</td></tr>`;
  }).join('');
  const totalTax = isIgst ? totals.igst : totals.cgst + totals.sgst;
  const foot = isIgst
    ? `<td class="num strong">Total</td><td class="num strong">${formatCurrency(totals.taxable)}</td><td class="num strong">${formatCurrency(totals.igst)}</td><td class="num strong">${formatCurrency(totalTax)}</td>`
    : `<td class="num strong">Total</td><td class="num strong">${formatCurrency(totals.taxable)}</td><td class="num strong">${formatCurrency(totals.cgst)}</td><td class="num strong">${formatCurrency(totals.sgst)}</td><td class="num strong">${formatCurrency(totalTax)}</td>`;
  return `
    <table class="hsn-summary">
      <thead><tr>${head}</tr></thead>
      <tbody>${body}</tbody>
      <tfoot><tr>${foot}</tr></tfoot>
    </table>`;
}

export async function buildInvoiceHtml(invoice, company, paperSize = 'a4', copyType = 'original', templateStyle = 'classic') {
  const isThermal = paperSize.startsWith('thermal');
  const isGst = invoice.invoice_type === 'gst';
  const brand = company.brand_color || DEFAULT_BRAND;
  const qr = await buildUpiQr(company, invoice);
  const bankHtml = bankDetailsHtml(company);
  const copyLabel = isOn(company.show_copy_label) ? (COPY_LABELS[copyType] || COPY_LABELS.original) : '';
  const docTitle = isGst ? 'TAX INVOICE' : 'INVOICE';

  const logo = company.logo_path && isOn(company.show_logo)
    ? `<img src="file://${company.logo_path.replace(/\\/g, '/')}" alt="" />`
    : '';

  // Place of supply: the customer's state governs it; fall back to the company's home state for
  // walk-in customers. Shows the numeric GST state code a compliant invoice needs.
  const posState = invoice.customer?.state || company.state || '';
  const posCode = stateCode(posState);
  const placeOfSupply = posState ? `${escapeHtml(posState)}${posCode ? ` (${posCode})` : ''}` : '';

  const itemRows = invoice.items.map((it, idx) => {
    const taxable = it.taxable_amount ?? it.taxable ?? (it.rate * it.quantity - (it.discount || 0));
    const taxAmt = (it.cgst || 0) + (it.sgst || 0) + (it.igst || 0);
    return `
      <tr>
        <td>${idx + 1}</td>
        <td>${escapeHtml(it.product_name)}</td>
        ${!isThermal ? `<td>${escapeHtml(it.hsn_code) || '—'}</td>` : ''}
        <td class="num">${it.quantity}</td>
        <td class="num">${formatCurrency(it.rate)}</td>
        ${!isThermal ? `<td class="num">${formatCurrency(taxable)}</td>` : ''}
        ${isGst && !isThermal ? `<td class="num">${it.gst_rate ? it.gst_rate + '%' : '—'}</td>` : ''}
        ${isGst && !isThermal ? `<td class="num">${formatCurrency(taxAmt)}</td>` : ''}
        <td class="num">${formatCurrency(it.total)}</td>
      </tr>`;
  }).join('');

  const colCount = 4 + (!isThermal ? 1 : 0) /*hsn*/ + (!isThermal ? 1 : 0) /*taxable*/ + (isGst && !isThermal ? 2 : 0) /*rate+tax*/;

  const gstLines = isGst ? `
    ${invoice.cgst ? `<div class="totalline"><span>CGST</span><span>${formatCurrency(invoice.cgst)}</span></div>` : ''}
    ${invoice.sgst ? `<div class="totalline"><span>SGST</span><span>${formatCurrency(invoice.sgst)}</span></div>` : ''}
    ${invoice.igst ? `<div class="totalline"><span>IGST</span><span>${formatCurrency(invoice.igst)}</span></div>` : ''}
  ` : '';

  return `
  <html>
  <head>
    <meta charset="utf-8" />
    <style>${docStyles(paperSize, isThermal, templateStyle, brand)}</style>
  </head>
  <body>
    <div class="doc">
      <div class="band">
        <div class="co">
          ${logo}
          <div>
            <h1>${escapeHtml(company.name) || 'Your Company'}</h1>
            <div class="co-lines">
              ${escapeHtml(company.address) || ''}<br/>
              ${escapeHtml(company.mobile) || ''}${company.email ? ' · ' + escapeHtml(company.email) : ''}
              ${company.gstin ? `<br/>GSTIN: ${escapeHtml(company.gstin)}` : ''}
            </div>
          </div>
        </div>
        <div class="title">
          <div class="t">${docTitle}</div>
          ${copyLabel ? `<div class="copy-badge">${escapeHtml(copyLabel)}</div>` : ''}
        </div>
      </div>

      <div class="meta">
        <div>
          <div class="label">Bill To</div>
          <div class="strong">${invoice.customer ? escapeHtml(invoice.customer.name) : 'Walk-in Customer'}</div>
          ${invoice.customer?.address ? `<div class="muted">${escapeHtml(invoice.customer.address)}</div>` : ''}
          ${invoice.customer?.mobile ? `<div>${escapeHtml(invoice.customer.mobile)}</div>` : ''}
          ${invoice.customer?.gstin ? `<div>GSTIN: ${escapeHtml(invoice.customer.gstin)}</div>` : ''}
          ${invoice.customer?.state ? `<div>State: ${escapeHtml(invoice.customer.state)}${stateCode(invoice.customer.state) ? ` (${stateCode(invoice.customer.state)})` : ''}</div>` : ''}
        </div>
        <div class="divider">
          <div class="label">Invoice Details</div>
          <div><strong>No:</strong> ${escapeHtml(invoice.invoice_number)}</div>
          <div><strong>Date:</strong> ${formatDate(invoice.invoice_date)}</div>
          ${invoice.due_date ? `<div><strong>Due:</strong> ${formatDate(invoice.due_date)}</div>` : ''}
          ${isGst && placeOfSupply ? `<div><strong>Place of Supply:</strong> ${placeOfSupply}</div>` : ''}
          ${isGst ? `<div><strong>Reverse Charge:</strong> No</div>` : ''}
        </div>
      </div>

      <table class="items">
        <thead>
          <tr>
            <th>#</th><th>Item</th>${!isThermal ? '<th>HSN/SAC</th>' : ''}<th class="num">Qty</th><th class="num">Rate</th>
            ${!isThermal ? '<th class="num">Taxable</th>' : ''}
            ${isGst && !isThermal ? '<th class="num">GST%</th><th class="num">Tax</th>' : ''}
            <th class="num">Amount</th>
          </tr>
        </thead>
        <tbody>${itemRows}</tbody>
      </table>

      <div class="lower">
        <div class="left">
          ${!isThermal && isOn(company.show_amount_words) ? `<div class="amount-words"><strong>Amount in words:</strong> ${escapeHtml(numberToWords(invoice.total))}</div>` : ''}
          ${hsnSummaryHtml(invoice, isThermal)}
          ${bankHtml}
          ${qr ? `<div class="qr" style="margin-top:8px"><img src="${qr}" width="96" height="96" /><div class="muted">Scan to Pay via UPI</div></div>` : ''}
        </div>
        <div class="right">
          <div class="totals">
            <div class="totalline"><span>Taxable Value</span><span>${formatCurrency(invoice.subtotal)}</span></div>
            ${gstLines}
            ${invoice.round_off ? `<div class="totalline"><span>Round Off</span><span>${formatCurrency(invoice.round_off)}</span></div>` : ''}
            <div class="totalline grand"><span>Grand Total</span><span>${formatCurrency(invoice.total)}</span></div>
          </div>
          <div class="muted" style="margin-top:6px">Payment: ${escapeHtml(invoice.payment_mode)}</div>
          ${company.invoice_terms ? `<div class="terms"><div class="label">Terms &amp; Conditions</div>${escapeHtml(company.invoice_terms).replace(/\n/g, '<br/>')}</div>` : ''}
          ${!isThermal && isOn(company.show_signature) ? `<div class="signature"><div class="line">Authorised Signatory<br/>For ${escapeHtml(company.name) || 'Your Company'}</div></div>` : ''}
        </div>
      </div>

      <div class="doc-foot">This is a computer-generated invoice. Thank you for your business!</div>
    </div>
  </body>
  </html>`;
}

// Generic report template shared by all 5 report pages — same branded header/table/footer
// structure as the invoice, so a printed report reads as a real document instead of a screenshot
// of the app (see PrintPreviewModal for how this replaces window.print()).
export function buildReportHtml(title, dateRangeLabel, company, summaryCards, columns, rows, paperSize = 'a4') {
  const isThermal = paperSize.startsWith('thermal');
  const brand = company.brand_color || DEFAULT_BRAND;
  const logo = company.logo_path && isOn(company.show_logo)
    ? `<img src="file://${company.logo_path.replace(/\\/g, '/')}" alt="" />`
    : '';
  const summaryHtml = (summaryCards || [])
    .map((c) => `<div class="totalline"><span>${escapeHtml(c.label)}</span><span>${escapeHtml(c.value)}</span></div>`)
    .join('');
  const headerRow = columns.map((c) => `<th${c.num ? ' class="num"' : ''}>${escapeHtml(c.label)}</th>`).join('');
  const bodyRows = rows
    .map((r) => `<tr>${columns.map((c) => `<td${c.num ? ' class="num"' : ''}>${escapeHtml(r[c.key])}</td>`).join('')}</tr>`)
    .join('');

  return `
  <html>
  <head>
    <meta charset="utf-8" />
    <style>${docStyles(paperSize, isThermal, 'modern', brand)}</style>
  </head>
  <body>
    <div class="doc">
      <div class="band">
        <div class="co">
          ${logo}
          <div>
            <h1>${escapeHtml(company.name) || 'Your Company'}</h1>
            <div class="co-lines">${escapeHtml(company.address) || ''}${company.gstin ? `<br/>GSTIN: ${escapeHtml(company.gstin)}` : ''}</div>
          </div>
        </div>
        <div class="title">
          <div class="t">${escapeHtml(title)}</div>
          ${dateRangeLabel ? `<div class="copy-badge">${escapeHtml(dateRangeLabel)}</div>` : ''}
        </div>
      </div>

      ${summaryHtml ? `<div class="totals" style="margin: 10px 0;">${summaryHtml}</div>` : ''}

      <table class="items">
        <thead><tr>${headerRow}</tr></thead>
        <tbody>${bodyRows || `<tr><td colspan="${columns.length}" class="muted">No data for this range.</td></tr>`}</tbody>
      </table>

      <div class="doc-foot">${escapeHtml(company.name) || ''} · Generated ${formatDate(new Date().toISOString())}</div>
    </div>
  </body>
  </html>`;
}
