import { useState, lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Outlet } from 'react-router-dom';
import { AuthProvider, useAuth, ROLE_HOME } from './contexts/AuthContext';
import { DataProvider } from './contexts/DataContext';
import Sidebar from './components/Sidebar';
import ToastStack from './components/ToastStack';
import ConnectionBanner from './components/ConnectionBanner';

// Pages are code-split: each loads only when first opened, keeping the initial download small.
function PageLoading() {
  return <div role="status" aria-live="polite" style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)' }}>Loading…</div>;
}

import LoginPage from './pages/LoginPage';
const RegisterPage = lazy(() => import('./pages/RegisterPage'));
import LandingPage from './pages/LandingPage';
const ForgotPasswordPage = lazy(() => import('./pages/AccountPages').then(m => ({ default: m.ForgotPasswordPage })));
const ResetPasswordPage = lazy(() => import('./pages/AccountPages').then(m => ({ default: m.ResetPasswordPage })));
const VerifyEmailPage = lazy(() => import('./pages/AccountPages').then(m => ({ default: m.VerifyEmailPage })));
const ApplicantPortal = lazy(() => import('./pages/applicant/ApplicantPortal'));
const ProfilePage = lazy(() => import('./pages/shared/ProfilePage'));
const AdminCurriculum = lazy(() => import('./pages/admin/AdminCurriculum'));
const LecturerCourseContent = lazy(() => import('./pages/lecturer/LecturerCourseContent'));
const StudentCoursework = lazy(() => import('./pages/student/StudentCoursework'));

// Admin
const AdminDashboard = lazy(() => import('./pages/admin/AdminDashboard'));
const AdminApplications = lazy(() => import('./pages/admin/AdminApplications'));
const AdminStudents = lazy(() => import('./pages/admin/AdminStudents'));
const AdminLecturers = lazy(() => import('./pages/admin/AdminLecturers'));
const AdminProgrammes = lazy(() => import('./pages/admin/AdminProgrammes'));
const AdminReports = lazy(() => import('./pages/admin/AdminReports'));
const AdminEmailSystem = lazy(() => import('./pages/admin/AdminEmailSystem'));
const AdminAudit = lazy(() => import('./pages/admin/AdminAudit'));
const AdminMessages = lazy(() => import('./pages/admin/AdminMessages'));

// Lecturer
const LecturerDashboard = lazy(() => import('./pages/lecturer/LecturerDashboard'));
const LecturerModules = lazy(() => import('./pages/lecturer/LecturerModules'));
const LecturerGrades = lazy(() => import('./pages/lecturer/LecturerGrades'));
const LecturerAttendance = lazy(() => import('./pages/lecturer/LecturerAttendance'));
const LecturerAtRisk = lazy(() => import('./pages/lecturer/LecturerAtRisk'));
const LecturerMessages = lazy(() => import('./pages/lecturer/LecturerMessages'));

// Student
const StudentDashboard = lazy(() => import('./pages/student/StudentDashboard'));
const StudentModules = lazy(() => import('./pages/student/StudentModules'));
const StudentTimetable = lazy(() => import('./pages/student/StudentTimetable'));
const StudentGrades = lazy(() => import('./pages/student/StudentGrades'));
const StudentMessages = lazy(() => import('./pages/student/StudentMessages'));
const StudentNotifications = lazy(() => import('./pages/student/StudentNotifications'));

// Success Officer
const SuccessDashboard = lazy(() => import('./pages/success/SuccessDashboard'));
const SuccessRiskCases = lazy(() => import('./pages/success/SuccessRiskCases'));
const SuccessInterventions = lazy(() => import('./pages/success/SuccessInterventions'));
const SuccessStudents = lazy(() => import('./pages/success/SuccessStudents'));
const SuccessMessages = lazy(() => import('./pages/success/SuccessMessages'));

// Shared
const NotificationsPage = lazy(() => import('./pages/shared/NotificationsPage'));

function AppLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className={`app-layout${sidebarOpen ? ' sidebar-open' : ''}`}>
      <Sidebar isOpen={sidebarOpen} onNavigate={() => setSidebarOpen(false)} />
      {sidebarOpen && <button className="sidebar-backdrop" onClick={() => setSidebarOpen(false)} aria-label="Close navigation" />}
      <div className="main-content">
        <Suspense fallback={<PageLoading />}>
          <Outlet context={{ onMenuClick: () => setSidebarOpen(open => !open), sidebarOpen }} />
        </Suspense>
      </div>
      <ToastStack />
    </div>
  );
}

function RequireAuth({ allowedRoles }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (allowedRoles && !allowedRoles.includes(user.role)) return <Navigate to={ROLE_HOME[user.role] || '/'} replace />;
  return <AppLayout />;
}

function RootRedirect() {
  const { user } = useAuth();
  if (!user) return <LandingPage />;
  return <Navigate to={ROLE_HOME[user.role] || '/login'} replace />;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <DataProvider>
          <ConnectionBanner />
          <Suspense fallback={<PageLoading />}>
          <Routes>
            <Route path="/" element={<RootRedirect />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/apply" element={<RegisterPage />} />
            <Route path="/forgot-password" element={<ForgotPasswordPage />} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route path="/verify-email" element={<VerifyEmailPage />} />

            {/* Applicant portal */}
            <Route element={<RequireAuth allowedRoles={['applicant']} />}>
              <Route path="/applicant" element={<ApplicantPortal />} />
            </Route>

            {/* Profile (every signed-in role) */}
            <Route element={<RequireAuth />}>
              <Route path="/me" element={<ProfilePage />} />
            </Route>

            {/* Admin routes */}
            <Route element={<RequireAuth allowedRoles={['admin']} />}>
              <Route path="/admin" element={<AdminDashboard />} />
              <Route path="/admin/applications" element={<AdminApplications />} />
              <Route path="/admin/students" element={<AdminStudents />} />
              <Route path="/admin/lecturers" element={<AdminLecturers />} />
              <Route path="/admin/programmes" element={<AdminProgrammes />} />
              <Route path="/admin/curriculum" element={<AdminCurriculum />} />
              <Route path="/admin/reports" element={<AdminReports />} />
              <Route path="/admin/email-system" element={<AdminEmailSystem />} />
              <Route path="/admin/audit" element={<AdminAudit />} />
              <Route path="/admin/messages" element={<AdminMessages />} />
              <Route path="/admin/notifications" element={<NotificationsPage />} />
            </Route>

            {/* Lecturer routes */}
            <Route element={<RequireAuth allowedRoles={['lecturer']} />}>
              <Route path="/lecturer" element={<LecturerDashboard />} />
              <Route path="/lecturer/modules" element={<LecturerModules />} />
              <Route path="/lecturer/content" element={<LecturerCourseContent />} />
              <Route path="/lecturer/grades" element={<LecturerGrades />} />
              <Route path="/lecturer/attendance" element={<LecturerAttendance />} />
              <Route path="/lecturer/at-risk" element={<LecturerAtRisk />} />
              <Route path="/lecturer/messages" element={<LecturerMessages />} />
            </Route>

            {/* Student routes */}
            <Route element={<RequireAuth allowedRoles={['student']} />}>
              <Route path="/student" element={<StudentDashboard />} />
              <Route path="/student/modules" element={<StudentModules />} />
              <Route path="/student/coursework" element={<StudentCoursework />} />
              <Route path="/student/timetable" element={<StudentTimetable />} />
              <Route path="/student/grades" element={<StudentGrades />} />
              <Route path="/student/messages" element={<StudentMessages />} />
              <Route path="/student/notifications" element={<StudentNotifications />} />
            </Route>

            {/* Success Officer routes */}
            <Route element={<RequireAuth allowedRoles={['success_officer']} />}>
              <Route path="/success" element={<SuccessDashboard />} />
              <Route path="/success/risk-cases" element={<SuccessRiskCases />} />
              <Route path="/success/interventions" element={<SuccessInterventions />} />
              <Route path="/success/students" element={<SuccessStudents />} />
              <Route path="/success/messages" element={<SuccessMessages />} />
              <Route path="/success/notifications" element={<NotificationsPage />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          </Suspense>
        </DataProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
