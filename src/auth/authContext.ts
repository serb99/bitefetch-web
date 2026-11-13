import { createContext } from 'react';
import type { Me } from '../api/auth';

export type Role = 'customer' | 'restaurant_owner' | 'courier' | 'admin';

export interface AuthUser {
    id: string;
    role: Role;
}

export type AuthStatus = 'loading' | 'anonymous' | 'authenticated';

export interface AuthContextValue {
    status: AuthStatus;
    user: AuthUser | null;
    profile: Me | null;
    login: (email: string, password: string) => Promise<void>;
    logout: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);