if (!process.env.VERCEL) {
  try {
    require('dotenv').config();
  } catch {
    // dotenv is optional when environment variables are injected by the host
  }
}
import bcrypt from 'bcryptjs';
import { allocateNextPersonCode, initDatabase, query, queryOne, withTransaction } from './database';
import { getTodayKolkataDate } from '../utils/time';

const FIRST_NAMES = [
  'Aarav', 'Bhavesh', 'Chirag', 'Darshan', 'Ekta', 'Falguni', 'Gaurav', 'Harsh', 'Isha', 'Jignesh',
  'Karan', 'Lalit', 'Manish', 'Neha', 'Omkar', 'Pranav', 'Rakesh', 'Sagar', 'Tanvi', 'Umesh',
];

const LAST_NAMES = [
  'Patel', 'Shah', 'Desai', 'Mehta', 'Joshi', 'Amin', 'Dave', 'Trivedi', 'Bhatt', 'Prajapati',
];

const AREAS = [
  'Shahibaug, Ahmedabad',
  'Navrangpura, Ahmedabad',
  'Satellite, Ahmedabad',
  'Bopal, Ahmedabad',
  'Maninagar, Ahmedabad',
];

export async function seedDatabase(): Promise<void> {
  await initDatabase();
  const today = getTodayKolkataDate();

  // 1. Seed single authorized admin if none exists
  const adminCountRow = await queryOne<{ cnt: number }>('SELECT COUNT(*)::int as cnt FROM admins');
  const adminCount = adminCountRow?.cnt ?? 0;
  let adminId = 1;

  if (adminCount === 0) {
    const defaultUsername = process.env.ADMIN_USERNAME || 'admin@baps.org';
    const defaultPassword = process.env.ADMIN_PASSWORD || 'BapsAdmin@2026';
    const hash = bcrypt.hashSync(defaultPassword, 10);
    const inserted = await queryOne<{ id: number }>(
      'INSERT INTO admins (username, password_hash) VALUES ($1, $2) RETURNING id',
      [defaultUsername, hash]
    );
    adminId = inserted!.id;
    console.log(`Seeded admin account: ${defaultUsername}`);
  } else {
    const existing = await queryOne<{ id: number }>('SELECT id FROM admins ORDER BY id ASC LIMIT 1');
    adminId = existing!.id;
  }

  // 2. Seed default attendance session categories
  const defaultSessions = [
    { name: 'Weekly Sabha', description: 'Weekly Satsang Sabha' },
    { name: 'Special Event', description: 'Festival or special utsav gathering' },
  ];

  for (const s of defaultSessions) {
    await query(
      `INSERT INTO sessions (session_name, description)
       VALUES ($1, $2)
       ON CONFLICT (session_name) DO NOTHING`,
      [s.name, s.description]
    );
  }

  // 3. Seed sample people/events/attendance ONLY when SEED_SAMPLE_DATA=true
  if (process.env.SEED_SAMPLE_DATA !== 'true') {
    return;
  }

  const peopleCountRow = await queryOne<{ cnt: number }>('SELECT COUNT(*)::int as cnt FROM people');
  if ((peopleCountRow?.cnt ?? 0) === 0) {
    await withTransaction(async (client) => {
      for (let i = 1; i <= 10; i++) {
        const code = await allocateNextPersonCode(client);
        const fullName = `${FIRST_NAMES[i % FIRST_NAMES.length]} ${LAST_NAMES[i % LAST_NAMES.length]}`;
        const mobile = `98${String(10000000 + i * 7919).slice(0, 8)}`;
        const address = AREAS[i % AREAS.length];
        await client.query(
          `INSERT INTO people (person_code, full_name, mobile_number, address, registration_date, status, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5::date, 'Active', NOW(), NOW())`,
          [code, fullName, mobile, address, today]
        );
      }
    });
    console.log('Seeded 10 sample people.');
  }

  const eventsCountRow = await queryOne<{ cnt: number }>('SELECT COUNT(*)::int as cnt FROM sabha_events');
  if ((eventsCountRow?.cnt ?? 0) === 0) {
    const weeklySession = await queryOne<{ id: number }>(
      'SELECT id FROM sessions WHERE session_name = $1',
      ['Weekly Sabha']
    );
    if (weeklySession) {
      await query(
        `INSERT INTO sabha_events (session_id, event_name, event_date, start_time, end_time, status, counts_for_absence, completed_at, completed_by)
         VALUES ($1, 'Weekly Sabha', $2::date, '19:00', '21:00', 'Scheduled', TRUE, NULL, NULL)`,
        [weeklySession.id, today]
      );
      void adminId;
    }
  }
}

if (require.main === module) {
  seedDatabase()
    .then(() => {
      console.log('Database seeding complete.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Database seeding failed:', err);
      process.exit(1);
    });
}
