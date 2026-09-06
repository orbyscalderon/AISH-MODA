import { Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '@/context/AuthContext';
import { ToastProvider } from '@/context/ToastContext';
import { ToastViewport } from '@/components/ToastViewport';
import { Layout } from '@/components/Layout';
import { RequireAdmin } from '@/components/RequireAdmin';
import { LoginPage } from '@/pages/LoginPage';
import { AccessDeniedPage } from '@/pages/AccessDeniedPage';
import { ProductImporterPage } from '@/pages/ProductImporterPage';
import { ProductsPage } from '@/pages/ProductsPage';
import { ProductEditPage } from '@/pages/ProductEditPage';
import { CategoriesPage } from '@/pages/CategoriesPage';
import { PricingRulesPage } from '@/pages/PricingRulesPage';
import { ApiHealthPage } from '@/pages/ApiHealthPage';
import { OrdersPage } from '@/pages/OrdersPage';
import { CredentialsPage } from '@/pages/CredentialsPage';

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/access-denied" element={<AccessDeniedPage />} />
          <Route
            element={
              <RequireAdmin>
                <Layout />
              </RequireAdmin>
            }
          >
            <Route path="/" element={<ProductImporterPage />} />
            <Route path="/products" element={<ProductsPage />} />
            <Route path="/products/:productId" element={<ProductEditPage />} />
            <Route path="/categories" element={<CategoriesPage />} />
            <Route path="/pricing" element={<PricingRulesPage />} />
            <Route path="/api-health" element={<ApiHealthPage />} />
            <Route path="/orders" element={<OrdersPage />} />
            <Route path="/credentials" element={<CredentialsPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <ToastViewport />
      </ToastProvider>
    </AuthProvider>
  );
}
