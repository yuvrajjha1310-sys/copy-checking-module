import { createContext, useContext, useEffect, useState } from 'react';
import { api } from '../lib/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api('/auth/me')
      .then(setUser)
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  async function login(email, password) {
    const data = await api('/auth/login', { method: 'POST', body: { email, password } });
    setUser(data);
    return data;
  }

  async function faceLogin(email, descriptor) {
    const data = await api('/auth/face/login', { method: 'POST', body: { email, descriptor } });
    setUser(data);
    return data;
  }

  // extra: { role: 'TEACHER' | 'STUDENT', rollNo? }
  async function signup(name, email, password, extra = {}) {
    const data = await api('/auth/signup', { method: 'POST', body: { name, email, password, ...extra } });
    setUser(data);
    return data;
  }

  async function changePassword(currentPassword, newPassword) {
    const data = await api('/auth/change-password', { method: 'POST', body: { currentPassword, newPassword } });
    setUser(data);
    return data;
  }

  async function logout() {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    setUser(null);
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, faceLogin, signup, changePassword, logout }}>{children}</AuthContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}