import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuth } from "@/auth/AuthProvider";
import { authUrl } from "@/lib/return-path";

export function ProtectedRoute() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <div className="py-20 text-center text-sm text-(--text-secondary)" role="status">Restoring your session…</div>;
  if (!user) return <Navigate to={authUrl(location.pathname)} replace state={{ from: location.pathname }} />;
  return <Outlet />;
}
