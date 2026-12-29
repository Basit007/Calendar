import type { BookingOccurrence, RecurrencePattern, StudioBooking } from '../types';

const DAY_MS = 24 * 60 * 60 * 1000;

export function formatDateKey(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function formatTimeShort(ms: number): string {
  return new Date(ms).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDateTimeShort(ms: number): string {
  return new Date(ms).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function startOfDayMs(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export function endOfDayMs(ms: number): number {
  const d = new Date(ms);
  d.setHours(23, 59, 59, 999);
  return d.getTime();
}

export function startOfWeekMs(ms: number): number {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  const day = d.getDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diffToMonday);
  return d.getTime();
}

export function startOfMonthMs(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), 1, 0, 0, 0, 0).getTime();
}

export function endOfMonthMs(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999).getTime();
}

export interface MonthGridDay {
  ms: number;
  dateKey: string;
  dayNumber: number;
  isCurrentMonth: boolean;
}

export function getMonthGridDays(anchorMs: number): MonthGridDay[] {
  const anchor = new Date(anchorMs);
  const targetMonth = anchor.getMonth();
  const monthStart = startOfMonthMs(anchorMs);
  const monthEnd = endOfMonthMs(anchorMs);
  const gridStart = startOfWeekMs(monthStart);

  const endDate = new Date(monthEnd);
  const endDay = endDate.getDay();
  const diffToSunday = endDay === 0 ? 0 : 7 - endDay;
  endDate.setDate(endDate.getDate() + diffToSunday);
  endDate.setHours(0, 0, 0, 0);

  const days: MonthGridDay[] = [];
  const cursor = new Date(gridStart);
  while (cursor.getTime() <= endDate.getTime() && days.length < 42) {
    const ms = cursor.getTime();
    days.push({
      ms,
      dateKey: formatDateKey(ms),
      dayNumber: cursor.getDate(),
      isCurrentMonth: cursor.getMonth() === targetMonth,
    });
    cursor.setDate(cursor.getDate() + 1);
  }
  return days;
}

function advanceDate(currentStartMs: number, pattern: RecurrencePattern): number {
  const d = new Date(currentStartMs);
  if (pattern === 'daily') {
    d.setDate(d.getDate() + 1);
    return d.getTime();
  }
  if (pattern === 'weekly') {
    d.setDate(d.getDate() + 7);
    return d.getTime();
  }
  if (pattern === 'biweekly') {
    d.setDate(d.getDate() + 14);
    return d.getTime();
  }
  if (pattern === 'monthly') {
    d.setMonth(d.getMonth() + 1);
    return d.getTime();
  }
  return currentStartMs;
}

export function expandBookingOccurrences(
  booking: StudioBooking,
  rangeStartMs: number,
  rangeEndMs: number
): BookingOccurrence[] {
  if (booking.status === 'cancelled') return [];

  const duration = booking.endMs - booking.startMs;
  if (duration <= 0) return [];

  const excluded = new Set(booking.excludedDates || []);
  const occurrences: BookingOccurrence[] = [];

  if (booking.recurrence === 'none') {
    if (booking.endMs > rangeStartMs && booking.startMs < rangeEndMs) {
      const dateKey = formatDateKey(booking.startMs);
      if (!excluded.has(dateKey)) {
        occurrences.push({
          booking,
          occurrenceKey: `${booking.id}__${dateKey}`,
          dateKey,
          startMs: booking.startMs,
          endMs: booking.endMs,
          isRecurringInstance: false,
        });
      }
    }
    return occurrences;
  }

  const seriesCapMs =
    booking.recurrenceEndMs > 0
      ? Math.min(rangeEndMs, endOfDayMs(booking.recurrenceEndMs))
      : rangeEndMs;

  let cursorStart = booking.startMs;
  let guard = 0;

  while (cursorStart <= seriesCapMs && guard < 180) {
    const cursorEnd = cursorStart + duration;
    if (cursorEnd > rangeStartMs && cursorStart < rangeEndMs) {
      const dateKey = formatDateKey(cursorStart);
      if (!excluded.has(dateKey)) {
        occurrences.push({
          booking,
          occurrenceKey: `${booking.id}__${dateKey}`,
          dateKey,
          startMs: cursorStart,
          endMs: cursorEnd,
          isRecurringInstance: guard > 0,
        });
      }
    }
    cursorStart = advanceDate(cursorStart, booking.recurrence);
    guard += 1;
  }

  return occurrences;
}

export function expandAllOccurrences(
  bookings: StudioBooking[],
  rangeStartMs: number,
  rangeEndMs: number
): BookingOccurrence[] {
  const all: BookingOccurrence[] = [];
  for (const booking of bookings) {
    all.push(...expandBookingOccurrences(booking, rangeStartMs, rangeEndMs));
  }
  return all.sort((a, b) => a.startMs - b.startMs);
}

export type ConflictReason =
  | 'room_overlap'
  | 'cameraman_overlap'
  | 'full_day_studio_lock'
  | 'full_day_cameraman_lock';

export interface ConflictDetail {
  booking: StudioBooking;
  reason: ConflictReason;
  reasonLabel: string;
  conflictDateKey: string;
  conflictStartMs: number;
  conflictEndMs: number;
}

export function detectBookingConflicts(
  candidate: {
    id?: string;
    roomId: string;
    showName: string;
    usesCameraman: boolean;
    fullDayLock: boolean;
    customLocation?: string;
    startMs: number;
    endMs: number;
    recurrence: RecurrencePattern;
    recurrenceEndMs: number;
    excludedDates?: string[];
  },
  existingBookings: StudioBooking[]
): ConflictDetail[] {
  if (!candidate.roomId || candidate.endMs <= candidate.startMs) return [];

  const horizonEnd =
    candidate.recurrence === 'none'
      ? endOfDayMs(candidate.endMs) + DAY_MS
      : candidate.recurrenceEndMs > 0
        ? Math.min(candidate.startMs + 120 * DAY_MS, endOfDayMs(candidate.recurrenceEndMs))
        : candidate.startMs + 90 * DAY_MS;

  const candidateAsBooking: StudioBooking = {
    id: candidate.id || 'candidate_preview',
    title: 'Candidate',
    description: '',
    roomId: candidate.roomId,
    roomName: '',
    bookingType: 'shoot',
    showName: candidate.showName,
    usesCameraman: candidate.usesCameraman,
    fullDayLock: candidate.fullDayLock,
    startMs: candidate.startMs,
    endMs: candidate.endMs,
    recurrence: candidate.recurrence,
    recurrenceEndMs: candidate.recurrenceEndMs,
    excludedDates: candidate.excludedDates || [],
    attendeeIds: [],
    attendeeNames: [],
    mentions: [],
    status: 'confirmed',
    ownerId: '',
    ownerName: '',
    orgId: 'framedesk',
    createdAt: null,
    updatedAt: null,
  };

  const candOccurrences = expandBookingOccurrences(
    candidateAsBooking,
    startOfDayMs(candidate.startMs) - DAY_MS,
    horizonEnd
  );

  const activeOtherBookings = existingBookings.filter(
    (b) => b.status === 'confirmed' && b.id !== candidate.id
  );

  const conflicts: ConflictDetail[] = [];
  const seenKeys = new Set<string>();

  for (const existing of activeOtherBookings) {
    const existingUsesCam = existing.usesCameraman ?? existing.bookingType === 'shoot';
    const existingFullDay = existing.fullDayLock ?? false;
    const isSharedExternalBucket =
      candidate.roomId === 'other_location' &&
      existing.roomId === 'other_location' &&
      Boolean(candidate.customLocation?.trim()) &&
      Boolean(existing.customLocation?.trim()) &&
      candidate.customLocation?.trim().toLowerCase() !==
        existing.customLocation?.trim().toLowerCase();
    const sameRoom = existing.roomId === candidate.roomId && !isSharedExternalBucket;
    const bothUseCameraman = candidate.usesCameraman && existingUsesCam;

    if (!sameRoom && !bothUseCameraman) continue;

    const existingOccurrences = expandBookingOccurrences(
      existing,
      startOfDayMs(candidate.startMs) - DAY_MS,
      horizonEnd
    );

    for (const candOcc of candOccurrences) {
      for (const extOcc of existingOccurrences) {
        const sameDay = candOcc.dateKey === extOcc.dateKey;
        const timeOverlap = candOcc.startMs < extOcc.endMs && candOcc.endMs > extOcc.startMs;
        const dayLocked = sameDay && (candidate.fullDayLock || existingFullDay);

        if (!timeOverlap && !dayLocked) continue;

        let reason: ConflictReason | null = null;
        let reasonLabel = '';

        if (sameRoom && dayLocked) {
          reason = 'full_day_studio_lock';
          reasonLabel = existingFullDay
            ? `Full-day lock (${existing.showName || existing.title}) in ${existing.roomName}`
            : `Your full-day lock conflicts with existing booking in ${existing.roomName}`;
        } else if (bothUseCameraman && dayLocked) {
          reason = 'full_day_cameraman_lock';
          reasonLabel = existingFullDay
            ? `Cameraman booked all day for ${existing.showName || existing.title} (${existing.roomName})`
            : `Full-day cameraman lock conflicts with ${existing.showName || existing.title}`;
        } else if (sameRoom && timeOverlap) {
          reason = 'room_overlap';
          reasonLabel = `${existing.roomName} already booked`;
        } else if (bothUseCameraman && timeOverlap) {
          reason = 'cameraman_overlap';
          reasonLabel = `Single cameraman already booked for ${existing.showName || existing.title} (${existing.roomName})`;
        }

        if (reason) {
          const dedupeKey = `${existing.id}__${extOcc.dateKey}__${reason}`;
          if (!seenKeys.has(dedupeKey)) {
            seenKeys.add(dedupeKey);
            conflicts.push({
              booking: existing,
              reason,
              reasonLabel,
              conflictDateKey: extOcc.dateKey,
              conflictStartMs: extOcc.startMs,
              conflictEndMs: extOcc.endMs,
            });
          }
        }
      }
    }
  }

  return conflicts.sort((a, b) => a.conflictStartMs - b.conflictStartMs);
}

export function formatCountdown(targetMs: number, nowMs: number): string {
  const diff = Math.max(0, targetMs - nowMs);
  const totalMins = Math.floor(diff / 60000);
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  const secs = Math.floor((diff % 60000) / 1000);
  if (hours > 0) {
    return `${hours}h ${String(mins).padStart(2, '0')}m`;
  }
  return `${mins}m ${String(secs).padStart(2, '0')}s`;
}

export function formatHourLabel(hour: number): string {
  if (hour === 0) return '12 AM';
  if (hour < 12) return `${hour} AM`;
  if (hour === 12) return '12 PM';
  return `${hour - 12} PM`;
}

export function getTimezoneOffsetLabel(): string {
  const offsetMinutes = -new Date().getTimezoneOffset();
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMinutes);
  const hours = Math.floor(abs / 60);
  const mins = abs % 60;
  return mins === 0
    ? `GMT${sign}${hours}`
    : `GMT${sign}${hours}:${String(mins).padStart(2, '0')}`;
}

export interface PositionedOccurrence {
  occurrence: BookingOccurrence;
  lane: number;
  totalLanes: number;
}

export function assignDayLanes(occurrences: BookingOccurrence[]): PositionedOccurrence[] {
  const sorted = [...occurrences].sort((a, b) => a.startMs - b.startMs || a.endMs - b.endMs);
  const clusters: BookingOccurrence[][] = [];
  let currentCluster: BookingOccurrence[] = [];
  let clusterEnd = -1;

  for (const occ of sorted) {
    if (currentCluster.length === 0 || occ.startMs < clusterEnd) {
      currentCluster.push(occ);
      clusterEnd = Math.max(clusterEnd, occ.endMs);
    } else {
      clusters.push(currentCluster);
      currentCluster = [occ];
      clusterEnd = occ.endMs;
    }
  }
  if (currentCluster.length > 0) clusters.push(currentCluster);

  const result: PositionedOccurrence[] = [];
  for (const cluster of clusters) {
    const laneEnds: number[] = [];
    const assigned: Array<{ occ: BookingOccurrence; lane: number }> = [];
    for (const occ of cluster) {
      let laneIdx = laneEnds.findIndex((end) => end <= occ.startMs);
      if (laneIdx === -1) {
        laneIdx = laneEnds.length;
        laneEnds.push(occ.endMs);
      } else {
        laneEnds[laneIdx] = occ.endMs;
      }
      assigned.push({ occ, lane: laneIdx });
    }
    const totalLanes = Math.max(1, laneEnds.length);
    for (const item of assigned) {
      result.push({
        occurrence: item.occ,
        lane: item.lane,
        totalLanes,
      });
    }
  }
  return result;
}

