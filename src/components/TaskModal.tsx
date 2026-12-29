import React, { useState } from 'react';
import { AtSign, CheckSquare, Trash2, X } from 'lucide-react';
import { validateTaskInput } from '../lib/validation';
import { removeTask, saveTask } from '../lib/workspaceData';
import type {
  ProductionTask,
  StudioBooking,
  TaskPriority,
  TaskStatus,
  TaskType,
  TeamMember,
} from '../types';
import { PRODUCTION_SHOWS } from '../types';

interface TaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  members: TeamMember[];
  bookings: StudioBooking[];
  currentUser: TeamMember;
  editingTask?: ProductionTask | null;
}

function toLocalDatetimeInput(ms: number): string {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day}T${hh}:${mm}`;
}

export const TaskModal: React.FC<TaskModalProps> = ({
  isOpen,
  onClose,
  members,
  bookings,
  currentUser,
  editingTask,
}) => {
  const defaultDueMs = editingTask?.dueDateMs || Date.now() + 24 * 60 * 60 * 1000;

  const [title, setTitle] = useState(editingTask?.title || '');
  const [description, setDescription] = useState(editingTask?.description || '');
  const [showName, setShowName] = useState<string>(editingTask?.showName || 'Podcast');
  const [taskType, setTaskType] = useState<TaskType>(editingTask?.taskType || 'video_edit');
  const [priority, setPriority] = useState<TaskPriority>(editingTask?.priority || 'high');
  const [status, setStatus] = useState<TaskStatus>(editingTask?.status || 'todo');
  const [assigneeId, setAssigneeId] = useState(
    editingTask?.assigneeId || members[0]?.uid || currentUser.uid
  );
  const [dueDateStr, setDueDateStr] = useState(toLocalDatetimeInput(defaultDueMs));
  const [linkedBookingId, setLinkedBookingId] = useState(
    editingTask?.linkedBookingId || ''
  );
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!isOpen) return null;

  const insertMention = (member: TeamMember) => {
    const token = `@${member.displayName}`;
    if (!description.includes(token)) {
      setDescription((prev) => (prev.trim() ? `${prev.trim()} ${token}` : token));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const assignee = members.find((m) => m.uid === assigneeId) || currentUser;
    const dueDateMs = new Date(dueDateStr).getTime();

    const validationError = validateTaskInput({
      title,
      assigneeId: assignee.uid,
      dueDateMs,
      taskType,
      priority,
      status,
    });
    if (validationError) {
      setErrorMsg(validationError);
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      await saveTask({
        existingId: editingTask?.id,
        title,
        description,
        taskType,
        showName,
        priority,
        status,
        assignee,
        dueDateMs,
        linkedBookingId,
        allMembers: members,
        currentUser,
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save task.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!editingTask) return;
    setSaving(true);
    try {
      await removeTask(editingTask.id);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete task.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="task-modal-title"
    >
      <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <CheckSquare className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <h2 id="task-modal-title" className="font-display text-base font-semibold">
              {editingTask ? 'Edit Project & Deadline' : 'Assign Editor Project / Deadline'}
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
          {errorMsg && (
            <div className="p-3 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-xs text-rose-700 dark:text-rose-300">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Show / Project
              </label>
              <select
                value={showName}
                onChange={(e) => setShowName(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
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
                Assign To (Editor / Crew)
              </label>
              <select
                value={assigneeId}
                onChange={(e) => setAssigneeId(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {members.map((m) => (
                  <option key={m.uid} value={m.uid}>
                    {m.displayName} ({m.jobTitle})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Deliverable / Task Title
            </label>
            <input
              type="text"
              required
              maxLength={140}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={`e.g., ${showName} — Final Edit & Export`}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Deadline Date &amp; Time
              </label>
              <input
                type="datetime-local"
                required
                value={dueDateStr}
                onChange={(e) => setDueDateStr(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Production Stage
              </label>
              <select
                value={taskType}
                onChange={(e) => setTaskType(e.target.value as TaskType)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="video_edit">Video Editing / Rough Cut</option>
                <option value="color_grade">Color Grading</option>
                <option value="audio_mix">Audio Mix &amp; Mastering</option>
                <option value="shoot_prep">Studio Shoot Prep</option>
                <option value="client_delivery">Final Publish / Delivery</option>
                <option value="admin">Coordination / HR</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Priority
              </label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as TaskStatus)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="todo">To Do</option>
                <option value="in_progress">In Progress</option>
                <option value="in_review">In Review</option>
                <option value="completed">Completed</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Linked Recording Session (Optional)
            </label>
            <select
              value={linkedBookingId}
              onChange={(e) => setLinkedBookingId(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">No linked shoot session</option>
              {bookings
                .filter((b) => b.status === 'confirmed')
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.showName ? `[${b.showName}] ` : ''}{b.title} — {b.roomName}
                  </option>
                ))}
            </select>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-4">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Brief, Export Specs &amp; @Mentions
              </label>
              {members.length > 0 && (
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
              maxLength={1500}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Thumbnail request, reel cuts, audio notes, or @mention collaborators..."
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="flex items-center justify-between gap-3 pt-4 border-t border-slate-200 dark:border-slate-800">
            <div>
              {editingTask && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleDelete}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg transition-colors whitespace-nowrap"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Task</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
              >
                {saving ? 'Saving...' : editingTask ? 'Update Task' : 'Assign Task'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
