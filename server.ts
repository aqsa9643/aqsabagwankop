import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  getDb,
  hashSecret,
  listAuditLogs,
  listBookings,
  listOffers,
  listRooms,
  listSeats,
  listSlots,
  mapBookingRow,
  mapUserRow,
  recordAuditLog,
  seedDefaults,
  verifySecret,
} from './src/server/db.ts';
import {
  computePredictionsAndAnalytics,
  detectConflicts,
  getSeatStatesForSlot,
  isActiveBooking,
  timesOverlap,
} from './src/server/analytics.ts';
import { extractPdfText } from './src/server/pdf.ts';
import { streamStudyChat } from './src/server/gemini.ts';

const PORT = 3000;
const ALLOWED_LOCATIONS = new Set(['Pune', 'Kolhapur', 'Sangli', 'Satara']);

const db = getDb();

// In-memory sliding-window rate limiter
const rateBuckets = new Map<string, number[]>();
function rateLimit(keyPrefix: string, maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    const history = (rateBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
    if (history.length >= maxRequests) {
      res.status(429).json({ ok: false, error: 'Too many requests. Please wait a moment and try again.' });
      return;
    }
    history.push(now);
    rateBuckets.set(key, history);
    next();
  };
}

interface SessionInfo {
  token: string;
  role: 'student' | 'admin';
  userId: string | null;
  actorName: string;
}

function getBearerToken(req: Request): string | null {
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) return null;
  return auth.slice(7).trim() || null;
}

function getSession(req: Request): SessionInfo | null {
  const token = getBearerToken(req);
  if (!token) return null;
  const row = db
    .prepare('SELECT token, role, user_id, actor_name, expires_at FROM sessions WHERE token = ?')
    .get(token) as Record<string, unknown> | undefined;
  if (!row) return null;
  if (new Date(String(row.expires_at)).getTime() < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return null;
  }
  return {
    token: String(row.token),
    role: String(row.role) as 'student' | 'admin',
    userId: row.user_id ? String(row.user_id) : null,
    actorName: String(row.actor_name),
  };
}

function createSession(role: 'student' | 'admin', userId: string | null, actorName: string): string {
  const token = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  const expires = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  db.prepare(`
    INSERT INTO sessions (token, role, user_id, actor_name, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(token, role, userId, actorName, expires.toISOString(), now.toISOString());
  return token;
}

function requireStudent(req: Request, res: Response, next: NextFunction) {
  const session = getSession(req);
  if (!session || session.role !== 'student' || !session.userId) {
    res.status(401).json({ ok: false, error: 'Please sign in to your student account first.' });
    return;
  }
  res.locals.session = session;
  next();
}

function requireAdmin(req: Request, res: Response, next: NextFunction) {
  const session = getSession(req);
  if (!session || session.role !== 'admin') {
    res.status(401).json({ ok: false, error: 'Admin authentication required.' });
    return;
  }
  res.locals.session = session;
  next();
}

function getEnvAdminPasscode(): string {
  return (process.env.ADMIN_PASSCODE || '').trim();
}

function getStoredAdminHash(): string | null {
  const row = db
    .prepare("SELECT value FROM app_settings WHERE key = 'admin_password_hash'")
    .get() as { value: string } | undefined;
  return row ? row.value : null;
}

function csvSafeCell(val: unknown): string {
  let str = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  return `"${str.replace(/"/g, '""')}"`;
}

function computeBookingPricing(
  roomPrice: number,
  roomId: string,
  slotId: string,
  date: string,
  promoCode: string,
  userId: string | null
): { baseAmount: number; discountAmount: number; amount: number; appliedPromo: string } {
  const baseAmount = Math.max(0, Number(roomPrice || 0));
  let bestDiscountPct = 0;
  let appliedPromo = '';

  const offers = listOffers(db).filter((o) => {
    if (o.roomId !== roomId) return false;
    if (o.slotId && o.slotId !== slotId) return false;
    if (o.startsOn && date < o.startsOn) return false;
    if (o.endsOn && date > o.endsOn) return false;
    return true;
  });
  for (const offer of offers) {
    if (offer.discountPercent > bestDiscountPct) {
      bestDiscountPct = offer.discountPercent;
      appliedPromo = offer.title;
    }
  }

  const normalizedPromo = promoCode.trim().toUpperCase();
  if (normalizedPromo === 'ELITE2026') {
    const priorBookings = userId
      ? (db.prepare("SELECT COUNT(*) as c FROM bookings WHERE user_id = ? AND status NOT IN ('rejected', 'cancelled')").get(userId) as { c: number }).c
      : 0;
    if (priorBookings === 0 && 10 > bestDiscountPct) {
      bestDiscountPct = 10;
      appliedPromo = 'ELITE2026';
    } else if (priorBookings === 0 && !appliedPromo) {
      appliedPromo = 'ELITE2026';
    }
  }

  const discountAmount = Math.round((baseAmount * bestDiscountPct) / 100);
  const amount = Math.max(0, baseAmount - discountAmount);
  return { baseAmount, discountAmount, amount, appliedPromo };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  // --- Health ---
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'elite-study-room', timestamp: new Date().toISOString() });
  });

  // --- Public Inventory & Seat Availability (no PII) ---
  app.get('/api/public/overview', (req, res) => {
    const date = String(req.query.date || new Date().toISOString().slice(0, 10));
    const slotId = req.query.slotId ? String(req.query.slotId) : undefined;
    const rooms = listRooms(db);
    const slots = listSlots(db);
    const offers = listOffers(db);
    const { seats, seatBookings, overview } = getSeatStatesForSlot(db, date, slotId);

    const publicSeats = seats.map((seat) => {
      const booking = seatBookings.get(seat.id);
      let visualState: 'available' | 'occupied' | 'reserved' | 'blocked' | 'maintenance' = 'available';
      if (seat.status === 'maintenance') visualState = 'maintenance';
      else if (seat.status === 'blocked') visualState = 'blocked';
      else if (booking) {
        visualState = booking.status === 'checked_in' || (booking.status === 'approved' && booking.paymentStatus === 'paid')
          ? 'occupied'
          : 'reserved';
      }
      return {
        id: seat.id,
        roomId: seat.roomId,
        label: seat.label,
        rowLabel: seat.rowLabel,
        seatNumber: seat.seatNumber,
        status: seat.status,
        visualState,
      };
    });

    res.json({
      ok: true,
      date,
      slotId: slotId || null,
      rooms,
      slots,
      offers,
      seats: publicSeats,
      summary: {
        totalSeats: overview.totalSeats,
        availableSeats: overview.availableSeats,
        occupiedSeats: overview.occupiedSeats,
        reservedSeats: overview.reservedSeats,
        maintenanceSeats: overview.maintenanceSeats + overview.blockedSeats,
      },
    });
  });

  // --- Student Authentication & Profile ---
  app.post('/api/auth/register', rateLimit('auth', 20, 60_000), (req, res) => {
    try {
      const fullName = String(req.body?.fullName || '').trim();
      const phone = String(req.body?.phone || '').replace(/\D/g, '');
      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      const location = String(req.body?.location || '').trim();

      if (fullName.length < 2) {
        res.status(400).json({ ok: false, error: 'Please enter your full name.' });
        return;
      }
      if (phone.length < 10) {
        res.status(400).json({ ok: false, error: 'Please enter a valid 10-digit phone number.' });
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ ok: false, error: 'Please enter a valid email address.' });
        return;
      }
      if (password.length < 6) {
        res.status(400).json({ ok: false, error: 'Password must be at least 6 characters.' });
        return;
      }
      if (!ALLOWED_LOCATIONS.has(location)) {
        res.status(400).json({ ok: false, error: 'Please select a valid study center location.' });
        return;
      }

      const existing = db
        .prepare('SELECT id FROM users WHERE phone = ? OR email = ?')
        .get(phone, email) as { id: string } | undefined;
      if (existing) {
        res.status(409).json({ ok: false, error: 'An account with this phone or email already exists.' });
        return;
      }

      const id = `stu-${Date.now()}-${crypto.randomInt(100, 999)}`;
      const now = new Date().toISOString();
      const passwordHash = hashSecret(password);

      db.prepare(`
        INSERT INTO users (id, full_name, phone, email, password_hash, location, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(id, fullName, phone, email, passwordHash, location, now);

      const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as Record<string, unknown>;
      const token = createSession('student', id, fullName);
      res.status(201).json({ ok: true, token, user: mapUserRow(userRow) });
    } catch (err) {
      res.status(500).json({ ok: false, error: (err as Error).message });
    }
  });

  app.post('/api/auth/login', rateLimit('auth', 20, 60_000), (req, res) => {
    try {
      const loginId = String(req.body?.loginId || '').trim();
      const password = String(req.body?.password || '');
      if (!loginId || !password) {
        res.status(400).json({ ok: false, error: 'Email or phone and password are required.' });
        return;
      }

      const normalizedPhone = loginId.replace(/\D/g, '');
      const userRow = db
        .prepare('SELECT * FROM users WHERE (lower(email) = lower(?) OR phone = ?) AND active = 1')
        .get(loginId, normalizedPhone || loginId) as Record<string, unknown> | undefined;

      if (!userRow || !verifySecret(password, String(userRow.password_hash))) {
        res.status(401).json({ ok: false, error: 'Invalid login credentials.' });
        return;
      }

      const user = mapUserRow(userRow);
      const token = createSession('student', user.id, user.fullName);
      res.json({ ok: true, token, user });
    } catch (err) {
      res.status(500).json({ ok: false, error: (err as Error).message });
    }
  });

  app.get('/api/auth/me', requireStudent, (_req, res) => {
    const session = res.locals.session as SessionInfo;
    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(session.userId) as Record<string, unknown> | undefined;
    if (!userRow) {
      res.status(404).json({ ok: false, error: 'User not found.' });
      return;
    }
    res.json({ ok: true, user: mapUserRow(userRow) });
  });

  app.patch('/api/auth/profile', requireStudent, (req, res) => {
    const session = res.locals.session as SessionInfo;
    const fullName = String(req.body?.fullName || '').trim();
    const location = String(req.body?.location || '').trim();
    const preferredRoomId = String(req.body?.preferredRoomId || 'switch-desk').trim();
    const studyGoal = String(req.body?.studyGoal || '').trim().slice(0, 140);
    const notifyBookingConfirm = req.body?.notifyBookingConfirm ? 1 : 0;
    const notifyApprovalPayment = req.body?.notifyApprovalPayment ? 1 : 0;
    const notifySlotReminder = req.body?.notifySlotReminder ? 1 : 0;
    const reminderMinutes = Math.min(180, Math.max(5, Number(req.body?.reminderMinutes || 30)));
    const quietHoursStart = String(req.body?.quietHoursStart || '22:00');
    const quietHoursEnd = String(req.body?.quietHoursEnd || '06:00');

    if (fullName.length < 2 || !ALLOWED_LOCATIONS.has(location)) {
      res.status(400).json({ ok: false, error: 'Valid name and study center location are required.' });
      return;
    }

    db.prepare(`
      UPDATE users SET
        full_name = ?, location = ?, preferred_room_id = ?, study_goal = ?,
        notify_booking_confirm = ?, notify_approval_payment = ?, notify_slot_reminder = ?,
        reminder_minutes = ?, quiet_hours_start = ?, quiet_hours_end = ?
      WHERE id = ?
    `).run(
      fullName, location, preferredRoomId, studyGoal,
      notifyBookingConfirm, notifyApprovalPayment, notifySlotReminder,
      reminderMinutes, quietHoursStart, quietHoursEnd, session.userId
    );

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(session.userId) as Record<string, unknown>;
    res.json({ ok: true, user: mapUserRow(updated) });
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = getBearerToken(req);
    if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    res.json({ ok: true });
  });

  // --- Student Bookings (ACID Transactions) ---
  app.get('/api/bookings/my', requireStudent, (_req, res) => {
    const session = res.locals.session as SessionInfo;
    const rows = db
      .prepare('SELECT * FROM bookings WHERE user_id = ? ORDER BY date DESC, created_at DESC')
      .all(session.userId) as Array<Record<string, unknown>>;
    res.json({ ok: true, bookings: rows.map(mapBookingRow) });
  });

  app.post('/api/bookings', requireStudent, rateLimit('booking', 20, 60_000), (req, res) => {
    const session = res.locals.session as SessionInfo;
    const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(session.userId) as Record<string, unknown> | undefined;
    if (!userRow) {
      res.status(401).json({ ok: false, error: 'Student account not found.' });
      return;
    }
    const user = mapUserRow(userRow);

    const roomId = String(req.body?.roomId || '').trim();
    const slotId = String(req.body?.slotId || '').trim();
    const seatId = String(req.body?.seatId || '').trim();
    const date = String(req.body?.date || '').trim();
    const notes = String(req.body?.notes || '').trim().slice(0, 300);
    const promoCode = String(req.body?.promoCode || '').trim();

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      res.status(400).json({ ok: false, error: 'Valid booking date (YYYY-MM-DD) is required.' });
      return;
    }
    const today = new Date().toISOString().slice(0, 10);
    if (date < today) {
      res.status(400).json({ ok: false, error: 'Bookings cannot be placed for past dates.' });
      return;
    }

    const room = listRooms(db).find((r) => r.id === roomId);
    const slot = listSlots(db).find((s) => s.id === slotId);
    const seat = listSeats(db).find((s) => s.id === seatId && s.roomId === roomId);

    if (!room || !slot || !seat) {
      res.status(400).json({ ok: false, error: 'Invalid room, time slot, or seat selection.' });
      return;
    }
    if (seat.status !== 'available') {
      res.status(409).json({
        ok: false,
        error: `Seat ${seat.label} is currently ${seat.status}${seat.note ? ` (${seat.note})` : ''}. Please pick an available green seat.`,
      });
      return;
    }

    // ACID Transaction to prevent simultaneous double allocation
    try {
      db.exec('BEGIN IMMEDIATE');

      const sameDateBookings = db
        .prepare("SELECT * FROM bookings WHERE date = ? AND status NOT IN ('rejected', 'cancelled', 'completed')")
        .all(date) as Array<Record<string, unknown>>;

      for (const existingRow of sameDateBookings) {
        const existing = mapBookingRow(existingRow);
        if (!timesOverlap(existing.startTime, existing.endTime, slot.start, slot.end)) continue;

        if (existing.seatId === seat.id) {
          db.exec('ROLLBACK');
          res.status(409).json({
            ok: false,
            error: `Seat ${seat.label} is already reserved during ${existing.slotLabel} (${existing.startTime}-${existing.endTime}) on ${date}.`,
          });
          return;
        }

        if (existing.userId === user.id || existing.phone === user.phone) {
          db.exec('ROLLBACK');
          res.status(409).json({
            ok: false,
            error: `You already hold an active booking (${existing.seatLabel}, ${existing.slotLabel}) overlapping this time on ${date}.`,
          });
          return;
        }
      }

      const pricing = computeBookingPricing(room.price, room.id, slot.id, date, promoCode, user.id);
      const id = `BK-${Date.now().toString().slice(-6)}-${crypto.randomInt(100, 999)}`;
      const now = new Date().toISOString();

      db.prepare(`
        INSERT INTO bookings (
          id, user_id, user_name, phone, email, location, room_id, room_name,
          slot_id, slot_label, start_time, end_time, seat_id, seat_label, date,
          notes, base_amount, discount_amount, amount, promo_code, payment_method,
          payment_reference, payment_status, receipt_token, paid_at, status, source, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'cash', '', 'unpaid', '', '', 'pending', 'online', ?)
      `).run(
        id, user.id, user.fullName, user.phone, user.email, user.location,
        room.id, room.name, slot.id, slot.label, slot.start, slot.end,
        seat.id, seat.label, date, notes, pricing.baseAmount, pricing.discountAmount,
        pricing.amount, pricing.appliedPromo, now
      );

      db.exec('COMMIT');

      const createdRow = db.prepare('SELECT * FROM bookings WHERE id = ?').get(id) as Record<string, unknown>;
      res.status(201).json({ ok: true, booking: mapBookingRow(createdRow) });
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore rollback error
      }
      res.status(500).json({ ok: false, error: (err as Error).message });
    }
  });

  app.post('/api/bookings/:id/cancel', requireStudent, (req, res) => {
    const session = res.locals.session as SessionInfo;
    const id = req.params.id;
    const row = db.prepare('SELECT * FROM bookings WHERE id = ? AND user_id = ?').get(id, session.userId) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ ok: false, error: 'Booking not found.' });
      return;
    }
    const booking = mapBookingRow(row);
    if (['cancelled', 'rejected', 'completed'].includes(booking.status)) {
      res.status(400).json({ ok: false, error: `Cannot cancel a booking that is already ${booking.status}.` });
      return;
    }
    const nextPayStatus = booking.paymentStatus === 'paid' ? 'refunded' : booking.paymentStatus;
    db.prepare("UPDATE bookings SET status = 'cancelled', payment_status = ? WHERE id = ?").run(nextPayStatus, id);
    res.json({ ok: true });
  });

  app.post('/api/bookings/:id/payment', requireStudent, (req, res) => {
    const session = res.locals.session as SessionInfo;
    const id = req.params.id;
    const paymentMethod = String(req.body?.paymentMethod || '').trim().toLowerCase();
    const paymentReference = String(req.body?.paymentReference || '').trim();

    if (!['upi', 'card', 'bank', 'cash'].includes(paymentMethod)) {
      res.status(400).json({ ok: false, error: 'Invalid payment method.' });
      return;
    }
    if (paymentReference.length < 3) {
      res.status(400).json({ ok: false, error: 'Please enter a valid transaction reference or desk receipt code.' });
      return;
    }

    const row = db.prepare('SELECT * FROM bookings WHERE id = ? AND user_id = ?').get(id, session.userId) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ ok: false, error: 'Booking not found.' });
      return;
    }
    const booking = mapBookingRow(row);
    if (!['approved', 'checked_in'].includes(booking.status)) {
      res.status(400).json({ ok: false, error: 'Payment submission opens once an admin approves your booking.' });
      return;
    }
    if (booking.paymentStatus === 'paid') {
      res.status(400).json({ ok: false, error: 'This booking is already marked paid.' });
      return;
    }

    db.prepare("UPDATE bookings SET payment_method = ?, payment_reference = ?, payment_status = 'pending' WHERE id = ?")
      .run(paymentMethod, paymentReference, id);

    res.json({ ok: true });
  });

  // --- Admin Auth (First-Run Claim or ADMIN_PASSCODE env override) ---
  app.get('/api/admin/auth/status', (req, res) => {
    const envPass = getEnvAdminPasscode();
    const storedHash = getStoredAdminHash();
    const session = getSession(req);
    const authenticated = Boolean(session && session.role === 'admin');
    res.json({
      ok: true,
      isConfigured: Boolean(envPass || storedHash),
      hasEnvOverride: Boolean(envPass),
      authenticated,
      adminName: authenticated ? session?.actorName : null,
    });
  });

  app.post('/api/admin/auth/setup', rateLimit('auth', 15, 60_000), (req, res) => {
    const envPass = getEnvAdminPasscode();
    if (envPass) {
      res.status(403).json({ ok: false, error: 'Admin passcode is managed by server environment configuration.' });
      return;
    }
    const existingHash = getStoredAdminHash();
    if (existingHash) {
      res.status(409).json({ ok: false, error: 'Admin passcode has already been claimed. Please sign in.' });
      return;
    }

    const passcode = String(req.body?.passcode || '');
    const adminName = String(req.body?.adminName || 'Study Center Admin').trim() || 'Study Center Admin';
    if (passcode.length < 6) {
      res.status(400).json({ ok: false, error: 'Choose an admin passcode of at least 6 characters.' });
      return;
    }

    const hashed = hashSecret(passcode);
    const now = new Date().toISOString();
    try {
      db.exec('BEGIN IMMEDIATE');
      const recheck = getStoredAdminHash();
      if (recheck) {
        db.exec('ROLLBACK');
        res.status(409).json({ ok: false, error: 'Admin passcode already claimed.' });
        return;
      }
      db.prepare("INSERT INTO app_settings (key, value, updated_at) VALUES ('admin_password_hash', ?, ?)").run(hashed, now);
      db.prepare("INSERT OR REPLACE INTO app_settings (key, value, updated_at) VALUES ('admin_display_name', ?, ?)").run(adminName, now);
      recordAuditLog(db, adminName, 'CLAIM_ADMIN_PASSCODE', 'auth', 'admin', 'First-run admin passcode configured.');
      db.exec('COMMIT');
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore
      }
      res.status(500).json({ ok: false, error: (err as Error).message });
      return;
    }

    const token = createSession('admin', null, adminName);
    res.status(201).json({ ok: true, token, adminName });
  });

  app.post('/api/admin/auth/login', rateLimit('auth', 20, 60_000), (req, res) => {
    const passcode = String(req.body?.passcode || '');
    if (!passcode) {
      res.status(400).json({ ok: false, error: 'Passcode is required.' });
      return;
    }

    const envPass = getEnvAdminPasscode();
    const storedHash = getStoredAdminHash();

    let verified = false;
    if (envPass) {
      const a = Buffer.from(passcode);
      const b = Buffer.from(envPass);
      verified = a.length === b.length && crypto.timingSafeEqual(a, b);
    } else if (storedHash) {
      verified = verifySecret(passcode, storedHash);
    } else {
      res.status(400).json({ ok: false, error: 'Admin passcode not yet set up. Please claim the admin passcode first.' });
      return;
    }

    if (!verified) {
      res.status(401).json({ ok: false, error: 'Invalid admin passcode.' });
      return;
    }

    const nameRow = db.prepare("SELECT value FROM app_settings WHERE key = 'admin_display_name'").get() as { value: string } | undefined;
    const adminName = nameRow?.value || 'Study Center Admin';
    const token = createSession('admin', null, adminName);
    recordAuditLog(db, adminName, 'ADMIN_LOGIN', 'auth', 'admin', 'Admin signed into control center.');
    res.json({ ok: true, token, adminName });
  });

  // --- Admin Dashboard & Seat Management ---
  app.get('/api/admin/dashboard', requireAdmin, (req, res) => {
    const date = String(req.query.date || new Date().toISOString().slice(0, 10));
    const slotId = req.query.slotId ? String(req.query.slotId) : undefined;

    const rooms = listRooms(db);
    const slots = listSlots(db);
    const bookings = listBookings(db);
    const offers = listOffers(db);
    const auditLogs = listAuditLogs(db, 80);
    const { seats, seatBookings, conflicts } = getSeatStatesForSlot(db, date, slotId);
    const analytics = computePredictionsAndAnalytics(db, date, slotId);

    const seatsWithState = seats.map((seat) => {
      const booking = seatBookings.get(seat.id) || null;
      let visualState: 'available' | 'occupied' | 'reserved' | 'blocked' | 'maintenance' = 'available';
      if (seat.status === 'maintenance') visualState = 'maintenance';
      else if (seat.status === 'blocked') visualState = 'blocked';
      else if (booking) {
        visualState = booking.status === 'checked_in' || (booking.status === 'approved' && booking.paymentStatus === 'paid')
          ? 'occupied'
          : 'reserved';
      }
      return {
        ...seat,
        visualState,
        activeBooking: booking,
      };
    });

    const studentRows = db.prepare('SELECT * FROM users ORDER BY created_at DESC').all() as Array<Record<string, unknown>>;

    res.json({
      ok: true,
      date,
      slotId: slotId || null,
      analytics,
      conflicts,
      seats: seatsWithState,
      rooms,
      slots,
      bookings,
      offers,
      auditLogs,
      students: studentRows.map(mapUserRow),
    });
  });

  app.post('/api/admin/seats', requireAdmin, (req, res) => {
    const session = res.locals.session as SessionInfo;
    const roomId = String(req.body?.roomId || '').trim();
    const label = String(req.body?.label || '').trim().toUpperCase();
    const status = String(req.body?.status || 'available');
    const note = String(req.body?.note || '').trim().slice(0, 160);

    const room = listRooms(db).find((r) => r.id === roomId);
    if (!room) {
      res.status(400).json({ ok: false, error: 'Select a valid room zone.' });
      return;
    }
    if (!/^[A-Z0-9]{2,8}$/.test(label)) {
      res.status(400).json({ ok: false, error: 'Seat ID must be 2–8 alphanumeric characters (e.g., A11, B12).' });
      return;
    }
    if (!['available', 'blocked', 'maintenance'].includes(status)) {
      res.status(400).json({ ok: false, error: 'Invalid seat status.' });
      return;
    }

    const existing = db.prepare('SELECT id FROM seats WHERE id = ?').get(label);
    if (existing) {
      res.status(409).json({ ok: false, error: `Seat ${label} already exists.` });
      return;
    }

    const rowLabel = label.replace(/[0-9]+$/, '') || room.seatPrefix;
    const numMatch = label.match(/(\d+)$/);
    const seatNumber = numMatch ? Number(numMatch[1]) : 99;
    const now = new Date().toISOString();

    db.prepare(`
      INSERT INTO seats (id, room_id, label, row_label, seat_number, status, note, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(label, roomId, label, rowLabel, seatNumber, status, note, now);

    // Sync room capacity count
    const count = (db.prepare('SELECT COUNT(*) as c FROM seats WHERE room_id = ?').get(roomId) as { c: number }).c;
    db.prepare('UPDATE rooms SET capacity = ? WHERE id = ?').run(count, roomId);

    recordAuditLog(db, session.actorName, 'ADD_SEAT', 'seat', label, `Added seat ${label} to ${room.name} (${status}).`);
    res.status(201).json({ ok: true });
  });

  app.patch('/api/admin/seats/:id', requireAdmin, (req, res) => {
    const session = res.locals.session as SessionInfo;
    const id = req.params.id;
    const seat = db.prepare('SELECT * FROM seats WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!seat) {
      res.status(404).json({ ok: false, error: 'Seat not found.' });
      return;
    }

    const status = String(req.body?.status || seat.status);
    const note = req.body?.note !== undefined ? String(req.body.note).trim().slice(0, 160) : String(seat.note || '');
    const roomId = req.body?.roomId ? String(req.body.roomId) : String(seat.room_id);

    if (!['available', 'blocked', 'maintenance'].includes(status)) {
      res.status(400).json({ ok: false, error: 'Invalid seat status.' });
      return;
    }

    db.prepare('UPDATE seats SET status = ?, note = ?, room_id = ?, updated_at = ? WHERE id = ?')
      .run(status, note, roomId, new Date().toISOString(), id);

    recordAuditLog(db, session.actorName, 'UPDATE_SEAT_STATUS', 'seat', id, `Updated seat ${id} to "${status}"${note ? ` (${note})` : ''}.`);
    res.json({ ok: true });
  });

  app.delete('/api/admin/seats/:id', requireAdmin, (req, res) => {
    const session = res.locals.session as SessionInfo;
    const id = req.params.id;
    const seat = db.prepare('SELECT * FROM seats WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!seat) {
      res.status(404).json({ ok: false, error: 'Seat not found.' });
      return;
    }

    const today = new Date().toISOString().slice(0, 10);
    const activeCount = (
      db.prepare("SELECT COUNT(*) as c FROM bookings WHERE seat_id = ? AND date >= ? AND status NOT IN ('rejected', 'cancelled', 'completed')")
        .get(id, today) as { c: number }
    ).c;

    if (activeCount > 0) {
      res.status(409).json({
        ok: false,
        error: `Cannot remove seat ${id} while it has ${activeCount} active upcoming booking(s). Cancel or reassign them first.`,
      });
      return;
    }

    db.prepare('DELETE FROM seats WHERE id = ?').run(id);
    const roomId = String(seat.room_id);
    const count = (db.prepare('SELECT COUNT(*) as c FROM seats WHERE room_id = ?').get(roomId) as { c: number }).c;
    db.prepare('UPDATE rooms SET capacity = ? WHERE id = ?').run(Math.max(count, 1), roomId);

    recordAuditLog(db, session.actorName, 'DELETE_SEAT', 'seat', id, `Safely removed seat ${id}.`);
    res.json({ ok: true });
  });

  app.post('/api/admin/bookings/assign', requireAdmin, (req, res) => {
    const session = res.locals.session as SessionInfo;
    const seatId = String(req.body?.seatId || '').trim();
    const slotId = String(req.body?.slotId || '').trim();
    const date = String(req.body?.date || '').trim();
    const studentName = String(req.body?.userName || '').trim();
    const phone = String(req.body?.phone || '').replace(/\D/g, '');
    const email = String(req.body?.email || '').trim();
    const userId = req.body?.userId ? String(req.body.userId) : null;
    const notes = String(req.body?.notes || 'Admin desk assignment').trim();

    const seat = listSeats(db).find((s) => s.id === seatId);
    const slot = listSlots(db).find((s) => s.id === slotId);
    if (!seat || !slot || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !studentName || phone.length < 10) {
      res.status(400).json({ ok: false, error: 'Seat, slot, valid date, student name, and 10-digit phone are required.' });
      return;
    }
    if (seat.status !== 'available') {
      res.status(409).json({ ok: false, error: `Seat ${seat.label} is marked ${seat.status}. Mark it available first.` });
      return;
    }
    const room = listRooms(db).find((r) => r.id === seat.roomId);
    if (!room) {
      res.status(400).json({ ok: false, error: 'Room not found for seat.' });
      return;
    }

    try {
      db.exec('BEGIN IMMEDIATE');
      const sameDate = db
        .prepare("SELECT * FROM bookings WHERE date = ? AND seat_id = ? AND status NOT IN ('rejected', 'cancelled', 'completed')")
        .all(date, seat.id) as Array<Record<string, unknown>>;

      for (const row of sameDate) {
        const b = mapBookingRow(row);
        if (timesOverlap(b.startTime, b.endTime, slot.start, slot.end)) {
          db.exec('ROLLBACK');
          res.status(409).json({
            ok: false,
            error: `Seat ${seat.label} already has ${b.userName} (${b.slotLabel}) overlapping this time.`,
          });
          return;
        }
      }

      const id = `BK-ADM-${Date.now().toString().slice(-6)}`;
      const now = new Date().toISOString();
      db.prepare(`
        INSERT INTO bookings (
          id, user_id, user_name, phone, email, location, room_id, room_name,
          slot_id, slot_label, start_time, end_time, seat_id, seat_label, date,
          notes, base_amount, discount_amount, amount, promo_code, payment_method,
          payment_reference, payment_status, receipt_token, paid_at, status, source, created_at
        ) VALUES (?, ?, ?, ?, ?, 'Kolhapur', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, '', 'cash', 'DESK-ASSIGN', 'unpaid', '', '', 'approved', 'admin-desk', ?)
      `).run(
        id, userId, studentName, phone, email, room.id, room.name,
        slot.id, slot.label, slot.start, slot.end, seat.id, seat.label, date,
        notes, room.price, room.price, now
      );

      recordAuditLog(db, session.actorName, 'ASSIGN_SEAT', 'booking', id, `Assigned seat ${seat.label} to ${studentName} on ${date} (${slot.label}).`);
      db.exec('COMMIT');
      res.status(201).json({ ok: true, bookingId: id });
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // ignore
      }
      res.status(500).json({ ok: false, error: (err as Error).message });
    }
  });

  app.patch('/api/admin/bookings/:id/status', requireAdmin, (req, res) => {
    const session = res.locals.session as SessionInfo;
    const id = req.params.id;
    const status = String(req.body?.status || '');
    if (!['pending', 'approved', 'checked_in', 'completed', 'rejected', 'cancelled'].includes(status)) {
      res.status(400).json({ ok: false, error: 'Invalid booking status.' });
      return;
    }

    const row = db.prepare('SELECT * FROM bookings WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ ok: false, error: 'Booking not found.' });
      return;
    }
    const booking = mapBookingRow(row);

    // Prevent approving if an overlapping active approved/checked_in booking already exists on same seat
    if (status === 'approved' || status === 'checked_in') {
      const conflicts = db
        .prepare("SELECT * FROM bookings WHERE date = ? AND seat_id = ? AND id != ? AND status IN ('approved', 'checked_in')")
        .all(booking.date, booking.seatId, id) as Array<Record<string, unknown>>;
      for (const crow of conflicts) {
        const cb = mapBookingRow(crow);
        if (timesOverlap(cb.startTime, cb.endTime, booking.startTime, booking.endTime)) {
          res.status(409).json({
            ok: false,
            error: `Cannot approve: ${cb.userName} (${cb.id}) already holds confirmed time ${cb.startTime}-${cb.endTime} on ${booking.seatLabel}.`,
          });
          return;
        }
      }
    }

    db.prepare('UPDATE bookings SET status = ? WHERE id = ?').run(status, id);
    recordAuditLog(db, session.actorName, 'UPDATE_BOOKING_STATUS', 'booking', id, `Changed booking ${id} (${booking.seatLabel}) status to "${status}".`);
    res.json({ ok: true });
  });

  app.patch('/api/admin/bookings/:id/payment', requireAdmin, (req, res) => {
    const session = res.locals.session as SessionInfo;
    const id = req.params.id;
    const paymentStatus = String(req.body?.paymentStatus || '');
    if (!['unpaid', 'pending', 'paid', 'failed', 'refunded'].includes(paymentStatus)) {
      res.status(400).json({ ok: false, error: 'Invalid payment status.' });
      return;
    }

    const row = db.prepare('SELECT * FROM bookings WHERE id = ?').get(id) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ ok: false, error: 'Booking not found.' });
      return;
    }
    const existing = mapBookingRow(row);
    const paymentMethod = String(req.body?.paymentMethod || existing.paymentMethod || 'cash');
    const paymentReference = String(req.body?.paymentReference ?? existing.paymentReference ?? '');

    let receiptToken = existing.receiptToken;
    let paidAt = existing.paidAt;
    if (paymentStatus === 'paid' && !receiptToken) {
      receiptToken = `ELT-${crypto.randomInt(10000, 99999)}`;
      paidAt = new Date().toISOString();
    }

    db.prepare(`
      UPDATE bookings SET payment_status = ?, payment_method = ?, payment_reference = ?, receipt_token = ?, paid_at = ?
      WHERE id = ?
    `).run(paymentStatus, paymentMethod, paymentReference, receiptToken, paidAt, id);

    recordAuditLog(db, session.actorName, 'UPDATE_PAYMENT', 'booking', id, `Marked booking ${id} payment as "${paymentStatus}"${receiptToken ? ` (Token ${receiptToken})` : ''}.`);
    res.json({ ok: true, receiptToken });
  });

  app.delete('/api/admin/bookings/:id', requireAdmin, (req, res) => {
    const session = res.locals.session as SessionInfo;
    const id = req.params.id;
    db.prepare('DELETE FROM bookings WHERE id = ?').run(id);
    recordAuditLog(db, session.actorName, 'DELETE_BOOKING', 'booking', id, `Deleted booking record ${id}.`);
    res.json({ ok: true });
  });

  app.post('/api/admin/conflicts/resolve', requireAdmin, (req, res) => {
    const session = res.locals.session as SessionInfo;
    const action = String(req.body?.action || '');
    const bookingId = String(req.body?.bookingId || '');
    const targetSeatId = String(req.body?.targetSeatId || '');

    const row = db.prepare('SELECT * FROM bookings WHERE id = ?').get(bookingId) as Record<string, unknown> | undefined;
    if (!row) {
      res.status(404).json({ ok: false, error: 'Booking not found.' });
      return;
    }
    const booking = mapBookingRow(row);

    if (action === 'cancel_booking') {
      const nextPay = booking.paymentStatus === 'paid' ? 'refunded' : booking.paymentStatus;
      db.prepare("UPDATE bookings SET status = 'cancelled', payment_status = ? WHERE id = ?").run(nextPay, bookingId);
      recordAuditLog(db, session.actorName, 'RESOLVE_CONFLICT_CANCEL', 'booking', bookingId, `Resolved duplicate/overlap conflict by cancelling ${bookingId} on ${booking.seatLabel}.`);
      res.json({ ok: true });
      return;
    }

    if (action === 'reassign_seat') {
      const newSeat = listSeats(db).find((s) => s.id === targetSeatId);
      if (!newSeat || newSeat.status !== 'available') {
        res.status(400).json({ ok: false, error: 'Select an available target seat for reassignment.' });
        return;
      }
      const overlap = listBookings(db).some(
        (b) =>
          b.id !== bookingId &&
          b.date === booking.date &&
          b.seatId === newSeat.id &&
          isActiveBooking(b.status) &&
          timesOverlap(b.startTime, b.endTime, booking.startTime, booking.endTime)
      );
      if (overlap) {
        res.status(409).json({ ok: false, error: `Target seat ${newSeat.label} also has an overlapping booking.` });
        return;
      }
      const room = listRooms(db).find((r) => r.id === newSeat.roomId);
      db.prepare('UPDATE bookings SET seat_id = ?, seat_label = ?, room_id = ?, room_name = ? WHERE id = ?')
        .run(newSeat.id, newSeat.label, newSeat.roomId, room?.name || booking.roomName, bookingId);
      recordAuditLog(db, session.actorName, 'RESOLVE_CONFLICT_REASSIGN', 'booking', bookingId, `Reassigned ${bookingId} from ${booking.seatLabel} to ${newSeat.label}.`);
      res.json({ ok: true });
      return;
    }

    res.status(400).json({ ok: false, error: 'Unsupported conflict resolution action.' });
  });

  app.post('/api/admin/rooms', requireAdmin, (req, res) => {
    const session = res.locals.session as SessionInfo;
    const id = String(req.body?.id || '').trim() || `room-${Date.now()}`;
    const name = String(req.body?.name || '').trim();
    const type = String(req.body?.type || '').trim();
    const capacity = Math.max(1, Number(req.body?.capacity || 1));
    const price = Math.max(0, Number(req.body?.price || 0));
    const seatPrefix = String(req.body?.seatPrefix || name.slice(0, 2)).toUpperCase().replace(/[^A-Z0-9]/g, '') || 'Z';

    if (!name || !type) {
      res.status(400).json({ ok: false, error: 'Room name and type are required.' });
      return;
    }

    db.prepare(`
      INSERT INTO rooms (id, name, type, capacity, price, seat_prefix, active, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 1, ?)
      ON CONFLICT(id) DO UPDATE SET name = excluded.name, type = excluded.type, capacity = excluded.capacity, price = excluded.price, seat_prefix = excluded.seat_prefix, active = 1
    `).run(id, name, type, capacity, price, seatPrefix, new Date().toISOString());

    recordAuditLog(db, session.actorName, 'SAVE_ROOM', 'room', id, `Saved room "${name}" (Capacity ${capacity}, Rs.${price}).`);
    res.json({ ok: true });
  });

  app.delete('/api/admin/rooms/:id', requireAdmin, (req, res) => {
    const session = res.locals.session as SessionInfo;
    const id = req.params.id;
    db.prepare('UPDATE rooms SET active = 0 WHERE id = ?').run(id);
    recordAuditLog(db, session.actorName, 'ARCHIVE_ROOM', 'room', id, `Archived room ${id}.`);
    res.json({ ok: true });
  });

  app.post('/api/admin/slots', requireAdmin, (req, res) => {
    const session = res.locals.session as SessionInfo;
    const id = String(req.body?.id || '').trim() || `slot-${Date.now()}`;
    const label = String(req.body?.label || '').trim();
    const start = String(req.body?.start || '').trim();
    const end = String(req.body?.end || '').trim();

    if (!label || !/^\d{2}:\d{2}$/.test(start) || !/^\d{2}:\d{2}$/.test(end)) {
      res.status(400).json({ ok: false, error: 'Slot label, start time, and end time (HH:MM) are required.' });
      return;
    }

    db.prepare(`
      INSERT INTO slots (id, label, start_time, end_time, active, created_at)
      VALUES (?, ?, ?, ?, 1, ?)
      ON CONFLICT(id) DO UPDATE SET label = excluded.label, start_time = excluded.start_time, end_time = excluded.end_time, active = 1
    `).run(id, label, start, end, new Date().toISOString());

    recordAuditLog(db, session.actorName, 'SAVE_SLOT', 'slot', id, `Saved slot "${label}" (${start} - ${end}).`);
    res.json({ ok: true });
  });

  app.delete('/api/admin/slots/:id', requireAdmin, (req, res) => {
    const session = res.locals.session as SessionInfo;
    const id = req.params.id;
    db.prepare('UPDATE slots SET active = 0 WHERE id = ?').run(id);
    recordAuditLog(db, session.actorName, 'ARCHIVE_SLOT', 'slot', id, `Archived slot ${id}.`);
    res.json({ ok: true });
  });

  app.post('/api/admin/offers', requireAdmin, (req, res) => {
    const session = res.locals.session as SessionInfo;
    const title = String(req.body?.title || '').trim();
    const roomId = String(req.body?.roomId || '').trim();
    const slotId = String(req.body?.slotId || '').trim();
    const discountPercent = Math.min(100, Math.max(0, Number(req.body?.discountPercent || 0)));
    const startsOn = String(req.body?.startsOn || '');
    const endsOn = String(req.body?.endsOn || '');

    if (!title || !roomId || discountPercent <= 0) {
      res.status(400).json({ ok: false, error: 'Offer title, room, and positive discount % are required.' });
      return;
    }

    const id = `offer-${Date.now()}`;
    db.prepare(`
      INSERT INTO seat_offers (id, title, room_id, slot_id, discount_percent, starts_on, ends_on, active, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
    `).run(id, title, roomId, slotId, discountPercent, startsOn, endsOn, new Date().toISOString());

    recordAuditLog(db, session.actorName, 'CREATE_OFFER', 'offer', id, `Created offer "${title}" (${discountPercent}% off ${roomId}).`);
    res.status(201).json({ ok: true, id });
  });

  app.delete('/api/admin/offers/:id', requireAdmin, (req, res) => {
    const session = res.locals.session as SessionInfo;
    const id = req.params.id;
    db.prepare('UPDATE seat_offers SET active = 0 WHERE id = ?').run(id);
    recordAuditLog(db, session.actorName, 'REMOVE_OFFER', 'offer', id, `Removed offer ${id}.`);
    res.json({ ok: true });
  });

  app.post('/api/admin/seed', requireAdmin, (_req, res) => {
    const session = res.locals.session as SessionInfo;
    seedDefaults(db);
    recordAuditLog(db, session.actorName, 'SEED_DEFAULTS', 'system', 'inventory', 'Verified and restored default rooms, slots, and seats.');
    res.json({ ok: true });
  });

  app.get('/api/admin/export/csv', requireAdmin, (_req, res) => {
    const session = res.locals.session as SessionInfo;
    const bookings = listBookings(db);
    const header = ['Booking ID', 'Student', 'Phone', 'Location', 'Room', 'Seat', 'Date', 'Slot', 'Start', 'End', 'Status', 'Amount', 'Payment Status', 'Method', 'Reference', 'Receipt Token'];
    const lines = [
      header.map(csvSafeCell).join(','),
      ...bookings.map((b) =>
        [
          b.id, b.userName, b.phone, b.location, b.roomName, b.seatLabel,
          b.date, b.slotLabel, b.startTime, b.endTime, b.status, b.amount,
          b.paymentStatus, b.paymentMethod, b.paymentReference, b.receiptToken,
        ]
          .map(csvSafeCell)
          .join(',')
      ),
    ];
    recordAuditLog(db, session.actorName, 'EXPORT_CSV', 'report', 'bookings.csv', `Exported ${bookings.length} booking rows to CSV.`);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="elite-study-room-bookings.csv"');
    res.send(lines.join('\n'));
  });

  // --- AI Chatbot & PDF Study Assistant ---
  app.post('/api/chat/pdf/upload', rateLimit('chat', 15, 60_000), (req, res) => {
    try {
      const fileName = String(req.body?.fileName || '').trim();
      const base64Pdf = String(req.body?.base64Pdf || '').trim();
      if (!fileName || !base64Pdf) {
        res.status(400).json({ ok: false, error: 'File name and PDF content are required.' });
        return;
      }
      if (!fileName.toLowerCase().endsWith('.pdf')) {
        res.status(400).json({ ok: false, error: 'Only PDF documents are supported.' });
        return;
      }

      const cleanBase64 = base64Pdf.replace(/^data:application\/pdf;base64,/, '');
      const buffer = Buffer.from(cleanBase64, 'base64');
      if (buffer.length > 10 * 1024 * 1024) {
        res.status(413).json({ ok: false, error: 'PDF size exceeds the 10 MB limit.' });
        return;
      }

      const extracted = extractPdfText(buffer);
      const id = `pdf-${Date.now()}-${crypto.randomInt(100, 999)}`;
      const now = new Date().toISOString();

      db.prepare(`
        INSERT INTO pdf_documents (id, session_key, file_name, extracted_text, base64_pdf, char_count, page_count, uploaded_at)
        VALUES (?, 'study-chat', ?, ?, ?, ?, ?, ?)
      `).run(id, fileName.slice(0, 120), extracted.text, cleanBase64, extracted.text.length, extracted.pageCount, now);

      res.status(201).json({
        ok: true,
        pdf: {
          id,
          fileName,
          charCount: extracted.text.length,
          pageCount: extracted.pageCount,
          preview: extracted.text.slice(0, 260) || 'PDF uploaded and indexed for Gemini multimodal reading.',
          uploadedAt: now,
        },
      });
    } catch (err) {
      res.status(400).json({ ok: false, error: (err as Error).message });
    }
  });

  app.post('/api/chat/stream', rateLimit('chat', 25, 60_000), async (req, res) => {
    const message = String(req.body?.message || '').trim();
    const mode = (['study', 'pdf', 'support'].includes(String(req.body?.mode)) ? String(req.body.mode) : 'study') as 'study' | 'pdf' | 'support';
    const history = Array.isArray(req.body?.history) ? req.body.history : [];
    const pdfId = req.body?.pdfId ? String(req.body.pdfId) : undefined;

    if (!message || message.length > 4000) {
      res.status(400).json({ ok: false, error: 'Message must be between 1 and 4000 characters.' });
      return;
    }

    const session = getSession(req);
    let studentUserId: string | null = null;
    let studentPhone: string | null = null;
    if (session?.role === 'student' && session.userId) {
      studentUserId = session.userId;
      const u = db.prepare('SELECT phone FROM users WHERE id = ?').get(session.userId) as { phone: string } | undefined;
      studentPhone = u?.phone || null;
    }

    // Optional external Python FastAPI proxy when explicitly configured
    const pyUrl = (process.env.PYTHON_API_URL || '').trim().replace(/\/$/, '');
    if (pyUrl) {
      try {
        const pyRes = await fetch(`${pyUrl}/api/chat/stream`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message, mode, history, pdfId }),
        });
        if (pyRes.ok && pyRes.body) {
          res.setHeader('Content-Type', 'text/event-stream');
          res.setHeader('Cache-Control', 'no-cache');
          res.setHeader('Connection', 'keep-alive');
          const reader = pyRes.body.getReader();
          const decoder = new TextDecoder();
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            res.write(decoder.decode(value, { stream: true }));
          }
          res.end();
          return;
        }
      } catch {
        // Fallback seamlessly to built-in Gemini engine below
      }
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');

    try {
      await streamStudyChat(
        db,
        { message, mode, history, pdfId, studentUserId, studentPhone },
        (delta) => {
          res.write(`data: ${JSON.stringify({ type: 'delta', text: delta })}\n\n`);
        }
      );
      res.write(`data: ${JSON.stringify({ type: 'done' })}\n\n`);
      res.end();
    } catch (err) {
      const msg = (err as Error).message || 'AI Assistant could not respond right now.';
      res.write(`data: ${JSON.stringify({ type: 'error', error: msg })}\n\n`);
      res.end();
    }
  });

  // --- Vite Dev / Production Static Serving ---
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Elite Study Room server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
