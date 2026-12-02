import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/useAuth';
import type { Role } from '../auth/authContext';

const ROLE_NAME: Record<Role, string> = {
    customer: 'customers',
    restaurant_owner: 'restaurant owners',
    courier: 'couriers',
    admin: 'admins',
};

// The same three states on every role page: restoring the session → "Loading...", nobody logged in
// (also after the session ended: a failed token refresh logs out) → a login link, another role → a short note.
export function RoleGate({ role, children }: { role: Role; children: ReactNode }) {
    const { status, user } = useAuth();
    if (status === 'loading') return <main><p>Loading...</p></main>;
    if (status === 'anonymous') return <main><p><Link to="/login">Log in</Link> to open this page.</p></main>;
    if (user?.role !== role) return <main><p>Only {ROLE_NAME[role]} can open this page.</p></main>;
    return <>{children}</>;
}
