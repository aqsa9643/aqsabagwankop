import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Room, Seat, SeatOffer, Slot, Booking, UserProfile, AuditLogEntry } from '../types.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'elite_study.db');

let dbInstance: DatabaseSync | null = null;

export function hashSecret(secret: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(secret, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifySecret(secret: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, originalHex] = parts;
  const derived = crypto.scryptSync(secret, salt, 64);
  const original = Buffer.from(originalHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  initSchema(db);
  seedIfEmpty(db);
  dbInstance = db;
  return db;
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      phone TEXT NOT NULL UNIQUE,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      location TEXT NOT NULL,
      preferred_room_id TEXT DEFAULT 'switch-desk',
      study_goal TEXT DEFAULT '',
      notify_booking_confirm INTEGER DEFAULT 1,
      notify_approval_payment INTEGER DEFAULT 1,
      notify_slot_reminder INTEGER DEFAULT 1,
      reminder_minutes INTEGER DEFAULT 30,
      quiet_hours_start TEXT DEFAULT '22:00',
      quiet_hours_end TEXT DEFAULT '06:00',
      active INTEGER DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      role TEXT NOT NULL,
      user_id TEXT,
      actor_name TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS rooms (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      capacity INTEGER NOT NULL,
      price REAL NOT NULL,
      seat_prefix TEXT NOT NULL,
      description TEXT DEFAULT '',
      features_json TEXT DEFAULT '[]',
      active INTEGER DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS slots (
      id TEXT PRIMARY KEY,
      label TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      active INTEGER DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS seats (
      id TEXT PRIMARY KEY,
      room_id TEXT NOT NULL,
      label TEXT NOT NULL,
      row_label TEXT NOT NULL,
      seat_number INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'available',
      note TEXT DEFAULT '',
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      user_name TEXT NOT NULL,
      phone TEXT NOT NULL,
      email TEXT DEFAULT '',
      location TEXT DEFAULT 'Pune',
      room_id TEXT NOT NULL,
      room_name TEXT NOT NULL,
      slot_id TEXT NOT NULL,
      slot_label TEXT NOT NULL,
      start_time TEXT NOT NULL,
      end_time TEXT NOT NULL,
      seat_id TEXT NOT NULL,
      seat_label TEXT NOT NULL,
      date TEXT NOT NULL,
      notes TEXT DEFAULT '',
      base_amount REAL NOT NULL DEFAULT 0,
      discount_amount REAL NOT NULL DEFAULT 0,
      amount REAL NOT NULL DEFAULT 0,
      promo_code TEXT DEFAULT '',
      payment_method TEXT DEFAULT 'cash',
      payment_reference TEXT DEFAULT '',
      payment_status TEXT NOT NULL DEFAULT 'unpaid',
      receipt_token TEXT DEFAULT '',
      paid_at TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending',
      source TEXT DEFAULT 'online',
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_bookings_date_seat ON bookings(date, seat_id);
    CREATE INDEX IF NOT EXISTS idx_bookings_phone ON bookings(phone);

    CREATE TABLE IF NOT EXISTS seat_offers (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      room_id TEXT NOT NULL,
      slot_id TEXT DEFAULT '',
      discount_percent REAL NOT NULL,
      starts_on TEXT DEFAULT '',
      ends_on TEXT DEFAULT '',
      active INTEGER DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_audit_logs (
      id TEXT PRIMARY KEY,
      actor TEXT NOT NULL,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      details TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pdf_documents (
      id TEXT PRIMARY KEY,
      session_key TEXT NOT NULL,
      file_name TEXT NOT NULL,
      extracted_text TEXT NOT NULL,
      base64_pdf TEXT NOT NULL,
      char_count INTEGER NOT NULL,
      page_count INTEGER NOT NULL,
      uploaded_at TEXT NOT NULL
    );
  `);
}

function isoDateOffset(daysOffset: number): string {
  const d = new Date();
  d.setDate(d.getDate() + daysOffset);
  return d.toISOString().slice(0, 10);
}

export function seedDefaults(db: DatabaseSync): void {
  const now = new Date().toISOString();
  const defaultRooms = [
    {
      id: 'switch-desk',
      name: 'Switch System Desk',
      type: 'Individual Desk',
      capacity: 10,
      price: 120,
      seatPrefix: 'A',
      description: 'Motorized sit-to-stand acoustic cubicles with personal power outlets and task lighting.',
      features: ['Acoustic Privacy Dividers', 'Sit-to-Stand Adjustment', 'Personal Power & USB-C Hub'],
    },
    {
      id: 'pc-desk',
      name: 'PC Desk',
      type: 'Computer Desk',
      capacity: 10,
      price: 180,
      seatPrefix: 'B',
      description: 'Dual-display academic workstations with fiber internet and ergonomic mesh seating.',
      features: ['Dual 4K Monitors', '10Gb Fiber Ethernet', 'Ergonomic Mesh Seating'],
    },
    {
      id: 'group-table',
      name: 'Group Table',
      type: 'Student Group Seat',
      capacity: 10,
      price: 150,
      seatPrefix: 'C',
      description: 'Collaborative study tables equipped with center power hubs and glass whiteboards.',
      features: ['Center Power Hubs', 'Glass Whiteboards', 'Collaborative Acoustic Zone'],
    },
    {
      id: 'board-room',
      name: 'Board Room',
      type: 'Private Room',
      capacity: 2,
      price: 500,
      seatPrefix: 'D',
      description: 'Private glass-walled seminar and thesis-defense suites with interactive displays.',
      features: ['85" Interactive Display', 'Video Conferencing Ready', 'Sound-Insulated Suite'],
    },
  ];

  const insertRoom = db.prepare(`
    INSERT INTO rooms (id, name, type, capacity, price, seat_prefix, description, features_json, active, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    ON CONFLICT(id) DO UPDATE SET
      name = excluded.name,
      type = excluded.type,
      capacity = excluded.capacity,
      price = excluded.price,
      seat_prefix = excluded.seat_prefix,
      description = excluded.description,
      features_json = excluded.features_json,
      active = 1
  `);

  for (const r of defaultRooms) {
    insertRoom.run(r.id, r.name, r.type, r.capacity, r.price, r.seatPrefix, r.description, JSON.stringify(r.features), now);
  }

  const defaultSlots = [
    { id: 'morning', label: 'Morning', start: '06:00', end: '10:00' },
    { id: 'midday', label: 'Midday', start: '10:00', end: '14:00' },
    { id: 'evening', label: 'Evening', start: '14:00', end: '18:00' },
    { id: 'night', label: 'Night', start: '18:00', end: '22:00' },
    { id: 'full-day', label: 'Full Day', start: '06:00', end: '22:00' },
  ];

  const insertSlot = db.prepare(`
    INSERT INTO slots (id, label, start_time, end_time, active, created_at)
    VALUES (?, ?, ?, ?, 1, ?)
    ON CONFLICT(id) DO UPDATE SET
      label = excluded.label,
      start_time = excluded.start_time,
      end_time = excluded.end_time,
      active = 1
  `);

  for (const s of defaultSlots) {
    insertSlot.run(s.id, s.label, s.start, s.end, now);
  }

  const insertSeat = db.prepare(`
    INSERT INTO seats (id, room_id, label, row_label, seat_number, status, note, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO NOTHING
  `);

  for (const r of defaultRooms) {
    for (let i = 1; i <= r.capacity; i++) {
      const seatLabel = `${r.seatPrefix}${String(i).padStart(2, '0')}`;
      const status = seatLabel === 'B08' ? 'maintenance' : seatLabel === 'A09' ? 'blocked' : 'available';
      const note = seatLabel === 'B08' ? 'Monitor display calibration' : seatLabel === 'A09' ? 'Held for exam batch check-in' : '';
      insertSeat.run(seatLabel, r.id, seatLabel, r.seatPrefix, i, status, note, now);
    }
  }
}

function seedIfEmpty(db: DatabaseSync): void {
  const roomCount = (db.prepare('SELECT COUNT(*) as c FROM rooms').get() as { c: number }).c;
  if (roomCount > 0) return;

  seedDefaults(db);

  const now = new Date().toISOString();
  const demoPasswordHash = hashSecret('Study@2026');
  const demoUsers = [
    { id: 'stu-101', name: 'Aarav Kulkarni', phone: '9822011101', email: 'aarav@student.elite.in', location: 'Kolhapur', goal: 'UPSC Prelims & CSAT' },
    { id: 'stu-102', name: 'Priya Deshmukh', phone: '9822011102', email: 'priya@student.elite.in', location: 'Pune', goal: 'GATE Computer Science' },
    { id: 'stu-103', name: 'Rohan Patil', phone: '9822011103', email: 'rohan@student.elite.in', location: 'Sangli', goal: 'CA Final Group II' },
    { id: 'stu-104', name: 'Sneha Joshi', phone: '9822011104', email: 'sneha@student.elite.in', location: 'Satara', goal: 'NEET PG Revision' },
  ];

  const insertUser = db.prepare(`
    INSERT INTO users (id, full_name, phone, email, password_hash, location, preferred_room_id, study_goal, created_at)
    VALUES (?, ?, ?, ?, ?, ?, 'switch-desk', ?, ?)
  `);
  for (const u of demoUsers) {
    insertUser.run(u.id, u.name, u.phone, u.email, demoPasswordHash, u.location, u.goal, now);
  }

  const today = isoDateOffset(0);
  const seedBookings = [
    // Today live bookings (real DB records powering overview & map)
    { id: 'BK-2026-1001', userId: 'stu-101', userName: 'Aarav Kulkarni', phone: '9822011101', email: 'aarav@student.elite.in', location: 'Kolhapur', roomId: 'switch-desk', roomName: 'Switch System Desk', slotId: 'morning', slotLabel: 'Morning', startTime: '06:00', endTime: '10:00', seatId: 'A01', date: today, amount: 120, paymentMethod: 'upi', paymentRef: 'UPI8934102', paymentStatus: 'paid', receiptToken: 'ELT-90124', paidAt: now, status: 'checked_in', source: 'online' },
    { id: 'BK-2026-1002', userId: 'stu-102', userName: 'Priya Deshmukh', phone: '9822011102', email: 'priya@student.elite.in', location: 'Pune', roomId: 'switch-desk', roomName: 'Switch System Desk', slotId: 'morning', slotLabel: 'Morning', startTime: '06:00', endTime: '10:00', seatId: 'A02', date: today, amount: 120, paymentMethod: 'upi', paymentRef: 'UPI8934199', paymentStatus: 'pending', receiptToken: '', paidAt: '', status: 'approved', source: 'online' },
    { id: 'BK-2026-1003', userId: 'stu-103', userName: 'Rohan Patil', phone: '9822011103', email: 'rohan@student.elite.in', location: 'Sangli', roomId: 'switch-desk', roomName: 'Switch System Desk', slotId: 'morning', slotLabel: 'Morning', startTime: '06:00', endTime: '10:00', seatId: 'A03', date: today, amount: 120, paymentMethod: 'cash', paymentRef: '', paymentStatus: 'unpaid', receiptToken: '', paidAt: '', status: 'pending', source: 'online' },
    { id: 'BK-2026-1004', userId: 'stu-104', userName: 'Sneha Joshi', phone: '9822011104', email: 'sneha@student.elite.in', location: 'Satara', roomId: 'pc-desk', roomName: 'PC Desk', slotId: 'morning', slotLabel: 'Morning', startTime: '06:00', endTime: '10:00', seatId: 'B01', date: today, amount: 180, paymentMethod: 'card', paymentRef: 'TXN441209', paymentStatus: 'paid', receiptToken: 'ELT-90139', paidAt: now, status: 'checked_in', source: 'online' },
    { id: 'BK-2026-1005', userId: 'stu-101', userName: 'Aarav Kulkarni', phone: '9822011101', email: 'aarav@student.elite.in', location: 'Kolhapur', roomId: 'pc-desk', roomName: 'PC Desk', slotId: 'evening', slotLabel: 'Evening', startTime: '14:00', endTime: '18:00', seatId: 'B02', date: today, amount: 180, paymentMethod: 'upi', paymentRef: 'UPI8934880', paymentStatus: 'paid', receiptToken: 'ELT-90150', paidAt: now, status: 'approved', source: 'online' },
    // Intentional seeded conflict on C04 (overlapping Full Day vs Morning offline import) so admin duplicate alert queue starts with a real actionable conflict from DB!
    { id: 'BK-2026-1006', userId: 'stu-102', userName: 'Priya Deshmukh', phone: '9822011102', email: 'priya@student.elite.in', location: 'Pune', roomId: 'group-table', roomName: 'Group Table', slotId: 'full-day', slotLabel: 'Full Day', startTime: '06:00', endTime: '22:00', seatId: 'C04', date: today, amount: 150, paymentMethod: 'upi', paymentRef: 'UPI8935011', paymentStatus: 'paid', receiptToken: 'ELT-90161', paidAt: now, status: 'approved', source: 'online' },
    { id: 'BK-2026-1007', userId: 'stu-103', userName: 'Rohan Patil', phone: '9822011103', email: 'rohan@student.elite.in', location: 'Sangli', roomId: 'group-table', roomName: 'Group Table', slotId: 'morning', slotLabel: 'Morning', startTime: '06:00', endTime: '10:00', seatId: 'C04', date: today, amount: 150, paymentMethod: 'cash', paymentRef: 'DESK-112', paymentStatus: 'unpaid', receiptToken: '', paidAt: '', status: 'pending', source: 'offline-kiosk' },
    { id: 'BK-2026-1008', userId: 'stu-104', userName: 'Sneha Joshi', phone: '9822011104', email: 'sneha@student.elite.in', location: 'Satara', roomId: 'board-room', roomName: 'Board Room', slotId: 'midday', slotLabel: 'Midday', startTime: '10:00', endTime: '14:00', seatId: 'D01', date: today, amount: 500, paymentMethod: 'bank', paymentRef: 'NEFT77412', paymentStatus: 'paid', receiptToken: 'ELT-90172', paidAt: now, status: 'approved', source: 'online' },
  ];

  // Add realistic historical bookings across past 6 days for statistical predictions & charts
  const historicalSeats = [
    { roomId: 'switch-desk', roomName: 'Switch System Desk', seatId: 'A01', price: 120, slotId: 'morning', slotLabel: 'Morning', start: '06:00', end: '10:00', status: 'completed' },
    { roomId: 'switch-desk', roomName: 'Switch System Desk', seatId: 'A01', price: 120, slotId: 'midday', slotLabel: 'Midday', start: '10:00', end: '14:00', status: 'completed' },
    { roomId: 'switch-desk', roomName: 'Switch System Desk', seatId: 'A04', price: 120, slotId: 'evening', slotLabel: 'Evening', start: '14:00', end: '18:00', status: 'cancelled' },
    { roomId: 'switch-desk', roomName: 'Switch System Desk', seatId: 'A05', price: 120, slotId: 'night', slotLabel: 'Night', start: '18:00', end: '22:00', status: 'completed' },
    { roomId: 'pc-desk', roomName: 'PC Desk', seatId: 'B01', price: 180, slotId: 'midday', slotLabel: 'Midday', start: '10:00', end: '14:00', status: 'completed' },
    { roomId: 'pc-desk', roomName: 'PC Desk', seatId: 'B03', price: 180, slotId: 'evening', slotLabel: 'Evening', start: '14:00', end: '18:00', status: 'cancelled' },
    { roomId: 'group-table', roomName: 'Group Table', seatId: 'C01', price: 150, slotId: 'evening', slotLabel: 'Evening', start: '14:00', end: '18:00', status: 'completed' },
  ];

  const insertBooking = db.prepare(`
    INSERT INTO bookings (
      id, user_id, user_name, phone, email, location, room_id, room_name,
      slot_id, slot_label, start_time, end_time, seat_id, seat_label, date,
      notes, base_amount, discount_amount, amount, promo_code, payment_method,
      payment_reference, payment_status, receipt_token, paid_at, status, source, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  for (const b of seedBookings) {
    insertBooking.run(
      b.id, b.userId, b.userName, b.phone, b.email, b.location, b.roomId, b.roomName,
      b.slotId, b.slotLabel, b.startTime, b.endTime, b.seatId, b.seatId, b.date,
      '', b.amount, 0, b.amount, '', b.paymentMethod, b.paymentRef, b.paymentStatus,
      b.receiptToken, b.paidAt, b.status, b.source, now
    );
  }

  let histCounter = 2001;
  for (let day = -6; day <= -1; day++) {
    const date = isoDateOffset(day);
    for (let idx = 0; idx < historicalSeats.length; idx++) {
      if ((Math.abs(day) + idx) % 2 === 0 || idx < 3) {
        const hs = historicalSeats[idx];
        const u = demoUsers[(Math.abs(day) + idx) % demoUsers.length];
        const isCancelled = hs.status === 'cancelled' && Math.abs(day) % 2 === 0;
        const finalStatus = isCancelled ? 'cancelled' : 'completed';
        const payStatus = isCancelled ? 'refunded' : 'paid';
        const id = `BK-HIST-${histCounter++}`;
        insertBooking.run(
          id, u.id, u.name, u.phone, u.email, u.location, hs.roomId, hs.roomName,
          hs.slotId, hs.slotLabel, hs.start, hs.end, hs.seatId, hs.seatId, date,
          'Historical session', hs.price, 0, hs.price, '', 'upi', `UPIHIST${histCounter}`,
          payStatus, isCancelled ? '' : `ELT-${histCounter}`, isCancelled ? '' : now, finalStatus, 'online', now
        );
      }
    }
  }

  db.prepare(`
    INSERT INTO seat_offers (id, title, room_id, slot_id, discount_percent, starts_on, ends_on, active, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
  `).run('offer-morning-switch', 'Early Bird Quiet Hours', 'switch-desk', 'morning', 15, isoDateOffset(-1), isoDateOffset(30), now);

  db.prepare(`
    INSERT INTO admin_audit_logs (id, actor, action, target_type, target_id, details, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run('AUD-1001', 'System Seed', 'INITIALIZE_INVENTORY', 'system', 'all', 'Initialized 32 seats across 4 study zones and 5 daily slots.', now);
}

export function listRooms(db: DatabaseSync): Room[] {
  const rows = db.prepare('SELECT * FROM rooms WHERE active = 1 ORDER BY price ASC').all() as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    name: String(r.name),
    type: String(r.type),
    capacity: Number(r.capacity),
    price: Number(r.price),
    seatPrefix: String(r.seat_prefix),
    description: String(r.description || ''),
    features: JSON.parse(String(r.features_json || '[]')) as string[],
    active: Boolean(r.active),
  }));
}

export function listSlots(db: DatabaseSync): Slot[] {
  const rows = db.prepare('SELECT * FROM slots WHERE active = 1 ORDER BY start_time ASC').all() as Array<Record<string, unknown>>;
  return rows.map((s) => ({
    id: String(s.id),
    label: String(s.label),
    start: String(s.start_time),
    end: String(s.end_time),
    active: Boolean(s.active),
  }));
}

export function listSeats(db: DatabaseSync): Seat[] {
  const rows = db.prepare('SELECT * FROM seats ORDER BY row_label ASC, seat_number ASC').all() as Array<Record<string, unknown>>;
  return rows.map((s) => ({
    id: String(s.id),
    roomId: String(s.room_id),
    label: String(s.label),
    rowLabel: String(s.row_label),
    seatNumber: Number(s.seat_number),
    status: String(s.status) as Seat['status'],
    note: String(s.note || ''),
    updatedAt: String(s.updated_at),
  }));
}

export function mapBookingRow(b: Record<string, unknown>): Booking {
  return {
    id: String(b.id),
    userId: b.user_id ? String(b.user_id) : null,
    userName: String(b.user_name),
    phone: String(b.phone),
    email: String(b.email || ''),
    location: String(b.location || ''),
    roomId: String(b.room_id),
    roomName: String(b.room_name),
    slotId: String(b.slot_id),
    slotLabel: String(b.slot_label),
    startTime: String(b.start_time),
    endTime: String(b.end_time),
    seatId: String(b.seat_id),
    seatLabel: String(b.seat_label),
    date: String(b.date),
    notes: String(b.notes || ''),
    baseAmount: Number(b.base_amount),
    discountAmount: Number(b.discount_amount),
    amount: Number(b.amount),
    promoCode: String(b.promo_code || ''),
    paymentMethod: String(b.payment_method || 'cash'),
    paymentReference: String(b.payment_reference || ''),
    paymentStatus: String(b.payment_status) as Booking['paymentStatus'],
    receiptToken: String(b.receipt_token || ''),
    paidAt: String(b.paid_at || ''),
    status: String(b.status) as Booking['status'],
    source: String(b.source || 'online'),
    createdAt: String(b.created_at),
  };
}

export function listBookings(db: DatabaseSync): Booking[] {
  const rows = db.prepare('SELECT * FROM bookings ORDER BY date DESC, created_at DESC').all() as Array<Record<string, unknown>>;
  return rows.map(mapBookingRow);
}

export function listOffers(db: DatabaseSync): SeatOffer[] {
  const rows = db.prepare('SELECT * FROM seat_offers WHERE active = 1 ORDER BY created_at DESC').all() as Array<Record<string, unknown>>;
  return rows.map((o) => ({
    id: String(o.id),
    title: String(o.title),
    roomId: String(o.room_id),
    slotId: String(o.slot_id || ''),
    discountPercent: Number(o.discount_percent),
    startsOn: String(o.starts_on || ''),
    endsOn: String(o.ends_on || ''),
    active: Boolean(o.active),
    createdAt: String(o.created_at),
  }));
}

export function listAuditLogs(db: DatabaseSync, limit = 60): AuditLogEntry[] {
  const rows = db.prepare('SELECT * FROM admin_audit_logs ORDER BY created_at DESC LIMIT ?').all(limit) as Array<Record<string, unknown>>;
  return rows.map((a) => ({
    id: String(a.id),
    actor: String(a.actor),
    action: String(a.action),
    targetType: String(a.target_type),
    targetId: String(a.target_id),
    details: String(a.details),
    createdAt: String(a.created_at),
  }));
}

export function recordAuditLog(
  db: DatabaseSync,
  actor: string,
  action: string,
  targetType: string,
  targetId: string,
  details: string
): void {
  const id = `AUD-${Date.now()}-${crypto.randomInt(100, 999)}`;
  db.prepare(`
    INSERT INTO admin_audit_logs (id, actor, action, target_type, target_id, details, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(id, actor, action, targetType, targetId, details, new Date().toISOString());
}

export function mapUserRow(u: Record<string, unknown>): UserProfile {
  return {
    id: String(u.id),
    fullName: String(u.full_name),
    phone: String(u.phone),
    email: String(u.email),
    location: String(u.location),
    preferredRoomId: String(u.preferred_room_id || 'switch-desk'),
    studyGoal: String(u.study_goal || ''),
    notifyBookingConfirm: Boolean(u.notify_booking_confirm),
    notifyApprovalPayment: Boolean(u.notify_approval_payment),
    notifySlotReminder: Boolean(u.notify_slot_reminder),
    reminderMinutes: Number(u.reminder_minutes || 30),
    quietHoursStart: String(u.quiet_hours_start || '22:00'),
    quietHoursEnd: String(u.quiet_hours_end || '06:00'),
    createdAt: String(u.created_at),
  };
}
