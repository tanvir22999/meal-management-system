import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { config } from './config/env.js';
import authRoutes from './routes/auth.js';
import dashboardRoutes from './routes/dashboard.js';
import mealRoutes from './routes/meals.js';
import usersRoutes from './routes/users.js';
import historyRoutes from './routes/history.js';
import adminRoutes from './routes/admin.js';
import { createTransactionRouter } from './routes/transactions.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  console.log('[cors] Allowed origins:', config.clientOrigins);
  app.use(cors({ origin: config.clientOrigins }));
  app.use(express.json({ limit: '10kb' }));

  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
  app.use('/api/auth', authRoutes);
  app.use('/api/dashboard', dashboardRoutes);
  app.use('/api/meals', mealRoutes);
  app.use('/api/expenses', createTransactionRouter('expense'));
  app.use('/api/payments', createTransactionRouter('payment'));
  app.use('/api/users', usersRoutes);
  app.use('/api/history', historyRoutes);
  app.use('/api/admin', adminRoutes);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
