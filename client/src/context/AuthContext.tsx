import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { loginRequest, registerRequest } from '../api/auth.api';
import api from '../api/axios';
import type { AuthSession, LoginPayload, RegisterPayload, User } from '../types';

interface AuthContextValue {
  user: User | null;
  token: string | null;
  workspaceId: string | null;
  isAuthenticated: boolean;
  switchWorkspace: (id: string) => void;
  login: (payload: LoginPayload) => Promise<void>;
  register: (payload: RegisterPayload) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function readStoredUser(): User | null {
  try {
    const raw = localStorage.getItem('pulsewatch_user');
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(readStoredUser);
  const [token, setToken] = useState<string | null>(() => localStorage.getItem('pulsewatch_token'));
  const [workspaceId, setWorkspaceId] = useState<string | null>(() =>
    localStorage.getItem('pulsewatch_workspace_id')
  );
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const responseId = api.interceptors.response.use(
      (response) => response,
      (error: unknown) => {
        const status =
          typeof error === 'object' && error !== null && 'response' in error
            ? (error as { response?: { status?: number } }).response?.status
            : undefined;
        const requestUrl =
          typeof error === 'object' && error !== null && 'config' in error
            ? (error as { config?: { url?: string } }).config?.url || ''
            : '';
        const isAuthEndpoint = requestUrl.startsWith('/auth/');
        const isPublicRoute =
          ['/login', '/register'].includes(location.pathname) ||
          location.pathname.startsWith('/status/');
        if (status === 401 && !isAuthEndpoint && !isPublicRoute) {
          localStorage.removeItem('pulsewatch_token');
          localStorage.removeItem('pulsewatch_user');
          localStorage.removeItem('pulsewatch_workspace_id');
          setWorkspaceId(null);
          setToken(null);
          setUser(null);
          navigate('/login', {
            replace: true,
            state: { message: 'Your session expired. Please sign in again.' }
          });
        }
        return Promise.reject(error);
      }
    );
    return () => {
      api.interceptors.response.eject(responseId);
    };
  }, [navigate, location.pathname]);

  const persistSession = useCallback((session: AuthSession) => {
    localStorage.setItem('pulsewatch_token', session.token);
    localStorage.setItem('pulsewatch_user', JSON.stringify(session.user));
    if (session.workspace?.id) {
      localStorage.setItem('pulsewatch_workspace_id', session.workspace.id);
      setWorkspaceId(session.workspace.id);
    } else {
      localStorage.removeItem('pulsewatch_workspace_id');
      setWorkspaceId(null);
    }
    setToken(session.token);
    setUser(session.user);
  }, []);

  const login = useCallback(
    async (payload: LoginPayload) => {
      persistSession(await loginRequest(payload));
    },
    [persistSession]
  );

  const register = useCallback(
    async (payload: RegisterPayload) => {
      persistSession(await registerRequest(payload));
    },
    [persistSession]
  );

  const logout = useCallback(() => {
    localStorage.removeItem('pulsewatch_token');
    localStorage.removeItem('pulsewatch_user');
    localStorage.removeItem('pulsewatch_workspace_id');
    setWorkspaceId(null);
    setToken(null);
    setUser(null);
    navigate('/login', { replace: true });
  }, [navigate]);

  const switchWorkspace = useCallback((id: string) => {
    localStorage.setItem('pulsewatch_workspace_id', id);
    setWorkspaceId(id);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      token,
      workspaceId,
      switchWorkspace,
      isAuthenticated: Boolean(token),
      login,
      register,
      logout
    }),
    [user, token, workspaceId, switchWorkspace, login, register, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
