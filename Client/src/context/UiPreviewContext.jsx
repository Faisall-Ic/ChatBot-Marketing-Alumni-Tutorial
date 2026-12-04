import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  apiRequest,
  clearStoredToken,
  getStoredToken,
  setStoredToken,
  setUnauthorizedHandler,
} from '../lib/api';

const UiPreviewContext = createContext(null);

export function UiPreviewProvider({ children }) {
  const [token, setToken] = useState(() => getStoredToken());
  const [admin, setAdmin] = useState(null);
  const [authChecked, setAuthChecked] = useState(() => !getStoredToken());

  const [isBotEnabled, setIsBotEnabled] = useState(true);
  const [botUpdatedBy, setBotUpdatedBy] = useState('—');
  const [confirmDisableOpen, setConfirmDisableOpen] = useState(false);

  const [waStatus, setWaStatus] = useState({
    status: 'disconnected',
    qr: null,
    botNumber: null,
  });
  const [waLastCheckedAt, setWaLastCheckedAt] = useState(null);

  const logout = useCallback(() => {
    clearStoredToken();
    setToken('');
    setAdmin(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  const refreshWaStatus = useCallback(async () => {
    if (!getStoredToken()) return;
    try {
      const data = await apiRequest('/api/wa/status');
      setWaStatus(data || { status: 'disconnected', qr: null, botNumber: null });
      setWaLastCheckedAt(new Date());
    } catch {
      // Abaikan error polling sementara.
    }
  }, []);

  const refreshBotStatus = useCallback(async () => {
    if (!getStoredToken()) return;
    try {
      const data = await apiRequest('/api/bot/status');
      setIsBotEnabled(Boolean(data?.isBotEnabled));
      setBotUpdatedBy(data?.updatedBy || 'system');
    } catch {
      // Abaikan jika gagal memuat status bot.
    }
  }, []);

  useEffect(() => {
    if (!token) {
      setAdmin(null);
      setAuthChecked(true);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const me = await apiRequest('/api/auth/me');
        if (!cancelled) {
          setAdmin(me);
          await Promise.all([refreshWaStatus(), refreshBotStatus()]);
        }
      } catch {
        if (!cancelled) {
          clearStoredToken();
          setToken('');
          setAdmin(null);
        }
      } finally {
        if (!cancelled) {
          setAuthChecked(true);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [token, refreshWaStatus, refreshBotStatus]);

  useEffect(() => {
    if (!token) return undefined;
    const interval = setInterval(() => {
      refreshWaStatus();
    }, 3000);
    return () => clearInterval(interval);
  }, [token, refreshWaStatus]);

  const login = async (username, password) => {
    const data = await apiRequest('/api/auth/login', {
      method: 'POST',
      skipAuthRedirect: true,
      body: JSON.stringify({ username, password }),
    });
    setStoredToken(data.token);
    setToken(data.token);
    setAdmin(data.admin);
    return data;
  };

  const updateGlobalBot = async (nextEnabled) => {
    const data = await apiRequest('/api/bot/status', {
      method: 'PATCH',
      body: JSON.stringify({ isBotEnabled: nextEnabled }),
    });
    setIsBotEnabled(Boolean(data.isBotEnabled));
    setBotUpdatedBy(data.updatedBy || 'admin');
  };

  const handleToggleBot = (nextValue) => {
    if (!nextValue) {
      setConfirmDisableOpen(true);
    } else {
      updateGlobalBot(true).catch(() => {});
    }
  };

  const confirmDisableBot = async () => {
    try {
      await updateGlobalBot(false);
    } finally {
      setConfirmDisableOpen(false);
    }
  };

  const waPreviewConnected = waStatus?.status === 'connected';

  return (
    <UiPreviewContext.Provider
      value={{
        token,
        admin,
        authChecked,
        login,
        logout,
        isBotEnabled,
        botUpdatedBy,
        handleToggleBot,
        confirmDisableOpen,
        setConfirmDisableOpen,
        confirmDisableBot,
        waStatus,
        waLastCheckedAt,
        refreshWaStatus,
        waPreviewConnected,
      }}
    >
      {children}
    </UiPreviewContext.Provider>
  );
}

export function useUiPreview() {
  const ctx = useContext(UiPreviewContext);
  if (!ctx) throw new Error('useUiPreview must be used within UiPreviewProvider');
  return ctx;
}
