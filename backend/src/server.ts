import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { initDatabase } from './db/database';
import { seedDatabase } from './db/seed';
import authRoutes from './routes/auth';
import peopleRoutes from './routes/people';
import sessionsRoutes from './routes/sessions';
import attendanceRoutes from './routes/attendance';
import reportsRoutes from './routes/reports';
import settingsRoutes from './routes/settings';
import { startAutoAbsentScheduler } from './services/autoAbsent';

const app = express();
const PORT = Number(process.env.PORT) || 4000;

app.use(
  cors({
    origin: process.env.FRONTEND_ORIGIN || 'http://localhost:5173',
    credentials: true,
  })
);
app.use(express.json());
app.use(cookieParser());

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'baps-attendance-backend' });
});

app.use('/api/auth', authRoutes);
app.use('/api/people', peopleRoutes);
app.use('/api/sessions', sessionsRoutes);
app.use('/api/attendance', attendanceRoutes);
app.use('/api/reports', reportsRoutes);
app.use('/api/settings', settingsRoutes);

app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('Unhandled API Error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

async function bootstrap() {
  // Initialize PostgreSQL schema and seed initial admin/sessions/sample people if empty
  await initDatabase();
  await seedDatabase();
  startAutoAbsentScheduler();

  app.listen(PORT, () => {
    console.log(`BAPS Attendance Backend running on http://localhost:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start BAPS Attendance Backend:', err);
  process.exit(1);
});
