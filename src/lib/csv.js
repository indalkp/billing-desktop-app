// Neutralizes CSV/formula injection: a cell starting with =, +, -, or @ is interpreted as a
// formula by Excel/Sheets when the file is opened — prefixing with a quote defuses that
// (standard OWASP mitigation) without changing how the value displays.
function neutralizeFormula(value) {
  const str = String(value ?? '');
  return /^[=+\-@]/.test(str) ? `'${str}` : str;
}

// Parses pasted/loaded delimited text into { headers, rows } for the Import wizard. Handles
// quoted fields (with embedded commas/newlines and "" escapes) and auto-detects the delimiter so
// a straight copy-paste out of Excel/Google Sheets (tab-separated) works as well as a .csv
// (comma-separated). First non-empty line is treated as the header row.
export function parseDelimited(text) {
  const clean = String(text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!clean) return { headers: [], rows: [] };
  // Delimiter sniff on the first line: tab wins if present (Excel paste), else comma, else semicolon.
  const firstLine = clean.slice(0, clean.indexOf('\n') === -1 ? clean.length : clean.indexOf('\n'));
  const delim = firstLine.includes('\t') ? '\t' : firstLine.includes(';') && !firstLine.includes(',') ? ';' : ',';

  const records = [];
  let field = '', row = [], inQuotes = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (inQuotes) {
      if (c === '"') {
        if (clean[i + 1] === '"') { field += '"'; i++; } else { inQuotes = false; }
      } else { field += c; }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === delim) {
      row.push(field); field = '';
    } else if (c === '\n') {
      row.push(field); records.push(row); field = ''; row = [];
    } else {
      field += c;
    }
  }
  row.push(field);
  records.push(row);

  const nonEmpty = records.filter((r) => r.some((cell) => String(cell).trim() !== ''));
  if (!nonEmpty.length) return { headers: [], rows: [] };
  const headers = nonEmpty[0].map((h) => String(h).trim());
  const rows = nonEmpty.slice(1).map((r) => {
    const obj = {};
    headers.forEach((h, idx) => { obj[h] = (r[idx] ?? '').trim(); });
    return obj;
  });
  return { headers, rows };
}

export function downloadCsv(filename, rows) {
  if (!rows || rows.length === 0) return;
  const headers = Object.keys(rows[0]);
  const escape = (v) => `"${neutralizeFormula(v).replace(/"/g, '""')}"`;
  const lines = [headers.join(','), ...rows.map((r) => headers.map((h) => escape(r[h])).join(','))];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
