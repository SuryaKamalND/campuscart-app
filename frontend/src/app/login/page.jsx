import AuthForm from '@/components/AuthForm';

export const metadata = { title: 'Log in' };

const NOTICES = {
  google_off: 'Google login is not set up yet. Use your email and password.',
  google_cancelled: 'Google login was cancelled.',
  google_failed: 'Google login did not work. Please try again.',
  banned: 'This account is banned.',
};

export default async function LoginPage({ searchParams }) {
  const { error } = await searchParams;
  return <AuthForm mode="login" notice={Object.hasOwn(NOTICES, error ?? '') ? NOTICES[error] : undefined} />;
}
