import { createContext } from 'react';

export interface RealtimeContextValue {
    connected: boolean;   // the socket is connected right now (pages use it to pick their poll speed)
}

export const RealtimeContext = createContext<RealtimeContextValue | null>(null);
