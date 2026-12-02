import { useContext, useEffect, useRef, useState } from 'react';
import { RealtimeContext } from './realtimeContext';
import { socket } from './socket';
import type { ServerToClientEvents } from './events';

const WATCH_TIMEOUT_MS = 5000;

export function useRealtimeConnected(): boolean {
    const ctx = useContext(RealtimeContext);
    if (!ctx) {
        throw new Error('useRealtimeConnected must be used inside RealtimeProvider');
    }
    return ctx.connected;
}

type EventName = keyof ServerToClientEvents;
type EventData<E extends EventName> = Parameters<ServerToClientEvents[E]>[0];

// socket.io's typed on()/off() cannot follow a generic event name, so this hook talks to them through
// a plain signature. The types at the call site (event name → data) still come from ServerToClientEvents.
const untyped = socket as unknown as {
    on(event: string, listener: (data: unknown) => void): void;
    off(event: string, listener: (data: unknown) => void): void;
};

// Runs `handler` for every `event` the server sends, while the component is mounted.
// The handler may change on every render (it closes over the page's state): the listener is registered
// once and always calls the newest one, so we never pile up listeners.
export function useSocketEvent<E extends EventName>(event: E, handler: (data: EventData<E>) => void): void {
    const latest = useRef(handler);
    useEffect(() => {
        latest.current = handler;
    });
    useEffect(() => {
        const listener = (data: unknown) => latest.current(data as EventData<E>);
        untyped.on(event, listener);
        return () => untyped.off(event, listener);
    }, [event]);
}

// Puts this tab's socket into the order's room while `enabled`, and again after every reconnect
// (the server forgets rooms when a connection ends). Returns true once the server confirmed it:
// from then on order.updated and courier.position for this order arrive by themselves.
export function useWatchOrder(orderId: string, enabled: boolean): boolean {
    const connected = useRealtimeConnected();
    const [confirmed, setConfirmed] = useState<string | null>(null);   // the orderId the server confirmed

    useEffect(() => {
        if (!enabled || !connected) return;
        let cancelled = false;
        socket.timeout(WATCH_TIMEOUT_MS).emit('order.watch', { orderId }, (err, result) => {
            if (!cancelled) setConfirmed(!err && result.ok ? orderId : null);
        });
        return () => {
            cancelled = true;
            setConfirmed(null);
            if (socket.connected) {
                socket.emit('order.unwatch', { orderId });
            }
        };
    }, [orderId, enabled, connected]);

    return enabled && connected && confirmed === orderId;
}
