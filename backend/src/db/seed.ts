import bcrypt from 'bcryptjs';
import { getDb } from './database';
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

export function seedDatabase(): void {
  const db = getDb();
  const nowIso = new Date().toISOString();
  const today = getTodayKolkataDate();

  // 1. Seed single authorized admin if none exists
  const adminCount = (db.prepare('SELECT COUNT(*) as cnt FROM admins').get() as { cnt: number }).cnt;
  let adminId = 1;
  if (adminCount === 0) {
    const defaultUsername = process.env.ADMIN_USERNAME || 'admin@baps.org';
    const defaultPassword = process.env.ADMIN_PASSWORD || 'BapsAdmin@2026';
    const hash = bcrypt.hashSync(defaultPassword, 10);
    const res = db
      .prepare('INSERT INTO admins (username, password_hash, created_at) VALUES (?, ?, ?)')
      .run(defaultUsername, hash, nowIso);
    adminId = Number(res.lastInsertRowid);
    console.log(`Seeded admin account: ${defaultUsername}`);
  } else {
    const existing = db.prepare('SELECT id FROM admins ORDER BY id ASC LIMIT 1').get() as { id: number };
    adminId = existing.id;
  }

  // 2. Seed default attendance sessions (Weekly Sabha on Tuesdays + Special Event)
  const defaultSessions = [
    { name: 'Weekly Sabha', description: 'Weekly Satsang Sabha held every Tuesday' },
    { name: 'Special Event', description: 'Festival or special utsav gathering' },
  ];

  const insertSession = db.prepare(
    'INSERT OR IGNORE INTO sessions (session_name, description, created_at) VALUES (?, ?, ?)'
  );
  for (const s of defaultSessions) {
    insertSession.run(s.name, s.description, nowIso);
  }

  // 3. Seed 20 sample people if table is empty
  const peopleCount = (db.prepare('SELECT COUNT(*) as cnt FROM people').get() as { cnt: number }).cnt;
  if (peopleCount === 0) {
    const insertPerson = db.prepare(`
      INSERT INTO people (person_code, full_name, mobile_number, address, registration_date, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    db.exec('BEGIN TRANSACTION;');
    try {
      for (let i = 1; i <= 20; i++) {
        const code = `BAPS-${String(i).padStart(3, '0')}`;
        const first = FIRST_NAMES[(i - 1) % FIRST_NAMES.length];
        const last = LAST_NAMES[Math.floor((i - 1) / 5) % LAST_NAMES.length];
        const fullName = `${first} ${last}`;
        const mobile = `98${String(10000000 + i * 7919).slice(0, 8)}`;
        const address = AREAS[(i - 1) % AREAS.length];
        const status = 'Active';
        insertPerson.run(code, fullName, mobile, address, today, status, nowIso, nowIso);
      }
      db.exec('COMMIT;');
      console.log('Seeded 20 sample people (BAPS-001 to BAPS-020).');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }
  }

  // 4. Seed sample historical attendance for recent Tuesdays if attendance is empty
  const attCount = (db.prepare('SELECT COUNT(*) as cnt FROM attendance').get() as { cnt: number }).cnt;
  if (attCount === 0) {
    const weeklySession = db
      .prepare('SELECT id FROM sessions WHERE session_name = ?')
      .get('Weekly Sabha') as { id: number } | undefined;
    const specialSession = db
      .prepare('SELECT id FROM sessions WHERE session_name = ?')
      .get('Special Event') as { id: number } | undefined;

    if (weeklySession) {
      const activePeople = db
        .prepare(`SELECT id FROM people WHERE status = 'Active' ORDER BY id ASC`)
        .all() as { id: number }[];

      const insertAtt = db.prepare(`
        INSERT OR IGNORE INTO attendance (person_id, session_id, attendance_date, status, marked_at, updated_at, marked_by)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);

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

      db.exec('BEGIN TRANSACTION;');
      try {
        for (let tIdx = 0; tIdx < tuesdayDates.length; tIdx++) {
          const dateStr = tuesdayDates[tIdx];
          for (let idx = 0; idx < activePeople.length; idx++) {
            const p = activePeople[idx];
            const isPresent = (idx + tIdx) % 7 !== 0; // ~85% attendance
            const status = isPresent ? 'Present' : 'Absent';
            const markedTime = new Date(`${dateStr}T19:30:00+05:30`);
            markedTime.setSeconds(markedTime.getSeconds() + idx * 10);
            const iso = markedTime.toISOString();
            insertAtt.run(p.id, weeklySession.id, dateStr, status, iso, iso, adminId);
          }
        }

        // Also seed 1 sample Special Event attendance for the first 25 people today
        if (specialSession) {
          for (let idx = 0; idx < 25 && idx < activePeople.length; idx++) {
            const p = activePeople[idx];
            const status = idx % 5 === 0 ? 'Absent' : 'Present';
            const markedTime = new Date(Date.now() - (25 - idx) * 45000).toISOString();
            insertAtt.run(p.id, specialSession.id, today, status, markedTime, markedTime, adminId);
          }
        }
        db.exec('COMMIT;');
        console.log('Seeded Tuesday Weekly Sabha and Special Event attendance.');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }
    }
  }
}

if (require.main === module) {
  seedDatabase();
}
