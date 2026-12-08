import type {
  AuditLogEntry,
  Booking,
  DuplicateConflict,
  OccupancyAnalytics,
  PdfDocMeta,
  Room,
  Seat,
  SeatOffer,
  Slot,
  UserProfile,
  VisualSeatState,
} from '../types';

export interface PublicSeat extends Seat {
  visualState: Exclude<VisualSeatState, 'selected'>;
}

export interface AdminSeat extends PublicSeat {
  activeBooking: Booking | null;
}

export interface PublicOverviewResponse {
  ok: boolean;
  date: string;
  slotId: string | null;
  rooms: Room[];
  slots: Slot[];
  offers: SeatOffer[];
  seats: PublicSeat[];
  summary: {
    totalSeats: number;
    availableSeats: number;
    occupiedSeats: number;
    reservedSeats: number;
    maintenanceSeats: number;
  };
}

export interface AdminDashboardResponse {
  ok: boolean;
  date: string;
  slotId: string | null;
  analytics: OccupancyAnalytics;
  conflicts: DuplicateConflict[];
  seats: AdminSeat[];
  rooms: Room[];
  slots: Slot[];
  bookings: Booking[];
  offers: SeatOffer[];
  auditLogs: AuditLogEntry[];
  students: UserProfile[];
}

async function apiFetch<T>(url: string, options: RequestInit = {}, token?: string | null): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(url, { ...options, headers });
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const data = await res.json();
    if (!res.ok || data.ok === false) {
      throw new Error(data.error || `Request failed (${res.status})`);
    }
    return data as T;
  }
  if (!res.ok) {
    throw new Error(`Request failed (${res.status})`);
  }
  return (await res.text()) as unknown as T;
}

export const api = {
  getPublicOverview: (date: string, slotId?: string) => {
    const params = new URLSearchParams({ date });
    if (slotId) params.set('slotId', slotId);
    return apiFetch<PublicOverviewResponse>(`/api/public/overview?${params.toString()}`);
  },

  // Student auth & profile
  registerStudent: (payload: {
    fullName: string;
    phone: string;
    email: string;
    password: string;
    location: string;
  }) => apiFetch<{ ok: boolean; token: string; user: UserProfile }>('/api/auth/register', { method: 'POST', body: JSON.stringify(payload) }),

  loginStudent: (loginId: string, password: string) =>
    apiFetch<{ ok: boolean; token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ loginId, password }),
    }),

  getMe: (token: string) => apiFetch<{ ok: boolean; user: UserProfile }>('/api/auth/me', {}, token),

  updateProfile: (token: string, payload: Partial<UserProfile>) =>
    apiFetch<{ ok: boolean; user: UserProfile }>(
      '/api/auth/profile',
      { method: 'PATCH', body: JSON.stringify(payload) },
      token
    ),

  logout: (token: string) =>
    apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }, token),

  // Student bookings
  getMyBookings: (token: string) =>
    apiFetch<{ ok: boolean; bookings: Booking[] }>('/api/bookings/my', {}, token),

  createBooking: (
    token: string,
    payload: { roomId: string; slotId: string; seatId: string; date: string; notes: string; promoCode: string }
  ) =>
    apiFetch<{ ok: boolean; booking: Booking }>(
      '/api/bookings',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    ),

  cancelBooking: (token: string, id: string) =>
    apiFetch<{ ok: boolean }>(`/api/bookings/${encodeURIComponent(id)}/cancel`, { method: 'POST' }, token),

  submitPayment: (token: string, id: string, paymentMethod: string, paymentReference: string) =>
    apiFetch<{ ok: boolean }>(
      `/api/bookings/${encodeURIComponent(id)}/payment`,
      { method: 'POST', body: JSON.stringify({ paymentMethod, paymentReference }) },
      token
    ),

  // Admin auth
  getAdminAuthStatus: (token?: string | null) =>
    apiFetch<{ ok: boolean; isConfigured: boolean; hasEnvOverride: boolean; authenticated: boolean; adminName: string | null }>(
      '/api/admin/auth/status',
      {},
      token
    ),

  setupAdminPasscode: (adminName: string, passcode: string) =>
    apiFetch<{ ok: boolean; token: string; adminName: string }>('/api/admin/auth/setup', {
      method: 'POST',
      body: JSON.stringify({ adminName, passcode }),
    }),

  loginAdmin: (passcode: string) =>
    apiFetch<{ ok: boolean; token: string; adminName: string }>('/api/admin/auth/login', {
      method: 'POST',
      body: JSON.stringify({ passcode }),
    }),

  // Admin dashboard
  getAdminDashboard: (token: string, date: string, slotId?: string) => {
    const params = new URLSearchParams({ date });
    if (slotId) params.set('slotId', slotId);
    return apiFetch<AdminDashboardResponse>(`/api/admin/dashboard?${params.toString()}`, {}, token);
  },

  addSeat: (token: string, payload: { roomId: string; label: string; status: string; note: string }) =>
    apiFetch<{ ok: boolean }>('/api/admin/seats', { method: 'POST', body: JSON.stringify(payload) }, token),

  updateSeat: (token: string, id: string, payload: { status?: string; note?: string; roomId?: string }) =>
    apiFetch<{ ok: boolean }>(`/api/admin/seats/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(payload) }, token),

  deleteSeat: (token: string, id: string) =>
    apiFetch<{ ok: boolean }>(`/api/admin/seats/${encodeURIComponent(id)}`, { method: 'DELETE' }, token),

  assignSeat: (
    token: string,
    payload: { seatId: string; slotId: string; date: string; userName: string; phone: string; email?: string; userId?: string | null; notes?: string }
  ) => apiFetch<{ ok: boolean; bookingId: string }>('/api/admin/bookings/assign', { method: 'POST', body: JSON.stringify(payload) }, token),

  updateBookingStatus: (token: string, id: string, status: string) =>
    apiFetch<{ ok: boolean }>(
      `/api/admin/bookings/${encodeURIComponent(id)}/status`,
      { method: 'PATCH', body: JSON.stringify({ status }) },
      token
    ),

  updateBookingPayment: (
    token: string,
    id: string,
    payload: { paymentStatus: string; paymentMethod?: string; paymentReference?: string }
  ) =>
    apiFetch<{ ok: boolean; receiptToken?: string }>(
      `/api/admin/bookings/${encodeURIComponent(id)}/payment`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      token
    ),

  deleteBooking: (token: string, id: string) =>
    apiFetch<{ ok: boolean }>(`/api/admin/bookings/${encodeURIComponent(id)}`, { method: 'DELETE' }, token),

  resolveConflict: (token: string, payload: { action: 'cancel_booking' | 'reassign_seat'; bookingId: string; targetSeatId?: string }) =>
    apiFetch<{ ok: boolean }>('/api/admin/conflicts/resolve', { method: 'POST', body: JSON.stringify(payload) }, token),

  saveRoom: (token: string, payload: { id?: string; name: string; type: string; capacity: number; price: number; seatPrefix: string }) =>
    apiFetch<{ ok: boolean }>('/api/admin/rooms', { method: 'POST', body: JSON.stringify(payload) }, token),

  deleteRoom: (token: string, id: string) =>
    apiFetch<{ ok: boolean }>(`/api/admin/rooms/${encodeURIComponent(id)}`, { method: 'DELETE' }, token),

  saveSlot: (token: string, payload: { id?: string; label: string; start: string; end: string }) =>
    apiFetch<{ ok: boolean }>('/api/admin/slots', { method: 'POST', body: JSON.stringify(payload) }, token),

  deleteSlot: (token: string, id: string) =>
    apiFetch<{ ok: boolean }>(`/api/admin/slots/${encodeURIComponent(id)}`, { method: 'DELETE' }, token),

  createOffer: (
    token: string,
    payload: { title: string; roomId: string; slotId: string; discountPercent: number; startsOn: string; endsOn: string }
  ) => apiFetch<{ ok: boolean }>('/api/admin/offers', { method: 'POST', body: JSON.stringify(payload) }, token),

  deleteOffer: (token: string, id: string) =>
    apiFetch<{ ok: boolean }>(`/api/admin/offers/${encodeURIComponent(id)}`, { method: 'DELETE' }, token),

  seedDefaults: (token: string) =>
    apiFetch<{ ok: boolean }>('/api/admin/seed', { method: 'POST' }, token),

  uploadPdf: (fileName: string, base64Pdf: string) =>
    apiFetch<{ ok: boolean; pdf: PdfDocMeta }>('/api/chat/pdf/upload', {
      method: 'POST',
      body: JSON.stringify({ fileName, base64Pdf }),
    }),
};
