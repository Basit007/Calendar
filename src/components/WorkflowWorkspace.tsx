import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Edit3,
  Film,
  HardDrive,
  Plus,
  Search,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import { validateWorkflowInput } from '../lib/validation';
import {
  quickToggleRecordingReceived,
  removeProductionWorkflow,
  saveProductionWorkflow,
  updateWorkflowEditStatus,
} from '../lib/workspaceData';
import type {
  EditStatus,
  ProductionWorkflow,
  StudioBooking,
  TeamMember,
} from '../types';
import {
  EDIT_STATUS_LABELS,
  isLeadershipRole,
  PRODUCTION_SHOWS,
} from '../types';

interface WorkflowWorkspaceProps {
  workflows: ProductionWorkflow[];
  bookings: StudioBooking[];
  members: TeamMember[];
  currentUser: TeamMember;
  loading: boolean;
}

type StageFilter = 'all' | 'awaiting_footage' | 'received_unassigned' | 'with_editor' | 'edited';

function toDateInputValue(ms: number): string {
  const d = new Date(ms > 0 ? ms : Date.now());
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function dateInputToMs(dateStr: string): number {
  if (!dateStr) return 0;
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return 0;
  return new Date(y, m - 1, d, 12, 0, 0, 0).getTime();
}

function formatDateOnly(ms: number): string {
  if (!ms || ms <= 0) return '—';
  return new Date(ms).toLocaleDateString([], {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

const EDIT_STATUS_TONE: Record<EditStatus, string> = {
  not_started: 'text-slate-600 dark:text-slate-400',
  editing: 'text-indigo-600 dark:text-indigo-400 font-semibold',
  in_review: 'text-amber-600 dark:text-amber-400 font-semibold',
  edited: 'text-emerald-600 dark:text-emerald-400 font-semibold',
};

export const WorkflowWorkspace: React.FC<WorkflowWorkspaceProps> = ({
  workflows,
  bookings,
  members,
  currentUser,
  loading,
}) => {
  const isLeader = isLeadershipRole(currentUser.role);

  const [stageFilter, setStageFilter] = useState<StageFilter>('all');
  const [showFilter, setShowFilter] = useState<string>('all');
  const [editorFilter, setEditorFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingWorkflow, setEditingWorkflow] = useState<ProductionWorkflow | null>(null);

  // Modal form fields
  const [bookingId, setBookingId] = useState('');
  const [showName, setShowName] = useState<string>('Podcast');
  const [title, setTitle] = useState('');
  const [shootDateStr, setShootDateStr] = useState(toDateInputValue(Date.now()));
  const [roomName, setRoomName] = useState('');
  const [recordingReceived, setRecordingReceived] = useState(true);
  const [receivedDateStr, setReceivedDateStr] = useState(toDateInputValue(Date.now()));
  const [storageLocation, setStorageLocation] = useState('');
  const [assignedToEditor, setAssignedToEditor] = useState(false);
  const [editorId, setEditorId] = useState('');
  const [givenDateStr, setGivenDateStr] = useState(toDateInputValue(Date.now()));
  const [editStatus, setEditStatus] = useState<EditStatus>('not_started');
  const [completedDateStr, setCompletedDateStr] = useState(toDateInputValue(Date.now()));
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const sortedMembers = useMemo(() => {
    const active = members.filter((m) => m.isActive);
    return [...active].sort((a, b) => {
      const aIsEditor = a.role === 'video_editor' ? 0 : 1;
      const bIsEditor = b.role === 'video_editor' ? 0 : 1;
      if (aIsEditor !== bIsEditor) return aIsEditor - bIsEditor;
      return a.displayName.localeCompare(b.displayName);
    });
  }, [members]);

  const editorMembers = useMemo(() => {
    const editors = sortedMembers.filter((m) => m.role === 'video_editor');
    return editors.length > 0 ? editors : sortedMembers;
  }, [sortedMembers]);

  const shootBookings = useMemo(() => {
    return bookings
      .filter((b) => b.status === 'confirmed' && b.bookingType === 'shoot')
      .sort((a, b) => b.startMs - a.startMs);
  }, [bookings]);

  const linkedBookingIds = useMemo(
    () => new Set(workflows.map((w) => w.bookingId).filter(Boolean)),
    [workflows]
  );

  const shootsWithoutWorkflow = useMemo(
    () => shootBookings.filter((b) => !linkedBookingIds.has(b.id)).slice(0, 6),
    [shootBookings, linkedBookingIds]
  );

  const counts = useMemo(() => {
    let awaitingFootage = 0;
    let receivedUnassigned = 0;
    let withEditor = 0;
    let edited = 0;
    for (const w of workflows) {
      if (w.editStatus === 'edited') {
        edited += 1;
      } else if (!w.recordingReceived) {
        awaitingFootage += 1;
      } else if (!w.assignedToEditor) {
        receivedUnassigned += 1;
      } else {
        withEditor += 1;
      }
    }
    return { awaitingFootage, receivedUnassigned, withEditor, edited };
  }, [workflows]);

  const filteredWorkflows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return workflows
      .filter((w) => {
        if (stageFilter === 'awaiting_footage' && (w.recordingReceived || w.editStatus === 'edited')) {
          return false;
        }
        if (
          stageFilter === 'received_unassigned' &&
          (!w.recordingReceived || w.assignedToEditor || w.editStatus === 'edited')
        ) {
          return false;
        }
        if (
          stageFilter === 'with_editor' &&
          (!w.assignedToEditor || w.editStatus === 'edited')
        ) {
          return false;
        }
        if (stageFilter === 'edited' && w.editStatus !== 'edited') {
          return false;
        }
        if (showFilter !== 'all' && w.showName !== showFilter) {
          return false;
        }
        if (editorFilter === 'unassigned' && w.assignedToEditor) {
          return false;
        }
        if (
          editorFilter !== 'all' &&
          editorFilter !== 'unassigned' &&
          w.editorId !== editorFilter
        ) {
          return false;
        }
        if (q) {
          const hay = `${w.title} ${w.showName} ${w.roomName} ${w.editorName} ${w.storageLocation} ${w.notes}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => b.shootDateMs - a.shootDateMs);
  }, [workflows, stageFilter, showFilter, editorFilter, searchQuery]);

  const openCreateModal = (booking?: StudioBooking) => {
    const nowMs = Date.now();
    setEditingWorkflow(null);
    setErrorMsg(null);
    if (booking) {
      setBookingId(booking.id);
      setShowName(booking.showName || 'Podcast');
      setTitle(booking.title);
      setShootDateStr(toDateInputValue(booking.startMs));
      setRoomName(booking.roomName);
    } else {
      setBookingId('');
      setShowName('Podcast');
      setTitle('');
      setShootDateStr(toDateInputValue(nowMs));
      setRoomName('Podcast Studio');
    }
    setRecordingReceived(true);
    setReceivedDateStr(toDateInputValue(nowMs));
    setStorageLocation('');
    setAssignedToEditor(false);
    setEditorId(editorMembers[0]?.uid || '');
    setGivenDateStr(toDateInputValue(nowMs));
    setEditStatus('not_started');
    setCompletedDateStr(toDateInputValue(nowMs));
    setNotes('');
    setModalOpen(true);
  };

  const openEditModal = (workflow: ProductionWorkflow) => {
    const nowMs = Date.now();
    setEditingWorkflow(workflow);
    setErrorMsg(null);
    setBookingId(workflow.bookingId || '');
    setShowName(workflow.showName);
    setTitle(workflow.title);
    setShootDateStr(toDateInputValue(workflow.shootDateMs));
    setRoomName(workflow.roomName || '');
    setRecordingReceived(workflow.recordingReceived);
    setReceivedDateStr(toDateInputValue(workflow.recordingReceivedDateMs || nowMs));
    setStorageLocation(workflow.storageLocation || '');
    setAssignedToEditor(workflow.assignedToEditor);
    setEditorId(workflow.editorId || editorMembers[0]?.uid || '');
    setGivenDateStr(toDateInputValue(workflow.givenToEditorDateMs || nowMs));
    setEditStatus(workflow.editStatus);
    setCompletedDateStr(toDateInputValue(workflow.editedCompletedDateMs || nowMs));
    setNotes(workflow.notes || '');
    setModalOpen(true);
  };

  const handleBookingPick = (nextBookingId: string) => {
    setBookingId(nextBookingId);
    const match = shootBookings.find((b) => b.id === nextBookingId);
    if (match) {
      setShowName(match.showName || 'Podcast');
      setTitle(match.title);
      setShootDateStr(toDateInputValue(match.startMs));
      setRoomName(match.roomName);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const shootDateMs = dateInputToMs(shootDateStr);
    const recordingReceivedDateMs = recordingReceived ? dateInputToMs(receivedDateStr) : 0;
    const effectiveAssigned = recordingReceived && assignedToEditor;
    const givenToEditorDateMs = effectiveAssigned ? dateInputToMs(givenDateStr) : 0;
    const editedCompletedDateMs =
      editStatus === 'edited' ? dateInputToMs(completedDateStr) || Date.now() : 0;

    const validationErr = validateWorkflowInput({
      showName,
      title,
      shootDateMs,
      storageLocation,
      notes,
      assignedToEditor: effectiveAssigned,
      editorId,
      givenToEditorDateMs,
      recordingReceived,
      recordingReceivedDateMs,
    });
    if (validationErr) {
      setErrorMsg(validationErr);
      return;
    }

    const pickedEditor = members.find((m) => m.uid === editorId);
    setSaving(true);
    setErrorMsg(null);
    try {
      await saveProductionWorkflow({
        existingId: editingWorkflow?.id,
        previousEditorId: editingWorkflow?.editorId,
        bookingId,
        showName,
        title,
        shootDateMs,
        roomName,
        recordingReceived,
        recordingReceivedDateMs,
        storageLocation,
        assignedToEditor: effectiveAssigned,
        editorId: effectiveAssigned ? editorId : '',
        editorName: effectiveAssigned ? pickedEditor?.displayName || editingWorkflow?.editorName || '' : '',
        givenToEditorDateMs,
        editStatus,
        editedCompletedDateMs,
        notes,
        currentUser,
      });
      setModalOpen(false);
      setFeedbackMsg(
        editingWorkflow
          ? `Updated recording workflow for "${title.trim()}".`
          : `Logged recording entry for "${title.trim()}".`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save workflow entry.');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickEditStatus = async (workflow: ProductionWorkflow, nextStatus: EditStatus) => {
    setUpdatingId(workflow.id);
    setErrorMsg(null);
    try {
      await updateWorkflowEditStatus(workflow, nextStatus);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update edit status.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleQuickToggleReceived = async (workflow: ProductionWorkflow, nextReceived: boolean) => {
    if (!isLeader) return;
    setUpdatingId(workflow.id);
    setErrorMsg(null);
    try {
      await quickToggleRecordingReceived(workflow, nextReceived);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update footage receipt.');
    } finally {
      setUpdatingId(null);
    }
  };

  const handleDelete = async (workflowId: string) => {
    if (!isLeader) return;
    setUpdatingId(workflowId);
    try {
      await removeProductionWorkflow(workflowId);
      setConfirmDeleteId(null);
    } finally {
      setUpdatingId(null);
    }
  };

  if (loading) {
    return <div className="h-96 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />;
  }

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Film className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <h2 className="font-display text-base font-semibold">
              Recording Receiving &amp; Editor Workflow
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Track every shoot from raw footage received, handoff date to editor, and current editing
            status.
          </p>
        </div>

        {isLeader && (
          <button
            type="button"
            onClick={() => openCreateModal()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>New Recording Entry</span>
          </button>
        )}
      </div>

      {/* Pipeline Summary Counters */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {(
          [
            ['awaiting_footage', 'Awaiting Recording', counts.awaitingFootage, 'text-amber-600 dark:text-amber-400'],
            ['received_unassigned', 'Received · Not Given', counts.receivedUnassigned, 'text-sky-600 dark:text-sky-400'],
            ['with_editor', 'With Editor · Editing', counts.withEditor, 'text-indigo-600 dark:text-indigo-400'],
            ['edited', 'Edited / Completed', counts.edited, 'text-emerald-600 dark:text-emerald-400'],
          ] as const
        ).map(([filterKey, label, value, colorClass]) => {
          const active = stageFilter === filterKey;
          return (
            <button
              key={filterKey}
              type="button"
              onClick={() => setStageFilter(active ? 'all' : filterKey)}
              className={`text-left p-4 rounded-xl border transition-colors bg-white dark:bg-slate-900 ${
                active
                  ? 'border-indigo-500 ring-1 ring-indigo-500/30'
                  : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</div>
              <div className={`font-display font-mono-tabular text-2xl font-bold mt-1 ${colorClass}`}>
                {value}
              </div>
            </button>
          );
        })}
      </div>

      {feedbackMsg && (
        <div className="px-4 py-2.5 rounded-lg border border-emerald-200 dark:border-emerald-900 bg-emerald-50/70 dark:bg-emerald-950/30 text-xs text-emerald-800 dark:text-emerald-200 flex items-center justify-between gap-3">
          <span>{feedbackMsg}</span>
          <button
            type="button"
            onClick={() => setFeedbackMsg(null)}
            className="text-emerald-700 dark:text-emerald-300 hover:underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {errorMsg && !modalOpen && (
        <div className="p-3 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-xs text-rose-700 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* Quick Log from Calendar Shoots */}
      {isLeader && shootsWithoutWorkflow.length > 0 && (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2.5">
          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Recent / Scheduled Shoots Without Recording Entry
          </div>
          <div className="flex flex-wrap gap-2">
            {shootsWithoutWorkflow.map((booking) => (
              <button
                key={booking.id}
                type="button"
                onClick={() => openCreateModal(booking)}
                className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:border-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 transition-colors"
              >
                <Plus className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <span className="truncate max-w-[200px]">
                  {booking.showName ? `${booking.showName}: ` : ''}
                  {booking.title}
                </span>
                <span className="font-mono-tabular text-[11px] text-slate-400 shrink-0">
                  {formatDateOnly(booking.startMs)}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg overflow-x-auto">
            {(
              [
                ['all', 'All'],
                ['awaiting_footage', 'Not Received'],
                ['received_unassigned', 'Not Given'],
                ['with_editor', 'With Editor'],
                ['edited', 'Edited'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStageFilter(key)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  stageFilter === key
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <select
            value={showFilter}
            onChange={(e) => setShowFilter(e.target.value)}
            aria-label="Filter by show"
            className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          >
            <option value="all">All Shows</option>
            {PRODUCTION_SHOWS.map((show) => (
              <option key={show} value={show}>
                {show}
              </option>
            ))}
          </select>

          <select
            value={editorFilter}
            onChange={(e) => setEditorFilter(e.target.value)}
            aria-label="Filter by editor"
            className="px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100"
          >
            <option value="all">All Editors</option>
            <option value="unassigned">Not Given to Editor</option>
            {sortedMembers.map((m) => (
              <option key={m.uid} value={m.uid}>
                {m.displayName}
              </option>
            ))}
          </select>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search shoot, drive, editor..."
            className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 w-56"
          />
        </div>
      </div>

      {/* Main Pipeline Table */}
      {filteredWorkflows.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            No shoot recording entries match this filter.
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Log when footage is received from a shoot, track who it was handed to and on which date,
            and monitor whether editing is done.
          </p>
          {isLeader && (
            <button
              type="button"
              onClick={() => openCreateModal()}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Log First Recording Entry</span>
            </button>
          )}
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[920px]">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Shoot &amp; Date</th>
                <th className="py-3 px-4">1. Recording Received</th>
                <th className="py-3 px-4">2. Given to Editor &amp; Date</th>
                <th className="py-3 px-4">3. Edit Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {filteredWorkflows.map((w) => {
                const canUpdateStatus = isLeader || w.editorId === currentUser.uid;
                const isConfirmingDel = confirmDeleteId === w.id;
                return (
                  <tr
                    key={w.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors align-top"
                  >
                    {/* Shoot */}
                    <td className="py-3.5 px-4 max-w-[260px]">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                        {w.showName}
                      </div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {w.title}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 font-mono-tabular mt-0.5">
                        {formatDateOnly(w.shootDateMs)}
                        {w.roomName ? ` · ${w.roomName}` : ''}
                      </div>
                    </td>

                    {/* Step 1: Recording Received */}
                    <td className="py-3.5 px-4 text-xs">
                      <div className="flex items-start gap-2">
                        {isLeader ? (
                          <input
                            type="checkbox"
                            disabled={updatingId === w.id}
                            checked={w.recordingReceived}
                            onChange={(e) => handleQuickToggleReceived(w, e.target.checked)}
                            aria-label={`Mark recording received for ${w.title}`}
                            className="mt-0.5 rounded border-slate-300 dark:border-slate-700 text-emerald-600 focus:ring-emerald-500"
                          />
                        ) : w.recordingReceived ? (
                          <CheckCircle2 className="w-3.5 h-3.5 mt-0.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        ) : (
                          <Clock className="w-3.5 h-3.5 mt-0.5 text-amber-600 dark:text-amber-400 shrink-0" />
                        )}
                        <div className="space-y-0.5 min-w-0">
                          <div
                            className={
                              w.recordingReceived
                                ? 'font-semibold text-emerald-700 dark:text-emerald-400'
                                : 'font-semibold text-amber-700 dark:text-amber-400'
                            }
                          >
                            {w.recordingReceived ? 'Received' : 'Pending / Not Received'}
                          </div>
                          {w.recordingReceived && w.recordingReceivedDateMs > 0 && (
                            <div className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                              {formatDateOnly(w.recordingReceivedDateMs)}
                            </div>
                          )}
                          {w.storageLocation && (
                            <div className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 max-w-[200px] truncate">
                              <HardDrive className="w-3 h-3 shrink-0" />
                              <span className="truncate" title={w.storageLocation}>
                                {w.storageLocation}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Step 2: Given to Editor & Date */}
                    <td className="py-3.5 px-4 text-xs">
                      {!w.recordingReceived ? (
                        <span className="text-slate-400 dark:text-slate-500">
                          Waiting for recording
                        </span>
                      ) : w.assignedToEditor && w.editorName ? (
                        <div className="space-y-0.5">
                          <div className="inline-flex items-center gap-1.5 font-semibold text-slate-900 dark:text-slate-100">
                            <UserCheck className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                            <span>{w.editorName}</span>
                          </div>
                          <div className="text-[11px] font-mono-tabular text-slate-500 dark:text-slate-400">
                            Given: {formatDateOnly(w.givenToEditorDateMs)}
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-1">
                          <div className="font-medium text-sky-700 dark:text-sky-400">
                            Not given to editor yet
                          </div>
                          {isLeader && (
                            <button
                              type="button"
                              onClick={() => openEditModal(w)}
                              className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                            >
                              Assign editor &amp; date
                            </button>
                          )}
                        </div>
                      )}
                    </td>

                    {/* Step 3: Edit Status */}
                    <td className="py-3.5 px-4 text-xs whitespace-nowrap">
                      <div className="space-y-1">
                        <select
                          disabled={!canUpdateStatus || updatingId === w.id}
                          value={w.editStatus}
                          onChange={(e) =>
                            handleQuickEditStatus(w, e.target.value as EditStatus)
                          }
                          aria-label={`Edit status for ${w.title}`}
                          className={`px-2.5 py-1 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60 ${EDIT_STATUS_TONE[w.editStatus]}`}
                        >
                          <option value="not_started">Not Edited</option>
                          <option value="editing">Editing</option>
                          <option value="in_review">In Review</option>
                          <option value="edited">Edited (Done)</option>
                        </select>
                        {w.editStatus === 'edited' && w.editedCompletedDateMs > 0 && (
                          <div className="text-[11px] font-mono-tabular text-emerald-700 dark:text-emerald-400">
                            Done: {formatDateOnly(w.editedCompletedDateMs)}
                          </div>
                        )}
                      </div>
                    </td>

                    {/* Actions */}
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      {isConfirmingDel && isLeader ? (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={updatingId === w.id}
                            onClick={() => handleDelete(w.id)}
                            className="text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="text-xs text-slate-500 hover:underline"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-3">
                          {isLeader ? (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditModal(w)}
                                className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                                <span>Manage</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(w.id)}
                                aria-label={`Delete ${w.title}`}
                                className="p-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </>
                          ) : (
                            <span className="text-xs text-slate-400">
                              {w.editorId === currentUser.uid ? 'Assigned to you' : 'View only'}
                            </span>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Create / Edit Workflow Modal */}
      {modalOpen && isLeader && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="workflow-modal-title"
        >
          <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <Film className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
                <h3 id="workflow-modal-title" className="font-display text-base font-semibold">
                  {editingWorkflow ? 'Update Recording & Edit Workflow' : 'New Recording Receiving Entry'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-5">
              {errorMsg && (
                <div className="p-3 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-xs text-rose-700 dark:text-rose-300">
                  {errorMsg}
                </div>
              )}

              {/* Link Shoot */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {!editingWorkflow && shootBookings.length > 0 && (
                  <div className="sm:col-span-2 space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Link to Calendar Shoot (Optional — auto-fills details)
                    </label>
                    <select
                      value={bookingId}
                      onChange={(e) => handleBookingPick(e.target.value)}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    >
                      <option value="">Manual entry (not linked to a booking)</option>
                      {shootBookings.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.showName || 'Shoot'} — {b.title} ({formatDateOnly(b.startMs)})
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Show / Production *
                  </label>
                  <select
                    value={showName}
                    onChange={(e) => setShowName(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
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
                    Shoot Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={shootDateStr}
                    onChange={(e) => setShootDateStr(e.target.value)}
                    className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>

                <div className="sm:col-span-2 space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Episode / Shoot Title *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={140}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., Podcast Ep 24 — Guest Interview"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  />
                </div>
              </div>

              {/* Step 1: Recording Receiving Entry */}
              <div className="p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-3">
                <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-900 dark:text-slate-100 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={recordingReceived}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setRecordingReceived(next);
                      if (!next) setAssignedToEditor(false);
                    }}
                    className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <HardDrive className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>Step 1: Recording / Raw Footage Received</span>
                </label>

                {recordingReceived && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div className="space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                        Received Date *
                      </label>
                      <input
                        type="date"
                        required
                        value={receivedDateStr}
                        onChange={(e) => setReceivedDateStr(e.target.value)}
                        className="w-full px-3 py-1.5 text-xs font-mono-tabular rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                        Drive / Card / Folder Location
                      </label>
                      <input
                        type="text"
                        maxLength={160}
                        value={storageLocation}
                        onChange={(e) => setStorageLocation(e.target.value)}
                        placeholder="e.g., NAS/Raw/Podcast/Ep24 or Drive A"
                        className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Step 2: Handed Over to Editor */}
              <div
                className={`p-4 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-3 ${
                  !recordingReceived ? 'opacity-60' : ''
                }`}
              >
                <label className="flex items-center gap-2.5 text-xs font-semibold text-slate-900 dark:text-slate-100 cursor-pointer">
                  <input
                    type="checkbox"
                    disabled={!recordingReceived}
                    checked={recordingReceived && assignedToEditor}
                    onChange={(e) => setAssignedToEditor(e.target.checked)}
                    className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                  />
                  <UserCheck className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                  <span>Step 2: Recording Given to Editor</span>
                </label>

                {recordingReceived && assignedToEditor && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                    <div className="space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                        Assigned Editor *
                      </label>
                      <select
                        required
                        value={editorId}
                        onChange={(e) => setEditorId(e.target.value)}
                        className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      >
                        <option value="">Select editor...</option>
                        {sortedMembers.map((m) => (
                          <option key={m.uid} value={m.uid}>
                            {m.displayName} ({m.jobTitle})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                        Date Given to Editor *
                      </label>
                      <input
                        type="date"
                        required
                        value={givenDateStr}
                        onChange={(e) => setGivenDateStr(e.target.value)}
                        className="w-full px-3 py-1.5 text-xs font-mono-tabular rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Step 3: Editing Status */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Step 3: Current Edit Status
                  </label>
                  <select
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as EditStatus)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                  >
                    <option value="not_started">{EDIT_STATUS_LABELS.not_started}</option>
                    <option value="editing">{EDIT_STATUS_LABELS.editing}</option>
                    <option value="in_review">{EDIT_STATUS_LABELS.in_review}</option>
                    <option value="edited">{EDIT_STATUS_LABELS.edited} (Completed)</option>
                  </select>
                </div>

                {editStatus === 'edited' && (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                      Edited Completion Date
                    </label>
                    <input
                      type="date"
                      value={completedDateStr}
                      onChange={(e) => setCompletedDateStr(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                    />
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Workflow Notes
                </label>
                <textarea
                  rows={2}
                  maxLength={800}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Missing audio track note, export specs, client revision status..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-4 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-lg whitespace-nowrap"
                >
                  {saving ? 'Saving...' : editingWorkflow ? 'Save Workflow' : 'Create Entry'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
