import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { qk, useMe } from '@/api/hooks';
import { setUnauthorizedHandler } from '@/api/client';
import { PageLoader } from '@/components/ui/misc';

/** Renders child routes only for signed-in users; otherwise redirects to /login. */
export function ProtectedRoute() {
  const { data: user, isLoading } = useMe();
  const location = useLocation();
  const navigate = useNavigate();
  const qc = useQueryClient();

  useEffect(() => {
    setUnauthorizedHandler(() => {
      qc.setQueryData(qk.me, null);
      navigate('/login', { replace: true });
    });
    return () => setUnauthorizedHandler(null);
  }, [navigate, qc]);

  if (isLoading) return <PageLoader />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}

/** Login/register pages: signed-in users go straight to the dashboard. */
export function GuestRoute() {
  const { data: user, isLoading } = useMe();
  if (isLoading) return <PageLoader />;
  if (user) return <Navigate to="/" replace />;
  return <Outlet />;
}
