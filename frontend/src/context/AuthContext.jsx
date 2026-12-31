import { createContext, useContext, useEffect, useState } from 'react';
import { apiRequest, refreshAccessToken, setAccessToken } from '../lib/api.js';
import { connectSocket, disconnectSocket } from '../lib/socket.js';

const AuthContext = createContext(null);

// Provide authentication state and actions (login, register, logout) to the React app
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    refreshAccessToken()
      .then((data) => {
        if (active && data?.user) {
          setUser(data.user);
          connectSocket();
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Sign in with email and password and save the returned user & access token
  async function login(email, password) {
    const data = await apiRequest(
      '/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      },
      false
    );
    setAccessToken(data.accessToken);
    setUser(data.user);
    connectSocket();
    return data.user;
  }

  // Create a new account and save the returned user & access token
  async function register(name, email, password) {
    const data = await apiRequest(
      '/auth/register',
      {
        method: 'POST',
        body: JSON.stringify({ name, email, password }),
      },
      false
    );
    setAccessToken(data.accessToken);
    setUser(data.user);
    connectSocket();
    return data.user;
  }

  // Log out the current device session and clear local auth state
  async function logout() {
    try {
      await apiRequest('/auth/logout', { method: 'POST' }, false);
    } finally {
      disconnectSocket();
      setAccessToken(null);
      setUser(null);
    }
  }

  // Log out all active sessions across every device
  async function logoutAll() {
    try {
      await apiRequest('/auth/logout-all', { method: 'POST' });
    } finally {
      disconnectSocket();
      setAccessToken(null);
      setUser(null);
    }
  }

  return (
    <AuthContext.Provider
      value={{ user, setUser, loading, login, register, logout, logoutAll }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// Hook for components to access auth state and actions
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
