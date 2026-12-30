// CONCEPT: Backend deployment: the server refuses to start with wrong settings
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

const LIVE = {
  NODE_ENV: 'production', MONGO_URI: 'mongodb://db/campuscart', JWT_SECRET: 'x'.repeat(32), CLIENT_ORIGIN: 'https://shop.example/',
  GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '', RAZORPAY_KEY_ID: '', RAZORPAY_KEY_SECRET: '', RAZORPAY_WEBHOOK_SECRET: '',
};
// env.js reads the settings once at the start, so every case needs its own process.
const start = (settings) => spawnSync(process.execPath, ['--input-type=module', '-e',
  "import { env } from './src/config/env.js'; console.log(env.CLIENT_ORIGIN, env.isProduction)"],
{ env: { ...process.env, ...LIVE, ...settings }, encoding: 'utf8' });

describe('settings on the live site', () => {
  it('starts without Google and Razorpay keys', () => {
    expect(start({}).stdout).toContain('https://shop.example true');
  });

  it('refuses half a set of keys, a live payment key and a short secret', () => {
    expect(start({ GOOGLE_CLIENT_ID: 'id' }).stderr).toContain('variables: GOOGLE_CLIENT_SECRET.');
    expect(start({ RAZORPAY_KEY_ID: 'rzp_live_1', RAZORPAY_KEY_SECRET: 's', RAZORPAY_WEBHOOK_SECRET: 'w' }).stderr).toContain('variables: RAZORPAY_KEY_ID.');
    expect(start({ JWT_SECRET: 'short' }).stderr).toContain('variables: JWT_SECRET.');
  });
});
