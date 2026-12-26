// CONCEPT: OAuth / 3rd-party login (authorization code flow with PKCE)
import { randomBytes } from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
import { env } from '../config/env.js';
import { AppError } from '../utils/AppError.js';

function createClient() {
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) throw new AppError(502, 'Google login is not set up');
  // The address goes through the frontend, so our cookies belong to the right site.
  return new OAuth2Client(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET, `${env.CLIENT_ORIGIN}/api/auth/google/callback`);
}

export async function startGoogleLogin() {
  const client = createClient();
  const state = randomBytes(32).toString('hex'); // proves that the answer belongs to this browser
  const { codeVerifier, codeChallenge } = await client.generateCodeVerifierAsync(); // PKCE: a stolen code is useless
  const url = client.generateAuthUrl({
    scope: ['openid', 'email', 'profile'], state, code_challenge: codeChallenge, code_challenge_method: 'S256',
  });
  return { url, state, codeVerifier };
}

// Swaps the one-time code for the user's verified identity.
export async function getGoogleProfile({ code, codeVerifier }) {
  const client = createClient();
  const { tokens } = await client.getToken({ code, codeVerifier });
  // Checks Google's signature, the expiry, and that the token was made for OUR app
  const ticket = await client.verifyIdToken({ idToken: tokens.id_token, audience: env.GOOGLE_CLIENT_ID });
  const { sub, email, email_verified: verified, name } = ticket.getPayload();
  if (!email || !verified) throw new AppError(401, 'Your Google email is not verified');
  return { sub, email, name: name || email.split('@')[0] };
}
