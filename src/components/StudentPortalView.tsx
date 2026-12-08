import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  Calendar,
  CheckCircle2,
  Clock,
  CreditCard,
  LogOut,
  Printer,
  RefreshCw,
  User,
  X,
} from 'lucide-react';
import type { Booking, Room, Slot, UserProfile } from '../types';
import { api, type PublicOverviewResponse, type PublicSeat } from '../lib/api';

interface StudentPortalViewProps {
  token: string | null;
  user: UserProfile | null;
  initialRoomId?: string;
  onAuthSuccess: (token: string, user: UserProfile) => void;
  onUserUpdated: (user: UserProfile) => void;
  onLogout: () => void;
}

const LOCATIONS = ['Pune', 'Kolhapur', 'Sangli', 'Satara'];

function seatButtonClass(seat: PublicSeat, isSelected: boolean): string {
  if (isSelected) {
    return 'bg-blue-600 text-white border-blue-700 ring-2 ring-blue-300';
  }
  switch (seat.visualState) {
    case 'available':
      return 'bg-emerald-50 text-emerald-900 border-emerald-300 hover:bg-emerald-100 cursor-pointer';
    case 'occupied':
      return 'bg-rose-50 text-rose-800 border-rose-300 cursor-not-allowed opacity-85';
    case 'reserved':
      return 'bg-amber-50 text-amber-900 border-amber-300 cursor-not-allowed opacity-90';
    case 'blocked':
    case 'maintenance':
    default:
      return 'bg-slate-200 text-slate-600 border-slate-300 cursor-not-allowed';
  }
}

export const StudentPortalView: React.FC<StudentPortalViewProps> = ({
  token,
  user,
  initialRoomId,
  onAuthSuccess,
  onUserUpdated,
  onLogout,
}) => {
  const todayIso = new Date().toISOString().slice(0, 10);

  // Auth form state
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [loginId, setLoginId] = useState('');
  const [loginPass, setLoginPass] = useState('');
  const [regName, setRegName] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPass, setRegPass] = useState('');
  const [regLocation, setRegLocation] = useState('Kolhapur');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  // Portal workspace state
  const [portalTab, setPortalTab] = useState<'book' | 'bookings' | 'profile'>('book');
  const [selectedDate, setSelectedDate] = useState(todayIso);
  const [selectedRoomId, setSelectedRoomId] = useState(initialRoomId || 'switch-desk');
  const [selectedSlotId, setSelectedSlotId] = useState('morning');
  const [selectedSeatId, setSelectedSeatId] = useState<string>('');
  const [promoCode, setPromoCode] = useState('ELITE2026');
  const [notes, setNotes] = useState('');

  const [overview, setOverview] = useState<PublicOverviewResponse | null>(null);
  const [myBookings, setMyBookings] = useState<Booking[]>([]);
  const [bookingFilter, setBookingFilter] = useState<'all' | 'active' | 'past'>('all');
  const [confirmedBooking, setConfirmedBooking] = useState<Booking | null>(null);
  const [receiptBooking, setReceiptBooking] = useState<Booking | null>(null);
  const [statusMessage, setStatusMessage] = useState<{ type: 'good' | 'bad'; text: string } | null>(null);
  const [loadingMap, setLoadingMap] = useState(false);
  const [submittingBooking, setSubmittingBooking] = useState(false);

  // Payment submission state per booking
  const [payMethods, setPayMethods] = useState<Record<string, string>>({});
  const [payRefs, setPayRefs] = useState<Record<string, string>>({});

  // Profile form state
  const [profileForm, setProfileForm] = useState({
    fullName: user?.fullName || '',
    location: user?.location || 'Kolhapur',
    preferredRoomId: user?.preferredRoomId || 'switch-desk',
    studyGoal: user?.studyGoal || '',
    notifyBookingConfirm: user?.notifyBookingConfirm ?? true,
    notifyApprovalPayment: user?.notifyApprovalPayment ?? true,
    notifySlotReminder: user?.notifySlotReminder ?? true,
    reminderMinutes: user?.reminderMinutes ?? 30,
    quietHoursStart: user?.quietHoursStart || '22:00',
    quietHoursEnd: user?.quietHoursEnd || '06:00',
  });

  useEffect(() => {
    if (user) {
      setProfileForm({
        fullName: user.fullName,
        location: user.location,
        preferredRoomId: user.preferredRoomId || 'switch-desk',
        studyGoal: user.studyGoal || '',
        notifyBookingConfirm: user.notifyBookingConfirm,
        notifyApprovalPayment: user.notifyApprovalPayment,
        notifySlotReminder: user.notifySlotReminder,
        reminderMinutes: user.reminderMinutes,
        quietHoursStart: user.quietHoursStart,
        quietHoursEnd: user.quietHoursEnd,
      });
    }
  }, [user]);

  useEffect(() => {
    if (initialRoomId) setSelectedRoomId(initialRoomId);
  }, [initialRoomId]);

  const loadWorkspaceData = useCallback(async () => {
    setLoadingMap(true);
    try {
      const ov = await api.getPublicOverview(selectedDate, selectedSlotId);
      setOverview(ov);
      if (token) {
        const res = await api.getMyBookings(token);
        setMyBookings(res.bookings);
      }
    } catch (err) {
      setStatusMessage({ type: 'bad', text: (err as Error).message });
    } finally {
      setLoadingMap(false);
    }
  }, [selectedDate, selectedSlotId, token]);

  useEffect(() => {
    loadWorkspaceData();
  }, [loadWorkspaceData]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      const res = await api.loginStudent(loginId, loginPass);
      onAuthSuccess(res.token, res.user);
    } catch (err) {
      setAuthError((err as Error).message);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleDemoFill = async () => {
    setAuthError(null);
    setAuthBusy(true);
    try {
      const res = await api.loginStudent('aarav@student.elite.in', 'Study@2026');
      onAuthSuccess(res.token, res.user);
    } catch (err) {
      setAuthError((err as Error).message);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      const res = await api.registerStudent({
        fullName: regName,
        phone: regPhone,
        email: regEmail,
        password: regPass,
        location: regLocation,
      });
      onAuthSuccess(res.token, res.user);
    } catch (err) {
      setAuthError((err as Error).message);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleCreateBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    if (!selectedSeatId) {
      setStatusMessage({ type: 'bad', text: 'Select an available green seat from the seat map.' });
      return;
    }

    setStatusMessage(null);
    setSubmittingBooking(true);
    try {
      const res = await api.createBooking(token, {
        roomId: selectedRoomId,
        slotId: selectedSlotId,
        seatId: selectedSeatId,
        date: selectedDate,
        notes,
        promoCode,
      });
      setConfirmedBooking(res.booking);
      setSelectedSeatId('');
      setNotes('');
      setStatusMessage({
        type: 'good',
        text: `Booking ${res.booking.id} confirmed for seat ${res.booking.seatLabel} on ${res.booking.date}.`,
      });
      await loadWorkspaceData();
    } catch (err) {
      setStatusMessage({ type: 'bad', text: (err as Error).message });
      await loadWorkspaceData();
    } finally {
      setSubmittingBooking(false);
    }
  };

  const handleCancelBooking = async (id: string) => {
    if (!token) return;
    setStatusMessage(null);
    try {
      await api.cancelBooking(token, id);
      setStatusMessage({ type: 'good', text: `Booking ${id} cancelled and seat released.` });
      await loadWorkspaceData();
    } catch (err) {
      setStatusMessage({ type: 'bad', text: (err as Error).message });
    }
  };

  const handlePaymentSubmit = async (e: React.FormEvent, bookingId: string) => {
    e.preventDefault();
    if (!token) return;
    const method = payMethods[bookingId] || 'upi';
    const ref = (payRefs[bookingId] || '').trim();
    if (ref.length < 3) {
      setStatusMessage({ type: 'bad', text: 'Enter a valid transaction reference or receipt ID.' });
      return;
    }
    setStatusMessage(null);
    try {
      await api.submitPayment(token, bookingId, method, ref);
      setStatusMessage({ type: 'good', text: `Payment reference submitted for ${bookingId}. Admin verification pending.` });
      await loadWorkspaceData();
    } catch (err) {
      setStatusMessage({ type: 'bad', text: (err as Error).message });
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setStatusMessage(null);
    try {
      const res = await api.updateProfile(token, profileForm);
      onUserUpdated(res.user);
      setStatusMessage({ type: 'good', text: 'Profile and notification preferences saved.' });
    } catch (err) {
      setStatusMessage({ type: 'bad', text: (err as Error).message });
    }
  };

  // Unauthenticated view: Student Sign In / Sign Up
  if (!token || !user) {
    return (
      <div className="max-w-5xl mx-auto px-6 py-12">
        <div className="grid lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
            <p className="text-xs font-semibold text-indigo-700 uppercase tracking-wider">Student Access</p>
            <h1 className="mt-2 font-display text-2xl font-bold text-slate-900">
              Sign in to reserve your seat
            </h1>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Manage seat bookings, check live slot availability, submit payments, and configure study reminders.
            </p>

            {overview && (
              <div className="mt-6 pt-6 border-t border-slate-200 grid grid-cols-2 gap-3">
                <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="text-xs text-slate-500">Free Today</p>
                  <p className="mt-0.5 text-xl font-bold font-mono tabular-nums text-emerald-700">
                    {overview.summary.availableSeats}
                  </p>
                </div>
                <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="text-xs text-slate-500">Total Capacity</p>
                  <p className="mt-0.5 text-xl font-bold font-mono tabular-nums text-slate-900">
                    {overview.summary.totalSeats}
                  </p>
                </div>
              </div>
            )}

            <div className="mt-6 pt-6 border-t border-slate-200">
              <p className="text-xs font-medium text-slate-500 mb-2.5">Quick Preview Access</p>
              <button
                type="button"
                disabled={authBusy}
                onClick={handleDemoFill}
                className="w-full py-2.5 px-4 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-semibold transition-colors cursor-pointer"
              >
                Sign in as Demo Student (Aarav Kulkarni)
              </button>
            </div>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg mb-6">
              <button
                type="button"
                onClick={() => { setAuthTab('login'); setAuthError(null); }}
                className={`flex-1 py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  authTab === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => { setAuthTab('register'); setAuthError(null); }}
                className={`flex-1 py-2 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  authTab === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Create Student Account
              </button>
            </div>

            {authError && (
              <div className="mb-5 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800">
                {authError}
              </div>
            )}

            {authTab === 'login' ? (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Email or Phone Number</label>
                  <input
                    type="text"
                    required
                    value={loginId}
                    onChange={(e) => setLoginId(e.target.value)}
                    placeholder="aarav@student.elite.in or 9822011101"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-indigo-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Password</label>
                  <input
                    type="password"
                    required
                    value={loginPass}
                    onChange={(e) => setLoginPass(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-indigo-600"
                  />
                </div>
                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-3 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  {authBusy ? 'Signing in...' : 'Sign In to Booking Portal'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleRegister} className="space-y-4">
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Full Name</label>
                    <input
                      type="text"
                      required
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      placeholder="Student full name"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-indigo-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Phone Number</label>
                    <input
                      type="tel"
                      required
                      value={regPhone}
                      onChange={(e) => setRegPhone(e.target.value)}
                      placeholder="10-digit mobile"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-indigo-600"
                    />
                  </div>
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Email Address</label>
                    <input
                      type="email"
                      required
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      placeholder="student@email.com"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-indigo-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">Study Center City</label>
                    <select
                      value={regLocation}
                      onChange={(e) => setRegLocation(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:border-indigo-600"
                    >
                      {LOCATIONS.map((loc) => (
                        <option key={loc} value={loc}>{loc}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Password (min 6 characters)</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={regPass}
                    onChange={(e) => setRegPass(e.target.value)}
                    placeholder="Create a secure password"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-indigo-600"
                  />
                </div>
                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-3 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  {authBusy ? 'Creating account...' : 'Create Account & Continue'}
                </button>
              </form>
            )}
          </div>
        </div>
      </div>
    );
  }

  const rooms: Room[] = overview?.rooms || [];
  const slots: Slot[] = overview?.slots || [];
  const seatsInRoom = (overview?.seats || []).filter((s) => s.roomId === selectedRoomId);
  const currentRoom = rooms.find((r) => r.id === selectedRoomId) || rooms[0];
  const currentSlot = slots.find((s) => s.id === selectedSlotId) || slots[0];

  const matchingOffer = overview?.offers.find(
    (o) => o.roomId === selectedRoomId && (!o.slotId || o.slotId === selectedSlotId)
  );
  const basePrice = currentRoom?.price || 0;
  const offerPct = matchingOffer?.discountPercent || 0;
  const promoPct = promoCode.trim().toUpperCase() === 'ELITE2026' && myBookings.filter((b) => !['cancelled', 'rejected'].includes(b.status)).length === 0 ? 10 : 0;
  const bestPct = Math.max(offerPct, promoPct);
  const estimatedTotal = Math.max(0, basePrice - Math.round((basePrice * bestPct) / 100));

  const filteredBookings = myBookings.filter((b) => {
    if (bookingFilter === 'active') return ['pending', 'approved', 'checked_in'].includes(b.status);
    if (bookingFilter === 'past') return ['completed', 'cancelled', 'rejected'].includes(b.status);
    return true;
  });

  return (
    <div className="max-w-7xl mx-auto px-6 py-8">
      {/* Student Header Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-xl font-bold text-slate-900">
            Welcome, {user.fullName}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {user.location} Center · {user.phone} · {user.studyGoal || 'Focused Study Member'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setPortalTab('book')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer ${
                portalTab === 'book' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Calendar className="w-3.5 h-3.5" />
              Book Seat
            </button>
            <button
              type="button"
              onClick={() => setPortalTab('bookings')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer ${
                portalTab === 'bookings' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              My Bookings ({myBookings.length})
            </button>
            <button
              type="button"
              onClick={() => setPortalTab('profile')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer ${
                portalTab === 'profile' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              Profile &amp; Alerts
            </button>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </div>

      {statusMessage && (
        <div
          className={`mb-6 p-4 rounded-xl border text-sm font-medium ${
            statusMessage.type === 'good'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {statusMessage.text}
        </div>
      )}

      {/* TAB 1: BOOK SEAT */}
      {portalTab === 'book' && (
        <div className="grid lg:grid-cols-12 gap-6 items-start">
          {/* Seat Selection Map */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Interactive Study Seat Map
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  {currentRoom?.name} · {currentSlot?.label} ({currentSlot?.start} – {currentSlot?.end})
                </p>
              </div>
              <button
                type="button"
                onClick={loadWorkspaceData}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingMap ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>

            {/* Filters */}
            <div className="grid sm:grid-cols-2 gap-4 mb-5">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Booking Date</label>
                <input
                  type="date"
                  min={todayIso}
                  value={selectedDate}
                  onChange={(e) => { setSelectedDate(e.target.value); setSelectedSeatId(''); }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-indigo-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Room Zone</label>
                <select
                  value={selectedRoomId}
                  onChange={(e) => { setSelectedRoomId(e.target.value); setSelectedSeatId(''); }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:border-indigo-600"
                >
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} · Rs.{r.price}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Slot Picker */}
            <div className="mb-5">
              <label className="block text-xs font-semibold text-slate-700 mb-2">Time Slot</label>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {slots.map((slot) => {
                  const active = selectedSlotId === slot.id;
                  return (
                    <button
                      key={slot.id}
                      type="button"
                      onClick={() => { setSelectedSlotId(slot.id); setSelectedSeatId(''); }}
                      className={`p-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-slate-50 text-slate-800 border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <p className="text-xs font-semibold truncate">{slot.label}</p>
                      <p className={`text-[11px] font-mono tabular-nums mt-0.5 ${active ? 'text-slate-300' : 'text-slate-500'}`}>
                        {slot.start}–{slot.end}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Color Legend (paired with explicit text labels) */}
            <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 pb-4 mb-4 border-b border-slate-200">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3.5 h-3.5 rounded bg-emerald-100 border border-emerald-400" />
                Available
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3.5 h-3.5 rounded bg-rose-100 border border-rose-400" />
                Occupied
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3.5 h-3.5 rounded bg-amber-100 border border-amber-400" />
                Reserved
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3.5 h-3.5 rounded bg-slate-300 border border-slate-400" />
                Maintenance / Blocked
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3.5 h-3.5 rounded bg-blue-600 border border-blue-700" />
                Selected
              </span>
            </div>

            {/* Visual Seat Grid */}
            <div className={`grid gap-3 ${selectedRoomId === 'board-room' ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-5'}`}>
              {seatsInRoom.map((seat) => {
                const isSelected = selectedSeatId === seat.id;
                const disabled = seat.visualState !== 'available';
                return (
                  <button
                    key={seat.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => setSelectedSeatId(seat.id)}
                    className={`p-3 rounded-lg border text-center transition-colors ${seatButtonClass(seat, isSelected)}`}
                  >
                    <p className="font-mono tabular-nums font-bold text-sm">{seat.label}</p>
                    <p className="text-[11px] mt-0.5 capitalize">
                      {isSelected ? 'Selected' : seat.visualState}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Booking Confirmation Form */}
          <div className="lg:col-span-5 space-y-6">
            <form onSubmit={handleCreateBooking} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h2 className="font-display text-lg font-bold text-slate-900">Booking Summary</h2>

              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-500">Zone</span>
                  <span className="font-semibold text-slate-900">{currentRoom?.name || '—'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Selected Seat</span>
                  <span className="font-mono font-bold text-indigo-700">{selectedSeatId || 'None selected'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Date &amp; Timing</span>
                  <span className="font-mono tabular-nums text-slate-900">
                    {selectedDate} · {currentSlot?.start}–{currentSlot?.end}
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-slate-200">
                  <span className="text-slate-500">Estimated Total</span>
                  <span className="font-mono tabular-nums font-bold text-base text-slate-900">
                    Rs.{estimatedTotal}
                    {bestPct > 0 && (
                      <span className="ml-2 text-xs text-emerald-700 font-normal">({bestPct}% off)</span>
                    )}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Promo Code</label>
                <input
                  type="text"
                  value={promoCode}
                  onChange={(e) => setPromoCode(e.target.value)}
                  placeholder="ELITE2026"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono uppercase focus:outline-none focus:border-indigo-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Study Notes (Optional)</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Exam preparation focus, laptop power needed, etc."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:border-indigo-600"
                />
              </div>

              <button
                type="submit"
                disabled={submittingBooking || !selectedSeatId}
                className="w-full py-3 rounded-lg bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                {submittingBooking ? 'Locking seat transaction...' : 'Confirm Seat Reservation'}
              </button>
            </form>

            {confirmedBooking && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-5 space-y-2">
                <div className="flex items-center gap-2 text-emerald-900 font-semibold text-sm">
                  <CheckCircle2 className="w-4 h-4" />
                  Reservation Confirmed
                </div>
                <p className="text-xs text-emerald-800 leading-relaxed">
                  Booking ID <span className="font-mono font-bold">{confirmedBooking.id}</span> for Seat{' '}
                  <span className="font-mono font-bold">{confirmedBooking.seatLabel}</span> ({confirmedBooking.slotLabel}) on{' '}
                  {confirmedBooking.date}. Status: <span className="uppercase font-semibold">{confirmedBooking.status}</span>.
                </p>
                <button
                  type="button"
                  onClick={() => setPortalTab('bookings')}
                  className="text-xs font-semibold text-emerald-900 underline cursor-pointer"
                >
                  View in My Bookings
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: MY BOOKINGS & RECEIPTS */}
      {portalTab === 'bookings' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">Your Bookings &amp; Receipts</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Cancellations are permitted for pending or upcoming approved bookings before session completion.
              </p>
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(['all', 'active', 'past'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setBookingFilter(f)}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold capitalize cursor-pointer ${
                    bookingFilter === f ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>

          {filteredBookings.length === 0 ? (
            <div className="p-8 text-center border border-dashed border-slate-200 rounded-xl">
              <p className="text-sm text-slate-600">No bookings match this filter yet.</p>
              <button
                type="button"
                onClick={() => setPortalTab('book')}
                className="mt-3 px-4 py-2 rounded-lg bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
              >
                Book Your First Seat
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredBookings.map((b) => {
                const canCancel = ['pending', 'approved'].includes(b.status);
                const canSubmitPay = ['approved', 'checked_in'].includes(b.status) && !['paid', 'refunded'].includes(b.paymentStatus);
                return (
                  <div key={b.id} className="p-5 rounded-xl border border-slate-200 bg-slate-50/50 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-display font-bold text-slate-900">
                          {b.roomName} · Seat <span className="font-mono text-indigo-700">{b.seatLabel}</span>
                        </p>
                        <p className="text-xs text-slate-500 font-mono tabular-nums mt-1">
                          {b.id} · {b.date} · {b.slotLabel} ({b.startTime}–{b.endTime})
                        </p>
                      </div>
                      <div className="text-right text-xs">
                        <p className="font-semibold uppercase text-slate-800">Booking: {b.status.replace('_', ' ')}</p>
                        <p className="text-slate-500 mt-0.5 font-mono tabular-nums">
                          Rs.{b.amount} · Payment: {b.paymentStatus}
                        </p>
                      </div>
                    </div>

                    {canSubmitPay && (
                      <form
                        onSubmit={(e) => handlePaymentSubmit(e, b.id)}
                        className="grid sm:grid-cols-3 gap-3 p-3.5 rounded-lg bg-white border border-slate-200 items-end"
                      >
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">Method</label>
                          <select
                            value={payMethods[b.id] || 'upi'}
                            onChange={(e) => setPayMethods((prev) => ({ ...prev, [b.id]: e.target.value }))}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                          >
                            <option value="upi">UPI</option>
                            <option value="card">Card</option>
                            <option value="bank">Bank Transfer</option>
                            <option value="cash">Cash at Desk</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-600 mb-1">Transaction / Receipt Reference</label>
                          <input
                            type="text"
                            required
                            value={payRefs[b.id] || ''}
                            onChange={(e) => setPayRefs((prev) => ({ ...prev, [b.id]: e.target.value }))}
                            placeholder="e.g. UPI9923410"
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                          />
                        </div>
                        <button
                          type="submit"
                          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold cursor-pointer"
                        >
                          <CreditCard className="w-3.5 h-3.5" />
                          Submit Payment
                        </button>
                      </form>
                    )}

                    <div className="flex flex-wrap items-center gap-3">
                      {b.paymentStatus === 'paid' && b.receiptToken && (
                        <button
                          type="button"
                          onClick={() => setReceiptBooking(b)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          View Receipt ({b.receiptToken})
                        </button>
                      )}
                      {canCancel && (
                        <button
                          type="button"
                          onClick={() => handleCancelBooking(b.id)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-xs font-semibold text-rose-700 cursor-pointer"
                        >
                          Cancel Booking
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 3: PROFILE & NOTIFICATIONS */}
      {portalTab === 'profile' && (
        <form onSubmit={handleSaveProfile} className="bg-white border border-slate-200 rounded-xl p-6 max-w-3xl space-y-6">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900">Student Profile &amp; Notification Settings</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Customize your preferred study center, exam goal, and slot reminder preferences.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Full Name</label>
              <input
                type="text"
                required
                value={profileForm.fullName}
                onChange={(e) => setProfileForm((p) => ({ ...p, fullName: e.target.value }))}
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Center Location</label>
              <select
                value={profileForm.location}
                onChange={(e) => setProfileForm((p) => ({ ...p, location: e.target.value }))}
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm bg-white"
              >
                {LOCATIONS.map((loc) => (
                  <option key={loc} value={loc}>{loc}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Preferred Study Zone</label>
              <select
                value={profileForm.preferredRoomId}
                onChange={(e) => setProfileForm((p) => ({ ...p, preferredRoomId: e.target.value }))}
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm bg-white"
              >
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>{r.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Exam / Study Focus</label>
              <input
                type="text"
                value={profileForm.studyGoal}
                onChange={(e) => setProfileForm((p) => ({ ...p, studyGoal: e.target.value }))}
                placeholder="e.g. GATE CS 2027, UPSC, Semester Finals"
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
              />
            </div>
          </div>

          <div className="pt-5 border-t border-slate-200 space-y-4">
            <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
              <Bell className="w-4 h-4 text-indigo-700" />
              Notification &amp; Reminder Preferences
            </div>

            <div className="space-y-3 text-sm">
              <label className="flex items-center justify-between gap-4 p-3 rounded-lg border border-slate-200 cursor-pointer">
                <span>Booking confirmation &amp; seat lock alerts</span>
                <input
                  type="checkbox"
                  checked={profileForm.notifyBookingConfirm}
                  onChange={(e) => setProfileForm((p) => ({ ...p, notifyBookingConfirm: e.target.checked }))}
                  className="w-4 h-4 accent-indigo-700"
                />
              </label>
              <label className="flex items-center justify-between gap-4 p-3 rounded-lg border border-slate-200 cursor-pointer">
                <span>Admin approval &amp; receipt token updates</span>
                <input
                  type="checkbox"
                  checked={profileForm.notifyApprovalPayment}
                  onChange={(e) => setProfileForm((p) => ({ ...p, notifyApprovalPayment: e.target.checked }))}
                  className="w-4 h-4 accent-indigo-700"
                />
              </label>
              <label className="flex items-center justify-between gap-4 p-3 rounded-lg border border-slate-200 cursor-pointer">
                <span>Pre-slot check-in reminders</span>
                <input
                  type="checkbox"
                  checked={profileForm.notifySlotReminder}
                  onChange={(e) => setProfileForm((p) => ({ ...p, notifySlotReminder: e.target.checked }))}
                  className="w-4 h-4 accent-indigo-700"
                />
              </label>
            </div>

            <div className="grid sm:grid-cols-3 gap-4 pt-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Reminder Lead Time</label>
                <select
                  value={profileForm.reminderMinutes}
                  onChange={(e) => setProfileForm((p) => ({ ...p, reminderMinutes: Number(e.target.value) }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value={15}>15 minutes before</option>
                  <option value={30}>30 minutes before</option>
                  <option value={60}>60 minutes before</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Quiet Hours Start</label>
                <input
                  type="time"
                  value={profileForm.quietHoursStart}
                  onChange={(e) => setProfileForm((p) => ({ ...p, quietHoursStart: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Quiet Hours End</label>
                <input
                  type="time"
                  value={profileForm.quietHoursEnd}
                  onChange={(e) => setProfileForm((p) => ({ ...p, quietHoursEnd: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            </div>
          </div>

          <button
            type="submit"
            className="px-6 py-2.5 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            Save Profile &amp; Preferences
          </button>
        </form>
      )}

      {/* Printable Receipt Modal */}
      {receiptBooking && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="font-display font-bold text-lg text-slate-900">Elite Study Room Receipt</h3>
                <p className="text-xs text-slate-500 font-mono">Token: {receiptBooking.receiptToken}</p>
              </div>
              <button
                type="button"
                onClick={() => setReceiptBooking(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 no-print cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Booking ID</span>
                <span className="font-mono font-semibold">{receiptBooking.id}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Student</span>
                <span className="font-semibold">{receiptBooking.userName} ({receiptBooking.phone})</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Zone &amp; Seat</span>
                <span className="font-semibold">{receiptBooking.roomName} · {receiptBooking.seatLabel}</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Date &amp; Slot</span>
                <span className="font-mono">{receiptBooking.date} · {receiptBooking.slotLabel} ({receiptBooking.startTime}–{receiptBooking.endTime})</span>
              </div>
              <div className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-500">Payment</span>
                <span className="uppercase font-mono">{receiptBooking.paymentMethod} · {receiptBooking.paymentReference || 'Desk'}</span>
              </div>
              <div className="flex justify-between py-2 text-base font-bold">
                <span>Amount Paid</span>
                <span className="font-mono">Rs.{receiptBooking.amount}</span>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 no-print">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                Print Receipt
              </button>
              <button
                type="button"
                onClick={() => setReceiptBooking(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
