import { DEMO_PROFESSOR, DEMO_STUDENT, getSavedProfile, readSession, saveAccessToken, saveProfile, saveSession, type Session } from '../lib/session';
import { getDemoState, updateDemoState } from '../lib/demoStore';
import { USE_MOCK, fail, fetchFile, fetchRequest, request } from './client';
import type { LoginRequest, LoginResponse, Role, SignupRequest, SignupResponse, UserPatch, UserProfile } from './types';
const toSessionRole = (role: Role): Session['role'] => role;
type Notifications = { newScope: boolean; dueTomorrow: boolean; weeklyReportMail: boolean };
type Consent = { agreed: boolean; agreedAt: string };

/** A1 POST /auth/login — 권한 없음 */
export function login(input: LoginRequest) {
  return request<LoginResponse>('A1', () => {
    if (!input.password) fail(400, 'INVALID_INPUT', '비밀번호를 입력해 주세요.');
    if (!/^[a-zA-Z0-9._-]{2,}$/.test(input.emailId)) fail(400, 'INVALID_INPUT', '학교 메일 아이디를 확인해 주세요.');
    const email = `${input.emailId}@hufs.ac.kr`;
    const role = toSessionRole(input.role);
    const saved = getSavedProfile(role, email);
    const demo = role === 'STUDENT' ? DEMO_STUDENT : DEMO_PROFESSOR;
    if (!saved && demo.email.toLowerCase() !== email.toLowerCase()) fail(404, 'USER_NOT_FOUND', '이 메일로 가입된 계정을 찾을 수 없어요. 먼저 회원가입해 주세요.');
    const session = saved ?? demo;
    const result: LoginResponse = { userId: role === 'STUDENT' ? 1 : 2, role: input.role, name: session.name, accessToken: `mock-${role}-${input.emailId}` };
    return result;
  }, () => fetchRequest<LoginResponse>({ method: 'POST', path: '/auth/login', body: { role: input.role, emailId: input.emailId, password: input.password } }), '로그인 성공');
}
/** A2 POST /auth/logout — Bearer(학생·교수). refresh token 쿠키를 서버에서 폐기합니다. */
export function logout() { return request<null>('A2', () => null, () => fetchRequest<null>({ method: 'POST', path: '/auth/logout' }), '로그아웃 성공'); }
/** A3 POST /auth/refresh — refresh token(HttpOnly 쿠키)으로 access token 재발급 */
export function refreshToken() {
  return request<{ accessToken: string }>('A3', () => ({ accessToken: 'mock-refreshed-token' }), async () => {
    const data = await fetchRequest<{ accessToken: string }>({ method: 'POST', path: '/auth/refresh' });
    saveAccessToken(data.accessToken);
    return data;
  }, '토큰 재발급 성공');
}
/** A4 POST /auth/signup — 권한 없음 */
export function signup(input: SignupRequest) {
  return request<SignupResponse>('A4', () => {
    if (!input.name || !input.department || !input.emailId || !input.password || !input.passwordConfirm) fail(400, 'INVALID_INPUT', '필수 정보를 모두 입력해 주세요.');
    if (!/^[a-zA-Z0-9._-]{2,}$/.test(input.emailId)) fail(400, 'INVALID_EMAIL', '학교 메일 아이디를 확인해 주세요.');
    if (input.password.length < 8) fail(400, 'PASSWORD_TOO_SHORT', '비밀번호는 8자 이상 입력해 주세요.');
    if (input.password !== input.passwordConfirm) fail(400, 'PASSWORD_MISMATCH', '비밀번호가 서로 일치하지 않아요.');
    const profile: Session = { name: input.name, role: toSessionRole(input.role), email: `${input.emailId}@hufs.ac.kr`, studentId: input.studentId ?? input.professorId ?? '', department: input.department, year: undefined, setupComplete: true };
    if (getSavedProfile(profile.role, profile.email)) fail(409, 'DUPLICATE_USER', '이미 가입된 계정이에요.');
    saveProfile(profile);
    return { userId: profile.role === 'STUDENT' ? 1 : 2, role: input.role, accessToken: `mock-${profile.role}-${input.emailId}` };
  }, () => fetchRequest<SignupResponse>({
    method: 'POST',
    path: '/auth/signup',
    body: {
      role: input.role,
      name: input.name,
      emailId: input.emailId,
      ...(input.role === 'STUDENT' ? { studentId: input.studentId } : { professorId: input.professorId ?? input.studentId }),
      department: input.department,
      language: input.language ?? 'KO',
      password: input.password,
      passwordConfirm: input.passwordConfirm,
    },
  }), '회원가입 성공');
}
/** A5 GET /users/me — Bearer(학생·교수) */
export function getMe() {
  return request<UserProfile>('A5', () => {
    const session = readSession() ?? DEMO_STUDENT;
    const role: Role = session.role === 'STUDENT' ? 'STUDENT' : 'PROFESSOR';
    return { userId: role === 'STUDENT' ? 1 : 2, role, name: session.name, email: session.email, studentId: role === 'STUDENT' ? session.studentId : undefined, professorId: role === 'PROFESSOR' ? session.studentId : undefined, department: session.department, year: session.year, room: session.room, emailVerified: true, language: 'KO', setupComplete: session.setupComplete };
  }, async () => {
    const profile = await fetchRequest<UserProfile>({ method: 'GET', path: '/users/me' });
    // setupComplete는 백엔드 배포 전에는 내려오지 않을 수 있어 true로 간주합니다.
    return { ...profile, setupComplete: profile.setupComplete ?? true };
  });
}
/** 서버에 저장된 언어(KO/EN)를 교수 화면 언어 설정(브라우저 저장값)에 맞춥니다. */
function syncProfessorLanguage(profile: UserProfile) {
  if (USE_MOCK || profile.role !== 'PROFESSOR' || !profile.language) return;
  try { localStorage.setItem('hufs-echo.professor-language.v1', profile.language === 'EN' ? 'en' : 'ko'); } catch { /* 저장소를 쓸 수 없는 환경 */ }
}
function sessionFromProfile(profile: UserProfile, fallback: Session): Session {
  return { ...fallback, role: profile.role ?? fallback.role, name: profile.name, email: profile.email, studentId: profile.studentId ?? profile.professorId ?? fallback.studentId, professorId: profile.professorId ?? fallback.professorId, department: profile.department, year: profile.year, room: profile.room, setupComplete: profile.setupComplete ?? true };
}
/** A1 + A5: 로그인 후 GET /users/me로 프로필을 채웁니다. */
export async function loginWithProfile(input: LoginRequest): Promise<Session> {
  const result = await login(input);
  saveAccessToken(result.accessToken);
  const role = result.role;
  const email = `${input.emailId}@hufs.ac.kr`;
  const fallback = USE_MOCK
    ? getSavedProfile(role, email) ?? (role === 'STUDENT' ? DEMO_STUDENT : DEMO_PROFESSOR)
    : { name: result.name, role, email, studentId: '', department: '', setupComplete: true } satisfies Session;
  const base = { ...fallback, name: result.name, email };
  saveSession(base);
  const profile = await getMe();
  syncProfessorLanguage(profile);
  const session = sessionFromProfile(profile, base);
  saveProfile(session);
  return session;
}
/** A4 + A5: 가입 후 GET /users/me로 프로필을 채웁니다. */
export async function signupWithProfile(input: SignupRequest): Promise<Session> {
  const result = await signup(input);
  saveAccessToken(result.accessToken);
  const role = input.role;
  const email = `${input.emailId}@hufs.ac.kr`;
  const base = USE_MOCK
    ? getSavedProfile(role, email) ?? (role === 'STUDENT' ? DEMO_STUDENT : DEMO_PROFESSOR)
    : { name: input.name, role, email, studentId: '', department: input.department, setupComplete: true } satisfies Session;
  const sessionBase = { ...base, name: input.name, email, studentId: input.studentId ?? input.professorId ?? '', department: input.department };
  saveSession(sessionBase);
  const profile = await getMe();
  syncProfessorLanguage(profile);
  const session = sessionFromProfile(profile, sessionBase);
  saveProfile(session);
  return session;
}
/** A6 PATCH /users/me — Bearer(학생·교수) */
export function updateMe(input: UserPatch) {
  return request<Partial<UserProfile>>('A6', () => { const session = readSession() ?? DEMO_STUDENT; return { userId: session.role === 'STUDENT' ? 1 : 2, role: session.role === 'STUDENT' ? 'STUDENT' : 'PROFESSOR', email: session.email, setupComplete: session.setupComplete, ...input }; }, () => fetchRequest<Partial<UserProfile>>({ method: 'PATCH', path: '/users/me', body: Object.fromEntries(Object.entries(input).flatMap(([key, value]): Array<[string, unknown]> => typeof value === 'string' ? (value.trim() ? [[key, value.trim()]] : []) : value === undefined ? [] : [[key, value]])) }), '프로필을 수정했어요.');
}
/** A7 POST /users/me/consent — Bearer(학생만) */
export function agreeLearningConsent() {
  return request<{ agreed: true; agreedAt: string }>('A7', () => { const consent = { agreed: true as const, agreedAt: '2026-11-26' }; updateDemoState((state) => ({ ...state, studentSettings: { ...state.studentSettings, consent } })); return consent; }, () => fetchRequest<{ agreed: true; agreedAt: string }>({ method: 'POST', path: '/users/me/consent' }));
}
/** A8 DELETE /users/me/consent — Bearer(학생만) */
export function revokeLearningConsent() {
  return request<{ agreed: false; agreedAt: string }>('A8', () => { const consent = { agreed: false as const, agreedAt: '' }; updateDemoState((state) => ({ ...state, studentSettings: { ...state.studentSettings, consent } })); return consent; }, async () => {
    const data = await fetchRequest<Consent | null>({ method: 'DELETE', path: '/users/me/consent' });
    return { agreed: false as const, agreedAt: data?.agreedAt ?? '' };
  }, '동의를 철회했어요.');
}
/** A9 GET /users/me/settings — Bearer(학생만) */
export function getUserSettings() {
  return request<{ notifications: Notifications; consent: Consent }>('A9', () => { const settings = getDemoState().studentSettings; return { notifications: settings.notifications as Notifications, consent: settings.consent as Consent }; }, () => fetchRequest<{ notifications: Notifications; consent: Consent }>({ method: 'GET', path: '/users/me/settings' }));
}
/** A10 PATCH /users/me/settings — Bearer(학생만) */
export function updateUserSettings(patch: { notifications?: Partial<Notifications> }) {
  return request<{ notifications: Notifications }>('A10', () => { const current = getDemoState().studentSettings.notifications as Notifications; const notifications = { ...current, ...patch.notifications }; updateDemoState((state) => ({ ...state, studentSettings: { ...state.studentSettings, notifications } })); return { notifications }; }, async () => {
    // 명세대로 바뀐 필드만 보냅니다. 서버는 보내지 않은 항목은 그대로 두고, 바뀐 뒤 전체 설정(notifications, consent)을 돌려줘요.
    const saved = await fetchRequest<{ notifications?: Notifications } | null>({ method: 'PATCH', path: '/users/me/settings', body: { notifications: patch.notifications } });
    if (saved?.notifications) return { notifications: saved.notifications };
    return { notifications: (await fetchRequest<{ notifications: Notifications }>({ method: 'GET', path: '/users/me/settings' })).notifications };
  }, '설정을 수정했어요.');
}
/** A11 GET /users/me/export?format=json|csv — Bearer(학생만). 서버가 파일을 그대로 내려줍니다. */
export function exportLearningData(format: 'json' | 'csv' = 'json') {
  return request<{ format: string; fileName: string; content: string }>('A11', () => ({ format, fileName: `hufs-echo-demo.${format}`, content: format === 'json' ? '{}' : '' }), async () => {
    const { blob, fileName } = await fetchFile({ method: 'GET', path: '/users/me/export', query: { format } });
    return { format, fileName: fileName ?? `hufs-echo-learning-data.${format}`, content: await blob.text() };
  }, '내 학습 기록을 준비했어요.');
}
