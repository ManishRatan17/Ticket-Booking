// The app's pages and who may see them. Everything about HOW we talk to the server lives
// in src/api/; everything about WHO is signed in lives in src/auth/.
import { useLayoutEffect } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import './App.css'
import { AuthProvider } from './auth/AuthProvider.jsx'
import { GuestOnly, RequireAdmin, RequireAuth } from './auth/guards.jsx'
import { Layout } from './components/Layout.jsx'
import { Splash } from './components/Splash.jsx'
import { HomePage } from './pages/HomePage.jsx'
import { LoginPage } from './pages/LoginPage.jsx'
import { RegisterPage } from './pages/RegisterPage.jsx'
import { ForgotPasswordPage } from './pages/ForgotPasswordPage.jsx'
import { ResetPasswordPage } from './pages/ResetPasswordPage.jsx'
import { NotFoundPage } from './pages/NotFoundPage.jsx'
import { AccountPage } from './pages/AccountPage.jsx'
import { AdminUsersPage } from './pages/AdminUsersPage.jsx'
import { AdminOverviewPage } from './pages/AdminOverviewPage.jsx'
import { AdminEventsPage } from './pages/AdminEventsPage.jsx'
import { AdminJobsPage } from './pages/AdminJobsPage.jsx'
import { EventsPage } from './pages/EventsPage.jsx'
import { EventPage } from './pages/EventPage.jsx'
import { CategoryPage } from './pages/CategoryPage.jsx'
import { BusSeatsPage } from './pages/BusSeatsPage.jsx'
import { BookingPage } from './pages/BookingPage.jsx'
import { AdminTripListPage } from './pages/AdminTripListPage.jsx'
import { AdminTripDetailPage } from './pages/AdminTripDetailPage.jsx'
import { CheckoutPage } from './pages/CheckoutPage.jsx'
import { OrdersPage } from './pages/OrdersPage.jsx'
import { SupportPage } from './pages/SupportPage.jsx'
import { SupportRequestPage } from './pages/SupportRequestPage.jsx'
import { AdminSupportPage } from './pages/AdminSupportPage.jsx'
import { AdminRestrictionsPage } from './pages/AdminRestrictionsPage.jsx'
import { AdminEventPage } from './pages/AdminEventPage.jsx'
import { AdminRefundsPage } from './pages/AdminRefundsPage.jsx'
import { AdminAuditPage } from './pages/AdminAuditPage.jsx'

function PageScroll() {
  const { pathname, hash } = useLocation()

  // Keep in-page filters and form edits in place. Explicit section links take priority.
  useLayoutEffect(() => {
    const target = hash && document.getElementById(hash.slice(1))
    if (target) target.scrollIntoView({ block: 'start', behavior: 'instant' })
    else window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
  }, [pathname, hash])

  return null
}

function App() {
  return (
    <BrowserRouter>
      <PageScroll />
      <AuthProvider>
        <Splash />
        <Routes>
          <Route element={<Layout />}>
            {/* Only for signed-out visitors */}
            <Route element={<GuestOnly />}>
              <Route path="login" element={<LoginPage />} />
              <Route path="register" element={<RegisterPage />} />
              <Route path="forgot-password" element={<ForgotPasswordPage />} />
            </Route>

            {/* Signed-in users only (the server checks again on every request) */}
            <Route element={<RequireAuth />}>
              <Route index element={<HomePage />} />
              <Route path="events" element={<EventsPage />} />
              <Route path="events/:id" element={<EventPage />} />
              <Route path="book/:category" element={<CategoryPage />} />
              <Route path="book/bus/trips/:id" element={<BusSeatsPage />} />
              <Route path="account" element={<AccountPage />} />
              <Route path="checkout/:id" element={<CheckoutPage />} />
              <Route path="orders" element={<OrdersPage />} />
              <Route path="book/:kind/bookings/:id" element={<BookingPage />} />
              <Route path="support" element={<SupportPage />} />
              <Route path="support/:id" element={<SupportRequestPage />} />
            </Route>

            {/* Admins only (and the server answers 403 to anyone else anyway) */}
            <Route element={<RequireAdmin />}>
              <Route path="admin" element={<AdminOverviewPage />} />
              <Route path="admin/users" element={<AdminUsersPage />} />
              <Route path="admin/events" element={<AdminEventsPage />} />
              <Route path="admin/events/:id" element={<AdminEventPage />} />
              <Route path="admin/bus" element={<AdminTripListPage kind="bus" key="bus" />} />
              <Route path="admin/train" element={<AdminTripListPage kind="train" key="train" />} />
              <Route path="admin/:kind/trips/:id" element={<AdminTripDetailPage />} />
              <Route path="admin/trips" element={<Navigate to="/admin/bus" replace />} />
              <Route path="admin/system" element={<AdminJobsPage />} />
              <Route path="admin/refunds" element={<AdminRefundsPage />} />
              <Route path="admin/audit" element={<AdminAuditPage />} />
              <Route path="admin/jobs" element={<Navigate to="/admin/system" replace />} />
              <Route path="admin/support" element={<AdminSupportPage />} />
              <Route path="admin/restrictions" element={<AdminRestrictionsPage />} />
            </Route>

            {/* Reachable either way: the link comes from an email */}
            <Route path="reset-password" element={<ResetPasswordPage />} />

            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  )
}

export default App
