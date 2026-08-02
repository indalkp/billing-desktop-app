// Client-side preview calc — mirrors electron/queries.js server-side logic so the
// invoice form can show live totals before save. The server recomputes authoritatively on save.

export function calcItem({ rate, quantity, discount = 0, gstRate = 0, invoiceType, sameState }) {
  const taxable = rate * quantity - discount;
  let cgst = 0, sgst = 0, igst = 0;
  if (invoiceType === 'gst' && gstRate > 0) {
    if (sameState) {
      cgst = +((taxable * gstRate) / 200).toFixed(2);
      sgst = +((taxable * gstRate) / 200).toFixed(2);
    } else {
      igst = +((taxable * gstRate) / 100).toFixed(2);
    }
  }
  const total = +(taxable + cgst + sgst + igst).toFixed(2);
  return { taxable: +taxable.toFixed(2), cgst, sgst, igst, total };
}

export function calcInvoiceTotals(items) {
  const subtotal = items.reduce((s, i) => s + i.taxable, 0);
  const cgst = items.reduce((s, i) => s + i.cgst, 0);
  const sgst = items.reduce((s, i) => s + i.sgst, 0);
  const igst = items.reduce((s, i) => s + i.igst, 0);
  const raw = subtotal + cgst + sgst + igst;
  const rounded = Math.round(raw);
  const roundOff = +(rounded - raw).toFixed(2);
  return {
    subtotal: +subtotal.toFixed(2),
    cgst: +cgst.toFixed(2),
    sgst: +sgst.toFixed(2),
    igst: +igst.toFixed(2),
    roundOff,
    total: rounded,
  };
}

export const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;
export const MOBILE_REGEX = /^[6-9]\d{9}$/;

export function isValidGSTIN(gstin) {
  if (!gstin) return true; // optional field
  return GSTIN_REGEX.test(gstin.toUpperCase());
}

export function isValidMobile(mobile) {
  if (!mobile) return true; // optional (walk-in customer)
  return MOBILE_REGEX.test(mobile);
}

export const INDIAN_STATES = [
  'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Goa', 'Gujarat',
  'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh',
  'Maharashtra', 'Manipur', 'Meghalaya', 'Mizoram', 'Nagaland', 'Odisha', 'Punjab',
  'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura', 'Uttar Pradesh',
  'Uttarakhand', 'West Bengal', 'Delhi', 'Jammu and Kashmir', 'Ladakh', 'Chandigarh',
  'Puducherry',
];

// Official GST state (TIN) codes — the first two digits of a GSTIN and the "Place of Supply"
// code a compliant tax invoice must show.
export const STATE_CODES = {
  'Jammu and Kashmir': '01', 'Himachal Pradesh': '02', 'Punjab': '03', 'Chandigarh': '04',
  'Uttarakhand': '05', 'Haryana': '06', 'Delhi': '07', 'Rajasthan': '08', 'Uttar Pradesh': '09',
  'Bihar': '10', 'Sikkim': '11', 'Arunachal Pradesh': '12', 'Nagaland': '13', 'Manipur': '14',
  'Mizoram': '15', 'Tripura': '16', 'Meghalaya': '17', 'Assam': '18', 'West Bengal': '19',
  'Jharkhand': '20', 'Odisha': '21', 'Chhattisgarh': '22', 'Madhya Pradesh': '23', 'Gujarat': '24',
  'Maharashtra': '27', 'Karnataka': '29', 'Goa': '30', 'Kerala': '32', 'Tamil Nadu': '33',
  'Puducherry': '34', 'Telangana': '36', 'Andhra Pradesh': '37', 'Ladakh': '38',
};

export function stateCode(stateName) {
  return STATE_CODES[stateName] || '';
}

// Groups invoice line items into the HSN/SAC-wise tax summary a compliant GST tax invoice must
// carry: one row per (HSN, GST rate) with taxable value and the CGST/SGST/IGST split, plus totals.
export function buildHsnSummary(items) {
  const map = new Map();
  for (const it of items) {
    const hsn = it.hsn_code || '—';
    const rate = it.gst_rate || 0;
    const key = `${hsn}|${rate}`;
    if (!map.has(key)) map.set(key, { hsn, rate, taxable: 0, cgst: 0, sgst: 0, igst: 0 });
    const row = map.get(key);
    row.taxable += it.taxable_amount ?? it.taxable ?? 0;
    row.cgst += it.cgst || 0;
    row.sgst += it.sgst || 0;
    row.igst += it.igst || 0;
  }
  const rows = [...map.values()].map((r) => ({
    ...r,
    taxable: +r.taxable.toFixed(2), cgst: +r.cgst.toFixed(2), sgst: +r.sgst.toFixed(2), igst: +r.igst.toFixed(2),
  }));
  const totals = rows.reduce(
    (t, r) => ({ taxable: t.taxable + r.taxable, cgst: t.cgst + r.cgst, sgst: t.sgst + r.sgst, igst: t.igst + r.igst }),
    { taxable: 0, cgst: 0, sgst: 0, igst: 0 }
  );
  return {
    rows,
    totals: { taxable: +totals.taxable.toFixed(2), cgst: +totals.cgst.toFixed(2), sgst: +totals.sgst.toFixed(2), igst: +totals.igst.toFixed(2) },
  };
}
