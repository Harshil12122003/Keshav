if (!process.env.VERCEL) {
  try {
    require('dotenv').config();
  } catch {
    // dotenv is optional when environment variables are injected by the host
  }
}
import bcrypt from 'bcryptjs';
import { initDatabase, query, queryOne, withTransaction } from './database';
import { getTodayKolkataDate } from '../utils/time';

const FIRST_NAMES = [
  'Aarav', 'Bhavesh', 'Chirag', 'Darshan', 'Ekta', 'Falguni', 'Gaurav', 'Harsh', 'Isha', 'Jignesh',
  'Karan', 'Lalit', 'Manish', 'Neha', 'Omkar', 'Pranav', 'Rakesh', 'Sagar', 'Tanvi', 'Umesh',
  'Vaibhav', 'Yash', 'Zalak', 'Anand', 'Bimal', 'Chetan', 'Devansh', 'Foram', 'Gopal', 'Hitesh',
  'Jayesh', 'Kishan', 'Mayur', 'Nikhil', 'Parth', 'Rajesh', 'Smit', 'Tushar', 'Urvi', 'Vivek',
  'Akshay', 'Brijesh', 'Deepak', 'Fenil', 'Hardik', 'Jatin', 'Keyur', 'Mehul', 'Nilesh', 'Pankaj',
];

const LAST_NAMES = [
  'Patel', 'Shah', 'Desai', 'Mehta', 'Joshi', 'Amin', 'Dave', 'Trivedi', 'Bhatt', 'Prajapati',
  'Kothari', 'Modi', 'Parikh', 'Raval', 'Vyas', 'Solanki', 'Chauhan', 'Gajjar', 'Soni', 'Thakkar',
];

const AREAS = [
  'Shahibaug, Ahmedabad',
  'Navrangpura, Ahmedabad',
  'Satellite, Ahmedabad',
  'Bopal, Ahmedabad',
  'Maninagar, Ahmedabad',
  'Ghatlodia, Ahmedabad',
  'Vastrapur, Ahmedabad',
  'Naranpura, Ahmedabad',
  'Paldi, Ahmedabad',
  'Prahlad Nagar, Ahmedabad',
];

export async function seedDatabase(): Promise<void> {
  await initDatabase();
  const nowIso = new Date().toISOString();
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
      'INSERT INTO admins (username, password_hash, created_at) VALUES ($1, $2, $3) RETURNING id',
      [defaultUsername, hash, nowIso]
    );
    adminId = inserted!.id;
    console.log(`Seeded admin account: ${defaultUsername}`);
  } else {
    const existing = await queryOne<{ id: number }>('SELECT id FROM admins ORDER BY id ASC LIMIT 1');
    adminId = existing!.id;
  }

  // 2. Seed default attendance sessions (Weekly Sabha on Tuesdays + Special Event)
  const defaultSessions = [
    { name: 'Weekly Sabha', description: 'Weekly Satsang Sabha held every Tuesday' },
    { name: 'Special Event', description: 'Festival or special utsav gathering' },
  ];

  for (const s of defaultSessions) {
    await query(
      `INSERT INTO sessions (session_name, description, created_at)
       VALUES ($1, $2, $3)
       ON CONFLICT (session_name) DO NOTHING`,
      [s.name, s.description, nowIso]
    );
  }

  // 3. Seed sample people/attendance only when SEED_SAMPLE_DATA=true
  if (process.env.SEED_SAMPLE_DATA !== 'true') {
    return;
  }

  const peopleCountRow = await queryOne<{ cnt: number }>('SELECT COUNT(*)::int as cnt FROM people');
  const peopleCount = peopleCountRow?.cnt ?? 0;
  if (peopleCount === 0) {
    await withTransaction(async (client) => {
      for (let i = 1; i <= 20; i++) {
        const code = `BAPS-${String(i).padStart(3, '0')}`;
        const first = FIRST_NAMES[(i - 1) % FIRST_NAMES.length];
        const last = LAST_NAMES[Math.floor((i - 1) / 5) % LAST_NAMES.length];
        const fullName = `${first} ${last}`;
        const mobile = `98${String(10000000 + i * 7919).slice(0, 8)}`;
        const address = AREAS[(i - 1) % AREAS.length];
        const status = 'Active';
        await client.query(
          `INSERT INTO people (person_code, full_name, mobile_number, address, registration_date, status, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
          [code, fullName, mobile, address, today, status, nowIso, nowIso]
        );
      }
    });
    console.log('Seeded 20 sample people (BAPS-001 to BAPS-020).');
  }

  // 4. Seed sample historical attendance for recent Tuesdays if attendance is empty
  const attCountRow = await queryOne<{ cnt: number }>('SELECT COUNT(*)::int as cnt FROM attendance');
  const attCount = attCountRow?.cnt ?? 0;
  if (attCount === 0) {
    const weeklySession = await queryOne<{ id: number }>(
      'SELECT id FROM sessions WHERE session_name = $1',
      ['Weekly Sabha']
    );
    const specialSession = await queryOne<{ id: number }>(
      'SELECT id FROM sessions WHERE session_name = $1',
      ['Special Event']
    );

    if (weeklySession) {
      const activePeople = await query<{ id: number }>(
        "SELECT id FROM people WHERE status = 'Active' ORDER BY id ASC"
      );

      // Find the last 4 Tuesdays in Asia/Kolkata
      const tuesdayDates: string[] = [];
      for (let dOffset = 0; dOffset < 35 && tuesdayDates.length < 4; dOffset++) {
        const dt = new Date(Date.now() - dOffset * 86400000);
        const weekday = new Intl.DateTimeFormat('en-US', {
          timeZone: 'Asia/Kolkata',
          weekday: 'short',
        }).format(dt);
        if (weekday === 'Tue') {
          tuesdayDates.push(getTodayKolkataDate(dt));
        }
      }

      await withTransaction(async (client) => {
        const insertSql = `
          INSERT INTO attendance (person_id, session_id, attendance_date, status, marked_at, updated_at, marked_by)
          VALUES ($1, $2, $3, $4, $5, $6, $7)
          ON CONFLICT (person_id, session_id, attendance_date) DO NOTHING
        `;

        for (let tIdx = 0; tIdx < tuesdayDates.length; tIdx++) {
          const dateStr = tuesdayDates[tIdx];
          for (let idx = 0; idx < activePeople.length; idx++) {
            const p = activePeople[idx];
            const isPresent = (idx + tIdx) % 7 !== 0; // ~85% attendance
            const status = isPresent ? 'Present' : 'Absent';
            const markedTime = new Date(`${dateStr}T19:30:00+05:30`);
            markedTime.setSeconds(markedTime.getSeconds() + idx * 10);
            const iso = markedTime.toISOString();
            await client.query(insertSql, [p.id, weeklySession.id, dateStr, status, iso, iso, adminId]);
          }
        }

        // Also seed 1 sample Special Event attendance for the first 25 people today
        if (specialSession) {
          for (let idx = 0; idx < 25 && idx < activePeople.length; idx++) {
            const p = activePeople[idx];
            const status = idx % 5 === 0 ? 'Absent' : 'Present';
            const markedTime = new Date(Date.now() - (25 - idx) * 45000).toISOString();
            await client.query(insertSql, [
              p.id,
              specialSession.id,
              today,
              status,
              markedTime,
              markedTime,
              adminId,
            ]);
          }
        }
      });
      console.log('Seeded Tuesday Weekly Sabha and Special Event attendance.');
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
