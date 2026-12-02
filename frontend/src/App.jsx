import { Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import { ToastProvider } from './context/ToastContext.jsx';
import Layout from './components/Layout.jsx';
import { Spinner } from './components/ui.jsx';
import Landing from './pages/Landing.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Meals from './pages/Meals.jsx';
import Expenses from './pages/Expenses.jsx';
import Payments from './pages/Payments.jsx';
import AllUsers from './pages/AllUsers.jsx';
import History from './pages/History.jsx';
import AdminDashboard from './pages/admin/AdminDashboard.jsx';
import AdminMembers from './pages/admin/AdminMembers.jsx';
import AdminReports from './pages/admin/AdminReports.jsx';

function Protected({ children }) {
  const { isAuthenticated, loading } = useAuth();
  if (loading) return <Spinner label="Checking your session…" />;
  return isAuthenticated ? children : <Navigate to="/login" replace />;
}

// UI-only guard: the server independently rejects every /api/admin request from a non-admin.
function AdminOnly({ children }) {
  const { isAdmin } = useAuth();
  return isAdmin ? children : <Navigate to="/dashboard" replace />;
}

function GuestOnly({ children }) {
  const { isAuthenticated, isAdmin, loading } = useAuth();
  if (loading) return <Spinner label="Checking your session…" />;
  return isAuthenticated ? <Navigate to={isAdmin ? '/admin' : '/dashboard'} replace /> : children;
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
          <Route path="/register" element={<GuestOnly><Register /></GuestOnly>} />
          <Route element={<Protected><Layout /></Protected>}>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/meals" element={<Meals />} />
            <Route path="/expenses" element={<Expenses />} />
            <Route path="/payments" element={<Payments />} />
            <Route path="/users" element={<AllUsers />} />
            <Route path="/history" element={<History />} />
            <Route path="/admin" element={<AdminOnly><AdminDashboard /></AdminOnly>} />
            <Route path="/admin/members" element={<AdminOnly><AdminMembers /></AdminOnly>} />
            <Route path="/admin/reports" element={<AdminOnly><AdminReports /></AdminOnly>} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </ToastProvider>
  );
}
