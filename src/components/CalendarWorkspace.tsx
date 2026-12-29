import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Film,
  Lock,
  Plus,
  Repeat,
  Search,
  Sparkles,
} from 'lucide-react';
import {
  assignDayLanes,
  endOfDayMs,
  endOfMonthMs,
  expandAllOccurrences,
  formatDateKey,
  formatHourLabel,
  formatTimeShort,
  getMonthGridDays,
  getTimezoneOffsetLabel,
  startOfDayMs,
  startOfMonthMs,
  startOfWeekMs,
} from '../lib/scheduleEngine';
import { isValidHttpUrl } from '../lib/validation';
import type {
  BookingOccurrence,
  ProductionTask,
  RoomColor,
  StudioBooking,
  StudioRoom,
  TaskType,
  TeamMember,
} from '../types';
import { isLeadershipRole } from '../types';

interface CalendarWorkspaceProps {
  rooms: StudioRoom[];
  bookings: StudioBooking[];
  tasks: ProductionTask[];
  currentUser: TeamMember;
  nowMs: number;
  loading: boolean;
  onNewBooking: (initialDateMs?: number, initialRoomId?: string) => void;
  onSelectOccurrence: (occurrence: BookingOccurrence) => void;
  onSelectTask?: (task: ProductionTask) => void;
  onSeedSampleData: () => Promise<void>;
  seeding: boolean;
}

type CalendarViewMode = 'week' | 'day' | 'month' | 'agenda';

const START_HOUR = 7;
const END_HOUR = 21; // 7 AM to 9 PM (last row 9 PM - 10 PM)
const HOURS = Array.from({ length: END_HOUR - START_HOUR + 1 }, (_, i) => i + START_HOUR);
const HOUR_HEIGHT = 56;
const TIME_COL_WIDTH = 68;
const WEEKDAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const MINI_WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

const TASK_LABEL: Record<TaskType, string> = {
  video_edit: 'Editing',
  shoot_prep: 'Shoot Prep',
  color_grade: 'Color Grade',
  audio_mix: 'Audio Mix',
  client_delivery: 'Delivery',
  admin: 'Admin',
};

const ROOM_SURFACE: Record<RoomColor, string> = {
  indigo:
    'bg-indigo-50/95 dark:bg-indigo-950/75 border-indigo-200 dark:border-indigo-800 text-indigo-950 dark:text-indigo-100',
  emerald:
    'bg-emerald-50/95 dark:bg-emerald-950/75 border-emerald-200 dark:border-emerald-800 text-emerald-950 dark:text-emerald-100',
  amber:
    'bg-amber-50/95 dark:bg-amber-950/75 border-amber-200 dark:border-amber-800 text-amber-950 dark:text-amber-100',
  rose:
    'bg-rose-50/95 dark:bg-rose-950/75 border-rose-200 dark:border-rose-800 text-rose-950 dark:text-rose-100',
  sky:
    'bg-sky-50/95 dark:bg-sky-950/75 border-sky-200 dark:border-sky-800 text-sky-950 dark:text-sky-100',
};

const ROOM_CHECKBOX_ACCENT: Record<RoomColor, string> = {
  indigo: 'accent-indigo-600',
  emerald: 'accent-emerald-600',
  amber: 'accent-amber-600',
  rose: 'accent-rose-600',
  sky: 'accent-sky-600',
};

export const CalendarWorkspace: React.FC<CalendarWorkspaceProps> = ({
  rooms,
  bookings,
  tasks,
  currentUser,
  nowMs,
  loading,
  onNewBooking,
  onSelectOccurrence,
  onSelectTask,
  onSeedSampleData,
  seeding,
}) => {
  const [viewMode, setViewMode] = useState<CalendarViewMode>('week');
  const [anchorMs, setAnchorMs] = useState<number>(() => startOfDayMs(Date.now()));
  const [miniCalMonthMs, setMiniCalMonthMs] = useState<number>(() => startOfMonthMs(Date.now()));
  const [hiddenRoomIds, setHiddenRoomIds] = useState<Set<string>>(() => new Set());
  const [showTasks, setShowTasks] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    setMiniCalMonthMs(startOfMonthMs(anchorMs));
  }, [anchorMs]);

  const activeRooms = useMemo(() => rooms.filter((r) => r.isActive), [rooms]);

  const visibleRooms = useMemo(
    () => activeRooms.filter((r) => !hiddenRoomIds.has(r.id)),
    [activeRooms, hiddenRoomIds]
  );

  const tzLabel = useMemo(() => getTimezoneOffsetLabel(), []);
  const monthDays = useMemo(() => getMonthGridDays(anchorMs), [anchorMs]);
  const miniCalDays = useMemo(() => getMonthGridDays(miniCalMonthMs), [miniCalMonthMs]);

  const weekDays = useMemo(() => {
    const start = startOfWeekMs(anchorMs);
    return Array.from({ length: 7 }, (_, i) => {
      const ms = start + i * 24 * 60 * 60 * 1000;
      const d = new Date(ms);
      return {
        ms,
        dateKey: formatDateKey(ms),
        weekdayShort: d.toLocaleDateString([], { weekday: 'short' }).toUpperCase(),
        dayNum: d.getDate(),
        label: d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }),
      };
    });
  }, [anchorMs]);

  const visibleRange = useMemo(() => {
    if (viewMode === 'day') {
      return {
        start: startOfDayMs(anchorMs),
        end: endOfDayMs(anchorMs),
      };
    }
    if (viewMode === 'week') {
      const weekStart = startOfWeekMs(anchorMs);
      return {
        start: weekStart,
        end: endOfDayMs(weekStart + 6 * 24 * 60 * 60 * 1000),
      };
    }
    if (viewMode === 'month') {
      const start = monthDays[0]?.ms ?? startOfMonthMs(anchorMs);
      const end = endOfDayMs(monthDays[monthDays.length - 1]?.ms ?? endOfMonthMs(anchorMs));
      return { start, end };
    }
    return {
      start: startOfDayMs(anchorMs),
      end: endOfDayMs(anchorMs + 13 * 24 * 60 * 60 * 1000),
    };
  }, [viewMode, anchorMs, monthDays]);

  const occurrences = useMemo(() => {
    const roomIds = new Set(visibleRooms.map((r) => r.id));
    const q = searchQuery.trim().toLowerCase();
    return expandAllOccurrences(bookings, visibleRange.start, visibleRange.end).filter((occ) => {
      if (!roomIds.has(occ.booking.roomId)) return false;
      if (q) {
        const hay = `${occ.booking.title} ${occ.booking.showName || ''} ${occ.booking.roomName} ${occ.booking.customLocation || ''} ${occ.booking.ownerName} ${occ.booking.description}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [bookings, visibleRooms, visibleRange, searchQuery]);

  const tasksByDate = useMemo(() => {
    const map = new Map<string, ProductionTask[]>();
    if (!showTasks) return map;
    const q = searchQuery.trim().toLowerCase();
    const sorted = [...tasks].sort((a, b) => a.dueDateMs - b.dueDateMs);
    for (const task of sorted) {
      if (task.dueDateMs < visibleRange.start || task.dueDateMs > visibleRange.end) continue;
      if (q) {
        const hay = `${task.title} ${task.showName || ''} ${task.assigneeName} ${task.description}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      const key = formatDateKey(task.dueDateMs);
      const list = map.get(key) || [];
      list.push(task);
      map.set(key, list);
    }
    return map;
  }, [tasks, showTasks, visibleRange, searchQuery]);

  // Days in mini calendar that have activity
  const miniCalActiveDates = useMemo(() => {
    const set = new Set<string>();
    if (miniCalDays.length === 0) return set;
    const start = miniCalDays[0].ms;
    const end = endOfDayMs(miniCalDays[miniCalDays.length - 1].ms);
    for (const occ of expandAllOccurrences(bookings, start, end)) {
      set.add(occ.dateKey);
    }
    for (const task of tasks) {
      if (task.dueDateMs >= start && task.dueDateMs <= end) {
        set.add(formatDateKey(task.dueDateMs));
      }
    }
    return set;
  }, [miniCalDays, bookings, tasks]);

  // Single-cameraman upcoming schedule across next 7 days
  const cameramanSchedule = useMemo(() => {
    const start = startOfDayMs(nowMs);
    const end = endOfDayMs(nowMs + 6 * 24 * 60 * 60 * 1000);
    return expandAllOccurrences(bookings, start, end).filter(
      (occ) => occ.booking.usesCameraman ?? occ.booking.bookingType === 'shoot'
    );
  }, [bookings, nowMs]);

  const upcomingSoon = useMemo(() => {
    const windowEnd = nowMs + 60 * 60 * 1000;
    return expandAllOccurrences(bookings, nowMs - 15 * 60 * 1000, windowEnd).filter(
      (occ) => occ.startMs >= nowMs && occ.startMs <= windowEnd
    );
  }, [bookings, nowMs]);

  const deadlinesToday = useMemo(() => {
    const todayEnd = endOfDayMs(nowMs);
    return tasks.filter((t) => t.status !== 'completed' && t.dueDateMs <= todayEnd);
  }, [tasks, nowMs]);

  const stepAnchor = (direction: -1 | 1) => {
    const d = new Date(anchorMs);
    if (viewMode === 'day') {
      d.setDate(d.getDate() + direction);
    } else if (viewMode === 'week') {
      d.setDate(d.getDate() + direction * 7);
    } else if (viewMode === 'month') {
      d.setMonth(d.getMonth() + direction);
    } else {
      d.setDate(d.getDate() + direction * 14);
    }
    setAnchorMs(d.getTime());
  };

  const currentHourPositionPx = useMemo(() => {
    const d = new Date(nowMs);
    const hoursFloat = d.getHours() + d.getMinutes() / 60;
    if (hoursFloat < START_HOUR || hoursFloat > END_HOUR + 1) return null;
    return (hoursFloat - START_HOUR) * HOUR_HEIGHT;
  }, [nowMs]);

  const anchorLabel = useMemo(() => {
    if (viewMode === 'day') {
      return new Date(anchorMs).toLocaleDateString([], {
        weekday: 'long',
        month: 'long',
        day: 'numeric',
        year: 'numeric',
      });
    }
    if (viewMode === 'week') {
      const start = weekDays[0]?.ms || anchorMs;
      const end = weekDays[6]?.ms || anchorMs;
      return `${new Date(start).toLocaleDateString([], { month: 'short', day: 'numeric' })} – ${new Date(end).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}`;
    }
    if (viewMode === 'month') {
      return new Date(anchorMs).toLocaleDateString([], {
        month: 'long',
        year: 'numeric',
      });
    }
    return `Next 14 Days from ${new Date(anchorMs).toLocaleDateString([], { month: 'short', day: 'numeric' })}`;
  }, [viewMode, anchorMs, weekDays]);

  const toggleRoomVisibility = (roomId: string) => {
    setHiddenRoomIds((prev) => {
      const next = new Set(prev);
      if (next.has(roomId)) {
        next.delete(roomId);
      } else {
        next.add(roomId);
      }
      return next;
    });
  };

  const computeBlockGeometry = (startMs: number, endMs: number) => {
    const startD = new Date(startMs);
    const endD = new Date(endMs);
    const startHours = startD.getHours() + startD.getMinutes() / 60;
    const endHours = endD.getHours() + endD.getMinutes() / 60;
    const clampedStart = Math.max(START_HOUR, startHours);
    const clampedEnd = Math.min(END_HOUR + 1, Math.max(clampedStart + 0.5, endHours));
    const topPx = (clampedStart - START_HOUR) * HOUR_HEIGHT + 2;
    const heightPx = Math.max(28, (clampedEnd - clampedStart) * HOUR_HEIGHT - 4);
    return { topPx, heightPx };
  };

  const todayKey = formatDateKey(nowMs);
  const selectedKey = formatDateKey(anchorMs);

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-12 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
        <div className="h-[520px] rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
      </div>
    );
  }

  if (rooms.length === 0) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center max-w-xl mx-auto my-12 space-y-4">
        <h2 className="font-display text-xl font-semibold">Set Up Office Shoot Locations</h2>
        <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
          {isLeadershipRole(currentUser.role)
            ? "Load your Podcast Studio, Kitchen (Cooking Show), Gym (Gymbhai), Ammar's Studio, Doctor's Clinic, and Other location setup in one click."
            : 'Ask your Director, HR, or Studio Coordinator to initialize your shoot locations before creating bookings.'}
        </p>
        {isLeadershipRole(currentUser.role) && (
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <button
              type="button"
              disabled={seeding}
              onClick={onSeedSampleData}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4" />
              <span>{seeding ? 'Setting up Studio...' : 'Load Office Shoot Setup'}</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Single Cameraman Summary Strip */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
            <Camera className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <span>Single Cameraman Booking Schedule (Next 7 Days)</span>
          </div>
          <div className="flex flex-wrap items-center gap-4 text-xs">
            {upcomingSoon.length > 0 && (
              <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-300 font-medium">
                <Bell className="w-3.5 h-3.5 shrink-0" />
                Soon: {upcomingSoon[0].booking.showName || upcomingSoon[0].booking.title} at{' '}
                {formatTimeShort(upcomingSoon[0].startMs)}
              </span>
            )}
            {deadlinesToday.length > 0 && (
              <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
                <Clock className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                {deadlinesToday.length} editor{' '}
                {deadlinesToday.length === 1 ? 'deadline' : 'deadlines'} due today
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-3 overflow-x-auto pb-0.5 text-xs text-slate-600 dark:text-slate-300">
          {cameramanSchedule.length === 0 ? (
            <span className="text-slate-500 dark:text-slate-400">
              Cameraman is unbooked for the next 7 days.
            </span>
          ) : (
            cameramanSchedule.slice(0, 6).map((occ) => (
              <button
                key={`cam-${occ.occurrenceKey}`}
                type="button"
                onClick={() => onSelectOccurrence(occ)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:border-indigo-400 transition-colors whitespace-nowrap shrink-0"
              >
                {occ.booking.fullDayLock && (
                  <Lock className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
                )}
                <span className="font-mono-tabular font-medium text-slate-900 dark:text-slate-100">
                  {new Date(occ.startMs).toLocaleDateString([], {
                    weekday: 'short',
                    month: 'short',
                    day: 'numeric',
                  })}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                  {occ.booking.showName || occ.booking.title}
                </span>
                <span className="text-slate-400">
                  ({occ.booking.fullDayLock ? 'Full Day' : formatTimeShort(occ.startMs)})
                </span>
              </button>
            ))
          )}
        </div>
      </div>

      {/* Top Controls Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-0.5">
            <button
              type="button"
              onClick={() => stepAnchor(-1)}
              aria-label="Previous"
              className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setAnchorMs(startOfDayMs(Date.now()))}
              className="px-3 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap"
            >
              Today
            </button>
            <button
              type="button"
              onClick={() => stepAnchor(1)}
              aria-label="Next"
              className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <h2 className="font-display text-sm sm:text-base font-semibold text-slate-900 dark:text-slate-100 px-1">
            {anchorLabel}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search show, location, task..."
              className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 w-48"
            />
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg">
            {(
              [
                ['week', 'Week'],
                ['day', 'Day'],
                ['month', 'Month'],
                ['agenda', 'Agenda'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setViewMode(mode)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                  viewMode === mode
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Split: Left Mini-Calendar + Calendars Filter | Right Calendar Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Left Sidebar Panel (Mini Month Picker + Location & Task Checkboxes) */}
        <aside className="xl:col-span-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-5">
          {/* Mini Month Calendar */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                {new Date(miniCalMonthMs).toLocaleDateString([], {
                  month: 'long',
                  year: 'numeric',
                })}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="Previous month"
                  onClick={() => {
                    const d = new Date(miniCalMonthMs);
                    d.setMonth(d.getMonth() - 1);
                    setMiniCalMonthMs(d.getTime());
                  }}
                  className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Next month"
                  onClick={() => {
                    const d = new Date(miniCalMonthMs);
                    d.setMonth(d.getMonth() + 1);
                    setMiniCalMonthMs(d.getTime());
                  }}
                  className="p-1 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center">
              {MINI_WEEKDAYS.map((wd, idx) => (
                <div
                  key={`${wd}-${idx}`}
                  className="text-[11px] font-medium text-slate-400 dark:text-slate-500 py-1"
                >
                  {wd}
                </div>
              ))}
              {miniCalDays.map((day) => {
                const isToday = day.dateKey === todayKey;
                const isSelected = day.dateKey === selectedKey;
                const hasItems = miniCalActiveDates.has(day.dateKey);

                return (
                  <button
                    key={day.dateKey}
                    type="button"
                    onClick={() => setAnchorMs(day.ms)}
                    className={`h-7 w-7 mx-auto rounded-full text-[11px] font-mono-tabular flex items-center justify-center transition-colors relative ${
                      isToday
                        ? 'bg-indigo-600 text-white font-semibold'
                        : isSelected
                          ? 'bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-200 font-semibold'
                          : day.isCurrentMonth
                            ? 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                            : 'text-slate-400 dark:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800'
                    } ${hasItems && !isToday ? 'underline decoration-indigo-400 underline-offset-2' : ''}`}
                  >
                    {day.dayNumber}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-2.5">
            <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
              Locations &amp; Tasks
            </div>
            <div className="space-y-2">
              {activeRooms.map((room) => {
                const checked = !hiddenRoomIds.has(room.id);
                return (
                  <label
                    key={room.id}
                    className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleRoomVisibility(room.id)}
                      className={`rounded border-slate-300 dark:border-slate-700 ${ROOM_CHECKBOX_ACCENT[room.color]}`}
                    />
                    <span className="truncate">{room.name}</span>
                  </label>
                );
              })}
              <label className="flex items-center gap-2.5 text-xs text-slate-700 dark:text-slate-300 cursor-pointer pt-1 border-t border-slate-100 dark:border-slate-800">
                <input
                  type="checkbox"
                  checked={showTasks}
                  onChange={(e) => setShowTasks(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-700 accent-emerald-600"
                />
                <span className="truncate font-medium">Editing &amp; Tasks</span>
              </label>
            </div>
          </div>
        </aside>

        {/* Right Main Calendar Grid */}
        <div className="xl:col-span-9 min-w-0">
          {/* WEEK VIEW: Google Calendar Time-on-Left 7-Day Grid */}
          {viewMode === 'week' && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <div className="min-w-[820px]">
                  {/* Weekday Headers */}
                  <div
                    className="grid border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70"
                    style={{
                      gridTemplateColumns: `${TIME_COL_WIDTH}px repeat(7, minmax(0, 1fr))`,
                    }}
                  >
                    <div className="px-2 py-3 text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400 border-r border-slate-200 dark:border-slate-800 flex items-end justify-center">
                      {tzLabel}
                    </div>
                    {weekDays.map((day) => {
                      const isToday = day.dateKey === todayKey;
                      const isSelected = day.dateKey === selectedKey;
                      return (
                        <button
                          key={day.dateKey}
                          type="button"
                          onClick={() => onNewBooking(day.ms + 10 * 60 * 60 * 1000)}
                          className="py-2.5 px-2 text-center border-r last:border-r-0 border-slate-200 dark:border-slate-800 hover:bg-slate-100/70 dark:hover:bg-slate-800/40 transition-colors"
                        >
                          <div
                            className={`text-[11px] font-semibold tracking-wide ${
                              isToday
                                ? 'text-indigo-600 dark:text-indigo-400'
                                : 'text-slate-500 dark:text-slate-400'
                            }`}
                          >
                            {day.weekdayShort}
                          </div>
                          <div
                            className={`mt-1 w-8 h-8 mx-auto rounded-full font-mono-tabular text-sm font-semibold flex items-center justify-center ${
                              isToday
                                ? 'bg-indigo-600 text-white'
                                : isSelected
                                  ? 'bg-indigo-100 dark:bg-indigo-900/60 text-indigo-700 dark:text-indigo-200'
                                  : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {day.dayNum}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* All-Day Locks & Editing Tasks Strip */}
                  <div
                    className="grid border-b border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/40"
                    style={{
                      gridTemplateColumns: `${TIME_COL_WIDTH}px repeat(7, minmax(0, 1fr))`,
                    }}
                  >
                    <div className="px-2 py-2 text-[10px] font-medium text-slate-400 dark:text-slate-500 border-r border-slate-200 dark:border-slate-800 flex items-center justify-center text-center leading-tight">
                      Locks &amp; Tasks
                    </div>
                    {weekDays.map((day) => {
                      const dayFullLocks = occurrences.filter(
                        (occ) => occ.dateKey === day.dateKey && occ.booking.fullDayLock
                      );
                      const dayTasks = tasksByDate.get(day.dateKey) || [];
                      return (
                        <div
                          key={`allday-${day.dateKey}`}
                          className="p-1.5 border-r last:border-r-0 border-slate-200 dark:border-slate-800 space-y-1 min-h-[34px]"
                        >
                          {dayFullLocks.map((occ) => (
                            <button
                              key={`lock-${occ.occurrenceKey}`}
                              type="button"
                              onClick={() => onSelectOccurrence(occ)}
                              className="w-full text-left px-1.5 py-1 rounded border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/60 text-amber-950 dark:text-amber-100 text-[11px] leading-tight truncate flex items-center gap-1"
                            >
                              <Lock className="w-2.5 h-2.5 shrink-0 text-amber-600 dark:text-amber-400" />
                              <span className="truncate font-semibold">
                                {occ.booking.showName || occ.booking.title}
                              </span>
                            </button>
                          ))}
                          {dayTasks.map((task) => {
                            const isDone = task.status === 'completed';
                            const isOverdue = !isDone && task.dueDateMs < nowMs;
                            const label = TASK_LABEL[task.taskType] || 'Edit';
                            return (
                              <button
                                key={`wtask-${task.id}`}
                                type="button"
                                onClick={() => onSelectTask?.(task)}
                                className={`w-full text-left px-1.5 py-1 rounded border text-[11px] leading-tight truncate flex items-center gap-1 ${
                                  isDone
                                    ? 'border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 text-slate-400 line-through'
                                    : isOverdue
                                      ? 'border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-rose-900 dark:text-rose-100'
                                      : 'border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 text-emerald-950 dark:text-emerald-100'
                                }`}
                              >
                                <Film className="w-2.5 h-2.5 shrink-0" />
                                <span className="truncate">
                                  <span className="font-semibold">{label}:</span>{' '}
                                  {task.showName || task.title} ({task.assigneeName.split(' ')[0]})
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>

                  {/* Scrollable Hourly Grid (Time on Left Column) */}
                  <div className="max-h-[660px] overflow-y-auto">
                    <div
                      className="grid relative"
                      style={{
                        gridTemplateColumns: `${TIME_COL_WIDTH}px repeat(7, minmax(0, 1fr))`,
                        height: `${HOURS.length * HOUR_HEIGHT}px`,
                      }}
                    >
                      {/* Left Time Gutter */}
                      <div className="border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
                        {HOURS.map((hour) => (
                          <div
                            key={hour}
                            style={{ height: `${HOUR_HEIGHT}px` }}
                            className="pr-2 pt-1 text-right text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800/70"
                          >
                            {formatHourLabel(hour)}
                          </div>
                        ))}
                      </div>

                      {/* 7 Day Columns */}
                      {weekDays.map((day) => {
                        const dayTimedOccurrences = occurrences.filter(
                          (occ) => occ.dateKey === day.dateKey
                        );
                        const positioned = assignDayLanes(dayTimedOccurrences);
                        const isToday = day.dateKey === todayKey;

                        return (
                          <div
                            key={`col-${day.dateKey}`}
                            className={`relative border-r last:border-r-0 border-slate-200 dark:border-slate-800 ${
                              isToday ? 'bg-indigo-50/20 dark:bg-indigo-950/10' : ''
                            }`}
                          >
                            {/* Current Red Time Line on Today */}
                            {isToday && currentHourPositionPx !== null && (
                              <div
                                className="absolute left-0 right-0 z-20 pointer-events-none border-t-2 border-rose-500"
                                style={{ top: `${currentHourPositionPx}px` }}
                              >
                                <span className="block w-2.5 h-2.5 rounded-full bg-rose-500 -mt-[6px] -ml-[5px]" />
                              </div>
                            )}

                            {/* Clickable Hourly Slots */}
                            {HOURS.map((hour) => {
                              const slotD = new Date(day.ms);
                              slotD.setHours(hour, 0, 0, 0);
                              const slotMs = slotD.getTime();
                              return (
                                <button
                                  key={`${day.dateKey}-${hour}`}
                                  type="button"
                                  onClick={() => onNewBooking(slotMs)}
                                  aria-label={`Book on ${day.label} at ${formatHourLabel(hour)}`}
                                  style={{ height: `${HOUR_HEIGHT}px` }}
                                  className="w-full block text-left border-b border-slate-100 dark:border-slate-800/70 hover:bg-indigo-50/50 dark:hover:bg-indigo-950/30 transition-colors group"
                                >
                                  <span className="opacity-0 group-hover:opacity-100 inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-medium text-indigo-600 dark:text-indigo-400">
                                    <Plus className="w-2.5 h-2.5" />
                                    {formatHourLabel(hour)}
                                  </span>
                                </button>
                              );
                            })}

                            {/* Timed Bookings positioned in exact hour slots */}
                            {positioned.map(({ occurrence: occ, lane, totalLanes }) => {
                              const room = rooms.find((r) => r.id === occ.booking.roomId);
                              const tone = room ? ROOM_SURFACE[room.color] : ROOM_SURFACE.indigo;
                              const { topPx, heightPx } = computeBlockGeometry(
                                occ.startMs,
                                occ.endMs
                              );
                              const widthPct = 100 / totalLanes;
                              const leftPct = lane * widthPct;
                              const usesCam =
                                occ.booking.usesCameraman ?? occ.booking.bookingType === 'shoot';

                              return (
                                <button
                                  key={occ.occurrenceKey}
                                  type="button"
                                  onClick={() => onSelectOccurrence(occ)}
                                  style={{
                                    top: `${topPx}px`,
                                    height: `${heightPx}px`,
                                    left: `calc(${leftPct}% + 2px)`,
                                    width: `calc(${widthPct}% - 4px)`,
                                  }}
                                  className={`absolute z-10 rounded-md border px-2 py-1 text-left overflow-hidden shadow-xs hover:opacity-95 transition-opacity ${tone}`}
                                >
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="text-[11px] font-semibold truncate">
                                      {occ.booking.showName || occ.booking.title}
                                    </span>
                                    <span className="flex items-center gap-0.5 shrink-0">
                                      {occ.booking.fullDayLock && (
                                        <Lock className="w-2.5 h-2.5 opacity-80" />
                                      )}
                                      {usesCam && <Camera className="w-2.5 h-2.5 opacity-80" />}
                                      {occ.booking.recurrence !== 'none' && (
                                        <Repeat className="w-2.5 h-2.5 opacity-75" />
                                      )}
                                    </span>
                                  </div>
                                  <div className="text-[10px] font-mono-tabular opacity-85 truncate">
                                    {formatTimeShort(occ.startMs)}–{formatTimeShort(occ.endMs)}
                                  </div>
                                  {heightPx >= 46 && (
                                    <div className="text-[10px] opacity-80 truncate">
                                      {occ.booking.customLocation || occ.booking.roomName}
                                    </div>
                                  )}
                                </button>
                              );
                            })}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* DAY VIEW: Time on Left Column + Selected Date + Locations */}
          {viewMode === 'day' && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <div className="min-w-[740px]">
                  <div
                    className="grid border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70"
                    style={{
                      gridTemplateColumns: `${TIME_COL_WIDTH}px repeat(${Math.max(1, visibleRooms.length)}, minmax(150px, 1fr))`,
                    }}
                  >
                    <div className="px-2 py-3 text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400 border-r border-slate-200 dark:border-slate-800 flex items-end justify-center">
                      {tzLabel}
                    </div>
                    {visibleRooms.map((room) => (
                      <div
                        key={room.id}
                        className="px-3 py-3 border-r last:border-r-0 border-slate-200 dark:border-slate-800"
                      >
                        <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {room.name}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {room.equipment.slice(0, 2).join(' · ')}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Tasks Due on Selected Day Strip */}
                  {(tasksByDate.get(selectedKey) || []).length > 0 && (
                    <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 bg-emerald-50/40 dark:bg-emerald-950/20 flex flex-wrap items-center gap-2">
                      <span className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-1">
                        <Film className="w-3.5 h-3.5" />
                        <span>Tasks Due ({selectedKey}):</span>
                      </span>
                      {(tasksByDate.get(selectedKey) || []).map((task) => (
                        <button
                          key={`daytask-${task.id}`}
                          type="button"
                          onClick={() => onSelectTask?.(task)}
                          className="text-xs font-medium text-emerald-900 dark:text-emerald-100 hover:underline"
                        >
                          {TASK_LABEL[task.taskType]}: {task.showName || task.title} (
                          {task.assigneeName} · {formatTimeShort(task.dueDateMs)})
                        </button>
                      ))}
                    </div>
                  )}

                  <div className="max-h-[660px] overflow-y-auto">
                    <div
                      className="grid relative"
                      style={{
                        gridTemplateColumns: `${TIME_COL_WIDTH}px repeat(${Math.max(1, visibleRooms.length)}, minmax(150px, 1fr))`,
                        height: `${HOURS.length * HOUR_HEIGHT}px`,
                      }}
                    >
                      {selectedKey === todayKey && currentHourPositionPx !== null && (
                        <div
                          className="absolute left-0 right-0 z-20 pointer-events-none border-t-2 border-rose-500"
                          style={{ top: `${currentHourPositionPx}px` }}
                        >
                          <span className="inline-block -translate-y-1/2 ml-1 px-1.5 py-0.5 text-[10px] font-mono-tabular font-semibold bg-rose-500 text-white rounded">
                            {formatTimeShort(nowMs)}
                          </span>
                        </div>
                      )}

                      <div className="border-r border-slate-200 dark:border-slate-800">
                        {HOURS.map((hour) => (
                          <div
                            key={hour}
                            style={{ height: `${HOUR_HEIGHT}px` }}
                            className="pr-2 pt-1 text-right text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800/70"
                          >
                            {formatHourLabel(hour)}
                          </div>
                        ))}
                      </div>

                      {visibleRooms.map((room) => {
                        const roomOccurrences = occurrences.filter(
                          (occ) => occ.booking.roomId === room.id
                        );
                        const dayStart = startOfDayMs(anchorMs);

                        return (
                          <div
                            key={room.id}
                            className="relative border-r last:border-r-0 border-slate-200 dark:border-slate-800"
                          >
                            {HOURS.map((hour) => {
                              const slotD = new Date(dayStart);
                              slotD.setHours(hour, 0, 0, 0);
                              const slotMs = slotD.getTime();

                              return (
                                <button
                                  key={hour}
                                  type="button"
                                  onClick={() => onNewBooking(slotMs, room.id)}
                                  aria-label={`Book ${room.name} at ${formatHourLabel(hour)}`}
                                  style={{ height: `${HOUR_HEIGHT}px` }}
                                  className="w-full block text-left border-b border-slate-100 dark:border-slate-800/70 hover:bg-indigo-50/40 dark:hover:bg-indigo-950/25 transition-colors group"
                                >
                                  <span className="opacity-0 group-hover:opacity-100 inline-flex items-center gap-1 px-2 py-1 text-[11px] text-indigo-600 dark:text-indigo-400">
                                    <Plus className="w-3 h-3" /> {formatHourLabel(hour)}
                                  </span>
                                </button>
                              );
                            })}

                            {roomOccurrences.map((occ) => {
                              const { topPx, heightPx } = computeBlockGeometry(
                                occ.startMs,
                                occ.endMs
                              );
                              const usesCam =
                                occ.booking.usesCameraman ?? occ.booking.bookingType === 'shoot';

                              return (
                                <button
                                  key={occ.occurrenceKey}
                                  type="button"
                                  onClick={() => onSelectOccurrence(occ)}
                                  style={{ top: `${topPx}px`, height: `${heightPx}px` }}
                                  className={`absolute left-1.5 right-1.5 z-10 rounded-lg border px-2.5 py-1.5 text-left overflow-hidden transition-opacity hover:opacity-95 ${
                                    ROOM_SURFACE[room.color]
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-1.5">
                                    <span className="text-xs font-semibold truncate">
                                      {occ.booking.showName ? `${occ.booking.showName}: ` : ''}
                                      {occ.booking.title}
                                    </span>
                                    <span className="flex items-center gap-1 shrink-0">
                                      {occ.booking.fullDayLock && (
                                        <Lock className="w-3 h-3 opacity-80" />
                                      )}
                                      {usesCam && <Camera className="w-3 h-3 opacity-80" />}
                                      {occ.booking.recurrence !== 'none' && (
                                        <Repeat className="w-3 h-3 opacity-75" />
                                      )}
                                    </span>
                                  </div>
                                  <div className="text-[11px] opacity-80 font-mono-tabular truncate">
                                    {formatTimeShort(occ.startMs)}–{formatTimeShort(occ.endMs)} ·{' '}
                                    {occ.booking.customLocation
                                      ? occ.booking.customLocation
                                      : usesCam
                                        ? 'Cameraman Booked'
                                        : 'No Cam'}{' '}
                                    · {occ.booking.ownerName}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* MONTH VIEW */}
          {viewMode === 'month' && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
              <div className="hidden sm:grid grid-cols-7 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
                {WEEKDAY_NAMES.map((wd) => (
                  <div
                    key={wd}
                    className="px-3 py-2.5 text-xs font-semibold text-slate-600 dark:text-slate-300 border-r last:border-r-0 border-slate-200 dark:border-slate-800"
                  >
                    {wd}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-7">
                {monthDays.map((day) => {
                  const dayOccurrences = occurrences.filter((occ) => occ.dateKey === day.dateKey);
                  const dayTasks = tasksByDate.get(day.dateKey) || [];
                  const isToday = day.dateKey === todayKey;
                  const hasFullDayLock = dayOccurrences.some((occ) => occ.booking.fullDayLock);

                  return (
                    <div
                      key={day.dateKey}
                      className={`min-h-[135px] p-2.5 border-b border-r border-slate-200 dark:border-slate-800 flex flex-col gap-1.5 ${
                        !day.isCurrentMonth ? 'opacity-45 bg-slate-50/50 dark:bg-slate-950/40' : ''
                      } ${isToday ? 'bg-indigo-50/40 dark:bg-indigo-950/20' : ''}`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={`font-mono-tabular text-xs font-semibold ${
                            isToday
                              ? 'text-indigo-600 dark:text-indigo-400'
                              : 'text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {day.dayNumber}
                          {isToday ? ' · Today' : ''}
                        </span>
                        <div className="flex items-center gap-1">
                          {hasFullDayLock && (
                            <Lock className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                          )}
                          <button
                            type="button"
                            onClick={() => onNewBooking(day.ms + 10 * 60 * 60 * 1000)}
                            aria-label={`Book on ${day.dateKey}`}
                            className="p-0.5 rounded text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="space-y-1">
                        {dayOccurrences.map((occ) => {
                          const room = rooms.find((r) => r.id === occ.booking.roomId);
                          const tone = room ? ROOM_SURFACE[room.color] : ROOM_SURFACE.indigo;
                          return (
                            <button
                              key={occ.occurrenceKey}
                              type="button"
                              onClick={() => onSelectOccurrence(occ)}
                              className={`w-full text-left px-1.5 py-1 rounded border text-[11px] leading-tight truncate ${tone}`}
                            >
                              <span className="font-semibold">Rec: </span>
                              <span>{occ.booking.showName || occ.booking.title}</span>
                              <span className="font-mono-tabular opacity-80">
                                {' '}
                                ·{' '}
                                {occ.booking.fullDayLock
                                  ? 'Full Day'
                                  : formatTimeShort(occ.startMs)}
                              </span>
                            </button>
                          );
                        })}

                        {dayTasks.map((task) => {
                          const isDone = task.status === 'completed';
                          const taskLabel = TASK_LABEL[task.taskType] || 'Editing';
                          return (
                            <button
                              key={task.id}
                              type="button"
                              onClick={() => onSelectTask?.(task)}
                              className={`w-full text-left px-1.5 py-1 rounded border text-[11px] leading-tight truncate ${
                                isDone
                                  ? 'bg-slate-100 dark:bg-slate-900 border-slate-200 dark:border-slate-800 text-slate-400 line-through'
                                  : 'bg-emerald-50/70 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-950 dark:text-emerald-100'
                              }`}
                            >
                              <span className="font-semibold">{taskLabel}: </span>
                              <span>
                                {task.showName ? `${task.showName} — ` : ''}
                                {task.assigneeName}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* AGENDA VIEW */}
          {viewMode === 'agenda' && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl divide-y divide-slate-200 dark:divide-slate-800">
              {occurrences.length === 0 ? (
                <div className="p-8 text-center space-y-3">
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    No scheduled shoots or recordings in this 14-day window.
                  </p>
                  <button
                    type="button"
                    onClick={() => onNewBooking()}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Book Studio / Cameraman</span>
                  </button>
                </div>
              ) : (
                occurrences.map((occ) => {
                  const usesCam = occ.booking.usesCameraman ?? occ.booking.bookingType === 'shoot';
                  const hasValidMap = Boolean(
                    occ.booking.mapLink?.trim() && isValidHttpUrl(occ.booking.mapLink)
                  );
                  return (
                    <div
                      key={occ.occurrenceKey}
                      className="px-5 py-3.5 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors flex flex-wrap items-center justify-between gap-4"
                    >
                      <button
                        type="button"
                        onClick={() => onSelectOccurrence(occ)}
                        className="flex-1 text-left space-y-1 min-w-0"
                      >
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {occ.booking.showName ? `[${occ.booking.showName}] ` : ''}
                            {occ.booking.title}
                          </span>
                          {occ.booking.fullDayLock && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-600 dark:text-amber-400">
                              <Lock className="w-3 h-3" />
                              Day Lock
                            </span>
                          )}
                          {usesCam && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-400">
                              <Camera className="w-3 h-3" />
                              Cameraman
                            </span>
                          )}
                          {occ.booking.recurrence !== 'none' && (
                            <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                              <Repeat className="w-3 h-3" />
                              {occ.booking.recurrence}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                          <span>{occ.booking.roomName}</span>
                          {occ.booking.customLocation && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-slate-700 dark:text-slate-300 font-medium">
                                {occ.booking.customLocation}
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>Booked by {occ.booking.ownerName}</span>
                        </div>
                      </button>
                      <div className="flex items-center gap-4 shrink-0">
                        {hasValidMap && (
                          <a
                            href={occ.booking.mapLink!.trim()}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                            <span>Map Link</span>
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => onSelectOccurrence(occ)}
                          className="text-right font-mono-tabular text-xs text-slate-700 dark:text-slate-300 shrink-0"
                        >
                          <div className="font-medium">{occ.dateKey}</div>
                          <div className="text-slate-500 dark:text-slate-400">
                            {formatTimeShort(occ.startMs)} – {formatTimeShort(occ.endMs)}
                          </div>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
