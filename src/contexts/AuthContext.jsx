import { createContext, useContext, useState, useCallback, useEffect } from 'react';

const AuthContext = createContext(null);

export const ROLE_HOME = {
  admin: '/admin',
  lecturer: '/lecturer',
  student: '/student',
  success_officer: '/success',
  applicant: '/applicant',
};

function readStored() {
  try {
    const token = localStorage.getItem('unisphere_token');
    const saved = localStorage.getItem('unisphere_user');
    // A saved user without a token can't call the API, so treat it as logged out.
    if (!token || !saved) return { token: null, user: null };
    return { token, user: JSON.parse(saved) };
  } catch {
    return { token: null, user: null };
  }
}

export function AuthProvider({ children }) {
  const [{ user, token }, setSession] = useState(readStored);

  const startSession = useCallback((data) => {
    localStorage.setItem('unisphere_token', data.token);
    localStorage.setItem('unisphere_user', JSON.stringify(data.user));
    setSession({ token: data.token, user: data.user });
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem('unisphere_user');
    localStorage.removeItem('unisphere_token');
    setSession({ token: null, user: null });
  }, []);

  /** Re-read the account from the server (role/status can change, e.g. applicant -> student). */
  const refreshUser = useCallback(async () => {
    const t = localStorage.getItem('unisphere_token');
    if (!t) return null;
    const res = await fetch('/api/auth/me', { headers: { Authorization: `Bearer ${t}` } }).catch(() => null);
    if (!res) return null;
    if (res.status === 401) { logout(); return null; }
    if (!res.ok) return null;
    const fresh = await res.json();
    localStorage.setItem('unisphere_user', JSON.stringify(fresh));
    setSession(s => ({ ...s, user: fresh }));
    return fresh;
  }, [logout]);

  useEffect(() => { if (token) refreshUser(); }, [token, refreshUser]);

  const authRequest = useCallback(async (path, body) => {
    try {
      const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.token && data.user) {
        startSession(data);
        return { success: true, role: data.user.role, data };
      }
      return { success: false, error: data.error || 'Sign-in failed.', status: res.status };
    } catch {
      return { success: false, error: 'Cannot reach the server. Please try again shortly.' };
    }
  }, [startSession]);

  const login = useCallback((email, password) => authRequest('/api/auth/login', { email, password }), [authRequest]);
  const demoLogin = useCallback((userId) => authRequest('/api/demo/login', { userId }), [authRequest]);

  return (
    <AuthContext.Provider value={{ user, token, login, demoLogin, logout, startSession, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
