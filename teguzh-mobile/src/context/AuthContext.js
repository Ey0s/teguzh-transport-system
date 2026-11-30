import React, { createContext, useState, useContext, useEffect, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { TOKEN_KEY, USER_KEY } from '../constants/Config';
import api from '../services/api';

const AuthContext = createContext();

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadStorageData();
  }, []);

  async function loadStorageData() {
    try {
      const authDataSerialized = await AsyncStorage.getItem(TOKEN_KEY);
      const userDataSerialized = await AsyncStorage.getItem(USER_KEY);
      
      if (authDataSerialized && userDataSerialized) {
        const userData = JSON.parse(userDataSerialized);
        setUser(userData);
      }
    } catch (error) {
      console.error('Error loading auth data', error);
    } finally {
      setLoading(false);
    }
  }

  const saveSession = useCallback(async (authData) => {
    const { token, user: userData } = authData || {};
    if (!token || !userData) {
      throw new Error('The server returned an invalid authentication response.');
    }

    await AsyncStorage.multiSet([
      [TOKEN_KEY, token],
      [USER_KEY, JSON.stringify(userData)],
    ]);
    setUser(userData);
    return authData;
  }, []);

  const login = useCallback(async (identifierType, identifier, password) => {
    const credentials = identifierType === 'email'
      ? { email: identifier, password }
      : { phone: identifier, password };
    const response = await api.post('/auth/login', credentials);
    return saveSession(response.data);
  }, [saveSession]);

  const getMe = useCallback(async () => {
    const response = await api.get('/auth/me');
    const userData = response?.data?.user;
    if (!userData) {
      throw new Error('The server returned an invalid profile response.');
    }
    await AsyncStorage.setItem(USER_KEY, JSON.stringify(userData));
    setUser(userData);
    return userData;
  }, []);

  const changePassword = useCallback(async (current_password, new_password) => {
    const response = await api.post('/auth/change-password', {
      current_password,
      new_password,
    });
    return response.data;
  }, []);

  const sendPhoneVerification = useCallback(async (phone) => {
    const response = await api.post('/auth/send-phone-verification', phone ? { phone } : {});
    return response.data;
  }, []);

  const verifyPhone = useCallback(async (otp) => {
    const response = await api.post('/auth/verify-phone', { otp });
    return response.data;
  }, []);

  const register = useCallback(async ({ full_name, email, phone, password }) => {
    const response = await api.post('/auth/signup', {
      full_name,
      email,
      phone,
      password,
    });
    return response.data;
  }, []);

  const verifyRegistration = useCallback(async (registrationToken, otp) => {
    const response = await api.post('/auth/verify-pending-registration', {
      registration_token: registrationToken,
      otp,
    });
    return saveSession(response.data);
  }, [saveSession]);

  const resendRegistrationCode = useCallback(async (registrationToken) => {
    const response = await api.post('/auth/resend-pending-registration', {
      registration_token: registrationToken,
    });
    return response.data;
  }, []);

  const logout = useCallback(async () => {
    await AsyncStorage.multiRemove([TOKEN_KEY, USER_KEY]);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        getMe,
        changePassword,
        sendPhoneVerification,
        verifyPhone,
        register,
        verifyRegistration,
        resendRegistrationCode,
        logout,
        setUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
