import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth, ROLE_HOME } from './context/AuthContext';
import { ToastProvider } from './context/ToastContext';
import ProtectedRoute from './components/ProtectedRoute';
import DesktopLayout from './components/layouts/DesktopLayout';
import SalesmanLayout from './components/layouts/SalesmanLayout';
import LoginPage from './pages/LoginPage';
import RoleShellPlaceholder from './pages/RoleShellPlaceholder';
import MastersPage from './pages/admin/MastersPage';
import SettingsPage from './pages/admin/SettingsPage';
import BomEditorPage from './pages/admin/BomEditorPage';
import PurchasesPage from './pages/production/PurchasesPage';
import StockPage from './pages/production/StockPage';
import ProductionRunPage from './pages/production/ProductionRunPage';
import NewOrderPage from './pages/sales/NewOrderPage';
import MyOrdersPage from './pages/sales/MyOrdersPage';
import CustomersSalesPage from './pages/sales/CustomersSalesPage';
import OrdersPage from './pages/admin/OrdersPage';
import InvoicesPage from './pages/admin/InvoicesPage';
import DispatchPage from './pages/admin/DispatchPage';
import PaymentsPage from './pages/admin/PaymentsPage';
import ReportsHubPage from './pages/accountant/ReportsHubPage';
import CostingPage from './pages/accountant/CostingPage';
import OwnerDashboardPage from './pages/owner/OwnerDashboardPage';
import AuditLogPage from './pages/owner/AuditLogPage';

function RootRedirect() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={ROLE_HOME[user.role] || '/login'} replace />;
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/" element={<RootRedirect />} />

            {/* Salesman PWA */}
            <Route
              path="/sales"
              element={
                <ProtectedRoute allowedRoles={['salesman']}>
                  <SalesmanLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<NewOrderPage />} />
              <Route path="orders" element={<MyOrdersPage />} />
              <Route path="customers" element={<CustomersSalesPage />} />
            </Route>

            {/* Admin Desktop */}
            <Route
              path="/admin"
              element={
                <ProtectedRoute allowedRoles={['admin']}>
                  <DesktopLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<OrdersPage />} />
              <Route path="invoices" element={<InvoicesPage />} />
              <Route path="dispatch" element={<DispatchPage />} />
              <Route path="payments" element={<PaymentsPage />} />
              <Route path="masters" element={<MastersPage />} />
              <Route path="bom" element={<BomEditorPage />} />
              <Route path="settings" element={<SettingsPage />} />
            </Route>

            {/* Production Floor */}
            <Route
              path="/production"
              element={
                <ProtectedRoute allowedRoles={['production']}>
                  <DesktopLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<ProductionRunPage />} />
              <Route path="purchases" element={<PurchasesPage />} />
              <Route path="stock" element={<StockPage />} />
            </Route>

            {/* Accountant & Reports (Read-Only) */}
            <Route
              path="/reports"
              element={
                <ProtectedRoute allowedRoles={['accountant', 'admin', 'owner']}>
                  <DesktopLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<ReportsHubPage />} />
              <Route path="invoices" element={<InvoicesPage />} />
              <Route path="payments" element={<PaymentsPage />} />
              <Route path="purchases" element={<PurchasesPage />} />
              <Route path="stock" element={<StockPage />} />
              <Route path="costing" element={<CostingPage />} />
              <Route path="audit" element={<AuditLogPage />} />
            </Route>

            {/* Owner Dashboard */}
            <Route
              path="/dashboard"
              element={
                <ProtectedRoute allowedRoles={['owner']}>
                  <DesktopLayout />
                </ProtectedRoute>
              }
            >
              <Route index element={<OwnerDashboardPage />} />
              <Route path="audit" element={<AuditLogPage />} />
            </Route>

            <Route path="*" element={<RootRedirect />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ToastProvider>
  );
}
