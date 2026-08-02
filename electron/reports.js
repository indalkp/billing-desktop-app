const { db } = require('./database');

function dateFilter(alias, from, to) {
  let sql = '';
  const params = [];
  if (from) { sql += ` AND ${alias}.invoice_date >= ?`; params.push(from); }
  if (to) { sql += ` AND ${alias}.invoice_date <= ?`; params.push(to); }
  return { sql, params };
}

const reports = {
  sales({ from, to } = {}) {
    const { sql: filterSql, params } = dateFilter('i', from, to);
    const rows = db
      .prepare(
        `SELECT i.invoice_date, COUNT(*) as invoice_count, SUM(i.total) as total_sales,
                SUM(i.cgst + i.sgst + i.igst) as total_gst
         FROM invoices i WHERE i.status = 'active' ${filterSql}
         GROUP BY i.invoice_date ORDER BY i.invoice_date DESC`
      )
      .all(...params);
    const summary = db
      .prepare(
        `SELECT COUNT(*) as invoice_count, COALESCE(SUM(total),0) as total_sales, COALESCE(SUM(cgst+sgst+igst),0) as total_gst
         FROM invoices i WHERE i.status = 'active' ${filterSql}`
      )
      .get(...params);
    return { rows, summary };
  },

  customerSummary({ from, to } = {}) {
    const { sql: filterSql, params } = dateFilter('i', from, to);
    return db
      .prepare(
        `SELECT cu.id, cu.name, cu.mobile,
                COALESCE(SUM(i.total), 0) as total_purchased,
                COALESCE(SUM(i.amount_paid), 0) as total_paid
         FROM customers cu
         LEFT JOIN invoices i ON i.customer_id = cu.id AND i.status = 'active' ${filterSql}
         GROUP BY cu.id ORDER BY total_purchased DESC`
      )
      .all(...params);
  },

  stock() {
    const levels = db.prepare('SELECT * FROM products WHERE is_active = 1 ORDER BY name').all();
    const lowStock = levels.filter((p) => p.current_stock < p.min_stock_level);
    const movements = db
      .prepare(
        `SELECT sa.*, p.name as product_name FROM stock_adjustments sa
         JOIN products p ON p.id = sa.product_id ORDER BY sa.created_at DESC LIMIT 200`
      )
      .all();
    return { levels, lowStock, movements };
  },

  gstSummary({ from, to } = {}) {
    const { sql: filterSql, params } = dateFilter('i', from, to);
    return db
      .prepare(
        `SELECT i.invoice_date, SUM(i.cgst) as cgst, SUM(i.sgst) as sgst, SUM(i.igst) as igst
         FROM invoices i WHERE i.status = 'active' AND i.invoice_type = 'gst' ${filterSql}
         GROUP BY i.invoice_date ORDER BY i.invoice_date DESC`
      )
      .all(...params);
  },

  payment({ from, to } = {}) {
    const { sql: filterSql, params } = dateFilter('i', from, to);
    return db
      .prepare(
        `SELECT i.payment_mode, i.payment_status, COUNT(*) as count, SUM(i.total) as total
         FROM invoices i WHERE i.status = 'active' ${filterSql}
         GROUP BY i.payment_mode, i.payment_status`
      )
      .all(...params);
  },
};

module.exports = { reports };
