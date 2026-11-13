import { useCallback, useEffect, useMemo, useState } from "react";
import { AuthContext, type AuthStatus, type AuthUser, type Role } from './authContext';
import { setAccessToken } from "../api/http";
import { refreshSession } from "./refreshSession";
import { login as loginRequest, logout as logoutRequest, getMe, type Me } from '../api/auth';
import { setRefreshHandler } from "../api/http";

// Reads the payload of the access token, only so the UI knows who is logged in and their role.
// This is NOT verification: the server verifies the signature on every request.
function decodeAccessToken(token: string): AuthUser {
    const payloadPart = token.split('.')[1];
    const base64 = payloadPart.replace(/-/g, '+').replace(/_/g, '/'); // base64url -> base64
    const payload = JSON.parse(atob(base64));
    if (typeof payload.sub !== 'string' || typeof payload.role !== 'string') {
        throw new Error('Malformed access token');
    }
    return { id: payload.sub, role: payload.role as Role };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
    const [status, setStatus] = useState<AuthStatus>('loading');
    const [user, setUser] = useState<AuthUser | null>(null);
    const [profile, setProfile] = useState<Me | null>(null);

    const applySession = useCallback((token: string) => {
        setAccessToken(token);
        setUser(decodeAccessToken(token));
        setStatus('authenticated');
    }, []);

    const clearSession = useCallback(() => {
        setAccessToken(null);
        setUser(null);
        setProfile(null);
        setStatus('anonymous');
    }, []);

    // On startup, try to restore the session from the refresh cookie.
    useEffect(() => {
        refreshSession().then(applySession).catch(clearSession)
    }, [applySession, clearSession]);

    useEffect(() => {
        setRefreshHandler(async () => {
            try {
                const token = await refreshSession();
                applySession(token);
            } catch (err) {
                clearSession();   // refresh failed: the user is logged out in the UI too
                throw err;
            }
        });
        return () => setRefreshHandler(null);
    }, [applySession, clearSession]);

    const userId = user?.id ?? null;

    useEffect(() => {
        if (userId === null) return;
        let cancelled = false;

        getMe()
            .then((me) => {
                if (!cancelled) setProfile(me);
            })
            .catch(() => {
                // the name is only for display; the app works without it
            });

        return () => {
            cancelled = true;
        };
    }, [userId]);

    const login = useCallback(
        async (email: string, password: string) => {
            const { accessToken } = await loginRequest(email, password);
            applySession(accessToken);
        },
        [applySession],
    );

    const logout = useCallback(async () => {
        try {
            await logoutRequest();
        } finally {
            clearSession();
        }
    }, [clearSession]);

    const value = useMemo(
        () => ({ status, user, profile, login, logout }),
        [status, user, profile, login, logout],
    );
    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}