import { Router } from 'express';
import { getGoogleProfile, startGoogleLogin } from '../auth/google.js';
import { COOKIE, SESSION_MS, signSession, signSocketToken } from '../auth/tokens.js';
import { env } from '../config/env.js';
import { loginLimiter } from '../middleware/limiters.js';
import { requireAuth } from '../middleware/requireAuth.js';
import { validateBody } from '../middleware/validate.js';
import { LoginBody, RegisterBody } from '../schemas/index.js';
import { login, presentUser, register } from '../services/authService.js';
import { findOrCreateGoogleUser } from '../services/googleLoginService.js';

export const authRoutes = Router();

const startSession = (res, user) => res.cookie('session', signSession(user), { ...COOKIE, maxAge: SESSION_MS });

authRoutes.post('/register', validateBody(RegisterBody), async (req, res) => {
  const user = await register(req.valid.body);
  startSession(res, user).status(201).json(presentUser(user));
});
authRoutes.post('/login', validateBody(LoginBody), loginLimiter, async (req, res) => {
  const user = await login(req.valid.body);
  startSession(res, user).json(presentUser(user));
});
authRoutes.post('/logout', (req, res) => res.clearCookie('session', COOKIE).status(204).end());
authRoutes.get('/me', requireAuth, (req, res) => res.json(presentUser(req.user)));
authRoutes.post('/socket-token', requireAuth, (req, res) => res.json({ token: signSocketToken(req.user) }));

// CONCEPT: OAuth / 3rd-party login
const OAUTH_COOKIE = { ...COOKIE, path: '/api/auth/google' };
const backToLogin = (res, reason) => res.redirect(`${env.CLIENT_ORIGIN}/login?error=${reason}`);

authRoutes.get('/google', async (req, res) => {
  let start;
  try {
    start = await startGoogleLogin();
  } catch {
    return backToLogin(res, 'google_off');
  }
  res.cookie('oauth', `${start.state}.${start.codeVerifier}`, { ...OAUTH_COOKIE, maxAge: 10 * 60 * 1000 });
  return res.redirect(start.url);
});

authRoutes.get('/google/callback', async (req, res) => {
  const { state, code, error } = req.query;
  const saved = req.cookies.oauth ?? '';
  const dot = saved.indexOf('.');
  res.clearCookie('oauth', OAUTH_COOKIE); // each login attempt works once
  if (error) return backToLogin(res, 'google_cancelled');
  // Without this check, an attacker could log a victim into the attacker's account
  if (dot < 1 || typeof state !== 'string' || state !== saved.slice(0, dot) || typeof code !== 'string') {
    return backToLogin(res, 'google_failed');
  }
  try {
    const user = await findOrCreateGoogleUser(await getGoogleProfile({ code, codeVerifier: saved.slice(dot + 1) }));
    if (user.banned) return backToLogin(res, 'banned');
    startSession(res, user);
    return res.redirect(`${env.CLIENT_ORIGIN}/`);
  } catch (err) {
    console.error('[google]', err.message);
    return backToLogin(res, 'google_failed');
  }
});
