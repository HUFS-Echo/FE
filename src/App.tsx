import { useCallback, useEffect, useRef, useState } from 'react';
import { Hero } from './components/Hero';
import { LoginScreen } from './components/onboarding/LoginScreen';
import { SignupScreen } from './components/onboarding/SignupScreen';
import { CourseConfirmScreen } from './components/onboarding/CourseConfirmScreen';
import { Workspace } from './components/workspace/Workspace';
import { clearSession, readSession, saveSession, type Session } from './lib/session';
import { resetDemoData } from './api/demo';
import { logout } from './api/auth';
import { navigateTo, roleForPath, roleHome } from './lib/router';

type Screen = 'intro' | 'login' | 'signup' | 'courseConfirm' | 'workspace';
/** 학생 회원가입 직후 "수강 과목 확인"을 아직 마치지 않았다는 표시. 새로고침해도 같은 화면으로 돌아옵니다. */
const COURSE_CONFIRM_KEY = 'hufs-echo.course-confirm-pending.v1';
function isCourseConfirmPending() { try { return sessionStorage.getItem(COURSE_CONFIRM_KEY) === '1'; } catch { return false; } }
function setCourseConfirmPending(pending: boolean) { try { if (pending) sessionStorage.setItem(COURSE_CONFIRM_KEY, '1'); else sessionStorage.removeItem(COURSE_CONFIRM_KEY); } catch { /* 저장소를 못 써도 흐름은 계속 */ } }
function startingScreen(): Screen {
  const saved = readSession();
  if (saved) return saved.role === 'STUDENT' && isCourseConfirmPending() ? 'courseConfirm' : 'workspace';
  return roleForPath(window.location.pathname) ? 'login' : 'intro';
}
export default function App() {
  const [screen, setScreen] = useState<Screen>(startingScreen);
  const [session, setSession] = useState<Session | null>(readSession);
  const [path, setPath] = useState(window.location.pathname);
  const [toast, setToast] = useState('');
  const toastTimer = useRef<number | null>(null);

  useEffect(() => {
    const sync = () => setPath(window.location.pathname);
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);
  useEffect(() => {
    if (session) {
      if (session.role === 'STUDENT' && isCourseConfirmPending()) { setScreen('courseConfirm'); return; }
      const targetRole = roleForPath(path);
      if (!targetRole || targetRole !== session.role) navigateTo(roleHome(session.role));
      setScreen('workspace');
    } else if (roleForPath(path)) setScreen('login');
  }, [session, path]);
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'auto' }); }, [screen, path]);
  useEffect(() => () => { if (toastTimer.current) window.clearTimeout(toastTimer.current); }, []);

  const notify = useCallback((message: string) => {
    const userMessage = /목\s*API|mock|endpoint|MOCK_/i.test(message) ? '불러오지 못했어요. 잠시 후 다시 시도해 주세요.' : message;
    setToast(userMessage);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(''), 3400);
  }, []);
  const handleLogin = useCallback((next: Session) => {
    setCourseConfirmPending(false); saveSession(next); setSession(next); navigateTo(roleHome(next.role)); setScreen('workspace'); notify(`${next.name}님, 오늘도 한 문장씩.`);
  }, [notify]);
  // 학생 가입은 세션을 저장한 뒤 "수강 과목 확인" 화면으로 보냅니다. 교수 가입은 지금처럼 바로 교수 화면으로 갑니다.
  const handleSignup = useCallback((next: Session) => {
    if (next.role !== 'STUDENT') { handleLogin(next); return; }
    saveSession(next); setCourseConfirmPending(true); setSession(next); setScreen('courseConfirm');
  }, [handleLogin]);
  const handleCourseConfirmed = useCallback(() => {
    if (!session) return;
    setCourseConfirmPending(false); navigateTo(roleHome(session.role)); setScreen('workspace'); notify(`${session.name}님, 오늘도 한 문장씩.`);
  }, [notify, session]);
  const handleSessionUpdate = useCallback((next: Session) => { saveSession(next); setSession(next); }, []);
  const handleLogout = useCallback(() => {
    void logout().catch(() => undefined);
    setCourseConfirmPending(false); clearSession(); setSession(null); navigateTo('/'); setScreen('intro'); notify('로그아웃했어요.');
  }, [notify]);
  const handleReset = useCallback(() => { resetDemoData(); notify('데모 데이터를 기본값으로 초기화했어요.'); }, []);
  const handleReplay = useCallback(() => { setCourseConfirmPending(false); clearSession(); setSession(null); navigateTo('/'); setScreen('intro'); }, []);
  const goLogin = useCallback(() => setScreen('login'), []);
  const goSignup = useCallback(() => setScreen('signup'), []);
  const goIntro = useCallback(() => setScreen('intro'), []);
  const onNavigate = useCallback((nextPath: string) => navigateTo(nextPath), []);

  return <div className="app" data-screen={screen}>
    {screen === 'intro' && <Hero onLogin={goLogin} onSignup={goSignup} onToast={notify}/>}
    {screen === 'login' && <LoginScreen onLogin={handleLogin} onBack={goIntro} onSignup={goSignup}/>}
    {screen === 'signup' && <SignupScreen onSignup={handleSignup} onBack={goIntro} onLogin={goLogin}/>}
    {screen === 'courseConfirm' && session && <CourseConfirmScreen session={session} onDone={handleCourseConfirmed} onToast={notify}/>}
    {screen === 'workspace' && session && <Workspace session={session} path={path} onNavigate={onNavigate} onSessionUpdate={handleSessionUpdate} onLogout={handleLogout} onToast={notify} onReset={handleReset} onReplay={handleReplay}/>}
    <div className={`toast ${toast ? 'is-on' : ''}`} role="status" aria-live="polite">{toast}</div>
  </div>;
}
