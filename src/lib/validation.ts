import type {
  BookingType,
  MemberColorToken,
  RecurrencePattern,
  RoomCategory,
  RoomColor,
  TaskPriority,
  TaskStatus,
  TaskType,
  TeamMember,
  UserRole,
} from '../types';

export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;

export const SCHEMA_LIMITS = {
  ID_MAX: 128,
  NAME_MAX: 80,
  TITLE_MAX: 140,
  BOOKING_DESC_MAX: 1000,
  TASK_DESC_MAX: 1500,
  DEPARTMENT_MAX: 60,
  CUSTOM_LOCATION_MAX: 160,
  MAP_LINK_MAX: 400,
  EQUIPMENT_MAX_ITEMS: 12,
  EQUIPMENT_ITEM_MAX: 40,
  EXCLUDED_DATES_MAX: 30,
  ATTENDEES_MAX: 25,
  MENTIONS_MAX: 20,
  NOTIFICATION_TITLE_MAX: 140,
  NOTIFICATION_MSG_MAX: 400,
  WHATSAPP_GROUP_TARGET_MAX: 120,
  WHATSAPP_URL_MAX: 300,
  WHATSAPP_PHONE_MAX: 32,
  WORKFLOW_STORAGE_MAX: 160,
  WORKFLOW_NOTES_MAX: 800,
} as const;

export function isValidId(value: string): boolean {
  return value.length >= 1 && value.length <= SCHEMA_LIMITS.ID_MAX && ID_PATTERN.test(value);
}

export function cleanText(value: string, maxLength: number): string {
  return value.trim().slice(0, maxLength);
}

export function makeSafeId(prefix: string): string {
  const randomPart = Math.random().toString(36).slice(2, 10);
  const timePart = Date.now().toString(36);
  return `${prefix}_${timePart}_${randomPart}`.replace(/[^a-zA-Z0-9_-]/g, '_');
}

export function isValidHttpUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  return /^https?:\/\/.+/i.test(trimmed);
}

export function isValidWhatsAppInviteUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  return /^https:\/\/(chat\.whatsapp\.com|wa\.me|api\.whatsapp\.com)\/.+/i.test(trimmed);
}

export function isValidPhoneString(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  return /^[0-9+\-\s]{6,32}$/.test(trimmed);
}

export function extractMentionedMembers(text: string, members: TeamMember[]): TeamMember[] {
  if (!text.includes('@')) return [];
  const lower = text.toLowerCase();
  const matched: TeamMember[] = [];
  for (const member of members) {
    const fullHandle = `@${member.displayName.toLowerCase()}`;
    const firstWord = member.displayName.split(/\s+/)[0]?.toLowerCase() ?? '';
    const firstHandle = firstWord ? `@${firstWord}` : '';
    const compactHandle = `@${member.displayName.toLowerCase().replace(/\s+/g, '')}`;
    if (
      lower.includes(fullHandle) ||
      lower.includes(compactHandle) ||
      (firstHandle.length > 2 && lower.includes(firstHandle))
    ) {
      matched.push(member);
    }
  }
  return matched.slice(0, SCHEMA_LIMITS.MENTIONS_MAX);
}

export function clampStringList(items: string[], maxItems: number, maxLen: number): string[] {
  return items
    .map((item) => item.trim().slice(0, maxLen))
    .filter((item) => item.length > 0)
    .slice(0, maxItems);
}

export function validateBookingInput(input: {
  title: string;
  description: string;
  roomId: string;
  roomName: string;
  bookingType: BookingType;
  showName: string;
  customLocation: string;
  mapLink: string;
  isOtherLocation: boolean;
  startMs: number;
  endMs: number;
  recurrence: RecurrencePattern;
  recurrenceEndMs: number;
}): string | null {
  if (!input.title.trim()) return 'Session title is required.';
  if (input.title.trim().length > SCHEMA_LIMITS.TITLE_MAX) {
    return `Title must be ${SCHEMA_LIMITS.TITLE_MAX} characters or fewer.`;
  }
  if (!input.showName.trim()) return 'Please select a show or production name.';
  if (!isValidId(input.roomId)) return 'Please select a valid shoot location.';
  if (input.isOtherLocation && !input.customLocation.trim() && !input.mapLink.trim()) {
    return 'Please enter a custom location address or paste a map link.';
  }
  if (input.customLocation.trim().length > SCHEMA_LIMITS.CUSTOM_LOCATION_MAX) {
    return `Custom location must be ${SCHEMA_LIMITS.CUSTOM_LOCATION_MAX} characters or fewer.`;
  }
  if (input.mapLink.trim().length > SCHEMA_LIMITS.MAP_LINK_MAX) {
    return `Map link must be ${SCHEMA_LIMITS.MAP_LINK_MAX} characters or fewer.`;
  }
  if (!isValidHttpUrl(input.mapLink)) {
    return 'Map link must start with https:// or http://.';
  }
  if (!Number.isFinite(input.startMs) || !Number.isFinite(input.endMs)) {
    return 'Invalid start or end time.';
  }
  if (input.endMs <= input.startMs) {
    return 'End time must be after start time.';
  }
  if (input.recurrence !== 'none' && input.recurrenceEndMs > 0 && input.recurrenceEndMs < input.startMs) {
    return 'Recurrence end date must be after the first session.';
  }
  return null;
}

export function validateTaskInput(input: {
  title: string;
  assigneeId: string;
  dueDateMs: number;
  taskType: TaskType;
  priority: TaskPriority;
  status: TaskStatus;
}): string | null {
  if (!input.title.trim()) return 'Task title is required.';
  if (input.title.trim().length > SCHEMA_LIMITS.TITLE_MAX) {
    return `Task title must be ${SCHEMA_LIMITS.TITLE_MAX} characters or fewer.`;
  }
  if (!isValidId(input.assigneeId)) return 'Please assign this task to a team member.';
  if (!Number.isFinite(input.dueDateMs) || input.dueDateMs <= 0) {
    return 'Please select a valid deadline date and time.';
  }
  return null;
}

export function validateRoomInput(input: {
  name: string;
  category: RoomCategory;
  capacity: number;
  color: RoomColor;
}): string | null {
  if (!input.name.trim()) return 'Location name is required.';
  if (input.name.trim().length > SCHEMA_LIMITS.NAME_MAX) {
    return `Location name must be ${SCHEMA_LIMITS.NAME_MAX} characters or fewer.`;
  }
  if (!Number.isFinite(input.capacity) || input.capacity < 1 || input.capacity > 200) {
    return 'Capacity must be between 1 and 200.';
  }
  return null;
}

export function validateWhatsAppRouteInput(input: {
  showName: string;
  groupName: string;
  groupTargetId: string;
  groupInviteUrl: string;
  notifyPhone: string;
}): string | null {
  if (!input.showName.trim()) return 'Please select a show or booking category.';
  if (!input.groupName.trim()) return 'WhatsApp group name is required.';
  if (input.groupName.trim().length > SCHEMA_LIMITS.NAME_MAX) {
    return `Group name must be ${SCHEMA_LIMITS.NAME_MAX} characters or fewer.`;
  }
  if (input.groupTargetId.trim().length > SCHEMA_LIMITS.WHATSAPP_GROUP_TARGET_MAX) {
    return `Group JID / target ID must be ${SCHEMA_LIMITS.WHATSAPP_GROUP_TARGET_MAX} characters or fewer.`;
  }
  if (input.groupInviteUrl.trim().length > SCHEMA_LIMITS.WHATSAPP_URL_MAX) {
    return `Invite link must be ${SCHEMA_LIMITS.WHATSAPP_URL_MAX} characters or fewer.`;
  }
  if (!isValidWhatsAppInviteUrl(input.groupInviteUrl)) {
    return 'Group link must start with https://chat.whatsapp.com/, https://wa.me/, or https://api.whatsapp.com/.';
  }
  if (input.notifyPhone.trim().length > SCHEMA_LIMITS.WHATSAPP_PHONE_MAX) {
    return `Phone number must be ${SCHEMA_LIMITS.WHATSAPP_PHONE_MAX} characters or fewer.`;
  }
  if (!isValidPhoneString(input.notifyPhone)) {
    return 'Phone number must be 6-32 digits (can include +, spaces, or -).';
  }
  return null;
}

export function validateTeamMemberInput(input: {
  displayName: string;
  jobTitle: string;
  department: string;
}): string | null {
  if (!input.displayName.trim()) return 'Team member name is required.';
  if (input.displayName.trim().length > SCHEMA_LIMITS.NAME_MAX) {
    return `Name must be ${SCHEMA_LIMITS.NAME_MAX} characters or fewer.`;
  }
  if (input.jobTitle.trim().length > SCHEMA_LIMITS.NAME_MAX) {
    return `Job title must be ${SCHEMA_LIMITS.NAME_MAX} characters or fewer.`;
  }
  if (input.department.trim().length > SCHEMA_LIMITS.DEPARTMENT_MAX) {
    return `Department must be ${SCHEMA_LIMITS.DEPARTMENT_MAX} characters or fewer.`;
  }
  return null;
}

export function validateWorkflowInput(input: {
  showName: string;
  title: string;
  shootDateMs: number;
  storageLocation: string;
  notes: string;
  assignedToEditor: boolean;
  editorId: string;
  givenToEditorDateMs: number;
  recordingReceived: boolean;
  recordingReceivedDateMs: number;
}): string | null {
  if (!input.showName.trim()) return 'Please select a show or production name.';
  if (!input.title.trim()) return 'Shoot / episode title is required.';
  if (input.title.trim().length > SCHEMA_LIMITS.TITLE_MAX) {
    return `Title must be ${SCHEMA_LIMITS.TITLE_MAX} characters or fewer.`;
  }
  if (!Number.isFinite(input.shootDateMs) || input.shootDateMs <= 0) {
    return 'Please select a valid shoot date.';
  }
  if (input.recordingReceived && (!Number.isFinite(input.recordingReceivedDateMs) || input.recordingReceivedDateMs <= 0)) {
    return 'Please enter the date the recording was received.';
  }
  if (input.storageLocation.trim().length > SCHEMA_LIMITS.WORKFLOW_STORAGE_MAX) {
    return `Drive / folder path must be ${SCHEMA_LIMITS.WORKFLOW_STORAGE_MAX} characters or fewer.`;
  }
  if (input.assignedToEditor) {
    if (!input.editorId.trim() || !isValidId(input.editorId)) {
      return 'Please select an editor for this handoff.';
    }
    if (!Number.isFinite(input.givenToEditorDateMs) || input.givenToEditorDateMs <= 0) {
      return 'Please enter the date the recording was given to the editor.';
    }
  }
  if (input.notes.trim().length > SCHEMA_LIMITS.WORKFLOW_NOTES_MAX) {
    return `Notes must be ${SCHEMA_LIMITS.WORKFLOW_NOTES_MAX} characters or fewer.`;
  }
  return null;
}

export function sanitizeRole(role: string): UserRole {
  if (role === 'director' || role === 'hr' || role === 'coordinator' || role === 'video_editor' || role === 'crew') {
    return role;
  }
  return 'video_editor';
}

export function pickMemberColor(uid: string): MemberColorToken {
  const palette: MemberColorToken[] = ['indigo', 'emerald', 'amber', 'rose', 'sky', 'slate'];
  let hash = 0;
  for (let i = 0; i < uid.length; i += 1) {
    hash = (hash * 31 + uid.charCodeAt(i)) >>> 0;
  }
  return palette[hash % palette.length];
}
