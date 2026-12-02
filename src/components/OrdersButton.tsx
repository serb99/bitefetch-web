import { NavLink } from 'react-router-dom'
import './OrdersButton.css'

export function OrdersButton() {
  return (
    <NavLink to="/orders" className="header-btn header-btn--ghost orders-btn" aria-label="My orders">
      <svg className="orders-icon" viewBox="0 0 32 32" width="26" height="26" aria-hidden="true">
        {/* the receipt, with a torn zigzag bottom */}
        <path
          className="orders-paper"
          d="M8 4 H24 V26 L21.6 28.2 L19.2 26 L16.8 28.2 L14.4 26 L12 28.2 L9.6 26 L8 27.4 Z"
        />
        {/* the lines "write themselves" one after the other on hover */}
        <path className="orders-line orders-line--1" d="M11.5 10 H20.5" />
        <path className="orders-line orders-line--2" d="M11.5 14 H20.5" />
        <path className="orders-line orders-line--3" d="M11.5 18 H17" />
        <path className="orders-total" d="M11.5 22.2 H16" />
      </svg>
      <span className="orders-label">Orders</span>
    </NavLink>
  )
}
