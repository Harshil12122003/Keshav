if (!process.env.VERCEL) {
  try {
    require('dotenv').config();
  } catch {
    // dotenv is optional when environment variables are injected by the host
  }
}
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { initDatabase } from './db/database';
import { seedDatabase } from './db/seed';
import authRoutes from './routes/auth';
import peopleRoutes from './routes/people';
import sessionsRoutes from './routes/sessions';
import eventsRoutes from './routes/events';
import attendanceRoutes from './routes/attendance';
import reportsRoutes from './routes/reports';
import settingsRoutes from './routes/settings';
import cronRoutes from './routes/cron';

const app = express();
const PORT = Number(process.env.PORT) || 4000;

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.use(
  cors({
    origin: process.env.FRONTEND_ORIGIN || (process.env.VERCEL ? true : 'http://localhost:5173'),
    credentials: true,
  })
);
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

let initPromise: Promise<void> | null = null;

async function ensureInitialized(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      await initDatabase();
      await seedDatabase();
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'baps-attendance-backend' });
});

app.use('/api', async (_req, _res, next) => {
  try {
    await ensureInitialized();
    next();
  } catch (err) {
    next(err);
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/people', peopleRoutes);
app.use('/api/sessions', sessionsRoutes);
app.use('/api/events', eventsRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/reports', reportsRoutes);
app.use('/api/settings', settingsRoutes);
app.use('/api/cron', cronRoutes);

app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('Unhandled API Error:', err);
  res.status(500).json({
    error: process.env.NODE_ENV === 'production' ? 'Internal server error' : err.message || 'Internal server error',
  });
});

async function bootstrap() {
  await ensureInitialized();

  app.listen(PORT, () => {
    console.log(`BAPS Attendance Backend running on http://localhost:${PORT}`);
  });
}

if (!process.env.VERCEL && process.env.NODE_ENV !== 'test' && !process.execArgv.some((a) => a.includes('test')) && !process.argv.some((a) => a.includes('test'))) {
  bootstrap().catch((err) => {
    console.error('Failed to start BAPS Attendance Backend:', err);
    process.exit(1);
  });
}

export default app;
