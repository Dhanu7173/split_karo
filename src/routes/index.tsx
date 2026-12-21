import { lazy, Suspense } from 'react'
import { createBrowserRouter, Outlet } from 'react-router-dom'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import { AppLayout } from '@/components/layout/AppLayout'
import { DashboardPage } from '@/pages/DashboardPage'
import { ForgotPasswordPage, LoginPage, RegisterPage, ResetPasswordPage } from '@/pages/AuthPages'
import { RequireAuth, RequireGuest, Splash } from './guards'

const TripsPage = lazy(() => import('@/pages/TripsPage'))
const CreateTripPage = lazy(() => import('@/pages/CreateTripPage'))
const TripLayout = lazy(() => import('@/pages/TripLayout'))
const TripOverviewPage = lazy(() => import('@/pages/TripOverviewPage'))
const TripExpensesPage = lazy(() => import('@/pages/TripExpensesPage'))
const TripMembersPage = lazy(() => import('@/pages/TripMembersPage'))
const TripSettlementsPage = lazy(() => import('@/pages/TripSettlementsPage'))
const TripAnalyticsPage = lazy(() => import('@/pages/TripAnalyticsPage'))
const TripSettingsPage = lazy(() => import('@/pages/TripSettingsPage'))
const MemberBalancePage = lazy(() => import('@/pages/MemberBalancePage'))
const ExpenseFormPage = lazy(() => import('@/pages/ExpenseFormPage'))
const ExpenseDetailPage = lazy(() => import('@/pages/ExpenseDetailPage'))
const ChooseTripPage = lazy(() => import('@/pages/ChooseTripPage'))
const PendingPage = lazy(() => import('@/pages/PendingPage'))
const SettlementsPage = lazy(() => import('@/pages/SettlementsPage'))
const AnalyticsPage = lazy(() => import('@/pages/AnalyticsPage'))
const ActivityPage = lazy(() => import('@/pages/ActivityPage'))
const NotificationsPage = lazy(() => import('@/pages/NotificationsPage'))
const ProfilePage = lazy(() => import('@/pages/ProfilePage'))
const PrivacyPage = lazy(() => import('@/pages/PrivacyPage'))
const DeleteAccountPage = lazy(() => import('@/pages/DeleteAccountPage'))
const JoinPage = lazy(() => import('@/pages/JoinPage'))
const NotFoundPage = lazy(() => import('@/pages/NotFoundPage'))

const Root = () => <ErrorBoundary><Suspense fallback={<Splash />}><Outlet /></Suspense></ErrorBoundary>

export const router = createBrowserRouter([
  {
    element: <Root />,
    children: [
      {
        element: <RequireGuest />,
        children: [
          { path: '/login', element: <LoginPage /> },
          { path: '/register', element: <RegisterPage /> },
          { path: '/forgot-password', element: <ForgotPasswordPage /> },
        ],
      },
      { path: '/reset-password', element: <ResetPasswordPage /> },
      { path: '/privacy', element: <PrivacyPage /> },
      { path: '/delete-account', element: <DeleteAccountPage /> },
      {
        element: <RequireAuth />,
        children: [
          {
            element: <AppLayout />,
            children: [
              { path: '/', element: <DashboardPage /> },
              { path: '/trips', element: <TripsPage /> },
              { path: '/trips/new', element: <CreateTripPage /> },
              { path: '/trips/:groupId/expenses/new', element: <ExpenseFormPage /> },
              { path: '/trips/:groupId/expenses/:expenseId', element: <ExpenseDetailPage /> },
              { path: '/trips/:groupId/expenses/:expenseId/edit', element: <ExpenseFormPage /> },
              { path: '/trips/:groupId/members/:userId', element: <MemberBalancePage /> },
              {
                path: '/trips/:groupId',
                element: <TripLayout />,
                children: [
                  { index: true, element: <TripOverviewPage /> },
                  { path: 'expenses', element: <TripExpensesPage /> },
                  { path: 'settlements', element: <TripSettlementsPage /> },
                  { path: 'members', element: <TripMembersPage /> },
                  { path: 'analytics', element: <TripAnalyticsPage /> },
                  { path: 'settings', element: <TripSettingsPage /> },
                ],
              },
              { path: '/add', element: <ChooseTripPage /> },
              { path: '/pending', element: <PendingPage /> },
              { path: '/settlements', element: <SettlementsPage /> },
              { path: '/analytics', element: <AnalyticsPage /> },
              { path: '/activity', element: <ActivityPage /> },
              { path: '/notifications', element: <NotificationsPage /> },
              { path: '/profile', element: <ProfilePage /> },
              { path: '/join/:code?', element: <JoinPage /> },
              { path: '*', element: <NotFoundPage /> },
            ],
          },
        ],
      },
    ],
  },
])
