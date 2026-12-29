import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Edit3,
  Plus,
  Search,
} from 'lucide-react';
import { formatDateTimeShort } from '../lib/scheduleEngine';
import { updateTaskStatus } from '../lib/workspaceData';
import type { ProductionTask, StudioBooking, TaskStatus, TeamMember } from '../types';
import { isLeadershipRole } from '../types';

interface TasksWorkspaceProps {
  tasks: ProductionTask[];
  bookings: StudioBooking[];
  currentUser: TeamMember;
  nowMs: number;
  loading: boolean;
  onNewTask: () => void;
  onEditTask: (task: ProductionTask) => void;
}

const TASK_TYPE_LABEL: Record<ProductionTask['taskType'], string> = {
  video_edit: 'Video Edit',
  shoot_prep: 'Shoot Prep',
  color_grade: 'Color Grade',
  audio_mix: 'Audio Mix',
  client_delivery: 'Client Delivery',
  admin: 'Coordination',
};

const PRIORITY_LABEL: Record<ProductionTask['priority'], { text: string; tone: string }> = {
  urgent: { text: 'Urgent', tone: 'text-rose-600 dark:text-rose-400 font-semibold' },
  high: { text: 'High', tone: 'text-amber-600 dark:text-amber-400 font-semibold' },
  medium: { text: 'Medium', tone: 'text-slate-700 dark:text-slate-300' },
  low: { text: 'Low', tone: 'text-slate-500 dark:text-slate-400' },
};

export const TasksWorkspace: React.FC<TasksWorkspaceProps> = ({
  tasks,
  bookings,
  currentUser,
  nowMs,
  loading,
  onNewTask,
  onEditTask,
}) => {
  const isLeader = isLeadershipRole(currentUser.role);
  const [scope, setScope] = useState<'all' | 'mine'>(isLeader ? 'all' : 'mine');
  const [statusFilter, setStatusFilter] = useState<'open' | 'completed' | 'all'>('open');
  const [searchQuery, setSearchQuery] = useState('');
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const bookingTitleMap = useMemo(() => {
    const map = new Map<string, string>();
    bookings.forEach((b) => map.set(b.id, b.title));
    return map;
  }, [bookings]);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks
      .filter((t) => {
        if (scope === 'mine' && t.assigneeId !== currentUser.uid) return false;
        if (statusFilter === 'open' && t.status === 'completed') return false;
        if (statusFilter === 'completed' && t.status !== 'completed') return false;
        if (q) {
          const hay = `${t.title} ${t.showName || ''} ${t.assigneeName} ${t.description} ${TASK_TYPE_LABEL[t.taskType]}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => a.dueDateMs - b.dueDateMs);
  }, [tasks, scope, statusFilter, searchQuery, currentUser.uid]);

  const handleStatusChange = async (task: ProductionTask, nextStatus: TaskStatus) => {
    setUpdatingId(task.id);
    try {
      await updateTaskStatus(task.id, nextStatus);
    } finally {
      setUpdatingId(null);
    }
  };

  if (loading) {
    return <div className="h-96 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg">
            <button
              type="button"
              onClick={() => setScope('mine')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                scope === 'mine'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              My Deadlines
            </button>
            <button
              type="button"
              onClick={() => setScope('all')}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                scope === 'all'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              All Editors &amp; Team
            </button>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-950 rounded-lg">
            {(
              [
                ['open', 'Active'],
                ['completed', 'Completed'],
                ['all', 'All'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  statusFilter === key
                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search shows, editors..."
              className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 w-52"
            />
          </div>

          {isLeader && (
            <button
              type="button"
              onClick={onNewTask}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Assign Project / Deadline</span>
            </button>
          )}
        </div>
      </div>

      {filteredTasks.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm text-slate-500 dark:text-slate-400">
            No matching projects or video editor deadlines in this view.
          </p>
          {isLeader && (
            <button
              type="button"
              onClick={onNewTask}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Assign First Project</span>
            </button>
          )}
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[780px]">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 px-4">Project &amp; Show</th>
                <th className="py-3 px-4">Editor / Assignee</th>
                <th className="py-3 px-4">Stage &amp; Priority</th>
                <th className="py-3 px-4">Deadline</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
              {filteredTasks.map((task) => {
                const isOverdue = task.status !== 'completed' && task.dueDateMs < nowMs;
                const canUpdateStatus =
                  isLeader ||
                  (task.assigneeId === currentUser.uid && task.status !== 'completed');
                const linkedTitle = task.linkedBookingId
                  ? bookingTitleMap.get(task.linkedBookingId)
                  : undefined;

                return (
                  <tr
                    key={task.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3.5 px-4 max-w-xs">
                      <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {task.title}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {task.showName ? `${task.showName} · ` : ''}
                        {linkedTitle ? `Shoot: ${linkedTitle}` : task.description || 'No brief notes'}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {task.assigneeName}
                    </td>
                    <td className="py-3.5 px-4 text-xs whitespace-nowrap">
                      <span className="text-slate-700 dark:text-slate-300">
                        {TASK_TYPE_LABEL[task.taskType]}
                      </span>
                      <span className="mx-1.5 text-slate-400" aria-hidden="true">
                        ·
                      </span>
                      <span className={PRIORITY_LABEL[task.priority].tone}>
                        {PRIORITY_LABEL[task.priority].text}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-xs font-mono-tabular whitespace-nowrap">
                      <div
                        className={`inline-flex items-center gap-1.5 ${
                          isOverdue
                            ? 'text-rose-600 dark:text-rose-400 font-semibold'
                            : 'text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {isOverdue ? (
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        ) : task.status === 'completed' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        ) : (
                          <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                        )}
                        <span>{formatDateTimeShort(task.dueDateMs)}</span>
                        {isOverdue && <span>(Overdue)</span>}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <select
                        disabled={!canUpdateStatus || updatingId === task.id}
                        value={task.status}
                        onChange={(e) => handleStatusChange(task, e.target.value as TaskStatus)}
                        aria-label={`Update status for ${task.title}`}
                        className="px-2.5 py-1 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60"
                      >
                        <option value="todo">To Do</option>
                        <option value="in_progress">In Progress</option>
                        <option value="in_review">In Review</option>
                        <option value="completed">Completed</option>
                      </select>
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      {isLeader ? (
                        <button
                          type="button"
                          onClick={() => onEditTask(task)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">
                          {task.assigneeId === currentUser.uid ? 'Assigned to you' : 'View only'}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
