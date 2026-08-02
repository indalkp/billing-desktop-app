import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { useToast } from './Toast';
import { Button } from './Button';

const PAPER_SIZES = [
  { value: 'a4', label: 'A4' },
  { value: 'a5', label: 'A5' },
  { value: 'thermal_80', label: 'Thermal 80mm' },
  { value: 'thermal_58', label: 'Thermal 58mm' },
];

const COPY_TYPES = [
  { value: 'original', label: 'Original' },
  { value: 'duplicate', label: 'Duplicate' },
  { value: 'transport', label: 'Transport' },
  { value: 'office', label: 'Office' },
];

const TEMPLATE_STYLES = [
  { value: 'modern', label: 'Colored (Brand)' },
  { value: 'classic', label: 'Classic (B&W)' },
];

// Real physical page dimensions (mm) — matches electron/print.js's PAGE_SIZES and
// printTemplates.js's PAPER_CSS, so the preview frame's on-screen size actually reflects the
// paper you've selected instead of always showing a fixed A4-ish box. Thermal rolls have no
// fixed length (height: null → the frame just grows with content, only width is fixed).
const PAPER_MM = {
  a4: { width: 210, height: 297 },
  a5: { width: 148, height: 210 },
  thermal_80: { width: 80, height: null },
  thermal_58: { width: 58, height: null },
};
const PX_PER_MM = 3.5; // on-screen scale — big enough to read, small enough to fit the modal

// Electron's native print dialog never shows a real preview (a hard platform limitation, not a
// bug in this app) — this modal is what stands in for one: it renders the exact HTML that would
// be printed inside a sandboxed iframe, with paper size/orientation adjustable live, before the
// OS print dialog ever appears.
export function PrintPreviewModal({ title = 'Print Preview', buildHtml, defaultPaperSize = 'a4', defaultOrientation = 'portrait', defaultTemplateStyle = 'modern', onClose, onPrinted }) {
  const toast = useToast();
  const [paperSize, setPaperSize] = useState(defaultPaperSize);
  const [orientation, setOrientation] = useState(defaultOrientation);
  const [copyType, setCopyType] = useState('original');
  const [templateStyle, setTemplateStyle] = useState(defaultTemplateStyle);
  const [html, setHtml] = useState('');
  const [loading, setLoading] = useState(true);
  const [printing, setPrinting] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [openingBrowser, setOpeningBrowser] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.resolve(buildHtml(paperSize, copyType, templateStyle)).then((result) => {
      if (!cancelled) {
        setHtml(result);
        setLoading(false);
      }
    });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paperSize, copyType, templateStyle]);

  async function doPrint() {
    setPrinting(true);
    try {
      const res = await api.print.document(html, paperSize, orientation);
      if (!res.ok) {
        toast.error(res.error || 'Print failed');
      } else {
        toast.success('Sent to printer');
        onPrinted?.({ paperSize, orientation });
        onClose?.();
      }
    } catch (e) {
      toast.error(e.message);
    } finally {
      setPrinting(false);
    }
  }

  async function doDownloadPdf() {
    setDownloading(true);
    try {
      const res = await api.print.savePdf(html, paperSize, orientation, title);
      if (!res.ok) {
        if (res.error !== 'Cancelled') toast.error(res.error || 'Download failed');
      } else {
        toast.success(`Saved to ${res.path}`);
      }
    } catch (e) {
      toast.error(e.message);
    } finally {
      setDownloading(false);
    }
  }

  async function doOpenInBrowser() {
    setOpeningBrowser(true);
    try {
      const res = await api.print.openInBrowser(html);
      if (!res.ok) toast.error(res.error || 'Could not open in browser');
    } catch (e) {
      toast.error(e.message);
    } finally {
      setOpeningBrowser(false);
    }
  }

  return (
    <div className="modal-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div className="modal-box" style={{ width: 'min(860px, 94vw)', maxHeight: '90vh', display: 'flex', flexDirection: 'column' }}>
        <h2 className="modal-title">{title}</h2>

        <div className="flex-row mb-1" style={{ flexWrap: 'wrap' }}>
          <label className="flex-row" style={{ gap: 6 }}>
            <span className="text-muted" style={{ fontSize: 12.5 }}>Paper Size</span>
            <select value={paperSize} onChange={(e) => setPaperSize(e.target.value)}>
              {PAPER_SIZES.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
          </label>
          <label className="flex-row" style={{ gap: 6 }}>
            <span className="text-muted" style={{ fontSize: 12.5 }}>Orientation</span>
            <select value={orientation} onChange={(e) => setOrientation(e.target.value)}>
              <option value="portrait">Portrait</option>
              <option value="landscape">Landscape</option>
            </select>
          </label>
          <label className="flex-row" style={{ gap: 6 }}>
            <span className="text-muted" style={{ fontSize: 12.5 }}>Copy</span>
            <select value={copyType} onChange={(e) => setCopyType(e.target.value)}>
              {COPY_TYPES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </label>
          <label className="flex-row" style={{ gap: 6 }}>
            <span className="text-muted" style={{ fontSize: 12.5 }}>Template</span>
            <select value={templateStyle} onChange={(e) => setTemplateStyle(e.target.value)}>
              {TEMPLATE_STYLES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
          </label>
        </div>

        <div
          className="print-preview-frame-wrap scroll-modern"
          style={{
            flex: 1,
            overflow: 'auto',
            border: '1px solid var(--border, #ddd)',
            borderRadius: 8,
            background: '#525659',
            padding: 16,
            display: 'flex',
            justifyContent: 'center',
          }}
        >
          {loading ? (
            <p className="text-muted" style={{ color: '#fff' }}>Loading preview…</p>
          ) : (
            (() => {
              const dims = PAPER_MM[paperSize] || PAPER_MM.a4;
              let w = dims.width, h = dims.height;
              if (orientation === 'landscape' && h) [w, h] = [h, w];
              return (
                <iframe
                  title="print-preview"
                  srcDoc={html}
                  style={{
                    width: `${w * PX_PER_MM}px`,
                    minHeight: h ? `${h * PX_PER_MM}px` : '300px',
                    height: h ? `${h * PX_PER_MM}px` : undefined,
                    border: 'none',
                    background: '#fff',
                    boxShadow: '0 2px 12px rgba(0,0,0,0.3)',
                    flexShrink: 0,
                  }}
                />
              );
            })()
          )}
        </div>

        <div className="modal-actions">
          <Button variant="secondary" onClick={onClose} disabled={printing}>Close</Button>
          <Button variant="secondary" onClick={doOpenInBrowser} disabled={openingBrowser || loading}>
            {openingBrowser ? 'Opening…' : '🌐 Open in Browser to Print'}
          </Button>
          <Button variant="secondary" onClick={doDownloadPdf} disabled={downloading || loading}>
            {downloading ? 'Saving…' : 'Download PDF'}
          </Button>
          <Button onClick={doPrint} disabled={printing || loading}>{printing ? 'Printing…' : 'Print'}</Button>
        </div>
      </div>
    </div>
  );
}
