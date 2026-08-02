import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../lib/AuthContext';
import { useI18n } from '../../lib/i18n';
import { IconGlobe, IconHelp, IconLock, IconLogout } from '../ui/Icons';

export function TopBar({ company }) {
  const { user, lock, logout, isAdmin } = useAuth();
  const { t, lang, setLang } = useI18n();
  const navigate = useNavigate();

  return (
    <header className="topbar">
      <div className="flex-row">
        <strong className="topbar-user">
          {user?.username}{' '}
          <span className={`badge ${company?.is_preview_mode ? 'badge-warning' : 'badge-muted'}`}>
            {isAdmin ? 'Admin' : 'Staff'}{company?.is_preview_mode ? ' · Preview' : ''}
          </span>
        </strong>
      </div>
      <div className="topbar-right">
        <button className="topbar-link" onClick={() => setLang(lang === 'en' ? 'hi' : 'en')} title={lang === 'en' ? 'Switch to हिंदी' : 'Switch to English'}>
          <IconGlobe /> {lang === 'en' ? 'हिंदी' : 'English'}
        </button>
        <button className="topbar-link" onClick={() => navigate('/settings/help')} title="Help & Glossary">
          <IconHelp />
        </button>
        <button className="topbar-link" onClick={lock} title="Lock screen">
          <IconLock /> {t('lock_screen')}
        </button>
        <button className="topbar-link" onClick={logout} title="Sign out">
          <IconLogout /> {t('logout')}
        </button>
      </div>
    </header>
  );
}
