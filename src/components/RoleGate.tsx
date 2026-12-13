import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/useAuth';
import type { Role } from '../auth/authContext';
import './RoleGate.css';

const ROLE_NAME: Record<Role, string> = {
    customer: 'customers',
    restaurant_owner: 'restaurant owners',
    courier: 'couriers',
    admin: 'admins',
};

// The same three states on every role page: restoring the session → "Loading...", nobody logged in
// (also after the session ended: a failed token refresh logs out) → a login link, another role → a short note.
// Each state is a small cartoon card (RoleGate.css, prefix gate-).
export function RoleGate({ role, children }: { role: Role; children: ReactNode }) {
    const { status, user } = useAuth();
    const { pathname } = useLocation();

    if (status === 'loading') {
        return gateCard(
            <>
                <span className="gate-dots" aria-hidden="true"><span /><span /><span /></span>
                <p className="gate-text" role="status">Loading...</p>
            </>,
        );
    }
    if (status === 'anonymous') {
        return gateCard(
            <>
                <div className="gate-badge" aria-hidden="true">🔒</div>
                <h1>Log in first</h1>
                <p className="gate-text">This page is for {ROLE_NAME[role]}. Log in to open it.</p>
                {/* Login sends the visitor back here afterwards (Login.tsx returnPath) */}
                <Link to="/login" state={{ from: pathname }} className="gate-btn gate-btn--red">Log in</Link>
            </>,
        );
    }
    if (user?.role !== role) {
        return gateCard(
            <>
                <div className="gate-badge" aria-hidden="true">🚧</div>
                <h1>Not your page</h1>
                <p className="gate-text">Only {ROLE_NAME[role]} can open this page.</p>
                <Link to="/" className="gate-btn gate-btn--ghost">Home</Link>
            </>,
        );
    }
    return <>{children}</>;
}

function gateCard(children: ReactNode) {
    return (
        <main className="gate-page cartoon-page">
            <div className="gate-card">{children}</div>
        </main>
    );
}
