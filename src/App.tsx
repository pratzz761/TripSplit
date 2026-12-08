import { lazy, Suspense } from "react";
import { BrowserRouter, Link, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "@/auth/AuthProvider";
import { ProtectedRoute } from "@/auth/ProtectedRoute";
import { TallieShell } from "@/components/tallie/TallieShell";
const AuthPage = lazy(() => import("@/pages/AuthPage").then((module) => ({ default: module.AuthPage })));
const AuthCallbackPage = lazy(() => import("@/pages/AuthUtilityPages").then((module) => ({ default: module.AuthCallbackPage })));
const ForgotPasswordPage = lazy(() => import("@/pages/AuthUtilityPages").then((module) => ({ default: module.ForgotPasswordPage })));
const PasswordUpdatePage = lazy(() => import("@/pages/AuthUtilityPages").then((module) => ({ default: module.PasswordUpdatePage })));
const DemoPage = lazy(() => import("@/pages/PublicPages").then((module) => ({ default: module.DemoPage })));
const HomePage = lazy(() => import("@/pages/PublicPages").then((module) => ({ default: module.HomePage })));
const JoinPage = lazy(() => import("@/pages/PublicPages").then((module) => ({ default: module.JoinPage })));
const CreateTripPage = lazy(() => import("@/pages/TripPages").then((module) => ({ default: module.CreateTripPage })));
const PendingJoinPage = lazy(() => import("@/pages/TripPages").then((module) => ({ default: module.PendingJoinPage })));
const TripMembersPage = lazy(() => import("@/pages/TripPages").then((module) => ({ default: module.TripMembersPage })));
const TripOverviewPage = lazy(() => import("@/pages/TripPages").then((module) => ({ default: module.TripOverviewPage })));
const TripsDashboardPage = lazy(() => import("@/pages/TripPages").then((module) => ({ default: module.TripsDashboardPage })));
const TripRoutePage = lazy(() => import("@/pages/TripRoutePage").then((module) => ({ default: module.TripRoutePage })));
const TripExpensesPage = lazy(() => import("@/pages/TripExpensesPage").then((module) => ({ default: module.TripExpensesPage })));
const TripBalancesPage = lazy(() => import("@/pages/TripFinancePages").then((module) => ({ default: module.TripBalancesPage })));
const TripAnalyticsPage = lazy(() => import("@/pages/TripFinancePages").then((module) => ({ default: module.TripAnalyticsPage })));
const TripAiWorkspacePage = lazy(() => import("@/pages/TripAiWorkspacePage").then((module) => ({ default: module.TripAiWorkspacePage })));

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } } });

export function App() {
  return <QueryClientProvider client={queryClient}><BrowserRouter><AuthProvider><AppRoutes /></AuthProvider></BrowserRouter></QueryClientProvider>;
}

export function AppRoutes() {
  return <TallieShell><Suspense fallback={<p role="status" className="py-12 text-center text-sm text-(--text-secondary)">Loading TripSplit…</p>}><Routes>
    <Route path="/" element={<HomePage />} />
    <Route path="/demo" element={<DemoPage />} />
    <Route path="/join" element={<JoinPage />} />
    <Route path="/login" element={<AuthPage mode="login" />} />
    <Route path="/signup" element={<AuthPage mode="signup" />} />
    <Route path="/forgot-password" element={<ForgotPasswordPage />} />
    <Route path="/auth/callback" element={<AuthCallbackPage />} />
    <Route element={<ProtectedRoute />}>
      <Route path="/auth/update-password" element={<PasswordUpdatePage />} />
      <Route path="/dashboard" element={<TripsDashboardPage />} />
      <Route path="/assistant" element={<TripAiWorkspacePage />} />
      <Route path="/assistant/:conversationId" element={<TripAiWorkspacePage />} />
      <Route path="/trips/new" element={<CreateTripPage />} />
      <Route path="/join/pending" element={<PendingJoinPage />} />
      <Route path="/trips/:tripId/overview" element={<TripOverviewPage />} />
      <Route path="/trips/:tripId/route" element={<TripRoutePage />} />
      <Route path="/trips/:tripId/expenses" element={<TripExpensesPage />} />
      <Route path="/trips/:tripId/balances" element={<TripBalancesPage />} />
      <Route path="/trips/:tripId/analytics" element={<TripAnalyticsPage />} />
      <Route path="/trips/:tripId/members" element={<TripMembersPage />} />
      <Route path="/trips/:tripId/:section" element={<UnimplementedTripSectionPage />} />
    </Route>
    <Route path="*" element={<NotFoundPage />} />
  </Routes></Suspense></TallieShell>;
}

function NotFoundPage() {
  return <section className="mx-auto max-w-xl py-16 text-center"><h1 className="text-3xl font-semibold">We couldn’t find that page.</h1><p className="mt-3 text-sm text-(--text-secondary)">The address may have changed.</p><Link to="/" className="motion-soft mt-6 inline-flex min-h-11 items-center justify-center rounded-lg bg-(--brand-primary) px-4 text-sm font-medium text-white hover:bg-(--brand-primary-hover)">Go to TripSplit</Link></section>;
}

function UnimplementedTripSectionPage() {
  return <section className="mx-auto max-w-[760px] py-8"><h1 className="text-3xl font-semibold">This trip section is not available yet.</h1><p className="mt-3 text-sm leading-6 text-(--text-secondary)">This section is not part of the current trip workspace.</p><Link to="/dashboard" className="mt-5 inline-flex text-sm text-(--brand-primary) hover:underline">Go to My Trips</Link></section>;
}
