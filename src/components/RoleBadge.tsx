import type { ReactNode } from 'react';
import { useAuth } from '../auth/useAuth';
import type { Role } from '../auth/authContext';
import './RoleBadge.css';

// Ink colour of the outlines; the fills come from the badge's CSS class
const INK = '#3a1a12';

function ChefHat() {
    return (
        <svg viewBox="0 0 32 32" aria-hidden="true">
            <path d="M9 19 C4 18 4 10 10 10 C11 5 21 5 22 10 C28 10 28 18 23 19 Z"
                  fill="#fff" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
            <rect x="9" y="19" width="14" height="7" rx="1.5" fill="#fff" stroke={INK} strokeWidth="2.5" />
            <path d="M13 19 v7 M19 19 v7" stroke={INK} strokeWidth="1.5" />
        </svg>
    );
}

function DeliveryBox() {
    return (
        <svg viewBox="0 0 32 32" aria-hidden="true">
            <path d="M5 11 L16 6 L27 11 L27 23 L16 28 L5 23 Z" fill="#f4b860" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
            <path d="M5 11 L16 16 L27 11 M16 16 V28" fill="none" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
            <path d="M10 8.7 L21 13.6" stroke={INK} strokeWidth="2" />
        </svg>
    );
}

function Star() {
    return (
        <svg viewBox="0 0 32 32" aria-hidden="true">
            <path d="M16 4 L19.5 11.5 L27.5 12.5 L21.5 18 L23 26 L16 22 L9 26 L10.5 18 L4.5 12.5 L12.5 11.5 Z"
                  fill="#ffcb45" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
        </svg>
    );
}

// Customers get no badge: they are the default user, the page is already theirs
const BADGES: Partial<Record<Role, { title: string; icon: ReactNode }>> = {
    restaurant_owner: { title: 'Restaurant owner', icon: <ChefHat /> },
    courier: { title: 'Courier', icon: <DeliveryBox /> },
    admin: { title: 'Admin', icon: <Star /> },
};

// A cartoon staff ID card on a clip: who is logged in and in which role.
// Renders nothing for customers and logged-out visitors.
export function RoleBadge() {
    const { user, profile } = useAuth();
    const badge = user ? BADGES[user.role] : undefined;
    if (!user || !badge) {
        return null;
    }
    return (
        <div className={`role-badge role-badge--${user.role}`} role="note" aria-label={`${badge.title}: ${profile?.fullName ?? ''}`}>
            <span className="role-badge-clip" aria-hidden="true" />
            <span className="role-badge-icon">{badge.icon}</span>
            <span className="role-badge-text">
                <span className="role-badge-title">{badge.title}</span>
                <span className="role-badge-name">{profile?.fullName}</span>
            </span>
        </div>
    );
}
