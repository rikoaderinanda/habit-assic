import "@fontsource-variable/plus-jakarta-sans/wght.css";
import "./index.css";

import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter, Navigate, Outlet, Route, Routes } from "react-router";

import { AdminGuard, PageSkeleton, ProtectedLayout } from "./components/shell";
import { Toaster } from "./components/toast";
import { queryClient } from "./lib/queries";
import HabitsPage from "./pages/habits";
import HistoryPage from "./pages/history";
import HomePage from "./pages/home";
import LoginPage from "./pages/login";
import NotFoundPage from "./pages/not-found";
import ReportPage from "./pages/report";
import ReportIndexPage from "./pages/report-index";
import StatsPage from "./pages/stats";

// Admin pages are a separate chunk: members never download them.
const AdminDashboardPage = lazy(() => import("./pages/admin/dashboard"));
const AdminMembersPage = lazy(() => import("./pages/admin/members"));
const AdminMemberDetailPage = lazy(() => import("./pages/admin/member-detail"));
const AdminProgramsPage = lazy(() => import("./pages/admin/programs"));
const AdminGroupsPage = lazy(() => import("./pages/admin/groups"));

function AdminChunk() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Outlet />
    </Suspense>
  );
}

function App() {
  return (
    <Routes>
      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="/login" element={<LoginPage />} />
      <Route element={<ProtectedLayout />}>
        <Route path="/dashboard">
          <Route index element={<HomePage />} />
          <Route path="report" element={<ReportIndexPage />} />
          <Route path="report/:slug" element={<ReportPage />} />
          <Route path="stats" element={<StatsPage />} />
          <Route path="history" element={<HistoryPage />} />
          <Route path="habits" element={<HabitsPage />} />
        </Route>
        <Route path="/admin" element={<AdminGuard />}>
          <Route element={<AdminChunk />}>
            <Route index element={<Navigate to="/admin/dashboard" replace />} />
            <Route path="dashboard" element={<AdminDashboardPage />} />
            <Route path="members" element={<AdminMembersPage />} />
            <Route path="members/:id" element={<AdminMemberDetailPage />} />
            <Route path="programs" element={<AdminProgramsPage />} />
            <Route path="groups" element={<AdminGroupsPage />} />
          </Route>
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <App />
      </BrowserRouter>
      <Toaster />
    </QueryClientProvider>
  </StrictMode>,
);
