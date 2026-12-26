'use client';

import Link from 'next/link';
import { clientApi } from '@/lib/clientApi';
import { LoginSchema, RegisterSchema } from '@/lib/schemas';
import { useForm } from '@/lib/useForm';
import Field from './Field';
import styles from './Form.module.css';

export default function AuthForm({ mode, notice }) {
  const isNew = mode === 'register';
  const form = useForm(isNew ? RegisterSchema : LoginSchema, isNew ? { name: '', email: '', password: '' } : { email: '', password: '' });

  const submit = form.handleSubmit(async (data) => {
    await clientApi(`/auth/${mode}`, { method: 'POST', body: data });
    window.location.assign('/'); // full load, so the header shows the new user
  });

  return (
    <form ref={form.formRef} onSubmit={submit} noValidate className={`card ${styles.form} ${styles.narrow}`}>
      <h1>{isNew ? 'Create your account' : 'Log in'}</h1>
      {(form.formError || notice) && <p role="alert" className="alert">{form.formError || notice}</p>}
      {isNew && <Field name="name" label="Name" error={form.errors.name}><input {...form.field('name')} autoComplete="name" /></Field>}
      <Field name="email" label="Email" error={form.errors.email}><input {...form.field('email')} type="email" autoComplete="email" /></Field>
      <Field name="password" label="Password" error={form.errors.password} hint={isNew ? 'At least 10 characters' : undefined}>
        <input {...form.field('password')} type="password" autoComplete={isNew ? 'new-password' : 'current-password'} />
      </Field>
      <button className="primary" disabled={form.submitting}>{form.submitting ? 'Please wait…' : isNew ? 'Sign up' : 'Log in'}</button>
      <span className={`muted small ${styles.or}`}>or</span>
      {/* A normal link, not <Link>: the browser must leave this page and go to Google */}
      <a className="button" href="/api/auth/google">Continue with Google</a>
      <p className="small">{isNew ? <>Already registered? <Link href="/login">Log in</Link></> : <>New here? <Link href="/register">Sign up</Link></>}</p>
    </form>
  );
}
