import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import {
  api,
  getToken,
  getStoredUser,
  setAuthStorage,
  clearAuthStorage,
} from '../api/client';

const AuthContext = createContext(null);

export const ROLE_HOME = {
  salesman: '/sales',
  admin: '/admin',
  production: '/production',
  accountant: '/reports',
  owner: '/dashboard',
};

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => getStoredUser());
  const [loading, setLoading] = useState(Boolean(getToken()));

  const logout = useCallback(() => {
    clearAuthStorage();
    setUser(null);
  }, []);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      setLoading(false);
      return;
    }
    if (!navigator.onLine && getStoredUser()) {
      setLoading(false);
      return;
    }
    api
      .get('/auth/me')
      .then((res) => {
        setUser(res.user);
        setAuthStorage(token, res.user);
      })
      .catch(() => {
        if (navigator.onLine) {
          logout();
        }
      })
      .finally(() => setLoading(false));
  }, [logout]);

  const login = async (email, password) => {
    const data = await api.post('/auth/login', { email, password });
    setAuthStorage(data.token, data.user);
    setUser(data.user);
    return data.user;
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
