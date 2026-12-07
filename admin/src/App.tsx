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
import { DashboardPage } from '@/pages/DashboardPage';
import { CouponsPage } from '@/pages/CouponsPage';
import { AuditLogPage } from '@/pages/AuditLogPage';
import { SecurityPage } from '@/pages/SecurityPage';
import { FulfillmentQueuePage } from '@/pages/FulfillmentQueuePage';
import { CustomersPage } from '@/pages/CustomersPage';
import { ReviewsPage } from '@/pages/ReviewsPage';
import { NewsletterPage } from '@/pages/NewsletterPage';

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
            <Route path="/dashboard" element={<DashboardPage />} />
            <Route path="/coupons" element={<CouponsPage />} />
            <Route path="/audit-log" element={<AuditLogPage />} />
            <Route path="/security" element={<SecurityPage />} />
            <Route path="/fulfillment" element={<FulfillmentQueuePage />} />
            <Route path="/customers" element={<CustomersPage />} />
            <Route path="/reviews" element={<ReviewsPage />} />
            <Route path="/newsletter" element={<NewsletterPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <ToastViewport />
      </ToastProvider>
    </AuthProvider>
  );
}
