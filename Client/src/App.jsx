import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AnimatePresence } from 'framer-motion';
import { UiPreviewProvider, useUiPreview } from './context/UiPreviewContext';
import DashboardLayout from './components/layout/DashboardLayout';
import LoginPage from './pages/LoginPage';
import OverviewPage from './pages/OverviewPage';
import KnowledgeBasePage from './pages/KnowledgeBasePage';
import SessionsPage from './pages/SessionsPage';
import WhatsAppPage from './pages/WhatsAppPage';

function RequireAuth({ children }) {
  const { token, authChecked } = useUiPreview();

  if (!authChecked) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F2F6FF] text-sm font-semibold text-[#1E2455]">
        Memeriksa sesi admin...
      </div>
    );
  }

  if (!token) {
    return <Navigate to="/login" replace />;
  }

  return children;
}

function GuestOnly({ children }) {
  const { token, authChecked } = useUiPreview();
  if (authChecked && token) {
    return <Navigate to="/dashboard" replace />;
  }
  return children;
}

function AnimatedRoutes() {
  const location = useLocation();

  return (
    <AnimatePresence mode="wait">
      <Routes location={location} key={location.pathname}>
        <Route
          path="/login"
          element={
            <GuestOnly>
              <LoginPage />
            </GuestOnly>
          }
        />
        <Route
          element={
            <RequireAuth>
              <DashboardLayout />
            </RequireAuth>
          }
        >
          <Route path="/dashboard" element={<OverviewPage />} />
          <Route path="/knowledge-base" element={<KnowledgeBasePage />} />
          <Route path="/sessions" element={<SessionsPage />} />
          <Route path="/whatsapp" element={<WhatsAppPage />} />
        </Route>
        <Route path="/" element={<Navigate to="/dashboard" replace />} />
        <Route path="*" element={<Navigate to="/dashboard" replace />} />
      </Routes>
    </AnimatePresence>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <UiPreviewProvider>
        <AnimatedRoutes />
      </UiPreviewProvider>
    </BrowserRouter>
  );
}
