import { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { authApi } from '../api/auth.js';

const AuthContext = createContext(null);
const PASSENGER_ROLE = 'PASSENGER';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchUser = useCallback(async () => {
    const token = localStorage.getItem('teguzh_token');
    if (!token) {
      setLoading(false);
      return;
    }
    try {
      const res = await authApi.getMe();
      const authenticatedUser = res.data?.user || res.data;
      if (authenticatedUser?.role !== PASSENGER_ROLE) {
        throw new Error('This account is not authorized to use the passenger portal.');
      }
      setUser(authenticatedUser);
    } catch (err) {
      localStorage.removeItem('teguzh_token');
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchUser();
  }, [fetchUser]);

  useEffect(() => {
    const handleAuthExpired = () => {
      localStorage.removeItem('teguzh_token');
      setUser(null);
    };
    window.addEventListener('teguzh:auth-expired', handleAuthExpired);
    return () => window.removeEventListener('teguzh:auth-expired', handleAuthExpired);
  }, []);

  const login = async (credentials) => {
    try {
      const res = await authApi.login(credentials);
      const token = res.data?.token || res.token;
      const authenticatedUser = res.data?.user || res.user;
      if (authenticatedUser?.role !== PASSENGER_ROLE) {
        localStorage.removeItem('teguzh_token');
        setUser(null);
        return {
          success: false,
          message: 'This account is for company or staff operations. Please use the appropriate portal.',
        };
      }
      if (!token) {
        throw new Error('Login failed: the authentication token was not returned.');
      }
      localStorage.setItem('teguzh_token', token);
      setUser(authenticatedUser);
      return { success: true };
    } catch (err) {
      return { success: false, message: err.message };
    }
  };

  const signup = async (data) => {
    try {
      const res = await authApi.signup(data);
      return { success: true, data: res.data };
    } catch (err) {
      return { success: false, message: err.message };
    }
  };

  const logout = () => {
    localStorage.removeItem('teguzh_token');
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, signup, logout, fetchUser }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within an AuthProvider');
  return context;
}
