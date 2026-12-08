/**
 * Global connectivity context (reactive + auto-recover).
 *
 * - Any network error (ApiError status 0) from apiClient flips `isOffline` to true.
 * - Any successful HTTP response flips `isOffline` back to false.
 * - Returning the app to the foreground while offline automatically pings /health
 *   so the user recovers seamlessly once their connection returns.
 */

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { checkServerReachable, setNetworkStatusListener } from '../api/client';

interface NetworkContextValue {
  isOffline: boolean;
  isChecking: boolean;
  checkConnection: () => Promise<boolean>;
}

const NetworkContext = createContext<NetworkContextValue>({
  isOffline: false,
  isChecking: false,
  checkConnection: async () => true,
});

export function NetworkProvider({ children }: { children: React.ReactNode }) {
  const [isOffline, setIsOffline] = useState(false);
  const [isChecking, setIsChecking] = useState(false);

  useEffect(() => {
    setNetworkStatusListener((offline) => setIsOffline(offline));
    return () => setNetworkStatusListener(null);
  }, []);

  const checkConnection = useCallback(async () => {
    setIsChecking(true);
    try {
      const ok = await checkServerReachable(3000);
      setIsOffline(!ok);
      return ok;
    } finally {
      setIsChecking(false);
    }
  }, []);

  // Auto-recover when the app returns to the foreground while offline.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active' && isOffline) {
        checkConnection().catch(() => {});
      }
    });
    return () => sub.remove();
  }, [isOffline, checkConnection]);

  const value = useMemo(
    () => ({ isOffline, isChecking, checkConnection }),
    [isOffline, isChecking, checkConnection],
  );

  return <NetworkContext.Provider value={value}>{children}</NetworkContext.Provider>;
}

export function useNetwork(): NetworkContextValue {
  return useContext(NetworkContext);
}
