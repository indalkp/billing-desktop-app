import { useMemo, useRef, useState } from 'react';
import { api } from '../../lib/api';
import { parseDelimited, downloadCsv } from '../../lib/csv';
import { useToast } from '../../components/ui/Toast';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';

// Import Data — a column-mapping wizard that adapts to any CSV/Excel export or pasted table.
// The user picks what they're importing, drops in their data (upload or paste), then maps THEIR
// column headers onto OUR fields (auto-guessed first). No fixed template required.

// Our target fields per entity. `aliases` power the auto-guess so common header names from other
// software map without the user lifting a finger.
const SCHEMAS = {
  products: {
    label: 'Products',
    fields: [
      { key: 'name', label: 'Product Name', required: true, aliases: ['name', 'product', 'productname', 'item', 'itemname', 'description'] },
      { key: 'category', label: 'Category', aliases: ['category', 'group', 'type'] },
      { key: 'hsn_code', label: 'HSN/SAC', aliases: ['hsn', 'hsncode', 'sac', 'hsnsac'] },
      { key: 'unit', label: 'Unit', aliases: ['unit', 'uom', 'measure'] },
      { key: 'sale_price', label: 'Sale Price', aliases: ['saleprice', 'price', 'rate', 'mrp', 'sellingprice', 'sale'] },
      { key: 'purchase_price', label: 'Purchase Price', aliases: ['purchaseprice', 'costprice', 'cost', 'buyprice'] },
      { key: 'gst_rate', label: 'GST %', aliases: ['gst', 'gstrate', 'tax', 'taxrate', 'gstpercent'] },
      { key: 'current_stock', label: 'Opening Stock', aliases: ['stock', 'currentstock', 'qty', 'quantity', 'openingstock', 'onhand'] },
      { key: 'min_stock_level', label: 'Min Stock Level', aliases: ['minstock', 'minstocklevel', 'reorder', 'reorderlevel'] },
    ],
  },
  customers: {
    label: 'Customers',
    fields: [
      { key: 'name', label: 'Customer Name', required: true, aliases: ['name', 'customer', 'customername', 'party', 'partyname'] },
      { key: 'mobile', label: 'Mobile', aliases: ['mobile', 'phone', 'contact', 'mobileno', 'phoneno', 'cell'] },
      { key: 'email', label: 'Email', aliases: ['email', 'mail', 'emailid'] },
      { key: 'gstin', label: 'GSTIN', aliases: ['gstin', 'gst', 'gstno', 'gstnumber'] },
      { key: 'state', label: 'State', aliases: ['state', 'province'] },
      { key: 'address', label: 'Address', aliases: ['address', 'addr', 'location', 'city'] },
      { key: 'opening_balance', label: 'Opening Balance', aliases: ['openingbalance', 'balance', 'outstanding', 'due', 'openingbal'] },
      { key: 'credit_limit', label: 'Credit Limit', aliases: ['creditlimit', 'limit', 'credit'] },
    ],
  },
};

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

function autoGuess(fields, headers) {
  const map = {};
  const normHeaders = headers.map((h) => ({ h, n: norm(h) }));
  for (const f of fields) {
    const wanted = [f.key, ...f.aliases].map(norm);
    const hit = normHeaders.find((x) => wanted.includes(x.n)) || normHeaders.find((x) => wanted.some((w) => x.n.includes(w) || w.includes(x.n)));
    if (hit) map[f.key] = hit.h;
  }
  return map;
}

export default function ImportData() {
  const toast = useToast();
  const fileRef = useRef(null);
  const [entity, setEntity] = useState('products');
  const [raw, setRaw] = useState('');
  const [parsed, setParsed] = useState(null); // { headers, rows }
  const [mapping, setMapping] = useState({}); // fieldKey -> header
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState(null);

  const schema = SCHEMAS[entity];

  function doParse(text) {
    const p = parseDelimited(text);
    if (!p.headers.length) { toast.error('Could not read any columns — check the data'); return; }
    setParsed(p);
    setMapping(autoGuess(schema.fields, p.headers));
    setResult(null);
  }

  function onFile(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => { setRaw(String(reader.result || '')); doParse(String(reader.result || '')); };
    reader.readAsText(file);
  }

  const mappedRows = useMemo(() => {
    if (!parsed) return [];
    return parsed.rows.map((r) => {
      const obj = {};
      for (const f of schema.fields) {
        const src = mapping[f.key];
        if (src != null) obj[f.key] = r[src];
      }
      return obj;
    });
  }, [parsed, mapping, schema]);

  const nameMapped = !!mapping.name;
  const validCount = mappedRows.filter((r) => String(r.name || '').trim()).length;

  async function doImport() {
    if (!nameMapped) { toast.error(`Map the required "${schema.fields[0].label}" column first`); return; }
    setImporting(true);
    try {
      const res = entity === 'products' ? await api.products.bulkImport(mappedRows) : await api.customers.bulkImport(mappedRows);
      setResult(res);
      toast.success(`Imported: ${res.added} added, ${res.updated} updated${res.skipped ? `, ${res.skipped} skipped` : ''}`);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setImporting(false);
    }
  }

  function downloadSample() {
    const sample = entity === 'products'
      ? [{ name: 'Milk 1L', category: 'Milk', hsn_code: '0401', unit: 'Litre', sale_price: 60, purchase_price: 50, gst_rate: 5, current_stock: 100, min_stock_level: 20 }]
      : [{ name: 'Rahul Sharma', mobile: '9876500000', email: 'rahul@example.com', gstin: '', state: 'Maharashtra', address: 'Pune', opening_balance: 0, credit_limit: 5000 }];
    downloadCsv(`sample-${entity}.csv`, sample);
  }

  return (
    <div>
      <div className="page-header"><h1>Import Data</h1></div>
      <p className="text-muted" style={{ marginTop: -8, marginBottom: 14, fontSize: 12.5 }}>
        Bring in products or customers from another software, Excel, or Google Sheets. Upload a CSV or paste a table — then match your columns to ours. Existing records (same name{entity === 'customers' ? '/mobile' : ''}) are updated, not duplicated. See the <strong>Import Guide</strong> in Help for details.
      </p>

      <div className="card mb-1" style={{ maxWidth: 720 }}>
        <div className="flex-row" style={{ flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <Field label="What are you importing?">
            <select value={entity} onChange={(e) => { setEntity(e.target.value); setParsed(null); setResult(null); }}>
              <option value="products">Products</option>
              <option value="customers">Customers</option>
            </select>
          </Field>
          <Button variant="secondary" size="sm" onClick={() => fileRef.current?.click()}>Upload CSV file</Button>
          <input ref={fileRef} type="file" accept=".csv,.txt,.tsv" style={{ display: 'none' }} onChange={onFile} />
          <Button variant="ghost" size="sm" onClick={downloadSample}>Download sample template</Button>
        </div>
        <Field label="…or paste your table here (from Excel / Google Sheets / any CSV)">
          <textarea rows={4} value={raw} onChange={(e) => setRaw(e.target.value)} placeholder="Paste rows including the header line" />
        </Field>
        <Button size="sm" onClick={() => doParse(raw)} disabled={!raw.trim()}>Read Columns</Button>
      </div>

      {parsed && (
        <div className="card mb-1" style={{ maxWidth: 720 }}>
          <p className="card-title">Match your columns</p>
          <p className="text-muted" style={{ fontSize: 12 }}>We guessed these from your headers — fix any that are wrong. Leave a field as "— none —" to skip it.</p>
          <div className="form-grid">
            {schema.fields.map((f) => (
              <Field key={f.key} label={`${f.label}${f.required ? ' *' : ''}`}>
                <select value={mapping[f.key] || ''} onChange={(e) => setMapping((m) => ({ ...m, [f.key]: e.target.value || undefined }))}>
                  <option value="">— none —</option>
                  {parsed.headers.map((h) => <option key={h} value={h}>{h}</option>)}
                </select>
              </Field>
            ))}
          </div>
          {!nameMapped && <p className="field-error">The required {schema.fields[0].label} column must be mapped.</p>}
        </div>
      )}

      {parsed && nameMapped && (
        <div className="card mb-1" style={{ maxWidth: 900 }}>
          <p className="card-title">Preview ({validCount} valid of {parsed.rows.length} rows)</p>
          <div style={{ overflowX: 'auto' }}>
            <table className="data-table">
              <thead><tr>{schema.fields.filter((f) => mapping[f.key]).map((f) => <th key={f.key}>{f.label}</th>)}</tr></thead>
              <tbody>
                {mappedRows.slice(0, 5).map((r, i) => (
                  <tr key={i}>{schema.fields.filter((f) => mapping[f.key]).map((f) => <td key={f.key}>{String(r[f.key] ?? '')}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
          <Button onClick={doImport} disabled={importing} style={{ marginTop: 10 }}>
            {importing ? 'Importing…' : `Import ${validCount} ${schema.label}`}
          </Button>
        </div>
      )}

      {result && (
        <div className="card" style={{ maxWidth: 720 }}>
          <p className="card-title">Import complete</p>
          <p>✅ {result.added} added · 🔄 {result.updated} updated{result.skipped ? ` · ⏭ ${result.skipped} skipped` : ''}</p>
          {result.errors?.length > 0 && (
            <details>
              <summary className="text-muted">{result.errors.length} row issue(s)</summary>
              <ul>{result.errors.slice(0, 20).map((e, i) => <li key={i} className="text-muted" style={{ fontSize: 12 }}>{e}</li>)}</ul>
            </details>
          )}
        </div>
      )}
    </div>
  );
}
