import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, getStoredToken, setStoredToken } from '../lib/api';
import { Company, User, UserRole } from '../types';

interface AuthContextValue {
  user: User | null;
  company: Company | null;
  loading: boolean;
  login: (email: string, password: string, expectedRole?: UserRole) => Promise<User>;
  loginWithInvite: (inviteCode: string, fullName?: string, email?: string) => Promise<User>;
  register: (payload: {
    full_name: string;
    email: string;
    password: string;
    company_name?: string;
    role_title?: string;
    role?: UserRole;
  }) => Promise<User>;
  logout: () => Promise<void>;
  refreshAuth: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  company: null,
  loading: true,
  login: async () => ({} as User),
  loginWithInvite: async () => ({} as User),
  register: async () => ({} as User),
  logout: async () => {},
  refreshAuth: async () => {},
});

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [company, setCompany] = useState<Company | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  const refreshAuth = useCallback(async () => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setCompany(null);
      setLoading(false);
      return;
    }
    try {
      const data = await api.getMe();
      setUser(data.user);
      setCompany(data.company);
    } catch {
      setStoredToken(null);
      setUser(null);
      setCompany(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAuth();
  }, [refreshAuth]);

  const login = async (email: string, password: string, expectedRole?: UserRole): Promise<User> => {
    const res = await api.login({ email, password, expected_role: expectedRole });
    setStoredToken(res.access_token);
    setUser(res.user);
    setCompany(res.company);
    return res.user;
  };

  const loginWithInvite = async (inviteCode: string, fullName?: string, email?: string): Promise<User> => {
    const res = await api.candidateInviteLogin({
      invite_code: inviteCode,
      full_name: fullName,
      email,
    });
    setStoredToken(res.access_token);
    setUser(res.user);
    setCompany(res.company);
    return res.user;
  };

  const register = async (payload: {
    full_name: string;
    email: string;
    password: string;
    company_name?: string;
    role_title?: string;
    role?: UserRole;
  }): Promise<User> => {
    const res = await api.register(payload);
    setStoredToken(res.access_token);
    setUser(res.user);
    setCompany(res.company);
    return res.user;
  };

  const logout = async () => {
    try {
      await api.logout();
    } catch {
      // ignore token already expired
    }
    setStoredToken(null);
    setUser(null);
    setCompany(null);
  };

  return (
    <AuthContext.Provider value={{ user, company, loading, login, loginWithInvite, register, logout, refreshAuth }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
