import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../auth/useAuth';
import { RealtimeContext } from './realtimeContext';
import { socket, startRealtime, stopRealtime } from './socket';

// Connects the tab's socket while someone is logged in, and tells the pages whether it is connected.
// A different user logging in (logout → login) gets a new connection with their own token and rooms.
export function RealtimeProvider({ children }: { children: React.ReactNode }) {
    const { status, user } = useAuth();
    const userId = status === 'authenticated' ? (user?.id ?? null) : null;
    const [connected, setConnected] = useState(socket.connected);

    useEffect(() => {
        const onConnect = () => setConnected(true);
        const onDisconnect = () => setConnected(false);
        socket.on('connect', onConnect);
        socket.on('disconnect', onDisconnect);
        return () => {
            socket.off('connect', onConnect);
            socket.off('disconnect', onDisconnect);
        };
    }, []);

    useEffect(() => {
        if (userId === null) return;
        startRealtime();
        return () => stopRealtime();
    }, [userId]);

    const value = useMemo(() => ({ connected }), [connected]);
    return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
}
