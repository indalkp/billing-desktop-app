import { useState } from 'react';
import { useI18n } from '../../lib/i18n';
import glossaryEn from '../../locales/glossary.en.json';
import glossaryHi from '../../locales/glossary.hi.json';

export default function HelpGlossary() {
  const { lang } = useI18n();
  const [search, setSearch] = useState('');
  const glossary = lang === 'hi' ? glossaryHi : glossaryEn;

  const entries = Object.entries(glossary).filter(
    ([, v]) => !search || v.title.toLowerCase().includes(search.toLowerCase()) || v.text.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div>
      <div className="page-header"><h1>Help & Glossary</h1></div>
      <p className="text-muted mb-1">
        Every ⓘ icon you see next to a field elsewhere in the app links back to one of these explanations —
        this page lists them all in one place, searchable, in {lang === 'hi' ? 'Hindi' : 'English'}.
      </p>
      <input
        placeholder="Search terms…"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        style={{ maxWidth: 320, padding: '8px 10px', border: '1px solid var(--color-border)', borderRadius: 6, marginBottom: 16 }}
      />
      <div className="form-grid">
        {entries.map(([key, entry]) => (
          <div className="card" key={key}>
            <p className="card-title">{entry.title}</p>
            <p style={{ margin: 0, fontSize: 13.5 }}>{entry.text}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
