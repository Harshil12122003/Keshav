import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { getDb } from './db/database';
import { seedDatabase } from './db/seed';
import authRoutes from './routes/auth';
import peopleRoutes from './routes/people';
import sessionsRoutes from './routes/sessions';
import attendanceRoutes from './routes/attendance';
import reportsRoutes from './routes/reports';
import settingsRoutes from './routes/settings';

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

// Initialize database and seed initial admin/sessions/sample people if empty
getDb();
seedDatabase();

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

app.listen(PORT, () => {
  console.log(`BAPS Attendance Backend running on http://localhost:${PORT}`);
});
