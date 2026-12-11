// Sign-in with the same Google Workspace accounts as Workflow.
// The person must exist in Workflow's `users` collection, be active, and have an allowed role.
import { timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { OAuth2Client } from 'google-auth-library';
import { getWorkflowUser } from './services/workflow-data.js';
import { testLoginEnabled } from './test-login.js';

const COOKIE = 'planner_session';
const google = new OAuth2Client();
const list = (v) => String(v || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
export const allowedRoles = () => list(process.env.PLANNER_ROLES || 'super_admin,manager,admin');
const approverEmails = () => list(process.env.APPROVER_EMAILS);
const settingsRoles = ['super_admin', 'manager'];
const testUser = { _id: 'planner-test-account', name: 'Planner Test User', email: '', role: 'super_admin' };

export class HttpError extends Error { constructor(status, message) { super(message); this.status = status; } }
export const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const secret = () => {
  const s = process.env.JWT_SECRET;
  if (s && s.length >= 32) return s;
  if (process.env.VERCEL || process.env.NODE_ENV === 'production') throw new Error('JWT_SECRET must be set (32+ characters)');
  return 'dev-only-secret-change-me-dev-only-secret';
};

export function profile(user) {
  const email = String(user.email || '').toLowerCase();
  return {
    id: String(user._id), name: user.name, email, role: user.role,
    canApprove: user.role === 'super_admin' || approverEmails().includes(email),
    canEditSettings: settingsRoles.includes(user.role),
  };
}

async function findUser(filter) {
  const user = await getWorkflowUser(filter);
  if (!user || user.active === false) throw new HttpError(403, 'No active Workflow account for this email');
  if (!allowedRoles().includes(String(user.role).toLowerCase())) throw new HttpError(403, 'Your Workflow role does not have access to GATP Planner');
  return user;
}

function setSession(res, user, test = false) {
  const lifetime = test ? 8 * 60 * 60 : 30 * 24 * 60 * 60;
  const token = jwt.sign({ uid: String(user._id), ...(test ? { test: true } : {}) }, secret(), { expiresIn: lifetime });
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: !!process.env.VERCEL, maxAge: lifetime * 1000, path: '/' });
}

function readCookie(req) {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === COOKIE) return decodeURIComponent(v.join('='));
  }
  return null;
}

export const requireAuth = ah(async (req, _res, next) => {
  const token = readCookie(req);
  if (!token) throw new HttpError(401, 'Sign in required');
  let payload;
  try { payload = jwt.verify(token, secret()); } catch { throw new HttpError(401, 'Session expired, sign in again'); }
  if (payload.test === true || testLoginEnabled()) {
    if (!testLoginEnabled() || payload.test !== true || payload.uid !== testUser._id) {
      throw new HttpError(401, 'Session expired, sign in again');
    }
    req.user = profile(testUser);
    return next();
  }
  const user = await findUser({ _id: payload.uid }).catch((error) => {
    if (error.status === 403) throw new HttpError(401, 'Your access has changed, sign in again');
    throw error;
  });
  req.user = profile(user);
  next();
});

// Every write must carry this header. A form or link on another site cannot add it, so it cannot act with the session cookie.
export const CSRF_HEADER = 'x-gatp-planner';
export function jsonOnly(req, _res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || req.get(CSRF_HEADER) === '1') return next();
  next(new HttpError(403, 'Request blocked: missing app header'));
}

export const requireApprover = (req, _res, next) => (req.user.canApprove ? next() : next(new HttpError(403, 'Only approvers can do this')));
export const requireSettingsEditor = (req, _res, next) => (req.user.canEditSettings ? next() : next(new HttpError(403, 'Only Super Admins and managers can change settings')));

const devLoginOn = () => !testLoginEnabled() && process.env.DEV_LOGIN === 'true' && !process.env.VERCEL && process.env.NODE_ENV !== 'production';

export const authRoutes = Router();

authRoutes.get('/config', (_req, res) => res.json({
  googleClientId: testLoginEnabled() ? null : process.env.GOOGLE_SIGN_IN_CLIENT_ID || null,
  devLogin: devLoginOn(),
  testLogin: testLoginEnabled(),
}));

authRoutes.post('/test', (req, res) => {
  if (!testLoginEnabled()) throw new HttpError(404, 'Not found');
  const supplied = Buffer.from(typeof req.body?.password === 'string' ? req.body.password : '');
  const expected = Buffer.from(process.env.PLANNER_TEST_PASSWORD);
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    throw new HttpError(401, 'Incorrect password');
  }
  setSession(res, testUser, true);
  res.json(profile(testUser));
});

authRoutes.post('/google', ah(async (req, res) => {
  if (testLoginEnabled()) throw new HttpError(404, 'Google sign-in is disabled during testing');
  const audience = process.env.GOOGLE_SIGN_IN_CLIENT_ID;
  if (!audience) throw new HttpError(404, 'Google sign-in is not configured');
  let payload;
  try { payload = (await google.verifyIdToken({ idToken: req.body?.credential, audience })).getPayload(); }
  catch { throw new HttpError(401, 'Google sign-in failed'); }
  if (!payload?.email || !payload.email_verified) throw new HttpError(401, 'Google account email is not verified');
  const domain = process.env.ALLOWED_EMAIL_DOMAIN;
  if (domain && !payload.email.toLowerCase().endsWith('@' + domain.toLowerCase())) throw new HttpError(403, 'Use your company Google account');
  const user = await findUser({ email: payload.email.toLowerCase() });
  setSession(res, user);
  res.json(profile(user));
}));

authRoutes.post('/dev', ah(async (req, res) => {
  if (!devLoginOn()) throw new HttpError(404, 'Not found');
  const user = await findUser({ email: String(req.body?.email || '').toLowerCase().trim() });
  setSession(res, user);
  res.json(profile(user));
}));

authRoutes.post('/logout', (_req, res) => { res.clearCookie(COOKIE, { path: '/' }); res.json({ ok: true }); });

authRoutes.get('/me', requireAuth, (req, res) => res.json(req.user));
