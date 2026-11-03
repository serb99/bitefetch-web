import { useState } from 'react'
import { Logo } from './Logo'
import './Header.css'

export function Header() {
  const [hovered, setHovered] = useState(false)

  return (
    <header className="header">
      <a
        href="/"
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
      </a>
    </header>
  )
}
