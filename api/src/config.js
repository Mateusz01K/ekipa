// All configuration in one place, read from environment variables.
function required(name, fallback) {
  const value = process.env[name] ?? fallback;
  if (value === undefined || value === '') {
    throw new Error(`Missing environment variable ${name}`);
  }
  return value;
}

export const config = {
  port: Number(process.env.PORT ?? 3000),
  databaseUrl: required('DATABASE_URL', 'postgres://ekipa:ekipa@localhost:5432/ekipa'),
  jwtSecret: required('JWT_SECRET', 'dev-only-secret-change-me'),
  // Secret an external system uses to sign inbound webhooks (e.g. a sick leave form).
  inboundSecret: required('INBOUND_WEBHOOK_SECRET', 'dev-inbound-secret'),
  // Hour (server local time) when the daily absence digest is sent.
  digestHour: Number(process.env.DIGEST_HOUR ?? 7),
  webhookWorkerIntervalMs: Number(process.env.WEBHOOK_WORKER_INTERVAL_MS ?? 5000),
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
};
