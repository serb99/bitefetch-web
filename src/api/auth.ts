import { http } from './http';

interface SessionResponse { 
    accessToken: string;
}

export interface Me {
    id: string;
    role: string;
    fullName: string;
}

export function getMe(): Promise<Me> {
    return http<Me>('/me');
}

export function login(email: string, password: string): Promise<SessionResponse> {
    return http<SessionResponse>('/sessions', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
    });
}

export function refresh(): Promise<SessionResponse> {
    return http<SessionResponse>('/sessions/refresh', { method: 'POST' });
}

export function logout(): Promise<void> {
    return http<void>('/sessions/current', { method: 'DELETE' });
}