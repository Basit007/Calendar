import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  AtSign,
  Calendar,
  Camera,
  ExternalLink,
  Film,
  Lock,
  MapPin,
  Repeat,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { detectBookingConflicts, formatDateKey, formatTimeShort } from '../lib/scheduleEngine';
import { isValidHttpUrl, validateBookingInput } from '../lib/validation';
import {
  addMissingPresetLocations,
  cancelBooking,
  PRESET_STUDIO_LOCATIONS,
  removeBooking,
  saveBooking,
  skipRecurringOccurrence,
} from '../lib/workspaceData';
import type {
  BookingOccurrence,
  BookingType,
  RecurrencePattern,
  StudioBooking,
  StudioRoom,
  TeamMember,
} from '../types';
import { isLeadershipRole, PRODUCTION_SHOWS } from '../types';

interface BookingModalProps {
  isOpen: boolean;
  onClose: () => void;
  rooms: StudioRoom[];
  bookings: StudioBooking[];
  members: TeamMember[];
  currentUser: TeamMember;
  initialDateMs?: number;
  initialRoomId?: string;
  editingOccurrence?: BookingOccurrence | null;
  onOpenWorkflow?: () => void;
}

function toDateInputValue(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function toTimeInputValue(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function combineDateAndTime(dateStr: string, timeStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  const [hh, mm] = timeStr.split(':').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, hh || 0, mm || 0, 0, 0).getTime();
}

export const BookingModal: React.FC<BookingModalProps> = ({
  isOpen,
  onClose,
  rooms,
  bookings,
  members,
  currentUser,
  initialDateMs,
  initialRoomId,
  editingOccurrence,
  onOpenWorkflow,
}) => {
  const existing = editingOccurrence?.booking || null;
  const canModify =
    !existing ||
    existing.ownerId === currentUser.uid ||
    isLeadershipRole(currentUser.role);

  const activeRooms = useMemo(() => {
    const presetOrder = new Map<string, number>(
      PRESET_STUDIO_LOCATIONS.map((p, idx) => [p.id, idx])
    );
    return rooms
      .filter((r) => r.isActive)
      .sort((a, b) => {
        const idxA = presetOrder.has(a.id) ? presetOrder.get(a.id)! : 999;
        const idxB = presetOrder.has(b.id) ? presetOrder.get(b.id)! : 999;
        if (idxA !== idxB) return idxA - idxB;
        return a.name.localeCompare(b.name);
      });
  }, [rooms]);

  const missingPresetCount = useMemo(() => {
    const existingIds = new Set(rooms.map((r) => r.id));
    const existingNames = new Set(rooms.map((r) => r.name.toLowerCase()));
    return PRESET_STUDIO_LOCATIONS.filter(
      (p) => !existingIds.has(p.id) && !existingNames.has(p.name.toLowerCase())
    ).length;
  }, [rooms]);

  const defaultStart = existing
    ? existing.startMs
    : initialDateMs || Date.now() + 30 * 60 * 1000;
  const defaultEnd = existing ? existing.endMs : defaultStart + 2 * 60 * 60 * 1000;

  const [showName, setShowName] = useState<string>(existing?.showName || 'Podcast');
  const [title, setTitle] = useState(existing?.title || '');
  const [description, setDescription] = useState(existing?.description || '');
  const [roomId, setRoomId] = useState(
    existing?.roomId || initialRoomId || activeRooms[0]?.id || ''
  );
  const [bookingType, setBookingType] = useState<BookingType>(
    existing?.bookingType || 'shoot'
  );
  const [usesCameraman, setUsesCameraman] = useState<boolean>(
    existing?.usesCameraman ?? true
  );
  const [fullDayLock, setFullDayLock] = useState<boolean>(
    existing?.fullDayLock ?? false
  );
  const [customLocation, setCustomLocation] = useState<string>(
    existing?.customLocation || ''
  );
  const [mapLink, setMapLink] = useState<string>(existing?.mapLink || '');
  const [showCustomFields, setShowCustomFields] = useState<boolean>(
    Boolean(existing?.customLocation || existing?.mapLink)
  );
  const [dateStr, setDateStr] = useState(toDateInputValue(defaultStart));
  const [startTimeStr, setStartTimeStr] = useState(toTimeInputValue(defaultStart));
  const [endTimeStr, setEndTimeStr] = useState(toTimeInputValue(defaultEnd));
  const [recurrence, setRecurrence] = useState<RecurrencePattern>(
    existing?.recurrence || 'none'
  );
  const [recurrenceEndStr, setRecurrenceEndStr] = useState(
    existing && existing.recurrenceEndMs > 0
      ? toDateInputValue(existing.recurrenceEndMs)
      : toDateInputValue(defaultStart + 30 * 24 * 60 * 60 * 1000)
  );
  const [selectedAttendeeIds, setSelectedAttendeeIds] = useState<string[]>(
    existing?.attendeeIds || [currentUser.uid]
  );
  const [saving, setSaving] = useState(false);
  const [syncingLocations, setSyncingLocations] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const startMs = useMemo(
    () => combineDateAndTime(dateStr, startTimeStr),
    [dateStr, startTimeStr]
  );
  const endMs = useMemo(
    () => combineDateAndTime(dateStr, endTimeStr),
    [dateStr, endTimeStr]
  );
  const recurrenceEndMs = useMemo(() => {
    if (recurrence === 'none') return 0;
    return combineDateAndTime(recurrenceEndStr, '23:59');
  }, [recurrence, recurrenceEndStr]);

  const selectedRoom = useMemo(
    () => activeRooms.find((r) => r.id === roomId) || rooms.find((r) => r.id === roomId) || null,
    [activeRooms, rooms, roomId]
  );

  const isOtherLocation = Boolean(
    selectedRoom && (selectedRoom.id === 'other_location' || selectedRoom.category === 'outdoor')
  );

  const showCustomLocationInputs =
    isOtherLocation || showCustomFields || Boolean(customLocation.trim() || mapLink.trim());

  const conflicts = useMemo(() => {
    if (!roomId || !Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs) {
      return [];
    }
    return detectBookingConflicts(
      {
        id: existing?.id,
        roomId,
        showName,
        usesCameraman,
        fullDayLock,
        customLocation,
        startMs,
        endMs,
        recurrence,
        recurrenceEndMs,
        excludedDates: existing?.excludedDates || [],
      },
      bookings
    );
  }, [
    roomId,
    showName,
    usesCameraman,
    fullDayLock,
    customLocation,
    startMs,
    endMs,
    recurrence,
    recurrenceEndMs,
    existing,
    bookings,
  ]);

  if (!isOpen) return null;

  const handleShowChange = (nextShow: string) => {
    setShowName(nextShow);
    if (!existing) {
      if (nextShow === 'Podcast') {
        setFullDayLock(true);
        setUsesCameraman(true);
        setBookingType('shoot');
        const podcastStudio =
          activeRooms.find((r) => r.id === 'podcast_studio') ||
          activeRooms.find((r) => r.category === 'video_studio' && r.id !== 'ammars_studio') ||
          activeRooms.find((r) => r.category === 'video_studio');
        if (podcastStudio) setRoomId(podcastStudio.id);
      } else if (nextShow === 'Voice Over') {
        setFullDayLock(false);
        setUsesCameraman(false);
        setBookingType('editing');
        const podcastStudio =
          activeRooms.find((r) => r.id === 'podcast_studio') ||
          activeRooms.find((r) => r.category === 'video_studio');
        if (podcastStudio) setRoomId(podcastStudio.id);
      } else if (nextShow === 'Cooking Show') {
        setFullDayLock(false);
        setUsesCameraman(true);
        setBookingType('shoot');
        const kitchen = activeRooms.find((r) => r.category === 'kitchen');
        if (kitchen) setRoomId(kitchen.id);
      } else if (nextShow === 'Gymbhai') {
        setFullDayLock(false);
        setUsesCameraman(true);
        setBookingType('shoot');
        const gym = activeRooms.find((r) => r.category === 'gym');
        if (gym) setRoomId(gym.id);
      } else if (nextShow === 'Amaar Shigri') {
        setFullDayLock(false);
        setUsesCameraman(true);
        setBookingType('shoot');
        const ammarStudio =
          activeRooms.find((r) => r.id === 'ammars_studio') ||
          activeRooms.find((r) => r.name.toLowerCase().includes('ammar')) ||
          activeRooms.find((r) => r.category === 'video_studio');
        if (ammarStudio) setRoomId(ammarStudio.id);
      } else if (nextShow === 'Doctors Recording') {
        setFullDayLock(false);
        setUsesCameraman(true);
        setBookingType('shoot');
        const clinic =
          activeRooms.find((r) => r.id === 'doctors_clinic') ||
          activeRooms.find((r) => r.category === 'clinic') ||
          activeRooms.find((r) => r.name.toLowerCase().includes('doctor'));
        if (clinic) setRoomId(clinic.id);
      } else if (nextShow === 'Moto Adventure' || nextShow === 'Other') {
        setFullDayLock(false);
        setUsesCameraman(true);
        setBookingType('shoot');
        const other =
          activeRooms.find((r) => r.id === 'other_location') ||
          activeRooms.find((r) => r.category === 'outdoor');
        if (other) setRoomId(other.id);
      } else {
        setFullDayLock(false);
        setUsesCameraman(true);
        setBookingType('shoot');
      }
    }
  };

  const toggleAttendee = (uid: string) => {
    setSelectedAttendeeIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const insertMention = (member: TeamMember) => {
    const token = `@${member.displayName}`;
    if (!description.includes(token)) {
      setDescription((prev) => (prev.trim() ? `${prev.trim()} ${token}` : token));
    }
    if (!selectedAttendeeIds.includes(member.uid)) {
      setSelectedAttendeeIds((prev) => [...prev, member.uid]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canModify) return;

    const currentRoom = rooms.find((r) => r.id === roomId);
    if (!currentRoom) {
      setErrorMsg('Please select an active shoot location.');
      return;
    }

    const effectiveTitle = title.trim() || `${showName} Recording`;
    const otherFlag = currentRoom.id === 'other_location' || currentRoom.category === 'outdoor';

    const validationError = validateBookingInput({
      title: effectiveTitle,
      description,
      roomId: currentRoom.id,
      roomName: currentRoom.name,
      bookingType,
      showName,
      customLocation,
      mapLink,
      isOtherLocation: otherFlag,
      startMs,
      endMs,
      recurrence,
      recurrenceEndMs,
    });
    if (validationError) {
      setErrorMsg(validationError);
      return;
    }

    if (conflicts.length > 0) {
      setErrorMsg(
        `${conflicts[0].reasonLabel} on ${conflicts[0].conflictDateKey}. Adjust the date, time, or cameraman setting.`
      );
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      const attendees = members.filter((m) => selectedAttendeeIds.includes(m.uid));
      await saveBooking({
        existingId: existing?.id,
        title: effectiveTitle,
        description,
        room: currentRoom,
        bookingType,
        showName,
        usesCameraman,
        fullDayLock,
        customLocation,
        mapLink,
        startMs,
        endMs,
        recurrence,
        recurrenceEndMs,
        excludedDates: existing?.excludedDates || [],
        attendees,
        allMembers: members,
        currentUser,
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save booking.');
    } finally {
      setSaving(false);
    }
  };

  const handleSkipSingleDate = async () => {
    if (!existing || !editingOccurrence) return;
    setSaving(true);
    try {
      await skipRecurringOccurrence(existing, editingOccurrence.dateKey);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to skip occurrence.');
    } finally {
      setSaving(false);
    }
  };

  const handleCancelSeries = async () => {
    if (!existing) return;
    setSaving(true);
    try {
      await cancelBooking(existing);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to cancel booking.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeletePermanent = async () => {
    if (!existing) return;
    setSaving(true);
    try {
      await removeBooking(existing.id);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete booking.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="booking-modal-title"
    >
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <Calendar className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <h2 id="booking-modal-title" className="font-display text-base font-semibold">
              {existing ? 'Recording & Studio Booking' : 'Book Studio, Location & Cameraman'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          {!canModify && existing && (
            <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs text-slate-600 dark:text-slate-300">
              View-only mode: booked by {existing.ownerName}. Only the booking owner or HR /
              Director / Coordinator can modify it.
            </div>
          )}

          {conflicts.length > 0 && (
            <div className="p-3.5 rounded-lg border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 space-y-1.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-rose-700 dark:text-rose-300">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  Scheduling Conflict ({conflicts.length}{' '}
                  {conflicts.length === 1 ? 'conflict' : 'conflicts'})
                </span>
              </div>
              <ul className="text-xs text-rose-700 dark:text-rose-300 space-y-1 pl-6 list-disc">
                {conflicts.slice(0, 4).map((c) => (
                  <li key={`${c.booking.id}-${c.conflictDateKey}-${c.reason}`}>
                    <span className="font-semibold">{c.reasonLabel}</span> — "{c.booking.title}" (
                    {c.booking.ownerName}) ·{' '}
                    <span className="font-mono-tabular">
                      {c.conflictDateKey} {formatTimeShort(c.conflictStartMs)}–
                      {formatTimeShort(c.conflictEndMs)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-xs text-rose-700 dark:text-rose-300">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Show / Production
              </label>
              <select
                disabled={!canModify}
                value={showName}
                onChange={(e) => handleShowChange(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60"
              >
                {PRODUCTION_SHOWS.map((show) => (
                  <option key={show} value={show}>
                    {show}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Location / Space
              </label>
              <select
                disabled={!canModify}
                value={roomId}
                onChange={(e) => setRoomId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60"
              >
                {activeRooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                {canModify && !isOtherLocation && (
                  <button
                    type="button"
                    onClick={() => setShowCustomFields((v) => !v)}
                    className="text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-indigo-600 dark:hover:text-indigo-400 hover:underline whitespace-nowrap"
                  >
                    {showCustomLocationInputs
                      ? 'Hide address / map link'
                      : 'Optional: Add address or map link'}
                  </button>
                )}
                {isLeadershipRole(currentUser.role) && missingPresetCount > 0 && (
                  <button
                    type="button"
                    disabled={syncingLocations}
                    onClick={async () => {
                      setSyncingLocations(true);
                      try {
                        await addMissingPresetLocations(rooms, currentUser.uid);
                      } finally {
                        setSyncingLocations(false);
                      }
                    }}
                    className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap disabled:opacity-50"
                  >
                    {syncingLocations
                      ? 'Adding locations...'
                      : `Load missing locations (${missingPresetCount})`}
                  </button>
                )}
              </div>
            </div>

            {showCustomLocationInputs && (
              <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-lg border border-indigo-200 dark:border-indigo-900/70 bg-indigo-50/40 dark:bg-indigo-950/30">
                <div className="space-y-1.5">
                  <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                    <MapPin className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                    <span>
                      Custom Location / Address{isOtherLocation ? ' *' : ' (optional)'}
                    </span>
                  </label>
                  <input
                    type="text"
                    disabled={!canModify}
                    maxLength={160}
                    value={customLocation}
                    onChange={(e) => setCustomLocation(e.target.value)}
                    placeholder="e.g., City Hospital Wing B, or Highway Route 5"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60"
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                      Google Maps / Location Link
                    </label>
                    {mapLink.trim() && isValidHttpUrl(mapLink) && (
                      <a
                        href={mapLink.trim()}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap"
                      >
                        <ExternalLink className="w-3 h-3" />
                        <span>Open Map</span>
                      </a>
                    )}
                  </div>
                  <input
                    type="url"
                    disabled={!canModify}
                    maxLength={400}
                    value={mapLink}
                    onChange={(e) => setMapLink(e.target.value)}
                    placeholder="https://maps.google.com/..."
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60"
                  />
                </div>
              </div>
            )}

            <div className="sm:col-span-2 space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Session / Episode Title
              </label>
              <input
                type="text"
                required
                disabled={!canModify}
                maxLength={140}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={`e.g., ${showName} — Episode Recording`}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60"
              />
            </div>

            {/* Single Cameraman & Full-Day Lock Controls */}
            <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canModify}
                  checked={usesCameraman}
                  onChange={(e) => setUsesCameraman(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span className="space-y-0.5">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                    <Camera className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                    Book Office Cameraman
                  </span>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                    Prevents any overlapping shoot for our single cameraman across Studio, Kitchen,
                    Gym, or Outdoor.
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!canModify}
                  checked={fullDayLock}
                  onChange={(e) => setFullDayLock(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                />
                <span className="space-y-0.5">
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-slate-100">
                    <Lock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    Full-Day Exclusive Lock
                  </span>
                  <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                    Ideal for Podcast days: locks the entire day so nobody else can book this space
                    or the cameraman.
                  </span>
                </span>
              </label>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Date
              </label>
              <input
                type="date"
                required
                disabled={!canModify}
                value={dateStr}
                onChange={(e) => setDateStr(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Start
                </label>
                <input
                  type="time"
                  required
                  disabled={!canModify}
                  value={startTimeStr}
                  onChange={(e) => setStartTimeStr(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  End
                </label>
                <input
                  type="time"
                  required
                  disabled={!canModify}
                  value={endTimeStr}
                  onChange={(e) => setEndTimeStr(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Session Type
              </label>
              <select
                disabled={!canModify}
                value={bookingType}
                onChange={(e) => setBookingType(e.target.value as BookingType)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60"
              >
                <option value="shoot">Recording / Shoot</option>
                <option value="editing">Voice Over / Audio Session</option>
                <option value="meeting">Team Sync / Planning</option>
                <option value="review">Director Cut Review</option>
                <option value="maintenance">Gear / Set Prep</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                <Repeat className="w-3.5 h-3.5" />
                <span>Recurrence</span>
              </label>
              <select
                disabled={!canModify}
                value={recurrence}
                onChange={(e) => setRecurrence(e.target.value as RecurrencePattern)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60"
              >
                <option value="none">One-time shoot</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
                <option value="biweekly">Every 2 weeks</option>
                <option value="monthly">Monthly</option>
              </select>
            </div>

            {recurrence !== 'none' && (
              <div className="sm:col-span-2 space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Repeat Until
                </label>
                <input
                  type="date"
                  required
                  disabled={!canModify}
                  min={dateStr}
                  value={recurrenceEndStr}
                  onChange={(e) => setRecurrenceEndStr(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60"
                />
              </div>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-4">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Shoot Notes &amp; @Mentions
              </label>
              {canModify && members.length > 0 && (
                <div className="flex items-center gap-1.5 overflow-x-auto max-w-sm">
                  <AtSign className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  {members.slice(0, 5).map((m) => (
                    <button
                      key={m.uid}
                      type="button"
                      onClick={() => insertMention(m)}
                      className="text-xs text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap shrink-0"
                    >
                      @{m.displayName.split(' ')[0]}
                    </button>
                  ))}
                </div>
              )}
            </div>
            <textarea
              rows={2}
              disabled={!canModify}
              maxLength={1000}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Guest name, camera/audio setup notes, or @mention editors and crew..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60"
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
              <Users className="w-3.5 h-3.5" />
              <span>Team &amp; Crew Involved ({selectedAttendeeIds.length})</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-28 overflow-y-auto p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950">
              {members.map((m) => {
                const checked = selectedAttendeeIds.includes(m.uid);
                return (
                  <label
                    key={m.uid}
                    className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer truncate"
                  >
                    <input
                      type="checkbox"
                      disabled={!canModify}
                      checked={checked}
                      onChange={() => toggleAttendee(m.uid)}
                      className="rounded border-slate-300 dark:border-slate-700 text-indigo-600 focus:ring-indigo-500"
                    />
                    <span className="truncate">{m.displayName}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
            <div className="flex flex-wrap items-center gap-2">
              {existing && canModify && existing.recurrence !== 'none' && editingOccurrence && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSkipSingleDate}
                  className="px-3 py-2 text-xs font-medium text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-800 hover:bg-amber-50 dark:hover:bg-amber-950/40 rounded-lg transition-colors whitespace-nowrap"
                >
                  Skip {editingOccurrence.dateKey}
                </button>
              )}
              {existing && canModify && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleCancelSeries}
                  className="px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition-colors whitespace-nowrap"
                >
                  Cancel {existing.recurrence !== 'none' ? 'Series' : 'Booking'}
                </button>
              )}
              {existing && onOpenWorkflow && (
                <button
                  type="button"
                  onClick={onOpenWorkflow}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Film className="w-3.5 h-3.5" />
                  <span>Recording Workflow</span>
                </button>
              )}
              {existing && canModify && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleDeletePermanent}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2.5 ml-auto">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
              >
                Close
              </button>
              {canModify && (
                <button
                  type="submit"
                  disabled={saving || conflicts.length > 0 || activeRooms.length === 0}
                  className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
                >
                  {saving
                    ? 'Saving...'
                    : existing
                      ? 'Save Changes'
                      : `Confirm ${showName} (${formatDateKey(startMs)})`}
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
