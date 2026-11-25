import { useState } from 'react'
import { Logo } from './Logo'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/useAuth'
import './Header.css'
import { CartButton } from './CartButton'
import { OrdersButton } from './OrdersButton'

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
              <Link to="/owner/orders" className="header-btn header-btn--primary">
                Kitchen board
              </Link>
            )}
            <button type="button" className="header-btn header-btn--ghost" onClick={logout}>
              Log out
            </button>
          </>
        )}
        {status === 'anonymous' && (
          <Link to="/login" className="header-btn header-btn--primary">
            Log in
          </Link>
        )}
      </nav>
    </header>
  )
}