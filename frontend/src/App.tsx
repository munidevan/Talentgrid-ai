import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { AppLayout } from './components/AppLayout';
import { ProtectedRoute } from './components/ProtectedRoute';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { ForgotPasswordPage } from './pages/ForgotPasswordPage';
import { ResetPasswordPage } from './pages/ResetPasswordPage';
import { CandidateLoginPage } from './pages/CandidateLoginPage';
import { CandidateHomePage } from './pages/CandidateHomePage';
import { VoiceInterviewPage } from './pages/VoiceInterviewPage';
import { GuestExplorePage } from './pages/GuestExplorePage';
import { UploadSearchPage } from './pages/UploadSearchPage';
import { CandidateProfilePage } from './pages/CandidateProfilePage';
import { ShortlistedPage } from './pages/ShortlistedPage';
import { UserProfilePage } from './pages/UserProfilePage';

export const App: React.FC = () => {
  return (
    <ThemeProvider>
      <AuthProvider>
        <BrowserRouter>
          <Routes>
            {/* Public Role Selection, Auth, Email OTP & Guest Routes */}
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/login/hr" element={<LoginPage />} />
            <Route path="/login/candidate" element={<CandidateLoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/guest" element={<GuestExplorePage />} />
            <Route path="/interview/:token" element={<VoiceInterviewPage />} />

            {/* Protected HR Workspace (3-Item Sidebar Preserved) */}
            <Route element={<ProtectedRoute allowedRoles={['hr']} />}>
              <Route element={<AppLayout />}>
                <Route path="/upload" element={<UploadSearchPage />} />
                <Route path="/shortlisted" element={<ShortlistedPage />} />
                <Route path="/settings/profile" element={<UserProfilePage />} />
                <Route path="/candidates/:id" element={<CandidateProfilePage />} />
                <Route path="/dashboard" element={<Navigate to="/upload" replace />} />
              </Route>
            </Route>

            {/* Protected Candidate Portal (No HR Access) */}
            <Route element={<ProtectedRoute allowedRoles={['candidate']} />}>
              <Route path="/candidate/home" element={<CandidateHomePage />} />
              <Route
                path="/candidate/interview/:token"
                element={<VoiceInterviewPage candidatePortalMode />}
              />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </AuthProvider>
    </ThemeProvider>
  );
};

export default App;
