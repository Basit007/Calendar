import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Camera,
  ChevronLeft,
  ChevronRight,
  Film,
  Lock,
  Maximize2,
  Minimize2,
  Moon,
  Repeat,
  Sun,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  assignDayLanes,
  endOfDayMs,
  endOfMonthMs,
  expandAllOccurrences,
  formatCountdown,
  formatDateKey,
  formatHourLabel,
  formatTimeShort,
  getMonthGridDays,
  getTimezoneOffsetLabel,
  startOfDayMs,
  startOfMonthMs,
  startOfWeekMs,
} from '../lib/scheduleEngine';
import type {
  BookingOccurrence,
  ProductionTask,
  RoomColor,
  StudioBooking,
  StudioRoom,
  TaskType,
} from '../types';

interface OfficeDisplayViewProps {
  rooms: StudioRoom[];
  bookings: StudioBooking[];
  tasks: ProductionTask[];
  nowMs: number;
  isDark: boolean;
  onToggleTheme: () => void;
  onExitDisplay: () => void;
  exitLabel?: string;
}

type DisplayMode = 'weekly' | 'monthly';

const START_HOUR = 7;
const END_HOUR = 21; // 7 AM to 9 PM
const HOURS = Array.from({ length: END_HOUR - START_HOUR + 1 }, (_, i) => i + START_HOUR);
const HOUR_HEIGHT = 48;
const TIME_COL_WIDTH = 68;
const WEEKDAY_HEADERS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const TASK_TYPE_LABELS: Record<TaskType, string> = {
  video_edit: 'Editing',
  shoot_prep: 'Shoot Prep',
  color_grade: 'Color Grade',
  audio_mix: 'Audio Mix',
  client_delivery: 'Delivery',
  admin: 'Admin',
};

const RECORDING_TONES: Record<RoomColor, string> = {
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

function playStudioChime(): void {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const freqs = [587.33, 880];
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.16);
      gain.gain.setValueAtTime(0.001, now + idx * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.12, now + idx * 0.16 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.16 + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.16);
      osc.stop(now + idx * 0.16 + 0.38);
    });
  } catch {
    // Ignore autoplay blocks gracefully
  }
}

export const OfficeDisplayView: React.FC<OfficeDisplayViewProps> = ({
  rooms,
  bookings,
  tasks,
  nowMs,
  isDark,
  onToggleTheme,
  onExitDisplay,
  exitLabel = 'Workspace',
}) => {
  const [displayMode, setDisplayMode] = useState<DisplayMode>('weekly');
  const [anchorMs, setAnchorMs] = useState<number>(() => startOfDayMs(Date.now()));
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
  const [chimeEnabled, setChimeEnabled] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const announcedKeysRef = useRef<Set<string>>(new Set());

  const todayKey = formatDateKey(nowMs);
  const tzLabel = useMemo(() => getTimezoneOffsetLabel(), []);

  // Pre-shoot alerts for today's upcoming recordings
  const upcomingAlerts = useMemo(() => {
    const soonStart = nowMs;
    const soonEnd = nowMs + 15 * 60 * 1000;
    return expandAllOccurrences(bookings, startOfDayMs(nowMs), endOfDayMs(nowMs)).filter(
      (occ) => occ.startMs > soonStart && occ.startMs <= soonEnd
    );
  }, [bookings, nowMs]);

  useEffect(() => {
    if (!chimeEnabled) return;
    for (const occ of upcomingAlerts) {
      const minsLeft = (occ.startMs - nowMs) / 60000;
      if (minsLeft <= 5 && !announcedKeysRef.current.has(occ.occurrenceKey)) {
        announcedKeysRef.current.add(occ.occurrenceKey);
        playStudioChime();
      }
    }
  }, [chimeEnabled, upcomingAlerts, nowMs]);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      // Safe fallback inside restricted iframe environments
    }
  };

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
      };
    });
  }, [anchorMs]);

  const monthDays = useMemo(() => getMonthGridDays(anchorMs), [anchorMs]);

  const visibleRange = useMemo(() => {
    if (displayMode === 'weekly') {
      const start = weekDays[0]?.ms ?? startOfWeekMs(anchorMs);
      const end = endOfDayMs(weekDays[6]?.ms ?? start + 6 * 24 * 60 * 60 * 1000);
      return { start, end };
    }
    const start = monthDays[0]?.ms ?? startOfMonthMs(anchorMs);
    const end = endOfDayMs(monthDays[monthDays.length - 1]?.ms ?? endOfMonthMs(anchorMs));
    return { start, end };
  }, [displayMode, anchorMs, weekDays, monthDays]);

  const occurrencesByDate = useMemo(() => {
    const map = new Map<string, BookingOccurrence[]>();
    const all = expandAllOccurrences(bookings, visibleRange.start, visibleRange.end);
    for (const occ of all) {
      const list = map.get(occ.dateKey) || [];
      list.push(occ);
      map.set(occ.dateKey, list);
    }
    return map;
  }, [bookings, visibleRange]);

  const tasksByDate = useMemo(() => {
    const map = new Map<string, ProductionTask[]>();
    const sorted = [...tasks].sort((a, b) => a.dueDateMs - b.dueDateMs);
    for (const task of sorted) {
      if (task.dueDateMs < visibleRange.start || task.dueDateMs > visibleRange.end) continue;
      const key = formatDateKey(task.dueDateMs);
      const list = map.get(key) || [];
      list.push(task);
      map.set(key, list);
    }
    return map;
  }, [tasks, visibleRange]);

  const stepPeriod = (direction: -1 | 1) => {
    const d = new Date(anchorMs);
    if (displayMode === 'weekly') {
      d.setDate(d.getDate() + direction * 7);
    } else {
      d.setMonth(d.getMonth() + direction);
    }
    setAnchorMs(d.getTime());
  };

  const periodTitle = useMemo(() => {
    if (displayMode === 'weekly') {
      const first = weekDays[0]?.ms || anchorMs;
      const last = weekDays[6]?.ms || anchorMs;
      return `${new Date(first).toLocaleDateString([], { month: 'short', day: 'numeric' })} – ${new Date(last).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })}`;
    }
    return new Date(anchorMs).toLocaleDateString([], { month: 'long', year: 'numeric' });
  }, [displayMode, anchorMs, weekDays]);

  const currentHourPositionPx = useMemo(() => {
    const d = new Date(nowMs);
    const hoursFloat = d.getHours() + d.getMinutes() / 60;
    if (hoursFloat < START_HOUR || hoursFloat > END_HOUR + 1) return null;
    return (hoursFloat - START_HOUR) * HOUR_HEIGHT;
  }, [nowMs]);

  const computeBlockGeometry = (startMs: number, endMs: number) => {
    const startD = new Date(startMs);
    const endD = new Date(endMs);
    const startHours = startD.getHours() + startD.getMinutes() / 60;
    const endHours = endD.getHours() + endD.getMinutes() / 60;
    const clampedStart = Math.max(START_HOUR, startHours);
    const clampedEnd = Math.min(END_HOUR + 1, Math.max(clampedStart + 0.5, endHours));
    const topPx = (clampedStart - START_HOUR) * HOUR_HEIGHT + 2;
    const heightPx = Math.max(26, (clampedEnd - clampedStart) * HOUR_HEIGHT - 4);
    return { topPx, heightPx };
  };

  const clockStr = new Date(nowMs).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const todayFullLabel = new Date(nowMs).toLocaleDateString([], {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  const selectedDayRecordings = selectedDateKey ? occurrencesByDate.get(selectedDateKey) || [] : [];
  const selectedDayTasks = selectedDateKey ? tasksByDate.get(selectedDateKey) || [] : [];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Large-Screen Calendar Header */}
      <header className="px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-6">
          <div className="space-y-0.5">
            <div className="font-display text-lg font-bold tracking-tight">
              KP9 Calendar
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">{todayFullLabel}</div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-0.5">
              <button
                type="button"
                onClick={() => stepPeriod(-1)}
                aria-label="Previous period"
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
                onClick={() => stepPeriod(1)}
                aria-label="Next period"
                className="p-1.5 rounded-md text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
            <h2 className="font-display text-base font-semibold px-1 whitespace-nowrap">
              {periodTitle}
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Weekly / Monthly Switch */}
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg">
            <button
              type="button"
              onClick={() => setDisplayMode('weekly')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                displayMode === 'weekly'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Weekly
            </button>
            <button
              type="button"
              onClick={() => setDisplayMode('monthly')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                displayMode === 'monthly'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Monthly
            </button>
          </div>

          <div className="font-mono-tabular text-2xl font-semibold tracking-tight px-2">
            {clockStr}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setChimeEnabled((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                chimeEnabled
                  ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {chimeEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              <span>{chimeEnabled ? 'Chime On' : 'Chime Off'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Toggle dark mode"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              aria-label="Toggle fullscreen"
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </button>

            <button
              type="button"
              onClick={onExitDisplay}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90 transition-opacity whitespace-nowrap"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{exitLabel}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Pre-Shoot Notification Banner */}
      {upcomingAlerts.length > 0 && (
        <div className="px-6 py-2 bg-amber-50 dark:bg-amber-950/60 border-b border-amber-200 dark:border-amber-800 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 text-sm font-semibold text-amber-800 dark:text-amber-200">
            <Bell className="w-4 h-4 shrink-0" />
            <span>
              Recording starting in {formatCountdown(upcomingAlerts[0].startMs, nowMs)}:{' '}
              {upcomingAlerts[0].booking.showName || upcomingAlerts[0].booking.title} —{' '}
              {upcomingAlerts[0].booking.roomName}
            </span>
          </div>
          {upcomingAlerts.length > 1 && (
            <span className="text-xs font-medium text-amber-700 dark:text-amber-300">
              +{upcomingAlerts.length - 1} more starting within 15 minutes
            </span>
          )}
        </div>
      )}

      {/* Main Calendar Canvas */}
      <main className="flex-1 p-4 sm:p-5 flex flex-col gap-3">
        {/* Legend Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400 px-1">
          <div className="flex flex-wrap items-center gap-4">
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
              <Camera className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
              <span>Booked Recording Slot</span>
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
              <Film className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Editing &amp; Tasks Due</span>
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium text-amber-700 dark:text-amber-300">
              <Lock className="w-3.5 h-3.5" />
              <span>Full-Day Lock</span>
            </span>
          </div>
          <span>Click any date or slot to view full schedule</span>
        </div>

        {/* WEEKLY CALENDAR VIEW (Time on Left Column) */}
        {displayMode === 'weekly' && (
          <div className="flex-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col">
            <div className="overflow-x-auto flex-1 flex flex-col">
              <div className="min-w-[900px] flex-1 flex flex-col">
                {/* Weekday Header Row */}
                <div
                  className="grid border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70"
                  style={{
                    gridTemplateColumns: `${TIME_COL_WIDTH}px repeat(7, minmax(0, 1fr))`,
                  }}
                >
                  <div className="px-2 py-2.5 text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400 border-r border-slate-200 dark:border-slate-800 flex items-end justify-center">
                    {tzLabel}
                  </div>
                  {weekDays.map((day) => {
                    const isToday = day.dateKey === todayKey;
                    return (
                      <button
                        key={day.dateKey}
                        type="button"
                        onClick={() => setSelectedDateKey(day.dateKey)}
                        className="py-2 px-2 text-center border-r last:border-r-0 border-slate-200 dark:border-slate-800 hover:bg-slate-100/70 dark:hover:bg-slate-800/40 transition-colors"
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
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {day.dayNum}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* All-Day Locks & Tasks Row */}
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
                    const dayRecordings = occurrencesByDate.get(day.dateKey) || [];
                    const dayFullLocks = dayRecordings.filter((occ) => occ.booking.fullDayLock);
                    const dayTasks = tasksByDate.get(day.dateKey) || [];

                    return (
                      <div
                        key={`tv-allday-${day.dateKey}`}
                        className="p-1.5 border-r last:border-r-0 border-slate-200 dark:border-slate-800 space-y-1 min-h-[34px]"
                      >
                        {dayFullLocks.map((occ) => (
                          <button
                            key={`tv-lock-${occ.occurrenceKey}`}
                            type="button"
                            onClick={() => setSelectedDateKey(day.dateKey)}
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
                          const label = TASK_TYPE_LABELS[task.taskType] || 'Edit';
                          return (
                            <button
                              key={`tv-task-${task.id}`}
                              type="button"
                              onClick={() => setSelectedDateKey(day.dateKey)}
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

                {/* Scrollable Hourly Grid */}
                <div className="flex-1 overflow-y-auto">
                  <div
                    className="grid relative"
                    style={{
                      gridTemplateColumns: `${TIME_COL_WIDTH}px repeat(7, minmax(0, 1fr))`,
                      height: `${HOURS.length * HOUR_HEIGHT}px`,
                    }}
                  >
                    {/* Left Time Column */}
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
                      const dayRecordings = occurrencesByDate.get(day.dateKey) || [];
                      const positioned = assignDayLanes(dayRecordings);
                      const isToday = day.dateKey === todayKey;

                      return (
                        <div
                          key={`tv-col-${day.dateKey}`}
                          className={`relative border-r last:border-r-0 border-slate-200 dark:border-slate-800 ${
                            isToday ? 'bg-indigo-50/20 dark:bg-indigo-950/10' : ''
                          }`}
                        >
                          {isToday && currentHourPositionPx !== null && (
                            <div
                              className="absolute left-0 right-0 z-20 pointer-events-none border-t-2 border-rose-500"
                              style={{ top: `${currentHourPositionPx}px` }}
                            >
                              <span className="block w-2.5 h-2.5 rounded-full bg-rose-500 -mt-[6px] -ml-[5px]" />
                            </div>
                          )}

                          {HOURS.map((hour) => (
                            <div
                              key={`${day.dateKey}-${hour}`}
                              style={{ height: `${HOUR_HEIGHT}px` }}
                              className="border-b border-slate-100 dark:border-slate-800/70"
                            />
                          ))}

                          {positioned.map(({ occurrence: occ, lane, totalLanes }) => {
                            const room = rooms.find((r) => r.id === occ.booking.roomId);
                            const tone = room ? RECORDING_TONES[room.color] : RECORDING_TONES.indigo;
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
                                onClick={() => setSelectedDateKey(day.dateKey)}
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
                                {heightPx >= 44 && (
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

        {/* MONTHLY CALENDAR VIEW */}
        {displayMode === 'monthly' && (
          <div className="flex-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col">
            <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
              {WEEKDAY_HEADERS.map((wd) => (
                <div
                  key={wd}
                  className="px-3 py-2.5 text-xs font-semibold text-slate-600 dark:text-slate-300 border-r last:border-r-0 border-slate-200 dark:border-slate-800"
                >
                  {wd}
                </div>
              ))}
            </div>

            <div className="flex-1 grid grid-cols-7 auto-rows-fr">
              {monthDays.map((day) => {
                const dayRecordings = occurrencesByDate.get(day.dateKey) || [];
                const dayTasks = tasksByDate.get(day.dateKey) || [];
                const isToday = day.dateKey === todayKey;
                const totalItems = dayRecordings.length + dayTasks.length;

                return (
                  <button
                    key={day.dateKey}
                    type="button"
                    onClick={() => setSelectedDateKey(day.dateKey)}
                    className={`min-h-[124px] p-2.5 text-left border-b border-r border-slate-200 dark:border-slate-800 flex flex-col gap-1.5 transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/40 ${
                      !day.isCurrentMonth ? 'opacity-45 bg-slate-50/50 dark:bg-slate-950/50' : ''
                    } ${isToday ? 'bg-indigo-50/40 dark:bg-indigo-950/25' : ''}`}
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
                      {dayRecordings.some((r) => r.booking.fullDayLock) && (
                        <Lock className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
                      )}
                    </div>

                    <div className="space-y-1 w-full overflow-hidden">
                      {dayRecordings.slice(0, 3).map((occ) => {
                        const room = rooms.find((r) => r.id === occ.booking.roomId);
                        const tone = room ? RECORDING_TONES[room.color] : RECORDING_TONES.indigo;
                        return (
                          <div
                            key={occ.occurrenceKey}
                            className={`px-1.5 py-1 rounded border text-[11px] leading-tight truncate ${tone}`}
                          >
                            <span className="font-semibold">Rec: </span>
                            <span>{occ.booking.showName || occ.booking.title}</span>
                            <span className="font-mono-tabular opacity-80">
                              {' '}
                              ·{' '}
                              {occ.booking.fullDayLock
                                ? 'All Day'
                                : formatTimeShort(occ.startMs)}
                            </span>
                          </div>
                        );
                      })}

                      {dayTasks
                        .slice(0, Math.max(0, 4 - Math.min(3, dayRecordings.length)))
                        .map((task) => {
                          const isDone = task.status === 'completed';
                          const taskLabel = TASK_TYPE_LABELS[task.taskType] || 'Edit';
                          return (
                            <div
                              key={task.id}
                              className={`px-1.5 py-1 rounded border text-[11px] leading-tight truncate ${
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
                            </div>
                          );
                        })}

                      {totalItems > 4 && (
                        <div className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400 px-1">
                          +{totalItems - 4} more
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </main>

      {/* Date Detail Modal on Click */}
      {selectedDateKey && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-xl max-h-[85vh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl">
            <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <h3 className="font-display text-base font-semibold">
                  Schedule for <span className="font-mono-tabular">{selectedDateKey}</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {selectedDayRecordings.length} booked{' '}
                  {selectedDayRecordings.length === 1 ? 'recording' : 'recordings'} ·{' '}
                  {selectedDayTasks.length}{' '}
                  {selectedDayTasks.length === 1 ? 'task due' : 'tasks due'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDateKey(null)}
                aria-label="Close day schedule"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              {selectedDayRecordings.length === 0 && selectedDayTasks.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400 text-center py-6">
                  Nothing scheduled on {selectedDateKey}.
                </p>
              ) : (
                <>
                  {selectedDayRecordings.length > 0 && (
                    <div className="space-y-2.5">
                      <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        Booked Recordings &amp; Sessions
                      </h4>
                      <div className="space-y-2">
                        {selectedDayRecordings.map((occ) => (
                          <div
                            key={occ.occurrenceKey}
                            className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold">
                                {occ.booking.showName ? `${occ.booking.showName} — ` : ''}
                                {occ.booking.title}
                              </span>
                              <span className="text-xs font-mono-tabular text-slate-600 dark:text-slate-300 shrink-0">
                                {occ.booking.fullDayLock
                                  ? 'Full Day'
                                  : `${formatTimeShort(occ.startMs)}–${formatTimeShort(occ.endMs)}`}
                              </span>
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              {occ.booking.roomName}
                              {occ.booking.customLocation
                                ? ` · ${occ.booking.customLocation}`
                                : ''}
                              {' · '}
                              {(occ.booking.usesCameraman ?? occ.booking.bookingType === 'shoot')
                                ? 'Cameraman Booked'
                                : 'No Cameraman'}
                              {' · '}Booked by {occ.booking.ownerName}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {selectedDayTasks.length > 0 && (
                    <div className="space-y-2.5">
                      <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                        Editing &amp; Production Tasks Due
                      </h4>
                      <div className="space-y-2">
                        {selectedDayTasks.map((task) => (
                          <div
                            key={task.id}
                            className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-1"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold">
                                {TASK_TYPE_LABELS[task.taskType]}:{' '}
                                {task.showName ? `${task.showName} — ` : ''}
                                {task.title}
                              </span>
                              <span className="text-xs font-mono-tabular text-slate-600 dark:text-slate-300 shrink-0">
                                {formatTimeShort(task.dueDateMs)}
                              </span>
                            </div>
                            <div className="text-xs text-slate-500 dark:text-slate-400">
                              Assigned to {task.assigneeName} ·{' '}
                              <span className="capitalize">{task.status.replace('_', ' ')}</span> ·{' '}
                              <span className="capitalize">{task.priority} priority</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
