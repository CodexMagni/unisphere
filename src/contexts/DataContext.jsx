import { createContext, useContext, useState, useCallback, useEffect } from 'react';
import { io } from 'socket.io-client';
import { useAuth } from './AuthContext';
import { api } from '../lib/api';

const DataContext = createContext(null);

const upsert = (list, item, match = (a) => a.id === item.id) => {
  const i = list.findIndex(match);
  if (i < 0) return [...list, item];
  const copy = [...list];
  copy[i] = { ...copy[i], ...item };
  return copy;
};

export function DataProvider({ children }) {
  const { user, token, logout, refreshUser } = useAuth();
  const [users, setUsers] = useState([]);
  const [programmes, setProgrammes] = useState([]);
  const [modules, setModules] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [messages, setMessages] = useState([]);
  const [grades, setGrades] = useState([]);
  const [riskCases, setRiskCases] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [enrolments, setEnrolments] = useState([]);
  const [assessments, setAssessments] = useState([]);
  const [applications, setApplications] = useState([]);
  const [emailQueue, setEmailQueue] = useState([]);
  const [announcements, setAnnouncements] = useState([]);
  const [timetable, setTimetable] = useState([]);
  const [toasts, setToasts] = useState([]);
  const [isDbConnected, setIsDbConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [socket, setSocket] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [applicationsVersion, setApplicationsVersion] = useState(0);

  const addToast = useCallback((toast) => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts(prev => [...prev, { ...toast, id }]);
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 5000);
  }, []);

  const reload = useCallback(() => setReloadKey(k => k + 1), []);

  // While the server or database is unreachable, keep retrying in the background.
  useEffect(() => {
    if (!loadError) return undefined;
    const t = setTimeout(() => setReloadKey(k => k + 1), 10000);
    return () => clearTimeout(t);
  }, [loadError, reloadKey]);

  // Load live data from the backend. Re-runs on login/logout so the token is sent.
  useEffect(() => {
    let isMounted = true;
    const authHeaders = token ? { Authorization: `Bearer ${token}` } : {};
    const get = (path) => fetch(path, { headers: authHeaders }).then(r => {
      if (r.status === 401 && token && isMounted) {
        isMounted = false;
        logout(); // expired or invalid session
      }
      if (!r.ok) throw new Error(`${path} -> HTTP ${r.status}`);
      return r.json();
    });

    async function loadData() {
      setLoading(true);
      setLoadError(null);
      try {
        let health;
        try {
          health = await fetch('/api/health', { signal: AbortSignal.timeout(15000) }).then(r => r.json());
        } catch {
          // No JSON back: the API server is not running (or the dev proxy can't reach it).
          if (isMounted) {
            setIsDbConnected(false);
            setLoadError({ kind: 'server', message: 'The UniSphere server is not running or cannot be reached.' });
          }
          return;
        }
        if (!isMounted) return;
        setIsDbConnected(health.status === 'connected');
        if (health.status !== 'connected') {
          setLoadError(health.status === 'no_db_url'
            ? { kind: 'config', message: 'The server has no DATABASE_URL configured.' }
            : { kind: 'database', message: 'The server is running but cannot reach the database. This is usually an internet connection problem.' });
          return;
        }
        // Programme & module catalogue is public (used by the application pages).
        const [progs, mods] = await Promise.all([get('/api/programmes'), get('/api/modules')]);
        if (!isMounted) return;
        setProgrammes(progs);
        setModules(mods);
        if (!token) return;

        const endpoints = [
          ['/api/users', setUsers], ['/api/notifications', setNotifications], ['/api/messages', setMessages],
          ['/api/grades', setGrades], ['/api/risk-cases', setRiskCases], ['/api/attendance', setAttendance],
          ['/api/enrolments', setEnrolments], ['/api/assessments', setAssessments],
          ['/api/announcements', setAnnouncements], ['/api/timetable', setTimetable],
        ];
        if (user?.role === 'admin') {
          endpoints.push(['/api/applications', setApplications], ['/api/email-queue', setEmailQueue]);
        }
        const results = await Promise.allSettled(endpoints.map(([path]) => get(path)));
        if (!isMounted) return;
        let failed = 0;
        results.forEach((result, i) => {
          if (result.status === 'fulfilled') endpoints[i][1](Array.isArray(result.value) ? result.value : []);
          else { failed++; console.error('Failed to load', result.reason); }
        });
        if (failed) setLoadError({ kind: 'partial', message: 'Some information could not be loaded.' });
      } catch (err) {
        console.error('Could not reach the UniSphere API. Is the server running? (npm run dev:all)', err);
        if (isMounted) { setIsDbConnected(false); setLoadError({ kind: 'database', message: 'The connection to the server dropped while loading data.' }); }
      } finally {
        if (isMounted) setLoading(false);
      }
    }
    loadData();
    return () => { isMounted = false; };
  }, [token, logout, user?.role, reloadKey]);

  // Real-time updates. The socket authenticates with the session token; the server only sends
  // events this user is allowed to see.
  useEffect(() => {
    if (!token) { setSocket(null); return undefined; }
    const s = io({ transports: ['websocket', 'polling'], auth: { token } });
    setSocket(s);

    s.on('new_student_registered', (st) => {
      addToast({ type: 'info', title: 'Student registered', body: `${st.name} (${st.studentId}) — ${st.programme}` });
      reload();
    });
    s.on('new_application_submitted', (app) => {
      setApplications(prev => upsert(prev, app));
      setApplicationsVersion(v => v + 1);
      addToast({ type: 'info', title: 'Application submitted', body: `${app.name} — ${app.programme}` });
    });
    s.on('application_updated', () => setApplicationsVersion(v => v + 1));
    s.on('account_updated', () => { refreshUser(); });
    s.on('new_message', (msg) => {
      setMessages(prev => (prev.some(m => m.id === msg.id) ? prev : [...prev, msg]));
    });
    s.on('new_notification', (n) => {
      setNotifications(prev => (prev.some(x => x.id === n.id) ? prev : [n, ...prev]));
      addToast({ type: n.type === 'danger' ? 'danger' : 'info', title: n.title, body: n.body });
    });
    s.on('grade_updated', (g) => setGrades(prev => upsert(prev, g, x => x.assessmentId === g.assessmentId && x.studentId === g.studentId)));
    s.on('attendance_updated', (a) => setAttendance(prev => upsert(prev, a, x => x.studentId === a.studentId && x.moduleId === a.moduleId)));
    s.on('assessment_updated', (a) => setAssessments(prev => upsert(prev, a)));
    s.on('risk_case_updated', (c) => setRiskCases(prev => upsert(prev, { ...c, id: c.caseId }, rc => rc.id === c.caseId || rc.studentId === c.studentId)));
    s.on('intervention_added', ({ caseId, intervention }) => {
      setRiskCases(prev => prev.map(rc => rc.id === caseId ? { ...rc, interventions: [...(rc.interventions || []), intervention] } : rc));
    });
    s.on('email_queue_updated', ({ id, status }) => {
      setEmailQueue(prev => (prev.some(e => e.id === id) ? prev.map(e => (e.id === id ? { ...e, status } : e)) : prev));
    });
    s.on('new_announcement', (ann) => {
      setAnnouncements(prev => (prev.some(a => a.id === ann.id) ? prev : [ann, ...prev]));
      if (ann.postedBy !== user?.id) addToast({ type: 'info', title: 'New announcement', body: ann.title });
    });
    s.on('enrolment_updated', (e) => setEnrolments(prev => upsert(prev, e)));
    s.on('material_published', (m) => addToast({ type: 'info', title: 'New course material', body: m.title }));

    return () => { s.disconnect(); };
  }, [token, user?.id, addToast, reload, refreshUser]);

  // ── Actions: each one reports the server's real outcome ──────────────────────
  // Read status is saved first; the screen only changes once the database has stored it.
  const markNotifRead = useCallback(async (id) => {
    try {
      await api(`/api/notifications/${id}/read`, { method: 'PATCH' });
      setNotifications(prev => prev.map(n => (n.id === id ? { ...n, read: true } : n)));
    } catch (e) {
      addToast({ type: 'danger', title: 'Could not update notification', body: e.message });
    }
  }, [addToast]);

  const markAllRead = useCallback(async () => {
    try {
      await api('/api/notifications/read-all', { method: 'PATCH', body: {} });
      setNotifications(prev => prev.map(n => ({ ...n, read: true })));
    } catch (e) {
      addToast({ type: 'danger', title: 'Could not update notifications', body: e.message });
    }
  }, [addToast]);

  const markConversationRead = useCallback(async (otherUserId) => {
    if (!otherUserId || !user?.id) return;
    const hasUnread = messages.some(m => m.fromId === otherUserId && m.toId === user.id && !m.read);
    if (!hasUnread) return;
    try {
      const r = await api('/api/messages/read', { method: 'PATCH', body: { fromId: otherUserId } });
      const ids = new Set(r.updated);
      setMessages(prev => prev.map(m => (ids.has(m.id) ? { ...m, read: true } : m)));
    } catch {
      // Unread markers simply stay visible; nothing is lost.
    }
  }, [messages, user?.id]);

  const updateEnrolment = useCallback(async ({ id, studentId, moduleId, status }) => {
    try {
      const e = id
        ? await api(`/api/enrolments/${id}`, { method: 'PATCH', body: { status } })
        : await api('/api/enrolments', { method: 'POST', body: { studentId, moduleId } });
      setEnrolments(prev => upsert(prev, e));
      addToast({ type: 'success', title: 'Enrolment saved', body: `Status: ${e.status}` });
      return e;
    } catch (err) {
      addToast({ type: 'danger', title: 'Enrolment not saved', body: err.message });
      return null;
    }
  }, [addToast]);

  const sendMessage = useCallback(async (_fromId, toId, subject, body) => {
    try {
      const msg = await api('/api/messages', { method: 'POST', body: { toId, subject, body } });
      setMessages(prev => (prev.some(m => m.id === msg.id) ? prev : [...prev, msg]));
      addToast({ type: 'success', title: 'Message sent', body: subject });
      return msg;
    } catch (e) {
      addToast({ type: 'danger', title: 'Message not sent', body: e.message });
      return null;
    }
  }, [addToast]);

  const addGrade = useCallback(async (assessmentId, studentId, mark, feedback) => {
    try {
      const g = await api('/api/grades', { method: 'POST', body: { assessmentId, studentId, mark, feedback } });
      setGrades(prev => upsert(prev, g, x => x.assessmentId === assessmentId && x.studentId === studentId));
      addToast({ type: 'success', title: 'Grade saved', body: 'The student has been notified.' });
      return g;
    } catch (e) {
      addToast({ type: 'danger', title: 'Grade not saved', body: e.message });
      return null;
    }
  }, [addToast]);

  const recordAttendance = useCallback(async (studentId, moduleId, attended, total) => {
    try {
      const a = await api('/api/attendance', { method: 'POST', body: { studentId, moduleId, attended, total } });
      setAttendance(prev => upsert(prev, a, x => x.studentId === studentId && x.moduleId === moduleId));
      return a;
    } catch (e) {
      addToast({ type: 'danger', title: 'Attendance not saved', body: e.message });
      return null;
    }
  }, [addToast]);

  const addRiskIntervention = useCallback(async (caseId, action) => {
    try {
      const intervention = await api(`/api/risk-cases/${caseId}/interventions`, { method: 'POST', body: { action } });
      setRiskCases(prev => prev.map(rc => (rc.id === caseId && !(rc.interventions || []).some(i => i.id === intervention.id)
        ? { ...rc, interventions: [...(rc.interventions || []), intervention] } : rc)));
      addToast({ type: 'success', title: 'Intervention recorded', body: 'The action has been logged.' });
      return intervention;
    } catch (e) {
      addToast({ type: 'danger', title: 'Intervention not saved', body: e.message });
      return null;
    }
  }, [addToast]);

  const retryEmail = useCallback(async (id) => {
    try {
      const r = await api(`/api/email-queue/${id}/retry`, { method: 'POST' });
      setEmailQueue(prev => prev.map(e => (e.id === id ? { ...e, status: r.status, error: r.error, canRetry: r.status === 'failed' } : e)));
      addToast(r.status === 'sent'
        ? { type: 'success', title: 'Email sent', body: 'The provider accepted the message.' }
        : { type: 'danger', title: 'Delivery failed again', body: r.error || 'Check the email provider settings.' });
    } catch (e) {
      addToast({ type: 'danger', title: 'Cannot retry', body: e.message });
    }
  }, [addToast]);

  const addAnnouncement = useCallback(async (moduleId, title, body) => {
    try {
      const ann = await api('/api/announcements', { method: 'POST', body: { moduleId, title, body } });
      setAnnouncements(prev => (prev.some(a => a.id === ann.id) ? prev : [ann, ...prev]));
      addToast({ type: 'success', title: 'Announcement posted', body: 'Sent to students enrolled in the module.' });
      return ann;
    } catch (e) {
      addToast({ type: 'danger', title: 'Announcement not posted', body: e.message });
      return null;
    }
  }, [addToast]);

  const exportToCsv = useCallback((filename, headers, rows) => {
    // Prefix cells that start with formula characters so spreadsheets don't execute them.
    const safe = (cell) => {
      const s = String(cell ?? '');
      return `"${(/^[=+\-@]/.test(s) ? `'${s}` : s).replace(/"/g, '""')}"`;
    };
    const csvContent = [headers.map(safe).join(','), ...rows.map(row => row.map(safe).join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.setAttribute('download', `${filename}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    addToast({ type: 'info', title: 'Report exported', body: `Downloaded ${filename}.csv` });
  }, [addToast]);

  return (
    <DataContext.Provider value={{
      users, programmes, modules,
      notifications, messages, grades, riskCases, attendance, enrolments, assessments, timetable,
      applications, emailQueue, announcements, toasts, isDbConnected, socket, loading, loadError,
      applicationsVersion, reload, setModules, setProgrammes, setAssessments, setUsers, setAttendance, setEnrolments,
      markNotifRead, markAllRead, markConversationRead, updateEnrolment, sendMessage, addGrade, recordAttendance, addRiskIntervention, retryEmail,
      addAnnouncement, addToast, exportToCsv,
    }}>
      {children}
    </DataContext.Provider>
  );
}

export const useData = () => useContext(DataContext);
