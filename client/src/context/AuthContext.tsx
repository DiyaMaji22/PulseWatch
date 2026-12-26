import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { loginRequest, registerRequest } from '../api/auth.api';
import api from '../api/axios';
import { getWorkspaces } from '../api/workspace.api';
import type { AuthSession, LoginPayload, RegisterPayload, User } from '../types';

const STALE_WORKSPACE_MESSAGE = 'You are not a member of the requested workspace';

function readRequestWorkspaceId(headers: unknown): string | undefined {
  if (!headers || typeof headers !== 'object') return undefined;
  if ('get' in headers && typeof (headers as { get?: unknown }).get === 'function') {
    const value = (headers as { get: (name: string) => unknown }).get('x-workspace-id');
    return typeof value === 'string' ? value : undefined;
  }
  const record = headers as Record<string, unknown>;
  const value = record['x-workspace-id'] ?? record['X-Workspace-Id'];
  return typeof value === 'string' ? value : undefined;
}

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
  const recoveringWorkspaceRef = useRef(false);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    const responseId = api.interceptors.response.use(
      (response) => response,
      (error: unknown) => {
        const response =
          typeof error === 'object' && error !== null && 'response' in error
            ? (error as { response?: { status?: number; data?: { message?: string } } }).response
            : undefined;
        const status = response?.status;
        const responseMessage = response?.data?.message;
        const config =
          typeof error === 'object' && error !== null && 'config' in error
            ? (error as { config?: { url?: string; headers?: unknown } }).config
            : undefined;
        const requestUrl = config?.url || '';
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
        } else if (
          status === 403 &&
          responseMessage === STALE_WORKSPACE_MESSAGE &&
          !isAuthEndpoint &&
          !isPublicRoute &&
          Boolean(localStorage.getItem('pulsewatch_token')) &&
          !recoveringWorkspaceRef.current
        ) {
          const storedWorkspaceId = localStorage.getItem('pulsewatch_workspace_id');
          const failedWorkspaceId = readRequestWorkspaceId(config?.headers);
          if (
            storedWorkspaceId &&
            (!failedWorkspaceId || failedWorkspaceId === storedWorkspaceId)
          ) {
            recoveringWorkspaceRef.current = true;
            localStorage.removeItem('pulsewatch_workspace_id');
            setWorkspaceId(null);
            void getWorkspaces()
              .then((memberships) => {
                if (
                  !localStorage.getItem('pulsewatch_token') ||
                  localStorage.getItem('pulsewatch_workspace_id')
                ) {
                  return;
                }
                const nextId = memberships.find((m) => m.active)?.id ?? memberships[0]?.id;
                if (nextId) {
                  localStorage.setItem('pulsewatch_workspace_id', nextId);
                  setWorkspaceId(nextId);
                }
              })
              .catch(() => undefined)
              .finally(() => {
                recoveringWorkspaceRef.current = false;
              });
          }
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
