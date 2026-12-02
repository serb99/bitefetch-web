import { NavLink } from 'react-router-dom'
import { useCart } from '../cart/useCart'
import './CartButton.css'

export function CartButton() {
  const { itemCount } = useCart()
  const label = `Cart, ${itemCount} ${itemCount === 1 ? 'item' : 'items'}`

  return (
    <NavLink to="/cart" className="header-btn header-btn--ghost cart-btn" aria-label={label}>
      <span className="cart-icon-wrap" aria-hidden="true">
        <span className="cart-speed" />
        <svg className="cart-icon" viewBox="0 0 32 32" width="28" height="28">
          {/* goods first, so the basket covers their bottom half */}
          {itemCount > 0 && (
            <g className="cart-goods">
              <rect x="12" y="4.5" width="5.5" height="7.5" rx="1" fill="#fffaf0" />
              <rect x="19" y="2.5" width="3.8" height="9.5" rx="1.6" fill="#6cc06a" />
            </g>
          )}
          <path className="cart-basket" d="M8.4 9.5 H28.5 L25.8 19 H10.6 Z" />
          <path className="cart-frame" d="M2.5 5.5 H6.8 L10.6 19 L9.4 22.5 H25.5" />
          <g className="cart-wheel">
            <circle cx="12" cy="26.5" r="2.7" />
            <path d="M12 24.6 V28.4" />
          </g>
          <g className="cart-wheel">
            <circle cx="23" cy="26.5" r="2.7" />
            <path d="M23 24.6 V28.4" />
          </g>
        </svg>
      </span>
      <span className="cart-label">Cart</span>
      {itemCount > 0 && (
        // key: a new number mounts a new badge, which replays the pop animation
        <span key={itemCount} className="cart-badge" aria-hidden="true">
          {itemCount > 99 ? '99+' : itemCount}
        </span>
      )}
    </NavLink>
  )
}
