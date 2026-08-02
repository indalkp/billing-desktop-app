import { createContext, useContext, useState, useCallback } from 'react';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [locked, setLocked] = useState(false);

  const login = useCallback((u) => {
    setUser(u);
    setLocked(false);
  }, []);

  const lock = useCallback(() => setLocked(true), []);
  const logout = useCallback(() => {
    setUser(null);
    setLocked(false);
  }, []);

  return (
    <AuthContext.Provider value={{ user, locked, login, lock, logout, isAdmin: user?.role === 'admin' }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
