// The one "back" link at the top of an inner page: always a real address (never the browser's history,
// which is empty after a shared link or a refresh), always in the same place and style.
import { Link } from 'react-router-dom'
import { Icon } from './Icon.jsx'

export function BackLink({ to, children }) {
  return (
    <p className="back-link">
      <Link to={to}>
        <Icon name="back" />
        {children}
      </Link>
    </p>
  )
}
