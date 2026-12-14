import { createContext, useContext, useState, useEffect } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './AuthContext';
import { AUDIT_CATEGORIES, logAudit } from '../core/audit/auditLogger';

const SocketContext = createContext();

const HEARTBEAT_INTERVAL_MS = 30000;

/**
 * Provides a single authenticated Socket.IO client instance per user session,
 * emits `presence:heartbeat` every 30s to refresh Redis presence TTL, and tracks
 * live transport telemetry for the Diagnostics Drawer.
 *
 * @param {{ children: import("react").ReactNode }} props
 */
export const SocketProvider = ({ children }) => {
  const { token, user } = useAuth();
  const [socket, setSocket] = useState(null);
  const [isConnected, setIsConnected] = useState(false);
  const [socketTelemetry, setSocketTelemetry] = useState({
    transport: 'disconnected',
    heartbeatCount: 0,
    reconnectCount: 0,
    lastConnectedAt: null,
  });

  useEffect(() => {
    if (!token) {
      setSocket((prev) => {
        if (prev) prev.disconnect();
        return null;
      });
      setIsConnected(false);
      setSocketTelemetry({
        transport: 'disconnected',
        heartbeatCount: 0,
        reconnectCount: 0,
        lastConnectedAt: null,
      });
      return;
    }

    const socketUrl =
      import.meta.env.VITE_SOCKET_URL ||
      import.meta.env.VITE_API_URL ||
      'http://localhost:5000';

    const newSocket = io(socketUrl, {
      auth: { token },
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      reconnectionAttempts: 8,
    });

    newSocket.on('connect', () => {
      setIsConnected(true);
      const transport = newSocket.io?.engine?.transport?.name || 'websocket';
      setSocketTelemetry((prev) => ({
        ...prev,
        transport,
        lastConnectedAt: new Date().toISOString(),
      }));
      logAudit({
        category: AUDIT_CATEGORIES.SOCKET,
        action: 'SOCKET_CONNECTED',
        status: 'success',
        actorId: user?._id,
        meta: { socketId: newSocket.id, transport },
      });
    });

    newSocket.on('disconnect', (reason) => {
      setIsConnected(false);
      setSocketTelemetry((prev) => ({ ...prev, transport: 'disconnected' }));
      logAudit({
        category: AUDIT_CATEGORIES.SOCKET,
        action: 'SOCKET_DISCONNECTED',
        status: 'warn',
        actorId: user?._id,
        meta: { reason },
      });
    });

    newSocket.io.on('reconnect', () => {
      setSocketTelemetry((prev) => ({
        ...prev,
        reconnectCount: prev.reconnectCount + 1,
      }));
    });

    newSocket.on('connect_error', (error) => {
      setIsConnected(false);
      logAudit({
        category: AUDIT_CATEGORIES.SOCKET,
        action: 'SOCKET_CONNECT_ERROR',
        status: 'error',
        meta: { message: error.message },
      });
    });

    setSocket(newSocket);

    return () => {
      newSocket.removeAllListeners();
      newSocket.close();
      setIsConnected(false);
    };
  }, [token, user?._id]);

  useEffect(() => {
    if (!socket || !isConnected) return;

    const timer = setInterval(() => {
      socket.emit('presence:heartbeat');
      setSocketTelemetry((prev) => ({
        ...prev,
        heartbeatCount: prev.heartbeatCount + 1,
      }));
    }, HEARTBEAT_INTERVAL_MS);

    return () => clearInterval(timer);
  }, [socket, isConnected]);

  return (
    <SocketContext.Provider value={{ socket, isConnected, socketTelemetry }}>
      {children}
    </SocketContext.Provider>
  );
};

/**
 * Hook returning `{ socket, isConnected, socketTelemetry }` from SocketProvider.
 */
export const useSocket = () => {
  const context = useContext(SocketContext);
  if (!context) throw new Error('useSocket must be used within a SocketProvider');
  return context;
};
