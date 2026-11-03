import { createContext } from 'react';

export type Role = 'customer' | 'restaurant_owner' | 'courier' | 'admin';

export interface AuthUser {
    id: string;
    role: Role;
}

export type AuthStatus = 'loading' | 'anonymous' | 'authenticated';

export interface AuthContextValue {
    status: AuthStatus;
    user: AuthUser | null;
    login: (email: string, password: string) => Promise<void>;
    logout: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);