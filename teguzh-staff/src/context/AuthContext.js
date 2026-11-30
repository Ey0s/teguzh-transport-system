import React, { createContext, useState, useContext, useEffect, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { TOKEN_KEY, USER_KEY } from '../constants/Config';
import api from '../services/api';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser]       = useState(null);
  const [loading, setLoading] = useState(true);

  // Rehydrate session from storage on boot
  useEffect(() => { _loadStoredSession(); }, []);

  const _loadStoredSession = async () => {
    try {
      const [token, userRaw] = await AsyncStorage.multiGet([TOKEN_KEY, USER_KEY]);
      if (token[1] && userRaw[1]) {
        setUser(JSON.parse(userRaw[1]));
      }
    } catch (err) {
      console.warn('Auth rehydration error:', err);
    } finally {
      setLoading(false);
    }
  };

  const login = useCallback(async (phone, password) => {
    // The interceptor unwraps Axios's response object; the API itself wraps
    // successful payloads in { status, data }.
    const result = await api.post('/auth/login', { phone, password });
    const { token, user: userData } = result.data ?? result;
    if (!token || !userData) throw { message: 'Invalid server response — missing token.' };

    const role = userData.role?.toUpperCase();
    if (role !== 'DRIVER' && role !== 'INSPECTOR') {
      throw { message: 'This app is for Drivers and Inspectors only.' };
    }

    await AsyncStorage.multiSet([
      [TOKEN_KEY, token],
      [USER_KEY, JSON.stringify(userData)],
    ]);
    setUser(userData);
    return userData;
  }, []);

  const logout = useCallback(async () => {
    await AsyncStorage.multiRemove([TOKEN_KEY, USER_KEY]);
    setUser(null);
  }, []);

  const refreshUser = useCallback(async (updatedUser) => {
    const merged = { ...user, ...updatedUser };
    await AsyncStorage.setItem(USER_KEY, JSON.stringify(merged));
    setUser(merged);
  }, [user]);

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, setUser, refreshUser }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
};
