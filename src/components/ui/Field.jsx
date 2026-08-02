import { InfoTip } from './InfoTip';

// Wraps a label (+ optional glossary hint icon) + input/select/etc, with an optional error line.
export function Field({ label, hint, error, children }) {
  return (
    <div className="field">
      {label && (
        <label>
          {label}
          {hint && <InfoTip term={hint} />}
        </label>
      )}
      {children}
      {error && <div className="field-error">{error}</div>}
    </div>
  );
}
