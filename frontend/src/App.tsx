import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { ToastProvider } from './hooks/useToast';
import { AdminLayout } from './components/layout/AdminLayout';
import { Login } from './pages/Login';
import { Dashboard } from './pages/Dashboard';
import { People } from './pages/People';
import { TakeAttendance } from './pages/TakeAttendance';
import { Events } from './pages/Events';
import { AttendanceHistory } from './pages/AttendanceHistory';
import { Reports } from './pages/Reports';
import { Settings } from './pages/Settings';

function ProtectedRoute({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  const { admin, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-cream-50 flex items-center justify-center text-charcoal-700">
        <Loader2 className="h-6 w-6 animate-spin text-saffron-600 mr-2" />
        <span>Verifying session...</span>
      </div>
    );
  }

  if (!admin) {
    return <Navigate to="/login" replace />;
  }

  return <AdminLayout title={title}>{children}</AdminLayout>;
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route
              path="/"
              element={
                <ProtectedRoute title="Dashboard">
                  <Dashboard />
                </ProtectedRoute>
              }
            />
            <Route
              path="/take-attendance"
              element={
                <ProtectedRoute title="Take Attendance">
                  <TakeAttendance />
                </ProtectedRoute>
              }
            />
            <Route
              path="/events"
              element={
                <ProtectedRoute title="Sabha Events & Calendar">
                  <Events />
                </ProtectedRoute>
              }
            />
            <Route
              path="/people"
              element={
                <ProtectedRoute title="People Management">
                  <People />
                </ProtectedRoute>
              }
            />
            <Route
              path="/history"
              element={
                <ProtectedRoute title="Attendance History">
                  <AttendanceHistory />
                </ProtectedRoute>
              }
            />
            <Route
              path="/reports"
              element={
                <ProtectedRoute title="Reports & Analytics">
                  <Reports />
                </ProtectedRoute>
              }
            />
            <Route
              path="/settings"
              element={
                <ProtectedRoute title="Settings & Sessions">
                  <Settings />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
