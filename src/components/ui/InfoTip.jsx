import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useI18n } from '../../lib/i18n';

const POPUP_WIDTH = 240;
const POPUP_GAP = 8;

// Small ⓘ hint icon. Works on hover (desktop/mouse) AND click/tap (touch, mobile web app)
// so the same component serves both the Electron desktop UI and the read-only mobile view.
//
// The popup renders through a portal into document.body, positioned with `position: fixed`
// computed from the icon's own bounding rect — this keeps it out of .app-content's
// `overflow-y: auto` clipping context entirely (it used to be an absolutely-positioned child
// that opened upward, which got clipped whenever the icon was near the top of a scrollable
// page — not a z-index issue, since nothing else in the app uses an elevated stacking context).
export function InfoTip({ term }) {
  const { glossary } = useI18n();
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState(null);
  const iconRef = useRef(null);
  const entry = glossary(term);
  if (!entry) return null;

  function show() {
    const rect = iconRef.current.getBoundingClientRect();
    const openDownward = rect.top < 140; // not enough room above — flip below instead
    setCoords({
      left: Math.min(Math.max(rect.left + rect.width / 2 - POPUP_WIDTH / 2, 8), window.innerWidth - POPUP_WIDTH - 8),
      top: openDownward ? rect.bottom + POPUP_GAP : rect.top - POPUP_GAP,
      openDownward,
    });
    setOpen(true);
  }

  return (
    <span
      ref={iconRef}
      className="infotip"
      onMouseEnter={show}
      onMouseLeave={() => setOpen(false)}
      onClick={(e) => {
        e.preventDefault();
        if (open) setOpen(false);
        else show();
      }}
      role="button"
      tabIndex={0}
      aria-label={`What is ${entry.title}?`}
    >
      i
      {open && coords &&
        createPortal(
          <span
            className="infotip-popup infotip-popup-portal"
            style={{
              position: 'fixed',
              left: coords.left,
              top: coords.top,
              transform: coords.openDownward ? 'none' : 'translateY(-100%)',
              width: POPUP_WIDTH,
            }}
          >
            <strong>{entry.title}</strong>
            {entry.text}
          </span>,
          document.body
        )}
    </span>
  );
}
