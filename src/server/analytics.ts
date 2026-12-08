import type { DatabaseSync } from 'node:sqlite';
import type {
  Booking,
  DuplicateConflict,
  OccupancyAnalytics,
  Seat,
  SeatOverviewStats,
  SeatPrediction,
} from '../types.ts';
import { listBookings, listRooms, listSeats, listSlots } from './db.ts';

export function timeToMinutes(hhmm: string): number {
  const [hStr, mStr] = String(hhmm || '00:00').split(':');
  const h = Number(hStr) || 0;
  const m = Number(mStr) || 0;
  return h * 60 + m;
}

export function timesOverlap(startA: string, endA: string, startB: string, endB: string): boolean {
  const sA = timeToMinutes(startA);
  const eA = timeToMinutes(endA);
  const sB = timeToMinutes(startB);
  const eB = timeToMinutes(endB);
  return sA < eB && eA > sB;
}

export function isActiveBooking(status: string): boolean {
  return !['rejected', 'cancelled', 'completed'].includes(status);
}

export function detectConflicts(db: DatabaseSync): DuplicateConflict[] {
  const bookings = listBookings(db).filter((b) => isActiveBooking(b.status));
  const seats = listSeats(db);
  const seatMap = new Map<string, Seat>(seats.map((s) => [s.id, s]));

  const conflicts: DuplicateConflict[] = [];
  const seenPairs = new Set<string>();

  for (let i = 0; i < bookings.length; i++) {
    const a = bookings[i];

    // Check maintenance / blocked seat conflict
    const seat = seatMap.get(a.seatId);
    if (seat && (seat.status === 'maintenance' || seat.status === 'blocked')) {
      conflicts.push({
        id: `CONF-MAINT-${a.id}`,
        type: 'maintenance_conflict',
        severity: 'high',
        seatId: a.seatId,
        seatLabel: a.seatLabel,
        date: a.date,
        timeRange: `${a.startTime} - ${a.endTime}`,
        studentNames: [a.userName],
        bookingIds: [a.id],
        description: `Seat ${a.seatLabel} is marked "${seat.status}" (${seat.note || 'unavailable'}) but has an active ${a.status} booking.`,
        suggestedResolution: `Reassign ${a.userName} to an available seat in ${a.roomName} or cancel booking ${a.id}.`,
      });
    }

    for (let j = i + 1; j < bookings.length; j++) {
      const b = bookings[j];
      if (a.date !== b.date) continue;

      const pairKey = [a.id, b.id].sort().join('::');

      // 1. Same seat + overlapping times
      if (a.seatId === b.seatId && timesOverlap(a.startTime, a.endTime, b.startTime, b.endTime)) {
        const sameStudent = (a.userId && a.userId === b.userId) || a.phone === b.phone;
        const isExactDuplicate = sameStudent && a.slotId === b.slotId;

        if (!seenPairs.has(`seat:${pairKey}`)) {
          seenPairs.add(`seat:${pairKey}`);
          conflicts.push({
            id: `CONF-${a.id}-${b.id}`,
            type: isExactDuplicate ? 'duplicate_record' : 'overlapping_slot',
            severity: 'high',
            seatId: a.seatId,
            seatLabel: a.seatLabel,
            date: a.date,
            timeRange: `${a.startTime}-${a.endTime} vs ${b.startTime}-${b.endTime}`,
            studentNames: Array.from(new Set([a.userName, b.userName])),
            bookingIds: [a.id, b.id],
            description: isExactDuplicate
              ? `Duplicate booking record for ${a.userName} on ${a.seatLabel} (${a.slotLabel}).`
              : `Overlapping reservations on ${a.seatLabel}: ${a.userName} (${a.slotLabel} ${a.startTime}-${a.endTime}) overlaps ${b.userName} (${b.slotLabel} ${b.startTime}-${b.endTime}).`,
            suggestedResolution: isExactDuplicate
              ? `Cancel duplicate booking ${b.id} and retain ${a.id}.`
              : `Cancel unconfirmed/offline entry ${b.status === 'pending' ? b.id : a.id} or reassign to an open desk in ${a.roomName}.`,
          });
        }
      } else {
        // 2. One student holding multiple overlapping active bookings on the same date
        const sameStudent = (a.userId && a.userId === b.userId) || a.phone === b.phone;
        if (sameStudent && timesOverlap(a.startTime, a.endTime, b.startTime, b.endTime)) {
          if (!seenPairs.has(`student:${pairKey}`)) {
            seenPairs.add(`student:${pairKey}`);
            conflicts.push({
              id: `CONF-STU-${a.id}-${b.id}`,
              type: 'multi_active_student',
              severity: 'medium',
              seatId: `${a.seatLabel}, ${b.seatLabel}`,
              seatLabel: `${a.seatLabel} & ${b.seatLabel}`,
              date: a.date,
              timeRange: `${a.startTime}-${a.endTime} vs ${b.startTime}-${b.endTime}`,
              studentNames: [a.userName],
              bookingIds: [a.id, b.id],
              description: `${a.userName} holds multiple overlapping active seats (${a.seatLabel} and ${b.seatLabel}) on ${a.date}.`,
              suggestedResolution: `Keep primary confirmed seat and cancel the secondary hold (${b.status === 'pending' ? b.id : a.id}).`,
            });
          }
        }
      }
    }
  }

  return conflicts;
}

export function getSeatStatesForSlot(
  db: DatabaseSync,
  date: string,
  slotId?: string
): {
  seats: Seat[];
  seatBookings: Map<string, Booking>;
  overview: SeatOverviewStats;
  conflicts: DuplicateConflict[];
} {
  const seats = listSeats(db);
  const slots = listSlots(db);
  const allBookings = listBookings(db);
  const conflicts = detectConflicts(db);

  const selectedSlot = slotId ? slots.find((s) => s.id === slotId) : undefined;

  const activeForDate = allBookings.filter((b) => {
    if (b.date !== date) return false;
    if (!isActiveBooking(b.status)) return false;
    if (!selectedSlot) return true;
    return timesOverlap(b.startTime, b.endTime, selectedSlot.start, selectedSlot.end);
  });

  // Prioritize checked_in / approved over pending for display
  const priorityRank: Record<string, number> = { checked_in: 3, approved: 2, pending: 1 };
  const seatBookings = new Map<string, Booking>();
  for (const b of activeForDate) {
    const existing = seatBookings.get(b.seatId);
    if (!existing || (priorityRank[b.status] || 0) > (priorityRank[existing.status] || 0)) {
      seatBookings.set(b.seatId, b);
    }
  }

  let availableSeats = 0;
  let occupiedSeats = 0;
  let reservedSeats = 0;
  let blockedSeats = 0;
  let maintenanceSeats = 0;

  for (const seat of seats) {
    if (seat.status === 'maintenance') {
      maintenanceSeats++;
    } else if (seat.status === 'blocked') {
      blockedSeats++;
    } else {
      const booking = seatBookings.get(seat.id);
      if (!booking) {
        availableSeats++;
      } else if (booking.status === 'checked_in' || (booking.status === 'approved' && booking.paymentStatus === 'paid')) {
        occupiedSeats++;
      } else {
        reservedSeats++;
      }
    }
  }

  const verifiedRevenue = allBookings
    .filter((b) => b.paymentStatus === 'paid')
    .reduce((sum, b) => sum + b.amount, 0);

  const overview: SeatOverviewStats = {
    totalSeats: seats.length,
    availableSeats,
    occupiedSeats,
    reservedSeats,
    blockedSeats,
    maintenanceSeats,
    duplicateAlerts: conflicts.length,
    totalBookings: allBookings.length,
    pendingBookings: allBookings.filter((b) => b.status === 'pending').length,
    approvedBookings: allBookings.filter((b) => b.status === 'approved' || b.status === 'checked_in').length,
    verifiedRevenue,
  };

  return { seats, seatBookings, overview, conflicts };
}

export function computePredictionsAndAnalytics(
  db: DatabaseSync,
  date: string,
  slotId?: string
): OccupancyAnalytics {
  const { seats, overview } = getSeatStatesForSlot(db, date, slotId);
  const rooms = listRooms(db);
  const slots = listSlots(db);
  const bookings = listBookings(db);
  const roomMap = new Map(rooms.map((r) => [r.id, r]));

  // Peak hours 06:00 to 21:00
  const hourBuckets = new Map<number, number>();
  for (let h = 6; h <= 21; h++) hourBuckets.set(h, 0);

  for (const b of bookings) {
    if (b.status === 'rejected' || b.status === 'cancelled') continue;
    const sHour = Math.floor(timeToMinutes(b.startTime) / 60);
    const eHour = Math.ceil(timeToMinutes(b.endTime) / 60);
    for (let h = Math.max(6, sHour); h < Math.min(22, eHour); h++) {
      hourBuckets.set(h, (hourBuckets.get(h) || 0) + 1);
    }
  }

  const peakHours = Array.from(hourBuckets.entries()).map(([h, count]) => ({
    hour: `${String(h).padStart(2, '0')}:00`,
    count,
  }));

  // Weekly usage by weekday
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const dayCounts = new Array<number>(7).fill(0);
  const dayDistinctDates = Array.from({ length: 7 }, () => new Set<string>());

  for (const b of bookings) {
    if (b.status === 'rejected' || b.status === 'cancelled') continue;
    const parsed = new Date(`${b.date}T00:00:00Z`);
    if (Number.isNaN(parsed.getTime())) continue;
    const dow = parsed.getUTCDay();
    dayCounts[dow]++;
    dayDistinctDates[dow].add(b.date);
  }

  const totalSeatCapacity = Math.max(seats.length, 1);
  const orderedDays = [1, 2, 3, 4, 5, 6, 0]; // Mon..Sun
  const weeklyUsage = orderedDays.map((dow) => {
    const distinctDays = Math.max(dayDistinctDates[dow].size, 1);
    const avgPerDay = dayCounts[dow] / distinctDays;
    return {
      day: dayNames[dow],
      bookings: dayCounts[dow],
      occupancyPct: Math.min(100, Math.round((avgPerDay / totalSeatCapacity) * 100)),
    };
  });

  // Daily occupancy over last 7 recorded dates + today
  const dateMap = new Map<string, { total: number; confirmed: number; cancelled: number }>();
  for (const b of bookings) {
    const entry = dateMap.get(b.date) || { total: 0, confirmed: 0, cancelled: 0 };
    entry.total++;
    if (b.status === 'cancelled' || b.status === 'rejected') entry.cancelled++;
    else entry.confirmed++;
    dateMap.set(b.date, entry);
  }
  const dailyOccupancy = Array.from(dateMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-8)
    .map(([d, stats]) => ({ date: d, ...stats }));

  // Per-seat statistical popularity & cancellation predictions
  const distinctTotalDays = Math.max(dateMap.size, 1);
  const seatStats: SeatPrediction[] = seats.map((seat) => {
    const forSeat = bookings.filter((b) => b.seatId === seat.id);
    const nonRejected = forSeat.filter((b) => b.status !== 'rejected');
    const cancelledCount = nonRejected.filter((b) => b.status === 'cancelled').length;
    const occupiedCount = nonRejected.length - cancelledCount;
    const cancellationRate = nonRejected.length > 0 ? Math.round((cancelledCount / nonRejected.length) * 100) : 0;
    const occupancyRate = Math.min(100, Math.round((occupiedCount / distinctTotalDays) * 100));

    let forecastLabel: SeatPrediction['forecastLabel'] = 'Likely Available';
    if (cancellationRate >= 35 && nonRejected.length >= 2) {
      forecastLabel = 'High Cancellation Risk';
    } else if (occupancyRate >= 50 || occupiedCount >= 3) {
      forecastLabel = 'High Demand';
    } else if (occupiedCount >= 1) {
      forecastLabel = 'Moderate Demand';
    }

    return {
      seatId: seat.id,
      roomId: seat.roomId,
      roomName: roomMap.get(seat.roomId)?.name || seat.roomId,
      totalBookings: occupiedCount,
      cancelledCount,
      cancellationRate,
      occupancyRate,
      forecastLabel,
    };
  });

  const seatPopularity = [...seatStats].sort((a, b) => b.totalBookings - a.totalBookings).slice(0, 8);
  const leastOccupiedSeats = [...seatStats].sort((a, b) => a.totalBookings - b.totalBookings).slice(0, 6);
  const frequentlyCancelledSeats = [...seatStats]
    .filter((s) => s.cancelledCount > 0)
    .sort((a, b) => b.cancellationRate - a.cancellationRate || b.cancelledCount - a.cancelledCount)
    .slice(0, 6);
  const seatsLikelyAvailable = [...seatStats]
    .filter((s) => {
      const seatObj = seats.find((x) => x.id === s.seatId);
      return seatObj?.status === 'available' && (s.totalBookings <= 1 || s.cancellationRate >= 30);
    })
    .sort((a, b) => b.cancellationRate - a.cancellationRate || a.totalBookings - b.totalBookings)
    .slice(0, 6);

  // Expected availability by slot (Confirmed live vs Historical statistical forecast)
  const expectedAvailabilityBySlot = slots.map((slot) => {
    const slotState = getSeatStatesForSlot(db, date, slot.id);
    const confirmedAvailable = slotState.overview.availableSeats;
    const historicalSlotBookings = bookings.filter((b) => b.slotId === slot.id && b.status !== 'rejected' && b.status !== 'cancelled').length;
    const avgSlotDemand = Math.min(totalSeatCapacity, Math.round(historicalSlotBookings / distinctTotalDays));
    const historicalDemandPct = Math.min(100, Math.round((avgSlotDemand / totalSeatCapacity) * 100));
    const predictedAvailable = Math.max(0, totalSeatCapacity - slotState.overview.maintenanceSeats - slotState.overview.blockedSeats - avgSlotDemand);

    return {
      slotId: slot.id,
      label: slot.label,
      timeRange: `${slot.start} - ${slot.end}`,
      confirmedAvailable,
      totalSeats: totalSeatCapacity,
      predictedAvailable,
      historicalDemandPct,
    };
  });

  return {
    overview,
    peakHours,
    weeklyUsage,
    dailyOccupancy,
    seatPopularity,
    leastOccupiedSeats,
    frequentlyCancelledSeats,
    seatsLikelyAvailable,
    expectedAvailabilityBySlot,
    modelNotice:
      bookings.length < 50
        ? `Statistical forecast computed from ${bookings.length} recorded bookings across ${distinctTotalDays} active days. Forecasts are estimates and distinct from confirmed live availability.`
        : `Statistical demand model calibrated on ${bookings.length} historical booking records across ${distinctTotalDays} days.`,
    totalHistoricalRecords: bookings.length,
  };
}
