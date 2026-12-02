import 'dotenv/config';

const num = (value, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
};

export const config = {
  env: process.env.NODE_ENV || 'development',
  port: num(process.env.PORT, 5000),
  clientOrigins: (process.env.CLIENT_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  appTimezone: process.env.APP_TIMEZONE || 'Asia/Dhaka',
  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: num(process.env.DB_PORT, 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD ?? '',
    database: process.env.DB_NAME || 'meal_management',
  },
  jwtSecret: process.env.JWT_SECRET || '',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  // SRS 2.4: bcrypt with >= 10 salt rounds is mandatory.
  bcryptRounds: Math.max(10, num(process.env.BCRYPT_ROUNDS, 10)),
  authRateLimitMax: num(process.env.AUTH_RATE_LIMIT_MAX, 100),
};

export function assertConfig() {
  if (!config.jwtSecret || config.jwtSecret.length < 16 || config.jwtSecret.startsWith('replace_with')) {
    throw new Error(
      'JWT_SECRET is missing or too weak. Copy .env.example to .env and set a long random JWT_SECRET.'
    );
  }
}
