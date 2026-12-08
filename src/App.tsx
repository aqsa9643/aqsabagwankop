import { useCallback, useEffect, useState } from 'react';
import type { UserProfile } from './types';
import { api, type PublicOverviewResponse } from './lib/api';
import { LandingView } from './components/LandingView';
import { StudentPortalView } from './components/StudentPortalView';
import { AdminDashboardView } from './components/AdminDashboardView';
import { AiStudyChatbot } from './components/AiStudyChatbot';
import { CloudGuideModal } from './components/CloudGuideModal';

type AppView = 'landing' | 'student' | 'admin';

export default function App() {
  const [view, setView] = useState<AppView>('landing');
  const [initialBookingRoomId, setInitialBookingRoomId] = useState<string>('switch-desk');
  const [overview, setOverview] = useState<PublicOverviewResponse | null>(null);

  // Tokens stored strictly in React memory (never localStorage/sessionStorage)
  const [studentToken, setStudentToken] = useState<string | null>(null);
  const [studentUser, setStudentUser] = useState<UserProfile | null>(null);

  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminName, setAdminName] = useState<string | null>(null);

  const [chatOpen, setChatOpen] = useState(false);
  const [chatExternalPrompt, setChatExternalPrompt] = useState<string | null>(null);
  const [cloudGuideOpen, setCloudGuideOpen] = useState(false);

  const refreshOverview = useCallback(async () => {
    try {
      const today = new Date().toISOString().slice(0, 10);
      const data = await api.getPublicOverview(today);
      setOverview(data);
    } catch {
      // silent retry on next navigation
    }
  }, []);

  useEffect(() => {
    refreshOverview();
  }, [refreshOverview, view]);

  const handleSelectRoomForBooking = (roomId: string) => {
    setInitialBookingRoomId(roomId);
    setView('student');
  };

  const handleOpenChat = (prompt?: string) => {
    if (prompt) setChatExternalPrompt(prompt);
    setChatOpen(true);
  };

  const handleStudentLogout = async () => {
    if (studentToken) {
      try {
        await api.logout(studentToken);
      } catch {
        // ignore network failure on logout
      }
    }
    setStudentToken(null);
    setStudentUser(null);
  };

  const handleAdminLogout = async () => {
    if (adminToken) {
      try {
        await api.logout(adminToken);
      } catch {
        // ignore
      }
    }
    setAdminToken(null);
    setAdminName(null);
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200 no-print">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setView('landing')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Elite Study Room
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => setView('landing')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                view === 'landing' ? 'text-slate-900 underline underline-offset-4' : ''
              }`}
            >
              Overview
            </button>
            <button
              type="button"
              onClick={() => setView('student')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                view === 'student' ? 'text-slate-900 underline underline-offset-4' : ''
              }`}
            >
              Student Portal
            </button>
            <button
              type="button"
              onClick={() => setView('admin')}
              className={`hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                view === 'admin' ? 'text-slate-900 underline underline-offset-4' : ''
              }`}
            >
              Admin Dashboard
            </button>
            <button
              type="button"
              onClick={() => setCloudGuideOpen(true)}
              className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Cloud API Guide
            </button>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setView('student')}
              className="px-4 py-2 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {studentUser ? 'My Bookings' : 'Book a Seat'}
            </button>
          </div>
        </div>

        {/* Mobile Secondary Nav */}
        <div className="md:hidden border-t border-slate-100 px-6 py-2 flex items-center justify-between gap-4 text-xs font-medium text-slate-600 overflow-x-auto">
          <button type="button" onClick={() => setView('landing')} className="whitespace-nowrap shrink-0">Overview</button>
          <button type="button" onClick={() => setView('student')} className="whitespace-nowrap shrink-0">Student Portal</button>
          <button type="button" onClick={() => setView('admin')} className="whitespace-nowrap shrink-0">Admin</button>
          <button type="button" onClick={() => setCloudGuideOpen(true)} className="whitespace-nowrap shrink-0">API Guide</button>
        </div>
      </header>

      <main className="flex-1">
        {view === 'landing' && (
          <LandingView
            overview={overview}
            onNavigate={setView}
            onSelectRoomForBooking={handleSelectRoomForBooking}
            onOpenChat={handleOpenChat}
          />
        )}

        {view === 'student' && (
          <StudentPortalView
            token={studentToken}
            user={studentUser}
            initialRoomId={initialBookingRoomId}
            onAuthSuccess={(token, user) => {
              setStudentToken(token);
              setStudentUser(user);
            }}
            onUserUpdated={(user) => setStudentUser(user)}
            onLogout={handleStudentLogout}
          />
        )}

        {view === 'admin' && (
          <AdminDashboardView
            adminToken={adminToken}
            adminName={adminName}
            onAdminAuth={(token, name) => {
              setAdminToken(token);
              setAdminName(name);
            }}
            onAdminLogout={handleAdminLogout}
            onOpenCloudGuide={() => setCloudGuideOpen(true)}
          />
        )}
      </main>

      <AiStudyChatbot
        studentToken={studentToken}
        studentName={studentUser?.fullName}
        isOpen={chatOpen}
        setIsOpen={setChatOpen}
        externalPrompt={chatExternalPrompt}
        clearExternalPrompt={() => setChatExternalPrompt(null)}
      />

      <CloudGuideModal
        isOpen={cloudGuideOpen}
        onClose={() => setCloudGuideOpen(false)}
      />
    </div>
  );
}
