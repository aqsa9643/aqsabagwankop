import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Check,
  Clock,
  Download,
  FileSpreadsheet,
  LayoutGrid,
  Lock,
  LogOut,
  Plus,
  Printer,
  RefreshCw,
  Search,
  Settings,
  Shield,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import type { Booking, DuplicateConflict } from '../types';
import { api, type AdminDashboardResponse, type AdminSeat } from '../lib/api';

interface AdminDashboardViewProps {
  adminToken: string | null;
  adminName: string | null;
  onAdminAuth: (token: string, name: string) => void;
  onAdminLogout: () => void;
  onOpenCloudGuide: () => void;
}

type AdminSection = 'map' | 'conflicts' | 'predictions' | 'bookings' | 'inventory' | 'audit';

function adminSeatClasses(seat: AdminSeat, isSelected: boolean): string {
  if (isSelected) {
    return 'bg-blue-600 text-white border-blue-700 ring-2 ring-blue-300';
  }
  switch (seat.visualState) {
    case 'available':
      return 'bg-emerald-50 text-emerald-900 border-emerald-300 hover:bg-emerald-100';
    case 'occupied':
      return 'bg-rose-50 text-rose-900 border-rose-300 hover:bg-rose-100';
    case 'reserved':
      return 'bg-amber-50 text-amber-900 border-amber-300 hover:bg-amber-100';
    case 'blocked':
    case 'maintenance':
    default:
      return 'bg-slate-200 text-slate-700 border-slate-300 hover:bg-slate-300';
  }
}

export const AdminDashboardView: React.FC<AdminDashboardViewProps> = ({
  adminToken,
  adminName,
  onAdminAuth,
  onAdminLogout,
  onOpenCloudGuide,
}) => {
  const todayIso = new Date().toISOString().slice(0, 10);

  // Auth gate state
  const [authStatus, setAuthStatus] = useState<{ isConfigured: boolean; hasEnvOverride: boolean } | null>(null);
  const [setupName, setSetupName] = useState('Study Center Admin');
  const [passcodeInput, setPasscodeInput] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  // Dashboard state
  const [section, setSection] = useState<AdminSection>('map');
  const [filterDate, setFilterDate] = useState(todayIso);
  const [filterSlotId, setFilterSlotId] = useState('morning');
  const [zoneFilter, setZoneFilter] = useState('all');
  const [selectedSeatId, setSelectedSeatId] = useState<string>('');
  const [dashboard, setDashboard] = useState<AdminDashboardResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [banner, setBanner] = useState<{ type: 'good' | 'bad'; text: string } | null>(null);

  // Seat actions & add seat
  const [seatNoteInput, setSeatNoteInput] = useState('');
  const [showAddSeat, setShowAddSeat] = useState(false);
  const [newSeatRoomId, setNewSeatRoomId] = useState('switch-desk');
  const [newSeatLabel, setNewSeatLabel] = useState('');
  const [newSeatStatus, setNewSeatStatus] = useState<'available' | 'blocked' | 'maintenance'>('available');
  const [newSeatNote, setNewSeatNote] = useState('');

  // Assign seat form inside seat inspector
  const [assignName, setAssignName] = useState('');
  const [assignPhone, setAssignPhone] = useState('');
  const [assignStudentId, setAssignStudentId] = useState('');

  // Conflict reassign target
  const [reassignTargets, setReassignTargets] = useState<Record<string, string>>({});

  // Bookings filter
  const [bookingQuery, setBookingQuery] = useState('');
  const [bookingStatusFilter, setBookingStatusFilter] = useState('');
  const [bookingDateFilter, setBookingDateFilter] = useState('');
  const [bookingRoomFilter, setBookingRoomFilter] = useState('');
  const [receiptBooking, setReceiptBooking] = useState<Booking | null>(null);

  // Inventory forms
  const [roomForm, setRoomForm] = useState({ id: '', name: '', type: '', capacity: 10, price: 120, seatPrefix: 'Z' });
  const [slotForm, setSlotForm] = useState({ id: '', label: '', start: '06:00', end: '10:00' });
  const [offerForm, setOfferForm] = useState({ title: '', roomId: 'switch-desk', slotId: '', discountPercent: 10, startsOn: todayIso, endsOn: '' });

  useEffect(() => {
    if (!adminToken) {
      api.getAdminAuthStatus()
        .then((res) => setAuthStatus({ isConfigured: res.isConfigured, hasEnvOverride: res.hasEnvOverride }))
        .catch(() => setAuthStatus({ isConfigured: false, hasEnvOverride: false }));
    }
  }, [adminToken]);

  const loadDashboard = useCallback(async () => {
    if (!adminToken) return;
    setLoading(true);
    try {
      const data = await api.getAdminDashboard(adminToken, filterDate, filterSlotId || undefined);
      setDashboard(data);
    } catch (err) {
      setBanner({ type: 'bad', text: (err as Error).message });
    } finally {
      setLoading(false);
    }
  }, [adminToken, filterDate, filterSlotId]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleAdminSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (passcodeInput.length < 6) {
      setAuthError('Passcode must be at least 6 characters.');
      return;
    }
    if (passcodeInput !== confirmPasscode) {
      setAuthError('Passcodes do not match.');
      return;
    }
    setAuthBusy(true);
    try {
      const res = await api.setupAdminPasscode(setupName, passcodeInput);
      setPasscodeInput('');
      setConfirmPasscode('');
      onAdminAuth(res.token, res.adminName);
    } catch (err) {
      setAuthError((err as Error).message);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      const res = await api.loginAdmin(passcodeInput);
      setPasscodeInput('');
      onAdminAuth(res.token, res.adminName);
    } catch (err) {
      setAuthError((err as Error).message);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSeatStatusChange = async (seat: AdminSeat, nextStatus: 'available' | 'blocked' | 'maintenance') => {
    if (!adminToken) return;
    if (seat.activeBooking && nextStatus !== 'available') {
      const ok = window.confirm(
        `Seat ${seat.label} currently has an active booking (${seat.activeBooking.userName}). Marking it "${nextStatus}" will flag a conflict until resolved. Continue?`
      );
      if (!ok) return;
    }
    setBanner(null);
    try {
      await api.updateSeat(adminToken, seat.id, { status: nextStatus, note: seatNoteInput });
      setBanner({ type: 'good', text: `Seat ${seat.label} updated to ${nextStatus}.` });
      await loadDashboard();
    } catch (err) {
      setBanner({ type: 'bad', text: (err as Error).message });
    }
  };

  const handleDeleteSeat = async (seatId: string) => {
    if (!adminToken) return;
    if (!window.confirm(`Safely remove seat ${seatId} from inventory?`)) return;
    setBanner(null);
    try {
      await api.deleteSeat(adminToken, seatId);
      setSelectedSeatId('');
      setBanner({ type: 'good', text: `Seat ${seatId} removed.` });
      await loadDashboard();
    } catch (err) {
      setBanner({ type: 'bad', text: (err as Error).message });
    }
  };

  const handleAddSeat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken) return;
    setBanner(null);
    try {
      await api.addSeat(adminToken, {
        roomId: newSeatRoomId,
        label: newSeatLabel,
        status: newSeatStatus,
        note: newSeatNote,
      });
      setNewSeatLabel('');
      setNewSeatNote('');
      setShowAddSeat(false);
      setBanner({ type: 'good', text: `Seat ${newSeatLabel.toUpperCase()} added to layout.` });
      await loadDashboard();
    } catch (err) {
      setBanner({ type: 'bad', text: (err as Error).message });
    }
  };

  const handleAssignSeat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || !selectedSeatId) return;
    setBanner(null);
    try {
      await api.assignSeat(adminToken, {
        seatId: selectedSeatId,
        slotId: filterSlotId || 'morning',
        date: filterDate,
        userName: assignName,
        phone: assignPhone,
        userId: assignStudentId || null,
      });
      setAssignName('');
      setAssignPhone('');
      setAssignStudentId('');
      setBanner({ type: 'good', text: `Seat ${selectedSeatId} assigned successfully.` });
      await loadDashboard();
    } catch (err) {
      setBanner({ type: 'bad', text: (err as Error).message });
    }
  };

  const handleBookingStatus = async (id: string, status: string) => {
    if (!adminToken) return;
    setBanner(null);
    try {
      await api.updateBookingStatus(adminToken, id, status);
      setBanner({ type: 'good', text: `Booking ${id} marked as ${status.replace('_', ' ')}.` });
      await loadDashboard();
    } catch (err) {
      setBanner({ type: 'bad', text: (err as Error).message });
    }
  };

  const handlePaymentUpdate = async (booking: Booking, paymentStatus: string) => {
    if (!adminToken) return;
    setBanner(null);
    try {
      const res = await api.updateBookingPayment(adminToken, booking.id, {
        paymentStatus,
        paymentMethod: booking.paymentMethod,
        paymentReference: booking.paymentReference,
      });
      setBanner({
        type: 'good',
        text: `Payment for ${booking.id} updated to ${paymentStatus}${res.receiptToken ? ` (Token ${res.receiptToken})` : ''}.`,
      });
      await loadDashboard();
    } catch (err) {
      setBanner({ type: 'bad', text: (err as Error).message });
    }
  };

  const handleResolveConflict = async (conflict: DuplicateConflict, action: 'cancel_booking' | 'reassign_seat', bookingId: string) => {
    if (!adminToken) return;
    setBanner(null);
    try {
      const targetSeatId = reassignTargets[conflict.id] || '';
      await api.resolveConflict(adminToken, { action, bookingId, targetSeatId });
      setBanner({ type: 'good', text: `Conflict ${conflict.id} resolved and recorded in audit log.` });
      await loadDashboard();
    } catch (err) {
      setBanner({ type: 'bad', text: (err as Error).message });
    }
  };

  const handleExportCsv = async () => {
    if (!adminToken) return;
    try {
      const res = await fetch('/api/admin/export/csv', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!res.ok) throw new Error('Failed to export CSV.');
      const csvText = await res.text();
      const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `elite-study-bookings-${todayIso}.csv`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      await loadDashboard();
    } catch (err) {
      setBanner({ type: 'bad', text: (err as Error).message });
    }
  };

  // Admin Login / First-Run Setup Gate
  if (!adminToken) {
    return (
      <div className="max-w-md mx-auto px-6 py-16">
        <div className="bg-white border border-slate-200 rounded-xl p-8 shadow-sm">
          <div className="w-11 h-11 rounded-lg bg-slate-900 text-white flex items-center justify-center mb-5">
            <Shield className="w-5 h-5" />
          </div>

          {authStatus && !authStatus.isConfigured ? (
            <>
              <h1 className="font-display text-2xl font-bold text-slate-900">Set Up Admin Passcode</h1>
              <p className="mt-2 text-sm text-slate-600">
                Create the initial administrator passcode for this workspace. Once claimed, only authorized admins can unlock seat controls.
              </p>
              {authError && (
                <div className="mt-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">{authError}</div>
              )}
              <form onSubmit={handleAdminSetup} className="mt-6 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Admin Display Name</label>
                  <input
                    type="text"
                    required
                    value={setupName}
                    onChange={(e) => setSetupName(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">New Admin Passcode (min 6 chars)</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={passcodeInput}
                    onChange={(e) => setPasscodeInput(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Confirm Passcode</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={confirmPasscode}
                    onChange={(e) => setConfirmPasscode(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-3 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-sm font-semibold cursor-pointer"
                >
                  {authBusy ? 'Claiming Admin Access...' : 'Claim Admin Access & Open Dashboard'}
                </button>
              </form>
            </>
          ) : (
            <>
              <h1 className="font-display text-2xl font-bold text-slate-900">Admin Control Sign In</h1>
              <p className="mt-2 text-sm text-slate-600">
                Enter your administrator passcode to monitor seats, resolve booking conflicts, and verify payments.
              </p>
              {authError && (
                <div className="mt-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">{authError}</div>
              )}
              <form onSubmit={handleAdminLogin} className="mt-6 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Administrator Passcode</label>
                  <input
                    type="password"
                    required
                    value={passcodeInput}
                    onChange={(e) => setPasscodeInput(e.target.value)}
                    placeholder="Enter admin passcode"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full py-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold cursor-pointer"
                >
                  {authBusy ? 'Verifying...' : 'Unlock Admin Dashboard'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    );
  }

  const ov = dashboard?.analytics.overview;
  const seats = dashboard?.seats || [];
  const filteredSeats = zoneFilter === 'all' ? seats : seats.filter((s) => s.roomId === zoneFilter);
  const selectedSeat = seats.find((s) => s.id === selectedSeatId) || null;
  const availableSeatsList = seats.filter((s) => s.visualState === 'available');
  const conflicts = dashboard?.conflicts || [];
  const analytics = dashboard?.analytics;

  const filteredBookings = (dashboard?.bookings || []).filter((b) => {
    const q = bookingQuery.trim().toLowerCase();
    const hay = `${b.id} ${b.userName} ${b.phone} ${b.email} ${b.roomName} ${b.seatLabel}`.toLowerCase();
    return (
      (!q || hay.includes(q)) &&
      (!bookingStatusFilter || b.status === bookingStatusFilter) &&
      (!bookingDateFilter || b.date === bookingDateFilter) &&
      (!bookingRoomFilter || b.roomId === bookingRoomFilter)
    );
  });

  const maxPeakCount = Math.max(...(analytics?.peakHours.map((h) => h.count) || [1]), 1);
  const maxWeeklyCount = Math.max(...(analytics?.weeklyUsage.map((w) => w.bookings) || [1]), 1);

  return (
    <div className="max-w-[1440px] mx-auto px-6 py-6">
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* 240px Sidebar Navigation */}
        <aside className="lg:col-span-3 xl:col-span-2 bg-white border border-slate-200 rounded-xl p-4 space-y-2">
          <div className="px-2 pb-3 border-b border-slate-200">
            <p className="font-display font-bold text-sm text-slate-900 truncate">{adminName || 'Admin'}</p>
            <p className="text-xs text-slate-500 mt-0.5">Seat &amp; Operations Hub</p>
          </div>

          <nav className="space-y-1 pt-1">
            {[
              { id: 'map' as const, label: 'Seat Layout & Map', icon: LayoutGrid },
              { id: 'conflicts' as const, label: `Conflict Alerts (${conflicts.length})`, icon: AlertTriangle },
              { id: 'predictions' as const, label: 'Forecast & Charts', icon: BarChart3 },
              { id: 'bookings' as const, label: 'Bookings & Payments', icon: FileSpreadsheet },
              { id: 'inventory' as const, label: 'Rooms, Slots & Offers', icon: Settings },
              { id: 'audit' as const, label: 'Audit Log', icon: Clock },
            ].map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    active ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="pt-3 border-t border-slate-200 space-y-2">
            <button
              type="button"
              onClick={onOpenCloudGuide}
              className="w-full py-2 px-3 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cloud &amp; Python API Docs
            </button>
            <button
              type="button"
              onClick={onAdminLogout}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border border-rose-200 text-xs font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Lock Admin
            </button>
          </div>
        </aside>

        {/* Main Workspace */}
        <div className="lg:col-span-9 xl:col-span-10 space-y-6">
          {/* Header & Controls */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-slate-500">Admin Console / {section.toUpperCase()}</p>
              <h1 className="font-display text-2xl font-bold text-slate-900 mt-0.5">
                Smart Seat Management &amp; Occupancy
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <input
                type="date"
                value={filterDate}
                onChange={(e) => setFilterDate(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono"
              />
              <select
                value={filterSlotId}
                onChange={(e) => setFilterSlotId(e.target.value)}
                className="px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
              >
                <option value="">All Slots Overlap</option>
                {(dashboard?.slots || []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label} ({s.start}–{s.end})
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export CSV
              </button>
              <button
                type="button"
                onClick={loadDashboard}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
          </div>

          {banner && (
            <div
              className={`p-4 rounded-xl border text-sm font-medium ${
                banner.type === 'good'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              {banner.text}
            </div>
          )}

          {/* Live DB Seat Overview KPI Strip */}
          {ov && (
            <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-3">
              <div className="p-4 rounded-xl bg-white border border-slate-200">
                <p className="text-xs text-slate-500">Total Seats</p>
                <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-900">{ov.totalSeats}</p>
              </div>
              <div className="p-4 rounded-xl bg-white border border-slate-200">
                <p className="text-xs text-slate-500">Available</p>
                <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-emerald-700">{ov.availableSeats}</p>
              </div>
              <div className="p-4 rounded-xl bg-white border border-slate-200">
                <p className="text-xs text-slate-500">Occupied</p>
                <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-rose-700">{ov.occupiedSeats}</p>
              </div>
              <div className="p-4 rounded-xl bg-white border border-slate-200">
                <p className="text-xs text-slate-500">Reserved</p>
                <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-amber-700">{ov.reservedSeats}</p>
              </div>
              <div className="p-4 rounded-xl bg-white border border-slate-200">
                <p className="text-xs text-slate-500">Blocked</p>
                <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-700">{ov.blockedSeats}</p>
              </div>
              <div className="p-4 rounded-xl bg-white border border-slate-200">
                <p className="text-xs text-slate-500">Maintenance</p>
                <p className="mt-1 text-2xl font-bold font-mono tabular-nums text-slate-700">{ov.maintenanceSeats}</p>
              </div>
              <button
                type="button"
                onClick={() => setSection('conflicts')}
                className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                  ov.duplicateAlerts > 0
                    ? 'bg-rose-50 border-rose-300 hover:bg-rose-100'
                    : 'bg-white border-slate-200 hover:bg-slate-50'
                }`}
              >
                <p className="text-xs text-slate-600">Duplicate Alerts</p>
                <p className={`mt-1 text-2xl font-bold font-mono tabular-nums ${ov.duplicateAlerts > 0 ? 'text-rose-700' : 'text-emerald-700'}`}>
                  {ov.duplicateAlerts}
                </p>
              </button>
            </div>
          )}

          {/* SECTION 1: VISUAL SEAT LAYOUT & INSPECTOR */}
          {section === 'map' && (
            <div className="grid xl:grid-cols-12 gap-6 items-start">
              <div className="xl:col-span-8 bg-white border border-slate-200 rounded-xl p-6">
                <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                  <div className="flex flex-wrap items-center gap-1.5 p-1 bg-slate-100 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setZoneFilter('all')}
                      className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                        zoneFilter === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      All Zones
                    </button>
                    {(dashboard?.rooms || []).map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setZoneFilter(r.id)}
                        className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                          zoneFilter === r.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                        }`}
                      >
                        {r.name}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowAddSeat((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Seat
                  </button>
                </div>

                {showAddSeat && (
                  <form onSubmit={handleAddSeat} className="mb-5 p-4 rounded-xl bg-slate-50 border border-slate-200 grid sm:grid-cols-4 gap-3 items-end">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Zone</label>
                      <select
                        value={newSeatRoomId}
                        onChange={(e) => setNewSeatRoomId(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                      >
                        {(dashboard?.rooms || []).map((r) => (
                          <option key={r.id} value={r.id}>{r.name}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Unique Seat ID</label>
                      <input
                        type="text"
                        required
                        value={newSeatLabel}
                        onChange={(e) => setNewSeatLabel(e.target.value)}
                        placeholder="e.g. A11"
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs font-mono uppercase"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">Initial State</label>
                      <select
                        value={newSeatStatus}
                        onChange={(e) => setNewSeatStatus(e.target.value as 'available' | 'blocked' | 'maintenance')}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                      >
                        <option value="available">Available</option>
                        <option value="blocked">Blocked</option>
                        <option value="maintenance">Maintenance</option>
                      </select>
                    </div>
                    <button type="submit" className="px-4 py-2 rounded-lg bg-indigo-700 text-white text-xs font-semibold cursor-pointer">
                      Save Seat
                    </button>
                  </form>
                )}

                {/* Legend */}
                <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600 pb-4 mb-5 border-b border-slate-200">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3.5 h-3.5 rounded bg-emerald-100 border border-emerald-400" />
                    Green: Available
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3.5 h-3.5 rounded bg-rose-100 border border-rose-400" />
                    Red: Occupied
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3.5 h-3.5 rounded bg-amber-100 border border-amber-400" />
                    Yellow: Reserved
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3.5 h-3.5 rounded bg-slate-300 border border-slate-400" />
                    Grey: Maintenance / Blocked
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3.5 h-3.5 rounded bg-blue-600 border border-blue-700" />
                    Blue: Selected
                  </span>
                </div>

                {/* Seat Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-3">
                  {filteredSeats.map((seat) => {
                    const isSelected = selectedSeatId === seat.id;
                    return (
                      <button
                        key={seat.id}
                        type="button"
                        onClick={() => {
                          setSelectedSeatId(seat.id);
                          setSeatNoteInput(seat.note || '');
                        }}
                        className={`p-3 rounded-lg border text-left transition-colors cursor-pointer ${adminSeatClasses(seat, isSelected)}`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono tabular-nums font-bold text-sm">{seat.label}</span>
                          <span className="text-[10px] font-semibold uppercase">{isSelected ? 'selected' : seat.visualState}</span>
                        </div>
                        <p className="mt-1 text-[11px] truncate opacity-85">
                          {seat.activeBooking ? seat.activeBooking.userName : seat.status !== 'available' ? (seat.note || seat.status) : 'Open'}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Seat Inspector Panel */}
              <div className="xl:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                {selectedSeat ? (
                  <>
                    <div className="flex items-start justify-between gap-3 border-b border-slate-200 pb-4">
                      <div>
                        <p className="text-xs text-slate-500">Seat Inspector</p>
                        <h2 className="font-display text-2xl font-bold font-mono text-slate-900">
                          {selectedSeat.label}
                        </h2>
                        <p className="text-xs text-slate-600 mt-0.5 capitalize">
                          Zone: {dashboard?.rooms.find((r) => r.id === selectedSeat.roomId)?.name || selectedSeat.roomId} · Status: {selectedSeat.visualState}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteSeat(selectedSeat.id)}
                        title="Safely delete seat"
                        className="p-2 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    {/* Occupant Details */}
                    {selectedSeat.activeBooking ? (
                      <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2 text-xs">
                        <p className="font-semibold text-slate-900 text-sm">Current Slot Allocation</p>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Student Name</span>
                          <span className="font-semibold text-slate-900">{selectedSeat.activeBooking.userName}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Student ID</span>
                          <span className="font-mono text-slate-900">{selectedSeat.activeBooking.userId || 'Walk-in'}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Booking Date</span>
                          <span className="font-mono">{selectedSeat.activeBooking.date}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Start – End Time</span>
                          <span className="font-mono">{selectedSeat.activeBooking.startTime} – {selectedSeat.activeBooking.endTime}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Booking Status</span>
                          <span className="uppercase font-semibold">{selectedSeat.activeBooking.status.replace('_', ' ')}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-500">Payment Status</span>
                          <span className="uppercase font-semibold">{selectedSeat.activeBooking.paymentStatus} (Rs.{selectedSeat.activeBooking.amount})</span>
                        </div>

                        <div className="pt-3 flex flex-wrap gap-2">
                          {selectedSeat.activeBooking.status === 'pending' && (
                            <button
                              type="button"
                              onClick={() => handleBookingStatus(selectedSeat.activeBooking!.id, 'approved')}
                              className="px-3 py-1.5 rounded-md bg-emerald-700 text-white font-semibold cursor-pointer"
                            >
                              Approve
                            </button>
                          )}
                          {selectedSeat.activeBooking.status === 'approved' && (
                            <button
                              type="button"
                              onClick={() => handleBookingStatus(selectedSeat.activeBooking!.id, 'checked_in')}
                              className="px-3 py-1.5 rounded-md bg-indigo-700 text-white font-semibold cursor-pointer"
                            >
                              Mark Checked In
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleBookingStatus(selectedSeat.activeBooking!.id, 'cancelled')}
                            className="px-3 py-1.5 rounded-md border border-rose-200 text-rose-700 bg-white font-semibold cursor-pointer"
                          >
                            Cancel Booking
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600">
                        No active booking on {selectedSeat.label} for {filterDate}.
                      </div>
                    )}

                    {/* Change Seat Operational State */}
                    <div className="space-y-3 pt-2 border-t border-slate-200">
                      <p className="text-xs font-semibold text-slate-900">Change Seat Status</p>
                      <input
                        type="text"
                        value={seatNoteInput}
                        onChange={(e) => setSeatNoteInput(e.target.value)}
                        placeholder="Maintenance / block note (optional)"
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                      />
                      <div className="grid grid-cols-3 gap-2">
                        <button
                          type="button"
                          onClick={() => handleSeatStatusChange(selectedSeat, 'available')}
                          className="py-2 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-semibold hover:bg-emerald-100 cursor-pointer"
                        >
                          Available
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSeatStatusChange(selectedSeat, 'blocked')}
                          className="py-2 rounded-lg bg-slate-100 border border-slate-300 text-slate-800 text-xs font-semibold hover:bg-slate-200 cursor-pointer"
                        >
                          Block
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSeatStatusChange(selectedSeat, 'maintenance')}
                          className="py-2 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-xs font-semibold hover:bg-amber-100 cursor-pointer"
                        >
                          Maintenance
                        </button>
                      </div>
                    </div>

                    {/* Direct Admin Assignment */}
                    {!selectedSeat.activeBooking && selectedSeat.status === 'available' && (
                      <form onSubmit={handleAssignSeat} className="space-y-3 pt-4 border-t border-slate-200">
                        <p className="text-xs font-semibold text-slate-900">Assign Seat to Student</p>
                        <select
                          value={assignStudentId}
                          onChange={(e) => {
                            const st = dashboard?.students.find((u) => u.id === e.target.value);
                            setAssignStudentId(e.target.value);
                            if (st) {
                              setAssignName(st.fullName);
                              setAssignPhone(st.phone);
                            }
                          }}
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                        >
                          <option value="">Select registered student (or enter manually)</option>
                          {(dashboard?.students || []).map((st) => (
                            <option key={st.id} value={st.id}>
                              {st.fullName} · {st.phone}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          required
                          value={assignName}
                          onChange={(e) => setAssignName(e.target.value)}
                          placeholder="Student full name"
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                        />
                        <input
                          type="tel"
                          required
                          value={assignPhone}
                          onChange={(e) => setAssignPhone(e.target.value)}
                          placeholder="10-digit phone"
                          className="w-full px-3 py-2 rounded-lg border border-slate-300 text-xs"
                        />
                        <button
                          type="submit"
                          className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold cursor-pointer"
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          Assign {selectedSeat.label} ({filterSlotId || 'morning'})
                        </button>
                      </form>
                    )}
                  </>
                ) : (
                  <div className="py-12 text-center text-sm text-slate-500">
                    Click any seat on the visual layout to inspect student details, change seat state, or assign a booking.
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SECTION 2: DUPLICATE & CONFLICT DETECTION */}
          {section === 'conflicts' && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Duplicate &amp; Overlapping Booking Detection
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Real-time audit of overlapping seat time slots, multi-seat student holds, duplicate records, and maintenance conflicts. New double-bookings are blocked atomically via SQLite transactions.
                </p>
              </div>

              {conflicts.length === 0 ? (
                <div className="p-8 text-center rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-900">
                  <Check className="w-6 h-6 mx-auto mb-2" />
                  <p className="font-semibold text-sm">Zero active seat or duplicate conflicts detected.</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {conflicts.map((c) => (
                    <div key={c.id} className="p-5 rounded-xl border border-rose-200 bg-rose-50/40 space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="font-display font-bold text-slate-900">
                            Seat <span className="font-mono text-rose-700">{c.seatLabel}</span> · {c.type.replace(/_/g, ' ').toUpperCase()}
                          </p>
                          <p className="text-xs text-slate-600 mt-1 font-mono">
                            Date: {c.date} · Times: {c.timeRange} · Booking IDs: {c.bookingIds.join(', ')}
                          </p>
                        </div>
                        <span className="text-xs font-bold uppercase text-rose-700">{c.severity} priority</span>
                      </div>

                      <p className="text-sm text-slate-800">{c.description}</p>
                      <p className="text-xs text-slate-600">
                        <strong>Students:</strong> {c.studentNames.join(', ')} · <strong>Suggested Resolution:</strong> {c.suggestedResolution}
                      </p>

                      <div className="pt-2 flex flex-wrap items-center gap-2">
                        {c.bookingIds.map((bkId) => (
                          <button
                            key={bkId}
                            type="button"
                            onClick={() => handleResolveConflict(c, 'cancel_booking', bkId)}
                            className="px-3 py-1.5 rounded-lg border border-rose-300 bg-white hover:bg-rose-50 text-rose-800 text-xs font-semibold cursor-pointer"
                          >
                            Cancel {bkId}
                          </button>
                        ))}
                        {availableSeatsList.length > 0 && c.bookingIds[1] && (
                          <div className="flex items-center gap-2 ml-auto">
                            <select
                              value={reassignTargets[c.id] || ''}
                              onChange={(e) => setReassignTargets((p) => ({ ...p, [c.id]: e.target.value }))}
                              className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white font-mono"
                            >
                              <option value="">Reassign {c.bookingIds[1]} to...</option>
                              {availableSeatsList.map((as) => (
                                <option key={as.id} value={as.id}>{as.label}</option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => handleResolveConflict(c, 'reassign_seat', c.bookingIds[1])}
                              className="px-3 py-1.5 rounded-lg bg-indigo-700 text-white text-xs font-semibold cursor-pointer"
                            >
                              Reassign
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* SECTION 3: SMART SEAT AVAILABILITY PREDICTIONS & CHARTS */}
          {section === 'predictions' && analytics && (
            <div className="space-y-6">
              <div className="p-4 rounded-xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-900">
                <strong>Statistical Forecast Notice:</strong> {analytics.modelNotice}
              </div>

              {/* Charts Row */}
              <div className="grid lg:grid-cols-2 gap-6">
                {/* Peak Booking Hours */}
                <div className="bg-white border border-slate-200 rounded-xl p-6">
                  <h2 className="font-display text-base font-bold text-slate-900">Peak Booking Hours</h2>
                  <p className="text-xs text-slate-500 mb-5">Hourly seat demand across all recorded bookings</p>
                  <div className="h-48 flex items-end gap-1.5 pt-4 border-b border-slate-200">
                    {analytics.peakHours.map((h) => {
                      const pct = Math.max(6, Math.round((h.count / maxPeakCount) * 100));
                      return (
                        <div key={h.hour} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                          <span className="text-[10px] font-mono text-slate-500">{h.count}</span>
                          <div
                            className="w-full rounded-t bg-indigo-600 transition-all"
                            style={{ height: `${pct}%` }}
                            title={`${h.hour}: ${h.count} bookings`}
                          />
                        </div>
                      );
                    })}
                  </div>
                  <div className="flex justify-between text-[10px] font-mono text-slate-500 mt-2">
                    <span>06:00</span>
                    <span>12:00</span>
                    <span>18:00</span>
                    <span>21:00</span>
                  </div>
                </div>

                {/* Weekly Occupancy */}
                <div className="bg-white border border-slate-200 rounded-xl p-6">
                  <h2 className="font-display text-base font-bold text-slate-900">Weekly Usage Distribution</h2>
                  <p className="text-xs text-slate-500 mb-5">Peak occupancy days based on historical weekday records</p>
                  <div className="h-48 flex items-end gap-3 pt-4 border-b border-slate-200">
                    {analytics.weeklyUsage.map((w) => {
                      const pct = Math.max(8, Math.round((w.bookings / maxWeeklyCount) * 100));
                      return (
                        <div key={w.day} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                          <span className="text-[10px] font-mono text-slate-600">{w.bookings}</span>
                          <div
                            className="w-full rounded-t bg-slate-900 transition-all"
                            style={{ height: `${pct}%` }}
                          />
                          <span className="text-[11px] font-semibold text-slate-700">{w.day}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Confirmed vs Predicted Availability by Slot */}
              <div className="bg-white border border-slate-200 rounded-xl p-6">
                <h2 className="font-display text-base font-bold text-slate-900">
                  Confirmed Availability vs. Predicted Availability by Time Slot ({filterDate})
                </h2>
                <p className="text-xs text-slate-500 mt-0.5 mb-4">
                  Live confirmed open seats compared against statistical historical demand forecasts.
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-slate-200 text-slate-500">
                      <tr>
                        <th className="py-2.5 pr-4">Time Slot</th>
                        <th className="py-2.5 px-4">Window</th>
                        <th className="py-2.5 px-4 text-right">Confirmed Open (Live)</th>
                        <th className="py-2.5 px-4 text-right">Predicted Open (Forecast)</th>
                        <th className="py-2.5 pl-4 text-right">Historical Demand</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {analytics.expectedAvailabilityBySlot.map((row) => (
                        <tr key={row.slotId} className="hover:bg-slate-50">
                          <td className="py-3 pr-4 font-semibold text-slate-900">{row.label}</td>
                          <td className="py-3 px-4 font-mono tabular-nums text-slate-600">{row.timeRange}</td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums font-bold text-emerald-700">
                            {row.confirmedAvailable} / {row.totalSeats}
                          </td>
                          <td className="py-3 px-4 text-right font-mono tabular-nums text-indigo-700 font-semibold">
                            ~{row.predictedAvailable} seats
                          </td>
                          <td className="py-3 pl-4 text-right font-mono tabular-nums text-slate-700">
                            {row.historicalDemandPct}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Seat Popularity, Cancellations & Likely Available */}
              <div className="grid md:grid-cols-3 gap-6">
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <h3 className="font-display font-bold text-sm text-slate-900 mb-3">Most Popular Seats</h3>
                  <div className="space-y-2.5 text-xs">
                    {analytics.seatPopularity.slice(0, 6).map((s) => (
                      <div key={s.seatId} className="flex items-center justify-between py-1 border-b border-slate-100">
                        <span>
                          <strong className="font-mono">{s.seatId}</strong> · {s.roomName}
                        </span>
                        <span className="font-mono tabular-nums font-semibold text-slate-900">{s.totalBookings} bookings</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <h3 className="font-display font-bold text-sm text-slate-900 mb-3">Frequently Cancelled Seats</h3>
                  <div className="space-y-2.5 text-xs">
                    {analytics.frequentlyCancelledSeats.length === 0 ? (
                      <p className="text-slate-500">No cancellations recorded yet.</p>
                    ) : (
                      analytics.frequentlyCancelledSeats.map((s) => (
                        <div key={s.seatId} className="flex items-center justify-between py-1 border-b border-slate-100">
                          <span>
                            <strong className="font-mono">{s.seatId}</strong> · {s.roomName}
                          </span>
                          <span className="font-mono tabular-nums font-semibold text-amber-700">{s.cancellationRate}% cancel</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <h3 className="font-display font-bold text-sm text-slate-900 mb-3">Seats Likely Available</h3>
                  <div className="space-y-2.5 text-xs">
                    {analytics.seatsLikelyAvailable.map((s) => (
                      <div key={s.seatId} className="flex items-center justify-between py-1 border-b border-slate-100">
                        <span>
                          <strong className="font-mono">{s.seatId}</strong> · {s.roomName}
                        </span>
                        <span className="text-emerald-700 font-semibold">{s.forecastLabel}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SECTION 4: BOOKINGS & PAYMENTS */}
          {section === 'bookings' && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-display text-lg font-bold text-slate-900">
                  All Bookings &amp; Payment Verification ({filteredBookings.length})
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={bookingQuery}
                      onChange={(e) => setBookingQuery(e.target.value)}
                      placeholder="Search student, seat, ID..."
                      className="pl-8 pr-3 py-2 rounded-lg border border-slate-300 text-xs w-52"
                    />
                  </div>
                  <input
                    type="date"
                    value={bookingDateFilter}
                    onChange={(e) => setBookingDateFilter(e.target.value)}
                    className="px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-mono"
                  />
                  <select
                    value={bookingRoomFilter}
                    onChange={(e) => setBookingRoomFilter(e.target.value)}
                    className="px-2.5 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                  >
                    <option value="">All Zones</option>
                    {(dashboard?.rooms || []).map((r) => (
                      <option key={r.id} value={r.id}>{r.name}</option>
                    ))}
                  </select>
                  <select
                    value={bookingStatusFilter}
                    onChange={(e) => setBookingStatusFilter(e.target.value)}
                    className="px-2.5 py-2 rounded-lg border border-slate-300 text-xs bg-white"
                  >
                    <option value="">All Status</option>
                    <option value="pending">Pending</option>
                    <option value="approved">Approved</option>
                    <option value="checked_in">Checked In</option>
                    <option value="completed">Completed</option>
                    <option value="rejected">Rejected</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
              </div>

              <div className="space-y-3">
                {filteredBookings.map((b) => (
                  <div key={b.id} className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div>
                        <p className="font-semibold text-sm text-slate-900">
                          {b.userName} · {b.roomName} · <span className="font-mono text-indigo-700">{b.seatLabel}</span>
                        </p>
                        <p className="text-xs text-slate-500 font-mono mt-0.5">
                          {b.id} · {b.date} · {b.slotLabel} ({b.startTime}–{b.endTime}) · {b.phone}
                        </p>
                        <p className="text-xs text-slate-600 mt-1 font-mono">
                          Rs.{b.amount} · {b.paymentMethod.toUpperCase()} · Ref: {b.paymentReference || 'none'} · Payment: {b.paymentStatus.toUpperCase()}
                          {b.receiptToken ? ` · Token ${b.receiptToken}` : ''}
                        </p>
                      </div>
                      <span className="text-xs font-bold uppercase text-slate-800">{b.status.replace('_', ' ')}</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <button type="button" onClick={() => handleBookingStatus(b.id, 'approved')} className="px-2.5 py-1.5 rounded-md bg-emerald-700 text-white font-semibold cursor-pointer">Approve</button>
                      <button type="button" onClick={() => handleBookingStatus(b.id, 'checked_in')} className="px-2.5 py-1.5 rounded-md bg-indigo-700 text-white font-semibold cursor-pointer">Check In</button>
                      <button type="button" onClick={() => handleBookingStatus(b.id, 'rejected')} className="px-2.5 py-1.5 rounded-md border border-rose-200 text-rose-700 bg-white font-semibold cursor-pointer">Reject</button>
                      <button type="button" onClick={() => handleBookingStatus(b.id, 'cancelled')} className="px-2.5 py-1.5 rounded-md border border-slate-300 bg-white text-slate-700 font-semibold cursor-pointer">Cancel</button>

                      <span className="mx-1 text-slate-300">|</span>

                      <button type="button" onClick={() => handlePaymentUpdate(b, 'paid')} className="px-2.5 py-1.5 rounded-md bg-slate-900 text-white font-semibold cursor-pointer">Mark Paid</button>
                      <button type="button" onClick={() => handlePaymentUpdate(b, 'refunded')} className="px-2.5 py-1.5 rounded-md border border-slate-300 bg-white text-slate-700 font-semibold cursor-pointer">Refund</button>
                      {b.paymentStatus === 'paid' && (
                        <button type="button" onClick={() => setReceiptBooking(b)} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-300 bg-white text-slate-900 font-semibold cursor-pointer">
                          <Printer className="w-3 h-3" /> Receipt
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* SECTION 5: ROOMS, SLOTS & OFFERS */}
          {section === 'inventory' && (
            <div className="grid lg:grid-cols-2 gap-6">
              {/* Rooms */}
              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-bold text-slate-900">Study Zones</h2>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!adminToken) return;
                      await api.seedDefaults(adminToken);
                      setBanner({ type: 'good', text: 'Default zones, slots, and seats verified.' });
                      await loadDashboard();
                    }}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold cursor-pointer"
                  >
                    Restore Defaults
                  </button>
                </div>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!adminToken) return;
                    await api.saveRoom(adminToken, roomForm);
                    setRoomForm({ id: '', name: '', type: '', capacity: 10, price: 120, seatPrefix: 'Z' });
                    await loadDashboard();
                  }}
                  className="grid grid-cols-2 gap-2.5 p-3.5 rounded-lg bg-slate-50 border border-slate-200"
                >
                  <input required placeholder="Zone Name" value={roomForm.name} onChange={(e) => setRoomForm((p) => ({ ...p, name: e.target.value }))} className="px-3 py-2 rounded border border-slate-300 text-xs" />
                  <input required placeholder="Type" value={roomForm.type} onChange={(e) => setRoomForm((p) => ({ ...p, type: e.target.value }))} className="px-3 py-2 rounded border border-slate-300 text-xs" />
                  <input type="number" min={1} required placeholder="Capacity" value={roomForm.capacity} onChange={(e) => setRoomForm((p) => ({ ...p, capacity: Number(e.target.value) }))} className="px-3 py-2 rounded border border-slate-300 text-xs" />
                  <input type="number" min={0} required placeholder="Price Rs." value={roomForm.price} onChange={(e) => setRoomForm((p) => ({ ...p, price: Number(e.target.value) }))} className="px-3 py-2 rounded border border-slate-300 text-xs" />
                  <button type="submit" className="col-span-2 py-2 rounded-lg bg-indigo-700 text-white text-xs font-semibold cursor-pointer">Save Room Zone</button>
                </form>

                <div className="space-y-2">
                  {(dashboard?.rooms || []).map((r) => (
                    <div key={r.id} className="flex items-center justify-between p-3 rounded-lg border border-slate-200 text-xs">
                      <div>
                        <p className="font-semibold text-slate-900">{r.name}</p>
                        <p className="text-slate-500">{r.type} · Cap {r.capacity} · Rs.{r.price}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setRoomForm({ id: r.id, name: r.name, type: r.type, capacity: r.capacity, price: r.price, seatPrefix: r.seatPrefix })}
                        className="px-2.5 py-1 rounded border border-slate-300 font-semibold cursor-pointer"
                      >
                        Edit
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Slots & Offers */}
              <div className="space-y-6">
                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                  <h2 className="font-display text-base font-bold text-slate-900">Time Slots</h2>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!adminToken) return;
                      await api.saveSlot(adminToken, slotForm);
                      setSlotForm({ id: '', label: '', start: '06:00', end: '10:00' });
                      await loadDashboard();
                    }}
                    className="grid grid-cols-3 gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200"
                  >
                    <input required placeholder="Slot Label" value={slotForm.label} onChange={(e) => setSlotForm((p) => ({ ...p, label: e.target.value }))} className="px-2.5 py-2 rounded border border-slate-300 text-xs" />
                    <input type="time" required value={slotForm.start} onChange={(e) => setSlotForm((p) => ({ ...p, start: e.target.value }))} className="px-2.5 py-2 rounded border border-slate-300 text-xs" />
                    <input type="time" required value={slotForm.end} onChange={(e) => setSlotForm((p) => ({ ...p, end: e.target.value }))} className="px-2.5 py-2 rounded border border-slate-300 text-xs" />
                    <button type="submit" className="col-span-3 py-2 rounded-lg bg-indigo-700 text-white text-xs font-semibold cursor-pointer">Save Time Slot</button>
                  </form>
                  <div className="space-y-2">
                    {(dashboard?.slots || []).map((s) => (
                      <div key={s.id} className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 text-xs">
                        <span className="font-semibold">{s.label} · <span className="font-mono">{s.start}–{s.end}</span></span>
                        <button type="button" onClick={() => setSlotForm({ id: s.id, label: s.label, start: s.start, end: s.end })} className="px-2 py-1 rounded border border-slate-300 cursor-pointer">Edit</button>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                  <h2 className="font-display text-base font-bold text-slate-900">Promotional Seat Offers</h2>
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (!adminToken) return;
                      await api.createOffer(adminToken, offerForm);
                      setOfferForm({ title: '', roomId: 'switch-desk', slotId: '', discountPercent: 10, startsOn: todayIso, endsOn: '' });
                      await loadDashboard();
                    }}
                    className="grid grid-cols-2 gap-2 p-3 rounded-lg bg-slate-50 border border-slate-200"
                  >
                    <input required placeholder="Offer title" value={offerForm.title} onChange={(e) => setOfferForm((p) => ({ ...p, title: e.target.value }))} className="col-span-2 px-3 py-2 rounded border border-slate-300 text-xs" />
                    <select value={offerForm.roomId} onChange={(e) => setOfferForm((p) => ({ ...p, roomId: e.target.value }))} className="px-2.5 py-2 rounded border border-slate-300 text-xs bg-white">
                      {(dashboard?.rooms || []).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                    </select>
                    <input type="number" min={1} max={100} required placeholder="Discount %" value={offerForm.discountPercent} onChange={(e) => setOfferForm((p) => ({ ...p, discountPercent: Number(e.target.value) }))} className="px-2.5 py-2 rounded border border-slate-300 text-xs" />
                    <button type="submit" className="col-span-2 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer">Create Offer</button>
                  </form>
                  <div className="space-y-2">
                    {(dashboard?.offers || []).map((o) => (
                      <div key={o.id} className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 text-xs">
                        <span>{o.title} · <strong className="font-mono">{o.discountPercent}% off</strong> ({o.roomId})</span>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!adminToken) return;
                            await api.deleteOffer(adminToken, o.id);
                            await loadDashboard();
                          }}
                          className="text-rose-700 font-semibold cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SECTION 6: AUDIT LOG */}
          {section === 'audit' && (
            <div className="bg-white border border-slate-200 rounded-xl p-6">
              <div className="flex items-center gap-2 mb-4">
                <Lock className="w-4 h-4 text-indigo-700" />
                <h2 className="font-display text-lg font-bold text-slate-900">Administrator Action Audit Log</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 text-slate-500">
                    <tr>
                      <th className="py-2.5 pr-4">Timestamp</th>
                      <th className="py-2.5 px-4">Actor</th>
                      <th className="py-2.5 px-4">Action</th>
                      <th className="py-2.5 px-4">Target</th>
                      <th className="py-2.5 pl-4">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(dashboard?.auditLogs || []).map((log) => (
                      <tr key={log.id} className="hover:bg-slate-50">
                        <td className="py-2.5 pr-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                          {new Date(log.createdAt).toLocaleString()}
                        </td>
                        <td className="py-2.5 px-4 font-semibold text-slate-800">{log.actor}</td>
                        <td className="py-2.5 px-4 font-mono text-indigo-700">{log.action}</td>
                        <td className="py-2.5 px-4 font-mono text-slate-600">{log.targetId}</td>
                        <td className="py-2.5 pl-4 text-slate-700">{log.details}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Printable Receipt Modal */}
      {receiptBooking && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <h3 className="font-display font-bold text-lg text-slate-900">Payment Receipt</h3>
                <p className="text-xs text-slate-500 font-mono">Token: {receiptBooking.receiptToken}</p>
              </div>
              <button type="button" onClick={() => setReceiptBooking(null)} className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 no-print cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between py-1 border-b border-slate-100"><span className="text-slate-500">Booking ID</span><span className="font-mono font-semibold">{receiptBooking.id}</span></div>
              <div className="flex justify-between py-1 border-b border-slate-100"><span className="text-slate-500">Student</span><span className="font-semibold">{receiptBooking.userName} ({receiptBooking.phone})</span></div>
              <div className="flex justify-between py-1 border-b border-slate-100"><span className="text-slate-500">Seat</span><span className="font-semibold">{receiptBooking.roomName} · {receiptBooking.seatLabel}</span></div>
              <div className="flex justify-between py-1 border-b border-slate-100"><span className="text-slate-500">Date &amp; Slot</span><span className="font-mono">{receiptBooking.date} · {receiptBooking.slotLabel}</span></div>
              <div className="flex justify-between py-2 text-base font-bold"><span>Amount Paid</span><span className="font-mono">Rs.{receiptBooking.amount}</span></div>
            </div>
            <div className="flex justify-end gap-2 pt-2 no-print">
              <button type="button" onClick={() => window.print()} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-700 text-white text-xs font-semibold cursor-pointer">
                <Printer className="w-3.5 h-3.5" /> Print Receipt
              </button>
              <button type="button" onClick={() => setReceiptBooking(null)} className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold cursor-pointer">Close</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
