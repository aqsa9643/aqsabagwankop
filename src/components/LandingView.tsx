import React, { useState } from 'react';
import {
  ArrowRight,
  Building2,
  Bus,
  Check,
  Clock,
  Cpu,
  Lock,
  MessageSquare,
  Monitor,
  ShieldCheck,
  Snowflake,
  Users,
  Video,
  Wifi,
  Zap,
} from 'lucide-react';
import type { PublicOverviewResponse } from '../lib/api';

interface LandingViewProps {
  overview: PublicOverviewResponse | null;
  onNavigate: (view: 'landing' | 'student' | 'admin') => void;
  onSelectRoomForBooking: (roomId: string) => void;
  onOpenChat: (prompt?: string) => void;
}

const ZONE_MEDIA: Record<string, { img: string; alt: string; tagline: string; stats: Array<{ label: string; value: string }> }> = {
  'switch-desk': {
    img: '/src/assets/images/zone_switch_desk_1796717245744.jpg',
    alt: 'Sit-to-stand acoustic study cubicle in Elite Study Room',
    tagline: 'Sit-to-Stand Acoustic Cubicles',
    stats: [
      { label: 'Posture Range', value: 'Sit / Stand' },
      { label: 'Noise Floor', value: 'Silent Zone' },
    ],
  },
  'pc-desk': {
    img: '/src/assets/images/zone_pc_desk_1796717246935.jpg',
    alt: 'Dual-monitor high-performance PC workstation desk',
    tagline: 'Dual-Display Academic Workstations',
    stats: [
      { label: 'Connectivity', value: '10Gb Fiber' },
      { label: 'Displays', value: 'Dual 4K' },
    ],
  },
  'group-table': {
    img: '/src/assets/images/zone_group_table_1796717245326.jpg',
    alt: 'Collaborative study huddle table with whiteboard',
    tagline: 'Collaborative Study Huddles',
    stats: [
      { label: 'Whiteboards', value: 'Glass Wall' },
      { label: 'Power Access', value: 'Center Hub' },
    ],
  },
  'board-room': {
    img: '/src/assets/images/zone_board_room_1796717246992.jpg',
    alt: 'Private glass-walled presentation and seminar boardroom',
    tagline: 'Executive Presentation Suite',
    stats: [
      { label: 'Projection', value: '85" Display' },
      { label: 'Privacy', value: 'Sound-Sealed' },
    ],
  },
};

const FACILITIES = [
  { title: 'CCTV & 24/7 Vigilance', desc: 'Complete security coverage across entryways and study zones for worry-free focus.', icon: Video },
  { title: 'Private Acoustic Cubicles', desc: 'Distraction-free individual cabins with personal AC sockets and USB-C charging.', icon: Monitor },
  { title: 'High-Speed Fiber Wi-Fi', desc: 'Seamless low-latency internet built for online lectures, research, and mock exams.', icon: Wifi },
  { title: 'Full Power Backup', desc: 'Uninterrupted power supply so your preparation never stops during grid outages.', icon: Zap },
  { title: 'Ergonomic Seating', desc: 'Supportive lumbar chairs engineered for 8 to 12 hour deep-work study blocks.', icon: Cpu },
  { title: 'Personal Lockers', desc: 'Dedicated storage lockers to safely keep textbooks and exam materials on-site.', icon: Lock },
  { title: 'Central Transit Access', desc: 'Walking distance from major bus routes across Pune, Kolhapur, Sangli, and Satara.', icon: Bus },
  { title: 'Discussion Zone', desc: 'Acoustic-separated collaborative zone for peer study without disturbing quiet halls.', icon: MessageSquare },
  { title: 'Climate Controlled', desc: 'Maintained temperature and air circulation year-round for sustained concentration.', icon: Snowflake },
];

export const LandingView: React.FC<LandingViewProps> = ({
  overview,
  onNavigate,
  onSelectRoomForBooking,
  onOpenChat,
}) => {
  const rooms = overview?.rooms || [];
  const [activeRoomId, setActiveRoomId] = useState<string>('switch-desk');
  const [bookingGuideTab, setBookingGuideTab] = useState<'online' | 'offline'>('online');
  const [heroImgError, setHeroImgError] = useState(false);
  const [zoneImgError, setZoneImgError] = useState<Record<string, boolean>>({});

  const selectedRoom = rooms.find((r) => r.id === activeRoomId) || rooms[0];
  const zoneVisual = ZONE_MEDIA[selectedRoom?.id || 'switch-desk'] || ZONE_MEDIA['switch-desk'];

  const freeSeatsInSelectedRoom = overview
    ? overview.seats.filter((s) => s.roomId === selectedRoom?.id && s.visualState === 'available').length
    : 0;

  return (
    <div className="bg-slate-50 text-slate-900">
      {/* Hero Section */}
      <section className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 py-14 lg:py-20">
          <div className="grid lg:grid-cols-12 gap-10 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-between py-2">
              <div>
                <p className="text-sm font-medium text-indigo-700 mb-3">
                  Pune · Kolhapur · Sangli · Satara · Open 06:00 AM – 10:00 PM
                </p>
                <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.5rem] font-bold tracking-tight text-slate-900 leading-[1.08] max-w-xl text-balance">
                  Master your deep work in complete silence.
                </h1>
                <p className="mt-5 text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
                  Reserve an exact seat across acoustic cubicles, dual-monitor PC workstations, collaborative study tables, or private presentation rooms—backed by a Gemini study &amp; PDF assistant.
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={() => onNavigate('student')}
                    className="inline-flex items-center gap-2 px-6 py-3.5 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white font-semibold text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Reserve Your Seat
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenChat('Help me pick an affordable quiet seat today and plan a 3-hour study session.')}
                    className="inline-flex items-center gap-2 px-5 py-3.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-semibold text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Ask AI Study Assistant
                  </button>
                </div>
              </div>

              <div className="mt-10 pt-6 border-t border-slate-200 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-slate-500">
                <span>CCTV Secured</span>
                <span aria-hidden="true">·</span>
                <span>10Gb Fiber Wi-Fi</span>
                <span aria-hidden="true">·</span>
                <span>First-Booking Code: <strong className="font-mono text-slate-900">ELITE2026</strong> (10% off)</span>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="h-full min-h-[320px] lg:min-h-[430px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                {!heroImgError ? (
                  <img
                    src="/src/assets/images/hero_study_sanctuary_1796717244874.jpg"
                    alt="Elite Study Room quiet academic sanctuary with oak cubicles"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgError(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center p-8 text-center bg-slate-100 text-slate-600">
                    <Building2 className="w-10 h-10 mb-3 text-indigo-700" />
                    <p className="font-display font-semibold text-slate-900">Elite Study Sanctuary</p>
                    <p className="text-sm text-slate-500 mt-1">Acoustic cubicles and ergonomic study desks</p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 4-column Live Availability Strip placed cleanly below hero split */}
          <div className="mt-12 grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-5 rounded-xl border border-slate-200 bg-slate-50">
              <p className="text-xs font-medium text-slate-500">Seats Available Today</p>
              <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-emerald-700">
                {overview ? `${overview.summary.availableSeats} / ${overview.summary.totalSeats}` : '—'}
              </p>
            </div>
            <div className="p-5 rounded-xl border border-slate-200 bg-slate-50">
              <p className="text-xs font-medium text-slate-500">Study Zones</p>
              <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
                {rooms.length || 4} Zones
              </p>
            </div>
            <div className="p-5 rounded-xl border border-slate-200 bg-slate-50">
              <p className="text-xs font-medium text-slate-500">Daily Schedule</p>
              <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-slate-900">
                06:00 – 22:00
              </p>
            </div>
            <div className="p-5 rounded-xl border border-slate-200 bg-slate-50">
              <p className="text-xs font-medium text-slate-500">Active Offers</p>
              <p className="mt-1.5 text-2xl font-bold font-mono tabular-nums text-indigo-700">
                {overview?.offers.length ? `${overview.offers[0].discountPercent}% Off` : 'ELITE2026'}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Room Explorer */}
      <section id="zones" className="max-w-7xl mx-auto px-6 py-16">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
          <div>
            <p className="text-sm font-semibold text-indigo-700">01. Workspace Options</p>
            <h2 className="mt-1 font-display text-3xl font-bold text-slate-900">
              Explore rooms and live seat counts
            </h2>
          </div>
          <p className="text-sm text-slate-600 max-w-md">
            Select a study zone below to inspect equipment specifications, per-slot fees, and real-time availability before booking.
          </p>
        </div>

        <div className="grid lg:grid-cols-12 gap-8 items-stretch">
          {/* Room Tabs */}
          <div className="lg:col-span-4 space-y-3">
            {rooms.map((room) => {
              const isActive = selectedRoom?.id === room.id;
              const freeCount = overview
                ? overview.seats.filter((s) => s.roomId === room.id && s.visualState === 'available').length
                : room.capacity;
              return (
                <button
                  key={room.id}
                  type="button"
                  onClick={() => setActiveRoomId(room.id)}
                  className={`w-full text-left p-5 rounded-xl border transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-900 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-display font-semibold text-base">{room.name}</span>
                    <span className={`font-mono tabular-nums text-sm font-semibold ${isActive ? 'text-indigo-300' : 'text-indigo-700'}`}>
                      Rs.{room.price}
                    </span>
                  </div>
                  <div className={`mt-1.5 flex items-center gap-2 text-xs ${isActive ? 'text-slate-300' : 'text-slate-500'}`}>
                    <span>{room.type}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{freeCount} / {room.capacity} free today</span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Room Detail Panel */}
          {selectedRoom && (
            <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 lg:p-8 grid md:grid-cols-12 gap-8 items-stretch">
              <div className="md:col-span-6 flex flex-col gap-4">
                <div className="aspect-[4/3] rounded-lg overflow-hidden border border-slate-200 bg-slate-100">
                  {!zoneImgError[selectedRoom.id] ? (
                    <img
                      src={zoneVisual.img}
                      alt={zoneVisual.alt}
                      referrerPolicy="no-referrer"
                      onError={() => setZoneImgError((prev) => ({ ...prev, [selectedRoom.id]: true }))}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-slate-500 text-sm">
                      {selectedRoom.name}
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {zoneVisual.stats.map((st) => (
                    <div key={st.label} className="p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                      <p className="text-xs text-slate-500">{st.label}</p>
                      <p className="mt-0.5 font-semibold text-sm text-slate-900">{st.value}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="md:col-span-6 flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2 text-xs font-medium text-slate-500">
                    <span>{selectedRoom.type}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-emerald-700 font-semibold">
                      {freeSeatsInSelectedRoom} seats available today
                    </span>
                  </div>
                  <h3 className="mt-2 font-display text-2xl font-bold text-slate-900">
                    {selectedRoom.name}
                  </h3>
                  <p className="mt-3 text-sm text-slate-600 leading-relaxed">
                    {selectedRoom.description || zoneVisual.tagline}
                  </p>

                  <ul className="mt-6 space-y-2.5">
                    {(selectedRoom.features.length > 0
                      ? selectedRoom.features
                      : ['Ergonomic Seating', 'Dedicated Power Outlet', 'High-Speed Wi-Fi']
                    ).map((feat) => (
                      <li key={feat} className="flex items-center gap-2.5 text-sm text-slate-700">
                        <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>{feat}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-8 pt-6 border-t border-slate-200 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-xs text-slate-500">Per 4-hour / slot rate</p>
                    <p className="text-2xl font-bold font-mono tabular-nums text-slate-900">
                      Rs.{selectedRoom.price}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onSelectRoomForBooking(selectedRoom.id)}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Book {selectedRoom.name}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Facilities Section */}
      <section id="facilities" className="bg-white border-y border-slate-200 py-16">
        <div className="max-w-7xl mx-auto px-6">
          <div className="max-w-2xl mb-10">
            <p className="text-sm font-semibold text-indigo-700">02. Study Infrastructure</p>
            <h2 className="mt-1 font-display text-3xl font-bold text-slate-900">
              Built for sustained daily focus
            </h2>
            <p className="mt-2 text-slate-600 text-sm sm:text-base">
              Every study center combines sound-insulated architecture, verified security, and reliable utilities.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {FACILITIES.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="p-6 rounded-xl border border-slate-200 bg-slate-50/70"
                >
                  <div className="w-10 h-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-indigo-700 mb-4">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="font-display font-semibold text-base text-slate-900">{item.title}</h3>
                  <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Online vs Offline Booking Workflow */}
      <section className="max-w-7xl mx-auto px-6 py-16">
        <div className="grid lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-6">
            <p className="text-sm font-semibold text-indigo-700">03. Reservation Workflow</p>
            <h2 className="mt-1 font-display text-3xl font-bold text-slate-900">
              How seat booking works
            </h2>
            <p className="mt-2 text-slate-600 text-sm sm:text-base">
              Transactional server-side locking guarantees your chosen desk cannot be double-booked during simultaneous requests.
            </p>

            <div className="mt-8 space-y-6">
              <div className="flex gap-4">
                <span className="w-8 h-8 rounded-full border border-indigo-700 text-indigo-700 font-mono text-sm font-bold flex items-center justify-center shrink-0">
                  1
                </span>
                <div>
                  <h3 className="font-semibold text-slate-900">Select zone, time slot, and exact seat</h3>
                  <p className="text-sm text-slate-600 mt-1">
                    Pick Morning, Midday, Evening, Night, or Full Day and view real-time green available seats.
                  </p>
                </div>
              </div>
              <div className="flex gap-4">
                <span className="w-8 h-8 rounded-full border border-indigo-700 text-indigo-700 font-mono text-sm font-bold flex items-center justify-center shrink-0">
                  2
                </span>
                <div>
                  <h3 className="font-semibold text-slate-900">Admin approval &amp; verified payment</h3>
                  <p className="text-sm text-slate-600 mt-1">
                    Submit UPI, card, bank transfer, or cash reference once approved to receive your verified receipt token.
                  </p>
                </div>
              </div>
              <div className="flex gap-4">
                <span className="w-8 h-8 rounded-full border border-indigo-700 text-indigo-700 font-mono text-sm font-bold flex items-center justify-center shrink-0">
                  3
                </span>
                <div>
                  <h3 className="font-semibold text-slate-900">Study with AI &amp; PDF Assistant</h3>
                  <p className="text-sm text-slate-600 mt-1">
                    Upload your textbooks or lecture PDFs directly into the study assistant for grounded Q&amp;A and exam prep.
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg mb-6">
              <button
                type="button"
                onClick={() => setBookingGuideTab('online')}
                className={`flex-1 py-2 px-3 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  bookingGuideTab === 'online' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Online Student Portal
              </button>
              <button
                type="button"
                onClick={() => setBookingGuideTab('offline')}
                className={`flex-1 py-2 px-3 rounded-md text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  bookingGuideTab === 'offline' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Reception Kiosk
              </button>
            </div>

            {bookingGuideTab === 'online' ? (
              <div className="space-y-4">
                <h3 className="font-display text-xl font-bold text-slate-900">Remote Seat Reservation</h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Lock in your seat from home during peak exam months with real-time slot capacity and instant cancellation support.
                </p>
                <ul className="space-y-2.5 text-sm text-slate-700 pt-2">
                  <li className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-600" /> Interactive seat layout (A01–D02)</li>
                  <li className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-600" /> Transaction-safe duplicate prevention</li>
                  <li className="flex items-center gap-2"><Check className="w-4 h-4 text-emerald-600" /> Printable receipt tokens &amp; notification settings</li>
                </ul>
                <div className="pt-4 flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => onNavigate('student')}
                    className="px-5 py-2.5 rounded-lg bg-indigo-700 hover:bg-indigo-800 text-white text-sm font-semibold transition-colors cursor-pointer"
                  >
                    Open Student Portal
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('admin')}
                    className="px-5 py-2.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold transition-colors cursor-pointer"
                  >
                    Admin Seat Control
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <h3 className="font-display text-xl font-bold text-slate-900">On-Site Reception Desk</h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Walk in to any Elite Study Room branch and our floor manager assigns an open desk synced directly with the central seat database.
                </p>
                <ul className="space-y-2.5 text-sm text-slate-700 pt-2">
                  <li className="flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-indigo-700" /> Staff-verified desk allocation</li>
                  <li className="flex items-center gap-2"><Clock className="w-4 h-4 text-indigo-700" /> Cash and UPI accepted at reception</li>
                  <li className="flex items-center gap-2"><Users className="w-4 h-4 text-indigo-700" /> Automatic overlap checking with online bookings</li>
                </ul>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="bg-white border-t border-slate-200 py-10">
        <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-sm text-slate-500">
          <div>
            <span className="font-display font-bold text-slate-900">Elite Study Room</span>
            <span className="mx-2" aria-hidden="true">·</span>
            <span>Pune · Kolhapur · Sangli · Satara</span>
          </div>
          <div className="flex items-center gap-6">
            <button type="button" onClick={() => onNavigate('student')} className="hover:text-slate-900 cursor-pointer">
              Student Booking
            </button>
            <button type="button" onClick={() => onNavigate('admin')} className="hover:text-slate-900 cursor-pointer">
              Admin Dashboard
            </button>
            <button type="button" onClick={() => onOpenChat()} className="hover:text-slate-900 cursor-pointer">
              Study Assistant
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
