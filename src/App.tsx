import React, { useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  Bell,
  Calendar,
  CheckCheck,
  CheckSquare,
  Clapperboard,
  DoorOpen,
  Film,
  LogOut,
  Monitor,
  Moon,
  Plus,
  Sun,
  Users,
} from 'lucide-react';
import { AuthGate } from './components/AuthGate';
import { BookingModal } from './components/BookingModal';
import { CalendarWorkspace } from './components/CalendarWorkspace';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OfficeDisplayView } from './components/OfficeDisplayView';
import { RoomsPanel, TeamPanel } from './components/RoomsAndTeamPanels';
import { TaskModal } from './components/TaskModal';
import { TasksWorkspace } from './components/TasksWorkspace';
import { WorkflowWorkspace } from './components/WorkflowWorkspace';
import { auth, db, handleFirestoreError, OperationType } from './lib/firebase';
import { formatDateTimeShort } from './lib/scheduleEngine';
import {
  addMissingPresetLocations,
  ensureUserBootstrap,
  markAllNotificationsRead,
  markNotificationRead,
  PRESET_STUDIO_LOCATIONS,
  seedSampleStudioWorkspace,
} from './lib/workspaceData';
import type {
  BookingOccurrence,
  ProductionTask,
  ProductionWorkflow,
  StudioBooking,
  StudioRoom,
  TeamMember,
  UserNotification,
  WorkspaceView,
} from './types';
import { isLeadershipRole, ROLE_LABELS } from './types';

function isTvDisplayUrl(): boolean {
  const params = new URLSearchParams(window.location.search);
  return (
    params.get('display') === 'tv' ||
    window.location.hash.toLowerCase() === '#tv' ||
    window.location.pathname.replace(/\/+$/, '').toLowerCase() === '/tv'
  );
}

function WorkspaceApp() {
  const [isDark, setIsDark] = useState<boolean>(() => {
    const saved = localStorage.getItem('framedesk_theme');
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
    return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  });

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
      localStorage.setItem('framedesk_theme', 'dark');
    } else {
      root.classList.remove('dark');
      localStorage.setItem('framedesk_theme', 'light');
    }
  }, [isDark]);

  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [currentUser, setCurrentUser] = useState<TeamMember | null>(null);
  const [bootstrapping, setBootstrapping] = useState(false);

  const [activeView, setActiveView] = useState<WorkspaceView>(() =>
    isTvDisplayUrl() ? 'office_display' : 'calendar'
  );
  const [rooms, setRooms] = useState<StudioRoom[]>([]);
  const [bookings, setBookings] = useState<StudioBooking[]>([]);
  const [tasks, setTasks] = useState<ProductionTask[]>([]);
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [notifications, setNotifications] = useState<UserNotification[]>([]);
  const [workflows, setWorkflows] = useState<ProductionWorkflow[]>([]);
  const [dataLoading, setDataLoading] = useState(true);

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [notifOpen, setNotifOpen] = useState(false);
  const [seeding, setSeeding] = useState(false);

  // Modals state
  const [bookingModalOpen, setBookingModalOpen] = useState(false);
  const [bookingInitialDateMs, setBookingInitialDateMs] = useState<number | undefined>();
  const [bookingInitialRoomId, setBookingInitialRoomId] = useState<string | undefined>();
  const [editingOccurrence, setEditingOccurrence] = useState<BookingOccurrence | null>(null);

  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<ProductionTask | null>(null);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setCurrentUser(null);
        setAuthReady(true);
        setDataLoading(false);
        return;
      }
      setBootstrapping(true);
      try {
        const profile = await ensureUserBootstrap(user);
        setCurrentUser(profile);
      } finally {
        setBootstrapping(false);
        setAuthReady(true);
      }
    });
    return unsubscribe;
  }, []);

  const uid = firebaseUser?.uid || null;
  const userRole = currentUser?.role || null;
  const isLeader = isLeadershipRole(userRole);

  // Real-time subscription to current user's directory profile for live role updates
  useEffect(() => {
    if (!authReady || !uid) return;
    const unsub = onSnapshot(
      doc(db, 'teamDirectory', uid),
      (snap) => {
        if (snap.exists()) {
          setCurrentUser(snap.data() as TeamMember);
        }
      },
      (err) => {
        handleFirestoreError(err, OperationType.GET, `teamDirectory/${uid}`);
      }
    );
    return unsub;
  }, [authReady, uid]);

  const isDisplayMode = activeView === 'office_display';

  const enterTvDisplay = () => {
    setActiveView('office_display');
    const url = new URL(window.location.href);
    url.searchParams.set('display', 'tv');
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
  };

  const exitTvDisplay = () => {
    setActiveView('calendar');
    const url = new URL(window.location.href);
    url.searchParams.delete('display');
    const nextPath =
      url.pathname.replace(/\/+$/, '').toLowerCase() === '/tv' ? '/' : url.pathname;
    const nextHash = url.hash.toLowerCase() === '#tv' ? '' : url.hash;
    window.history.replaceState({}, '', `${nextPath}${url.search}${nextHash}`);
  };

  // Real-time read-only schedule subscriptions (work on Office TV Display without Google Sign-In)
  useEffect(() => {
    const shouldSubscribeSchedule = isDisplayMode || Boolean(authReady && uid && userRole);
    if (!shouldSubscribeSchedule) return;

    const roomsQuery = isLeader
      ? query(collection(db, 'rooms'), where('orgId', '==', 'framedesk'), limit(50))
      : query(collection(db, 'rooms'), where('isActive', '==', true), limit(50));

    const bookingsQuery = query(
      collection(db, 'bookings'),
      where('orgId', '==', 'framedesk'),
      limit(150)
    );

    const tasksQuery = query(
      collection(db, 'tasks'),
      where('orgId', '==', 'framedesk'),
      limit(150)
    );

    const unsubRooms = onSnapshot(
      roomsQuery,
      (snap) => {
        setRooms(snap.docs.map((d) => d.data() as StudioRoom));
        setDataLoading(false);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'rooms')
    );

    const unsubBookings = onSnapshot(
      bookingsQuery,
      (snap) => {
        setBookings(snap.docs.map((d) => d.data() as StudioBooking));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'bookings')
    );

    const unsubTasks = onSnapshot(
      tasksQuery,
      (snap) => {
        setTasks(snap.docs.map((d) => d.data() as ProductionTask));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'tasks')
    );

    return () => {
      unsubRooms();
      unsubBookings();
      unsubTasks();
    };
  }, [isDisplayMode, authReady, uid, userRole, isLeader]);

  // Authenticated-only workspace subscriptions (team directory, notifications, recording workflows)
  useEffect(() => {
    if (!authReady || !uid || !userRole) return;
    setDataLoading(true);

    const membersQuery = isLeader
      ? query(collection(db, 'teamDirectory'), where('orgId', '==', 'framedesk'), limit(100))
      : query(collection(db, 'teamDirectory'), where('isActive', '==', true), limit(100));

    const notifQuery = query(
      collection(db, 'notifications'),
      where('recipientId', '==', uid),
      limit(50)
    );

    const workflowsQuery = query(
      collection(db, 'productionWorkflows'),
      where('orgId', '==', 'framedesk'),
      limit(150)
    );

    const unsubMembers = onSnapshot(
      membersQuery,
      (snap) => {
        setMembers(snap.docs.map((d) => d.data() as TeamMember));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'teamDirectory')
    );

    const unsubNotifs = onSnapshot(
      notifQuery,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as UserNotification);
        list.sort((a, b) => {
          const aSec = (a.createdAt as { seconds?: number } | null)?.seconds || 0;
          const bSec = (b.createdAt as { seconds?: number } | null)?.seconds || 0;
          return bSec - aSec;
        });
        setNotifications(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'notifications')
    );

    const unsubWorkflows = onSnapshot(
      workflowsQuery,
      (snap) => {
        setWorkflows(snap.docs.map((d) => d.data() as ProductionWorkflow));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'productionWorkflows')
    );

    return () => {
      unsubMembers();
      unsubNotifs();
      unsubWorkflows();
    };
  }, [authReady, uid, userRole, isLeader]);

  const autoSyncedRoomsRef = useRef(false);

  useEffect(() => {
    if (dataLoading || !isLeader || !uid || rooms.length === 0 || autoSyncedRoomsRef.current) {
      return;
    }
    const existingIds = new Set(rooms.map((r) => r.id));
    const existingNames = new Set(rooms.map((r) => r.name.toLowerCase()));
    const hasMissing = PRESET_STUDIO_LOCATIONS.some(
      (p) => !existingIds.has(p.id) && !existingNames.has(p.name.toLowerCase())
    );
    if (hasMissing) {
      autoSyncedRoomsRef.current = true;
      void addMissingPresetLocations(rooms, uid).catch(() => {
        autoSyncedRoomsRef.current = false;
      });
    } else {
      autoSyncedRoomsRef.current = true;
    }
  }, [dataLoading, isLeader, uid, rooms]);

  const unreadNotifications = useMemo(
    () => notifications.filter((n) => !n.isRead),
    [notifications]
  );

  const openNewBookingModal = (initialDateMs?: number, initialRoomId?: string) => {
    setEditingOccurrence(null);
    setBookingInitialDateMs(initialDateMs);
    setBookingInitialRoomId(initialRoomId);
    setBookingModalOpen(true);
  };

  const openEditOccurrenceModal = (occurrence: BookingOccurrence) => {
    setEditingOccurrence(occurrence);
    setBookingInitialDateMs(undefined);
    setBookingInitialRoomId(undefined);
    setBookingModalOpen(true);
  };

  const handleSeedSample = async () => {
    if (!currentUser || !isLeader) return;
    setSeeding(true);
    try {
      const seeded = await seedSampleStudioWorkspace(currentUser);
      if (!seeded) {
        await addMissingPresetLocations(rooms, currentUser.uid);
      }
    } finally {
      setSeeding(false);
    }
  };

  if (activeView === 'office_display') {
    return (
      <OfficeDisplayView
        rooms={rooms}
        bookings={bookings}
        tasks={tasks}
        nowMs={nowMs}
        isDark={isDark}
        onToggleTheme={() => setIsDark((d) => !d)}
        onExitDisplay={exitTvDisplay}
        exitLabel={firebaseUser && currentUser ? 'Workspace' : 'Sign In'}
      />
    );
  }

  if (!authReady || bootstrapping) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300 text-sm">
        Initializing studio workspace...
      </div>
    );
  }

  if (!firebaseUser || !currentUser) {
    return (
      <AuthGate
        isDark={isDark}
        onToggleTheme={() => setIsDark((d) => !d)}
        onOpenTvDisplay={enterTvDisplay}
      />
    );
  }

  const navItems: Array<{ id: WorkspaceView; label: string; icon: React.ReactNode }> = [
    { id: 'calendar', label: 'Studio Calendar', icon: <Calendar className="w-4 h-4" /> },
    { id: 'workflow', label: 'Recording Workflow', icon: <Film className="w-4 h-4" /> },
    { id: 'tasks', label: 'Tasks & Deadlines', icon: <CheckSquare className="w-4 h-4" /> },
    { id: 'rooms', label: 'Studios & Rooms', icon: <DoorOpen className="w-4 h-4" /> },
    { id: 'team', label: 'Team & Roles', icon: <Users className="w-4 h-4" /> },
  ];

  const activeViewTitle =
    navItems.find((item) => item.id === activeView)?.label || 'Studio Calendar';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col lg:flex-row">
      {/* Sidebar */}
      <aside className="w-full lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col justify-between">
        <div>
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Clapperboard className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0" />
              <span className="font-display text-base font-bold tracking-tight truncate">
                FrameDesk
              </span>
            </div>
          </div>

          <nav className="p-3 flex lg:flex-col gap-1 overflow-x-auto">
            {navItems.map((item) => {
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveView(item.id)}
                  className={`flex items-center gap-2.5 px-3 py-2.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 font-semibold'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={enterTvDisplay}
              className="flex items-center gap-2.5 px-3 py-2.5 text-xs font-medium rounded-lg text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap shrink-0 lg:mt-3 lg:border-t lg:border-slate-200 lg:dark:border-slate-800 lg:pt-4"
            >
              <Monitor className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <span>Office TV Display</span>
            </button>
          </nav>
        </div>

        <div className="hidden lg:block p-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
          <div className="space-y-0.5 min-w-0">
            <div className="text-xs font-semibold truncate">{currentUser.displayName}</div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {ROLE_LABELS[currentUser.role]} · {currentUser.department}
            </div>
          </div>
          <button
            type="button"
            onClick={() => signOut(auth)}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Viewport */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-sm min-w-0">
            <span className="text-slate-400 dark:text-slate-500">Workspace</span>
            <span className="text-slate-400 dark:text-slate-500">/</span>
            <h1 className="font-display font-semibold text-slate-900 dark:text-slate-100 truncate">
              {activeViewTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {/* Notifications Trigger */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotifOpen((o) => !o)}
                aria-label="Notifications"
                className="relative inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifications.length > 0 && (
                  <span className="font-mono-tabular text-rose-600 dark:text-rose-400 font-semibold">
                    {unreadNotifications.length}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 z-40 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-xs font-semibold">Notifications &amp; Mentions</span>
                    {unreadNotifications.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          markAllNotificationsRead(unreadNotifications.map((n) => n.id))
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                      >
                        <CheckCheck className="w-3.5 h-3.5" />
                        <span>Mark all read</span>
                      </button>
                    )}
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {notifications.length === 0 ? (
                      <p className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                        No mentions, task assignments, or room alerts yet.
                      </p>
                    ) : (
                      notifications.slice(0, 20).map((notif) => (
                        <button
                          key={notif.id}
                          type="button"
                          onClick={() => {
                            if (!notif.isRead) void markNotificationRead(notif.id);
                          }}
                          className={`w-full text-left px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors space-y-1 ${
                            !notif.isRead ? 'bg-indigo-50/40 dark:bg-indigo-950/30' : ''
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-semibold truncate">{notif.title}</span>
                            {!notif.isRead && (
                              <span className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 shrink-0">
                                New
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-300 leading-snug">
                            {notif.message}
                          </p>
                          {(notif.createdAt as { seconds?: number } | null)?.seconds && (
                            <div className="text-[11px] font-mono-tabular text-slate-400 dark:text-slate-500">
                              {formatDateTimeShort(
                                ((notif.createdAt as { seconds: number }).seconds) * 1000
                              )}
                            </div>
                          )}
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setIsDark((d) => !d)}
              aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => openNewBookingModal()}
              disabled={rooms.filter((r) => r.isActive).length === 0}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Book Room</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-[1440px] w-full mx-auto">
          {activeView === 'calendar' && (
            <CalendarWorkspace
              rooms={rooms}
              bookings={bookings}
              tasks={tasks}
              currentUser={currentUser}
              nowMs={nowMs}
              loading={dataLoading}
              onNewBooking={openNewBookingModal}
              onSelectOccurrence={openEditOccurrenceModal}
              onSelectTask={(task) => {
                if (isLeader) {
                  setEditingTask(task);
                  setTaskModalOpen(true);
                } else {
                  setActiveView('tasks');
                }
              }}
              onSeedSampleData={handleSeedSample}
              seeding={seeding}
            />
          )}

          {activeView === 'tasks' && (
            <TasksWorkspace
              tasks={tasks}
              bookings={bookings}
              currentUser={currentUser}
              nowMs={nowMs}
              loading={dataLoading}
              onNewTask={() => {
                setEditingTask(null);
                setTaskModalOpen(true);
              }}
              onEditTask={(task) => {
                setEditingTask(task);
                setTaskModalOpen(true);
              }}
            />
          )}

          {activeView === 'rooms' && (
            <RoomsPanel
              rooms={rooms}
              currentUser={currentUser}
              onSeedSampleData={handleSeedSample}
              seeding={seeding}
            />
          )}

          {activeView === 'workflow' && (
            <WorkflowWorkspace
              workflows={workflows}
              bookings={bookings}
              members={members}
              currentUser={currentUser}
              loading={dataLoading}
            />
          )}

          {activeView === 'team' && (
            <TeamPanel members={members} currentUser={currentUser} />
          )}

          {/* Mobile Sign Out Footer */}
          <div className="lg:hidden mt-8 pt-6 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
            <span>
              {currentUser.displayName} · {ROLE_LABELS[currentUser.role]}
            </span>
            <button
              type="button"
              onClick={() => signOut(auth)}
              className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-300 font-medium"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        </main>
      </div>

      {bookingModalOpen && (
        <BookingModal
          isOpen={bookingModalOpen}
          onClose={() => setBookingModalOpen(false)}
          rooms={rooms}
          bookings={bookings}
          members={members}
          currentUser={currentUser}
          initialDateMs={bookingInitialDateMs}
          initialRoomId={bookingInitialRoomId}
          editingOccurrence={editingOccurrence}
          onOpenWorkflow={() => {
            setBookingModalOpen(false);
            setActiveView('workflow');
          }}
        />
      )}

      {taskModalOpen && isLeader && (
        <TaskModal
          isOpen={taskModalOpen}
          onClose={() => setTaskModalOpen(false)}
          members={members}
          bookings={bookings}
          currentUser={currentUser}
          editingTask={editingTask}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceApp />
    </ErrorBoundary>
  );
}
