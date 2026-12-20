import { createContext, useContext, useState } from 'react';
import { loginRequest, signupRequest } from '../services/authApi';

const AuthContext = createContext(null);
const AUTH_STORAGE_KEY = 'blanketrun_auth';

export function getRoleHomePath(role) {
  if (role === 'hub') return '/hub';
  if (role === 'shelter') return '/shelter';
  if (role === 'donor') return '/donor';
  return '/volunteer';
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(() => {
    try {
      const saved = localStorage.getItem(AUTH_STORAGE_KEY);
      return saved ? JSON.parse(saved) : { token: '', user: null };
    } catch {
      return { token: '', user: null };
    }
  });

  function saveSession(next) {
    setSession(next);
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(next));
  }

  async function login(credentials) {
    const result = await loginRequest(credentials);
    saveSession(result);
    return result;
  }

  async function signup(payload) {
    const result = await signupRequest(payload);
    saveSession(result);
    return result;
  }

  function logout() {
    setSession({ token: '', user: null });
    localStorage.removeItem(AUTH_STORAGE_KEY);
  }

  return (
    <AuthContext.Provider
      value={{
        token: session.token,
        user: session.user,
        isAuthenticated: Boolean(session.user),
        login,
        signup,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside <AuthProvider>');
  }
  return ctx;
}