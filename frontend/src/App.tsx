import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { AppLayout } from '@/components/layout/app-layout';
import { GuestRoute, ProtectedRoute } from '@/components/layout/route-guards';
import { ConfirmProvider } from '@/components/ui/confirm';
import { ToastProvider } from '@/components/ui/toast';
import { PageLoader } from '@/components/ui/misc';
import { LoginPage, RegisterPage } from '@/pages/auth';
import DashboardPage from '@/pages/dashboard';
import NotFoundPage from '@/pages/not-found';
import UniversitiesPage from '@/pages/universities';

// Detail pages pull in the Markdown renderer, so load them on demand.
const UniversityDetailPage = lazy(() => import('@/pages/university-detail'));
const ApplicationDetailPage = lazy(() => import('@/pages/application-detail'));
const SettingsPage = lazy(() => import('@/pages/settings'));
const ScholarshipsPage = lazy(() => import('@/pages/scholarships'));

export default function App() {
  return (
    <ToastProvider>
      <ConfirmProvider>
        <Suspense fallback={<PageLoader />}>
          <Routes>
            <Route element={<GuestRoute />}>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
            </Route>
            <Route element={<ProtectedRoute />}>
              <Route element={<AppLayout />}>
                <Route index element={<DashboardPage />} />
                <Route path="/universities" element={<UniversitiesPage />} />
                <Route path="/universities/:id" element={<UniversityDetailPage />} />
                <Route path="/applications/:id" element={<ApplicationDetailPage />} />
                <Route path="/scholarships" element={<ScholarshipsPage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route path="*" element={<NotFoundPage />} />
              </Route>
            </Route>
          </Routes>
        </Suspense>
      </ConfirmProvider>
    </ToastProvider>
  );
}
