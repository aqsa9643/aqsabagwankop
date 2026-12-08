export type SeatStatus = 'available' | 'blocked' | 'maintenance';

export type VisualSeatState = 'available' | 'occupied' | 'reserved' | 'blocked' | 'maintenance' | 'selected';

export type BookingStatus = 'pending' | 'approved' | 'checked_in' | 'completed' | 'rejected' | 'cancelled';

export type PaymentStatus = 'unpaid' | 'pending' | 'paid' | 'failed' | 'refunded';

export interface Room {
  id: string;
  name: string;
  type: string;
  capacity: number;
  price: number;
  seatPrefix: string;
  description: string;
  features: string[];
  active: boolean;
}

export interface Slot {
  id: string;
  label: string;
  start: string;
  end: string;
  active: boolean;
}

export interface Seat {
  id: string;
  roomId: string;
  label: string;
  rowLabel: string;
  seatNumber: number;
  status: SeatStatus;
  note: string;
  updatedAt: string;
}

export interface Booking {
  id: string;
  userId: string | null;
  userName: string;
  phone: string;
  email: string;
  location: string;
  roomId: string;
  roomName: string;
  slotId: string;
  slotLabel: string;
  startTime: string;
  endTime: string;
  seatId: string;
  seatLabel: string;
  date: string;
  notes: string;
  baseAmount: number;
  discountAmount: number;
  amount: number;
  promoCode: string;
  paymentMethod: string;
  paymentReference: string;
  paymentStatus: PaymentStatus;
  receiptToken: string;
  paidAt: string;
  status: BookingStatus;
  source: string;
  createdAt: string;
}

export interface SeatOffer {
  id: string;
  title: string;
  roomId: string;
  slotId: string;
  discountPercent: number;
  startsOn: string;
  endsOn: string;
  active: boolean;
  createdAt: string;
}

export interface UserProfile {
  id: string;
  fullName: string;
  phone: string;
  email: string;
  location: string;
  preferredRoomId: string;
  studyGoal: string;
  notifyBookingConfirm: boolean;
  notifyApprovalPayment: boolean;
  notifySlotReminder: boolean;
  reminderMinutes: number;
  quietHoursStart: string;
  quietHoursEnd: string;
  createdAt: string;
}

export interface DuplicateConflict {
  id: string;
  type: 'overlapping_slot' | 'multi_active_student' | 'duplicate_record' | 'maintenance_conflict';
  severity: 'high' | 'medium';
  seatId: string;
  seatLabel: string;
  date: string;
  timeRange: string;
  studentNames: string[];
  bookingIds: string[];
  description: string;
  suggestedResolution: string;
}

export interface SeatOverviewStats {
  totalSeats: number;
  availableSeats: number;
  occupiedSeats: number;
  reservedSeats: number;
  blockedSeats: number;
  maintenanceSeats: number;
  duplicateAlerts: number;
  totalBookings: number;
  pendingBookings: number;
  approvedBookings: number;
  verifiedRevenue: number;
}

export interface SeatPrediction {
  seatId: string;
  roomId: string;
  roomName: string;
  totalBookings: number;
  cancelledCount: number;
  cancellationRate: number;
  occupancyRate: number;
  forecastLabel: 'High Demand' | 'Moderate Demand' | 'Likely Available' | 'High Cancellation Risk';
}

export interface OccupancyAnalytics {
  overview: SeatOverviewStats;
  peakHours: Array<{ hour: string; count: number }>;
  weeklyUsage: Array<{ day: string; bookings: number; occupancyPct: number }>;
  dailyOccupancy: Array<{ date: string; total: number; confirmed: number; cancelled: number }>;
  seatPopularity: SeatPrediction[];
  leastOccupiedSeats: SeatPrediction[];
  frequentlyCancelledSeats: SeatPrediction[];
  seatsLikelyAvailable: SeatPrediction[];
  expectedAvailabilityBySlot: Array<{
    slotId: string;
    label: string;
    timeRange: string;
    confirmedAvailable: number;
    totalSeats: number;
    predictedAvailable: number;
    historicalDemandPct: number;
  }>;
  modelNotice: string;
  totalHistoricalRecords: number;
}

export interface AuditLogEntry {
  id: string;
  actor: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  createdAt: string;
}

export interface PdfDocMeta {
  id: string;
  fileName: string;
  charCount: number;
  pageCount: number;
  preview: string;
  uploadedAt: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  mode?: 'study' | 'pdf' | 'support';
  pdfName?: string;
}
