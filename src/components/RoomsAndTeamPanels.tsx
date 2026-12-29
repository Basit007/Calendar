import React, { useMemo, useState } from 'react';
import {
  Check,
  Edit3,
  Plus,
  RefreshCw,
  Shield,
  Sparkles,
  Trash2,
  UserPlus,
  Video,
  X,
} from 'lucide-react';
import { validateRoomInput, validateTeamMemberInput } from '../lib/validation';
import {
  addMissingPresetLocations,
  addTeamMember,
  PRESET_STUDIO_LOCATIONS,
  removeTeamMember,
  saveRoom,
  updateMemberRoleAndProfile,
} from '../lib/workspaceData';
import type {
  RoomCategory,
  RoomColor,
  StudioRoom,
  TeamMember,
  UserRole,
} from '../types';
import { isAdminRole, isLeadershipRole, ROLE_LABELS } from '../types';

interface RoomsPanelProps {
  rooms: StudioRoom[];
  currentUser: TeamMember;
  onSeedSampleData: () => Promise<void>;
  seeding: boolean;
}

const CATEGORY_LABELS: Record<RoomCategory, string> = {
  video_studio: 'Studio (Podcast / Voice Over / Ammar)',
  kitchen: 'Kitchen (Cooking Show)',
  gym: 'Gym (Gymbhai)',
  clinic: "Clinic (Doctor's Clinic)",
  outdoor: 'Other / On-Location (Custom / Map Link)',
  edit_suite: 'Edit Suite',
  meeting_room: 'Meeting Room',
};

export const RoomsPanel: React.FC<RoomsPanelProps> = ({
  rooms,
  currentUser,
  onSeedSampleData,
  seeding,
}) => {
  const isLeader = isLeadershipRole(currentUser.role);
  const [editingRoom, setEditingRoom] = useState<StudioRoom | null>(null);
  const [showForm, setShowForm] = useState(false);

  const [name, setName] = useState('');
  const [category, setCategory] = useState<RoomCategory>('video_studio');
  const [capacity, setCapacity] = useState(6);
  const [equipmentInput, setEquipmentInput] = useState('');
  const [color, setColor] = useState<RoomColor>('indigo');
  const [isActive, setIsActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const missingPresetCount = useMemo(() => {
    const existingIds = new Set(rooms.map((r) => r.id));
    const existingNames = new Set(rooms.map((r) => r.name.toLowerCase()));
    return PRESET_STUDIO_LOCATIONS.filter(
      (p) => !existingIds.has(p.id) && !existingNames.has(p.name.toLowerCase())
    ).length;
  }, [rooms]);

  const handleSyncPresets = async () => {
    setSyncing(true);
    setErrorMsg(null);
    try {
      await addMissingPresetLocations(rooms, currentUser.uid);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to sync default locations.');
    } finally {
      setSyncing(false);
    }
  };

  const openNew = () => {
    setEditingRoom(null);
    setName('');
    setCategory('video_studio');
    setCapacity(6);
    setEquipmentInput('Camera Rig, Wireless Mics, Key Light');
    setColor('indigo');
    setIsActive(true);
    setErrorMsg(null);
    setShowForm(true);
  };

  const openEdit = (room: StudioRoom) => {
    setEditingRoom(room);
    setName(room.name);
    setCategory(room.category);
    setCapacity(room.capacity);
    setEquipmentInput(room.equipment.join(', '));
    setColor(room.color);
    setIsActive(room.isActive);
    setErrorMsg(null);
    setShowForm(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationErr = validateRoomInput({ name, category, capacity, color });
    if (validationErr) {
      setErrorMsg(validationErr);
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      const equipment = equipmentInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      await saveRoom({
        existingId: editingRoom?.id,
        name,
        category,
        capacity,
        equipment,
        color,
        isActive,
        currentUserId: currentUser.uid,
      });
      setShowForm(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save location.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-4 py-3">
        <div>
          <h2 className="font-display text-base font-semibold">
            Shoot Locations (Studio, Kitchen, Gym, Clinic &amp; Other)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Active locations available for show scheduling and single-cameraman conflict tracking.
          </p>
        </div>

        {isLeader && (
          <div className="flex flex-wrap items-center gap-2">
            {rooms.length === 0 && (
              <button
                type="button"
                disabled={seeding}
                onClick={onSeedSampleData}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{seeding ? 'Loading...' : 'Load Office Shoot Setup'}</span>
              </button>
            )}
            {rooms.length > 0 && missingPresetCount > 0 && (
              <button
                type="button"
                disabled={syncing}
                onClick={handleSyncPresets}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-indigo-300 dark:border-indigo-700 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                <span>
                  {syncing
                    ? 'Syncing...'
                    : `Sync Default Locations (${missingPresetCount})`}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={openNew}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Location</span>
            </button>
          </div>
        )}
      </div>

      {!showForm && errorMsg && (
        <div className="p-3 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-xs text-rose-700 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      {showForm && isLeader && (
        <form
          onSubmit={handleSave}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold">
              {editingRoom ? `Edit ${editingRoom.name}` : 'Create Shoot Location'}
            </h3>
            <button
              type="button"
              onClick={() => setShowForm(false)}
              aria-label="Close form"
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-xs text-rose-700 dark:text-rose-300">
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div className="sm:col-span-2 space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Location Name
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g., Studio, Kitchen Set, Gym, Moto Outdoor"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as RoomCategory)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="video_studio">Studio (Podcast / Voice Over / Ammar)</option>
                <option value="kitchen">Kitchen (Cooking Show)</option>
                <option value="gym">Gym (Gymbhai)</option>
                <option value="clinic">Clinic (Doctor&apos;s Clinic)</option>
                <option value="outdoor">Other / On-Location (Custom / Map Link)</option>
                <option value="edit_suite">Edit Suite</option>
                <option value="meeting_room">Meeting Room</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Capacity
              </label>
              <input
                type="number"
                min={1}
                max={200}
                value={capacity}
                onChange={(e) => setCapacity(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div className="sm:col-span-2 space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Equipment (comma-separated)
              </label>
              <input
                type="text"
                value={equipmentInput}
                onChange={(e) => setEquipmentInput(e.target.value)}
                placeholder="Podcast Mics, Overhead Rig, Gimbal"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Calendar Color
              </label>
              <select
                value={color}
                onChange={(e) => setColor(e.target.value as RoomColor)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
              >
                <option value="indigo">Indigo</option>
                <option value="emerald">Emerald</option>
                <option value="amber">Amber</option>
                <option value="sky">Sky</option>
                <option value="rose">Rose</option>
              </select>
            </div>

            <div className="flex items-end pb-2">
              <label className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="rounded border-slate-300 text-indigo-600"
                />
                <span>Active for bookings</span>
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="px-4 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Location'}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {rooms.map((room) => (
          <div
            key={room.id}
            className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-4"
          >
            <div className="space-y-2">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Video className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                  <h3 className="font-display text-base font-semibold truncate">{room.name}</h3>
                </div>
                {isLeader && (
                  <button
                    type="button"
                    onClick={() => openEdit(room)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline shrink-0"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                )}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-2">
                <span>{CATEGORY_LABELS[room.category]}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">Capacity {room.capacity}</span>
                <span aria-hidden="true">·</span>
                <span>{room.isActive ? 'Active' : 'Archived'}</span>
              </div>
              {room.equipment.length > 0 && (
                <p className="text-xs text-slate-600 dark:text-slate-300 pt-1">
                  Gear: {room.equipment.join(' · ')}
                </p>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

interface TeamPanelProps {
  members: TeamMember[];
  currentUser: TeamMember;
}

export const TeamPanel: React.FC<TeamPanelProps> = ({ members, currentUser }) => {
  const isAdmin = isAdminRole(currentUser.role);
  const isLeader = isLeadershipRole(currentUser.role);

  const [editingUid, setEditingUid] = useState<string | null>(null);
  const [roleDraft, setRoleDraft] = useState<UserRole>('video_editor');
  const [deptDraft, setDeptDraft] = useState('');
  const [titleDraft, setTitleDraft] = useState('');
  const [activeDraft, setActiveDraft] = useState(true);
  const [saving, setSaving] = useState(false);

  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('video_editor');
  const [newDept, setNewDept] = useState('Video Editing');
  const [newTitle, setNewTitle] = useState('Video Editor');
  const [addSaving, setAddSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [confirmRemoveUid, setConfirmRemoveUid] = useState<string | null>(null);
  const [removingUid, setRemovingUid] = useState<string | null>(null);

  const startEdit = (member: TeamMember) => {
    setEditingUid(member.uid);
    setRoleDraft(member.role);
    setDeptDraft(member.department);
    setTitleDraft(member.jobTitle);
    setActiveDraft(member.isActive);
    setConfirmRemoveUid(null);
    setErrorMsg(null);
  };

  const handleSave = async (member: TeamMember) => {
    setSaving(true);
    setErrorMsg(null);
    try {
      await updateMemberRoleAndProfile({
        targetUid: member.uid,
        role: roleDraft,
        department: deptDraft,
        jobTitle: titleDraft,
        isActive: activeDraft,
      });
      setEditingUid(null);
      setFeedbackMsg(`Updated ${member.displayName}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update team member.');
    } finally {
      setSaving(false);
    }
  };

  const handleNewRoleChange = (nextRole: UserRole) => {
    setNewRole(nextRole);
    if (nextRole === 'video_editor') {
      setNewDept('Video Editing');
      setNewTitle('Video Editor');
    } else if (nextRole === 'crew') {
      setNewDept('Production Crew');
      setNewTitle('Cameraman');
    } else if (nextRole === 'coordinator') {
      setNewDept('Production');
      setNewTitle('Coordinator');
    } else if (nextRole === 'hr') {
      setNewDept('Human Resources');
      setNewTitle('HR Manager');
    } else if (nextRole === 'director') {
      setNewDept('Production & Direction');
      setNewTitle('Director / Admin');
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    const validationErr = validateTeamMemberInput({
      displayName: newName,
      jobTitle: newTitle,
      department: newDept,
    });
    if (validationErr) {
      setErrorMsg(validationErr);
      return;
    }

    setAddSaving(true);
    setErrorMsg(null);
    try {
      await addTeamMember({
        displayName: newName,
        role: newRole,
        department: newDept,
        jobTitle: newTitle,
        isActive: true,
      });
      setFeedbackMsg(`Added ${newName.trim()} to the team directory.`);
      setNewName('');
      setShowAddForm(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to add team member.');
    } finally {
      setAddSaving(false);
    }
  };

  const handleRemoveMember = async (member: TeamMember) => {
    if (!isAdmin || member.uid === currentUser.uid) return;
    setRemovingUid(member.uid);
    setErrorMsg(null);
    try {
      await removeTeamMember(member.uid);
      setConfirmRemoveUid(null);
      setFeedbackMsg(`Removed ${member.displayName} from the team directory.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to remove team member.');
    } finally {
      setRemovingUid(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-5 py-4 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <h2 className="font-display text-base font-semibold">
              Team Directory &amp; Role Permissions
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Only Admin (Director) can add or remove team members. Added members are immediately
            available for shoots, editing handoffs, and deadlines.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="text-xs text-slate-600 dark:text-slate-300 whitespace-nowrap">
            Your role: <span className="font-semibold">{ROLE_LABELS[currentUser.role]}</span>
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setShowAddForm((v) => !v);
                setErrorMsg(null);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Add Team Member</span>
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="p-3 rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/50 text-xs text-rose-700 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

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

      {showAddForm && isAdmin && (
        <form
          onSubmit={handleAddMember}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold">Add New Team Member (Admin Only)</h3>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              aria-label="Close form"
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Full Name *
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g., Usman Ali"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Permission Role
              </label>
              <select
                value={newRole}
                onChange={(e) => handleNewRoleChange(e.target.value as UserRole)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="video_editor">Video Editor</option>
                <option value="crew">Cameraman / Crew</option>
                <option value="coordinator">Coordinator</option>
                <option value="hr">HR</option>
                <option value="director">Director / Admin</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Job Title
              </label>
              <input
                type="text"
                maxLength={80}
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g., Senior Video Editor"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Department
              </label>
              <input
                type="text"
                maxLength={60}
                value={newDept}
                onChange={(e) => setNewDept(e.target.value)}
                placeholder="e.g., Video Editing"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Team members can be assigned shoots, recordings, and editing tasks right away.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowAddForm(false)}
                className="px-4 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={addSaving}
                className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-lg whitespace-nowrap"
              >
                {addSaving ? 'Adding...' : 'Add to Team'}
              </button>
            </div>
          </div>
        </form>
      )}

      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[760px]">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs font-medium text-slate-500 dark:text-slate-400">
              <th className="py-3 px-4">Team Member</th>
              <th className="py-3 px-4">Job Title</th>
              <th className="py-3 px-4">Department</th>
              <th className="py-3 px-4">Permission Role</th>
              <th className="py-3 px-4">Status</th>
              {isLeader && <th className="py-3 px-4 text-right">Manage</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800 text-sm">
            {members.map((member) => {
              const isEditing = editingUid === member.uid;
              const isSelf = member.uid === currentUser.uid;
              const canEditRow = isAdmin || (isLeader && member.role !== 'director');
              const isConfirmingRemove = confirmRemoveUid === member.uid;

              return (
                <tr key={member.uid} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-3.5 px-4 font-semibold text-slate-900 dark:text-slate-100">
                    {member.displayName}
                    {isSelf && (
                      <span className="ml-2 text-xs font-normal text-slate-400">(You)</span>
                    )}
                  </td>
                  <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300">
                    {isEditing ? (
                      <input
                        type="text"
                        maxLength={80}
                        value={titleDraft}
                        onChange={(e) => setTitleDraft(e.target.value)}
                        className="px-2 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 w-40"
                      />
                    ) : (
                      member.jobTitle
                    )}
                  </td>
                  <td className="py-3.5 px-4 text-xs text-slate-600 dark:text-slate-300">
                    {isEditing ? (
                      <input
                        type="text"
                        maxLength={60}
                        value={deptDraft}
                        onChange={(e) => setDeptDraft(e.target.value)}
                        className="px-2 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 w-36"
                      />
                    ) : (
                      member.department
                    )}
                  </td>
                  <td className="py-3.5 px-4 text-xs">
                    {isEditing ? (
                      <select
                        value={roleDraft}
                        onChange={(e) => setRoleDraft(e.target.value as UserRole)}
                        className="px-2 py-1 text-xs rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950"
                      >
                        {isAdmin && <option value="director">Director / Admin</option>}
                        <option value="hr">HR</option>
                        <option value="coordinator">Coordinator</option>
                        <option value="video_editor">Video Editor</option>
                        <option value="crew">Cameraman / Crew</option>
                      </select>
                    ) : (
                      <span
                        className={
                          isLeadershipRole(member.role)
                            ? 'font-semibold text-indigo-600 dark:text-indigo-400'
                            : 'text-slate-700 dark:text-slate-300'
                        }
                      >
                        {ROLE_LABELS[member.role]}
                      </span>
                    )}
                  </td>
                  <td className="py-3.5 px-4 text-xs">
                    {isEditing ? (
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={activeDraft}
                          onChange={(e) => setActiveDraft(e.target.checked)}
                        />
                        <span>Active</span>
                      </label>
                    ) : (
                      <span
                        className={
                          member.isActive
                            ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                            : 'text-slate-400'
                        }
                      >
                        {member.isActive ? 'Active' : 'Inactive'}
                      </span>
                    )}
                  </td>
                  {isLeader && (
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      {isEditing ? (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => handleSave(member)}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Save</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingUid(null)}
                            className="text-xs text-slate-500 hover:underline"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : isConfirmingRemove && isAdmin && !isSelf ? (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={removingUid === member.uid}
                            onClick={() => handleRemoveMember(member)}
                            className="text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline disabled:opacity-50"
                          >
                            {removingUid === member.uid ? 'Removing...' : 'Confirm Remove'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveUid(null)}
                            className="text-xs text-slate-500 hover:underline"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-3">
                          {canEditRow && (
                            <button
                              type="button"
                              onClick={() => startEdit(member)}
                              className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Edit Role</span>
                            </button>
                          )}
                          {isAdmin && !isSelf && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingUid(null);
                                setConfirmRemoveUid(member.uid);
                              }}
                              className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 dark:text-rose-400 hover:underline"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Remove</span>
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
