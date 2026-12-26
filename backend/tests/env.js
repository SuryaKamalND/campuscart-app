// Runs before every test file: fixed test settings and a separate database.
Object.assign(process.env, {
  MONGO_URI: 'mongodb://127.0.0.1:27018/campuscart_test',
  JWT_SECRET: 'only-for-tests-only-for-tests-only-for-tests',
  CLIENT_ORIGIN: 'http://localhost:3000',
  RAZORPAY_KEY_ID: 'rzp_test_fake',
  RAZORPAY_KEY_SECRET: 'fake-key-secret',
  RAZORPAY_WEBHOOK_SECRET: 'fake-webhook-secret',
  GOOGLE_CLIENT_ID: 'fake-client-id',
  GOOGLE_CLIENT_SECRET: 'fake-client-secret',
});
