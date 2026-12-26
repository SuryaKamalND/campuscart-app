// CONCEPT: JWT issuance and verification
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';

const sign = (user, audience, expiresIn) => jwt.sign(
  { tv: user.tokenVersion }, // readable by anyone who has the token, so nothing secret goes in
  env.JWT_SECRET,
  { subject: user.id, audience, expiresIn, algorithm: 'HS256' },
);

export const signSession = (user) => sign(user, 'api', '2h');
export const signSocketToken = (user) => sign(user, 'socket', '60s');

// Throws if the token was changed, has expired, or was made for another purpose.
// The algorithm is fixed, so an attacker can't choose a weaker one.
export const verifyToken = (token, audience) => jwt.verify(token, env.JWT_SECRET, { audience, algorithms: ['HS256'] });

// httpOnly: page scripts can't read it. sameSite lax: other sites can't send it with their POSTs.
export const COOKIE = { httpOnly: true, secure: env.isProduction, sameSite: 'lax', path: '/' };
export const SESSION_MS = 2 * 60 * 60 * 1000;
