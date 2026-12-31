import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";

// Guard private routes by redirecting unauthenticated users to /login
export function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="cb-faint flex min-h-screen items-center justify-center text-sm font-medium">
        Loading TransferX…
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  return children;
}

export default ProtectedRoute;
