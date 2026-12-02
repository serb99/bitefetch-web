import { useState } from 'react'
import { Logo } from './Logo'
import { Link, NavLink } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'
import './Header.css'
import { CartButton } from './CartButton'
import { OrdersButton } from './OrdersButton'
import { ChatsButton } from './ChatsButton'

export function Header() {
  const [hovered, setHovered] = useState(false);
  const { status, user, profile, logout } = useAuth();

  return (
    <header className="header">
      <Link
          to="/"
          className="brand"
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          onFocus={() => setHovered(true)}
          onBlur={() => setHovered(false)}
        >
        <Logo size={40} running={hovered} />
        <span className="wordmark">
          Bite<span className="wordmark-accent">Fetch</span>
        </span>
      </Link>
      {status === 'authenticated' && (
        <span className="user-chip">
          <span className="user-avatar" aria-hidden="true">
            {profile?.fullName?.trim().charAt(0).toUpperCase() || '?'}
          </span>
          <span className="user-note-hi">Hi,</span>
          <span className="user-name">{profile?.fullName}</span>
        </span>
      )}
      <nav className="header-nav">
        {status === 'authenticated' && (
          <>
            {user?.role === 'customer' && (
              <>
                <OrdersButton />
                <CartButton />
              </>
            )}
            {user?.role === 'restaurant_owner' && (
              <>
                <NavLink to="/owner/orders" className="header-btn header-btn--primary">
                  Kitchen board
                </NavLink>
                <NavLink to="/owner/menu" className="header-btn header-btn--ghost">Menu</NavLink>
                <NavLink to="/owner/restaurant" className="header-btn header-btn--ghost">Restaurant</NavLink>
              </>
            )}
            {user?.role === 'courier' && (
              <NavLink to="/courier" className="header-btn header-btn--primary">Deliveries</NavLink>
            )}
            {user?.role === 'admin' && (
              <NavLink to="/admin" className="header-btn header-btn--primary">Admin</NavLink>
            )}
            {/* Everybody but couriers has chats (customers: orders + support, owners, admins: support) */}
            {user?.role !== 'courier' && <ChatsButton />}
            {/* Delete my account (admins are managed outside the app) */}
            {user?.role !== 'admin' && <NavLink to="/account/delete" className="header-btn header-btn--ghost">Account</NavLink>}
            <button type="button" className="header-btn header-btn--ghost" onClick={logout}>
              Log out
            </button>
          </>
        )}
        {status === 'anonymous' && (
          <>
            <NavLink to="/login" className="header-btn header-btn--primary">
              Log in
            </NavLink>
            <NavLink to="/signup" className="header-btn header-btn--ghost">Sign up</NavLink>
          </>
        )}
      </nav>
    </header>
  )
}