import { useLocation } from 'react-router-dom'
import { GOOGLE_SIGN_IN_URL } from '../api/auth.js'
import { saveGoogleReturnTo } from '../lib/returnTo.js'

// A plain link, not fetch(): the whole browser has to travel to Google and back.
export function GoogleButton() {
  const location = useLocation()
  return (
    <a className="button button-secondary google-button" href={GOOGLE_SIGN_IN_URL} onClick={() => saveGoogleReturnTo(location.state?.from)}>
      Continue with Google
    </a>
  )
}
