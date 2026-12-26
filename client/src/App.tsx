import { lazy, Suspense, type ReactNode } from 'react';
import { LoaderCircle } from 'lucide-react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import AppShell from './components/AppShell';
import Dashboard from './pages/Dashboard';
import Home from './pages/Home';
import Login from './pages/Login';
import Register from './pages/Register';

const MonitorDetail = lazy(() => import('./pages/MonitorDetail'));
const Heartbeats = lazy(() => import('./pages/Heartbeats'));
const Incidents = lazy(() => import('./pages/Incidents'));
const StatusPages = lazy(() => import('./pages/StatusPages'));
const PublicStatusPage = lazy(() => import('./pages/PublicStatusPage'));
const WorkspaceSettings = lazy(() => import('./pages/WorkspaceSettings'));

function PageFallback() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center p-6 text-muted-foreground">
      <LoaderCircle
        className="h-6 w-6 animate-spin text-muted-foreground"
        aria-label="Loading page"
      />
    </div>
  );
}

function ProtectedRoute({ children }: { children: ReactNode }) {
  const { isAuthenticated } = useAuth();
  return isAuthenticated ? (
    <AppShell>
      <Suspense fallback={<PageFallback />}>{children}</Suspense>
    </AppShell>
  ) : (
    <Navigate to="/login" replace />
  );
}

export default function App() {
  const { isAuthenticated } = useAuth();
  return (
    <Routes>
      <Route path="/home" element={<Home />} />
      <Route path="/login" element={isAuthenticated ? <Navigate to="/" replace /> : <Login />} />
      <Route
        path="/register"
        element={isAuthenticated ? <Navigate to="/" replace /> : <Register />}
      />
      <Route
        path="/status/:slug"
        element={
          <Suspense fallback={<PageFallback />}>
            <PublicStatusPage />
          </Suspense>
        }
      />
      <Route
        path="/"
        element={
          isAuthenticated ? (
            <ProtectedRoute>
              <Dashboard />
            </ProtectedRoute>
          ) : (
            <Home />
          )
        }
      />
      <Route
        path="/monitors/:id"
        element={
          <ProtectedRoute>
            <MonitorDetail />
          </ProtectedRoute>
        }
      />
      <Route
        path="/heartbeats"
        element={
          <ProtectedRoute>
            <Heartbeats />
          </ProtectedRoute>
        }
      />
      <Route
        path="/incidents"
        element={
          <ProtectedRoute>
            <Incidents />
          </ProtectedRoute>
        }
      />
      <Route
        path="/status-pages"
        element={
          <ProtectedRoute>
            <StatusPages />
          </ProtectedRoute>
        }
      />
      <Route
        path="/workspace"
        element={
          <ProtectedRoute>
            <WorkspaceSettings />
          </ProtectedRoute>
        }
      />
      <Route path="*" element={<Navigate to={isAuthenticated ? '/' : '/home'} replace />} />
    </Routes>
  );
}
