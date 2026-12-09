import React from 'react';
import { Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { UserRole } from '../types';

export const ProtectedRoute: React.FC<{ allowedRoles?: UserRole[] }> = ({ allowedRoles }) => {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" />
          <p className="text-sm font-medium text-slate-600 dark:text-slate-400">Loading workspace...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    const loginPath = allowedRoles?.includes('candidate') && !allowedRoles?.includes('hr')
      ? '/login/candidate'
      : '/login/hr';
    return <Navigate to={loginPath} replace />;
  }

  const userRole: UserRole = user.role || 'hr';
  if (allowedRoles && !allowedRoles.includes(userRole)) {
    return <Navigate to={userRole === 'candidate' ? '/candidate/home' : '/upload'} replace />;
  }

  return <Outlet />;
};
