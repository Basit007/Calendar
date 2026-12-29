export type UserRole = 'director' | 'hr' | 'coordinator' | 'video_editor' | 'crew';

export type RoomCategory =
  | 'video_studio'
  | 'kitchen'
  | 'gym'
  | 'clinic'
  | 'outdoor'
  | 'edit_suite'
  | 'meeting_room';

export type RoomColor = 'indigo' | 'emerald' | 'amber' | 'rose' | 'sky';
export type MemberColorToken = 'indigo' | 'emerald' | 'amber' | 'rose' | 'sky' | 'slate';

export type BookingType = 'shoot' | 'editing' | 'meeting' | 'review' | 'maintenance';
export type RecurrencePattern = 'none' | 'daily' | 'weekly' | 'biweekly' | 'monthly';
export type BookingStatus = 'confirmed' | 'cancelled';

export const PRODUCTION_SHOWS = [
  'Podcast',
  'Voice Over',
  'Cooking Show',
  'Gymbhai',
  'Amaar Shigri',
  'Doctors Recording',
  'Moto Adventure',
  'Other',
] as const;

export type TaskType =
  | 'video_edit'
  | 'shoot_prep'
  | 'color_grade'
  | 'audio_mix'
  | 'client_delivery'
  | 'admin';

export type TaskPriority = 'low' | 'medium' | 'high' | 'urgent';
export type TaskStatus = 'todo' | 'in_progress' | 'in_review' | 'completed';

export type NotificationType =
  | 'task_assigned'
  | 'mention'
  | 'booking_invite'
  | 'deadline_alert'
  | 'booking_override';

export type WorkspaceView =
  | 'calendar'
  | 'workflow'
  | 'office_display'
  | 'tasks'
  | 'rooms'
  | 'team'
  | 'whatsapp';

export type EditStatus = 'not_started' | 'editing' | 'in_review' | 'edited';

export interface TeamMember {
  uid: string;
  displayName: string;
  role: UserRole;
  department: string;
  jobTitle: string;
  colorToken: MemberColorToken;
  isActive: boolean;
  orgId: 'framedesk';
  createdAt: unknown;
  updatedAt: unknown;
}

export interface StudioRoom {
  id: string;
  name: string;
  category: RoomCategory;
  capacity: number;
  equipment: string[];
  color: RoomColor;
  isActive: boolean;
  orgId: 'framedesk';
  createdBy: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface StudioBooking {
  id: string;
  title: string;
  description: string;
  roomId: string;
  roomName: string;
  bookingType: BookingType;
  showName?: string;
  usesCameraman?: boolean;
  fullDayLock?: boolean;
  customLocation?: string;
  mapLink?: string;
  startMs: number;
  endMs: number;
  recurrence: RecurrencePattern;
  recurrenceEndMs: number;
  excludedDates: string[];
  attendeeIds: string[];
  attendeeNames: string[];
  mentions: string[];
  status: BookingStatus;
  ownerId: string;
  ownerName: string;
  orgId: 'framedesk';
  createdAt: unknown;
  updatedAt: unknown;
}

export interface BookingOccurrence {
  booking: StudioBooking;
  occurrenceKey: string;
  dateKey: string;
  startMs: number;
  endMs: number;
  isRecurringInstance: boolean;
}

export interface ProductionTask {
  id: string;
  title: string;
  description: string;
  taskType: TaskType;
  showName?: string;
  priority: TaskPriority;
  status: TaskStatus;
  assigneeId: string;
  assigneeName: string;
  dueDateMs: number;
  linkedBookingId: string;
  mentions: string[];
  createdBy: string;
  createdByName: string;
  orgId: 'framedesk';
  createdAt: unknown;
  updatedAt: unknown;
}

export interface UserNotification {
  id: string;
  recipientId: string;
  senderId: string;
  senderName: string;
  type: NotificationType;
  title: string;
  message: string;
  relatedId: string;
  isRead: boolean;
  createdAt: unknown;
}

export interface WhatsAppRoute {
  id: string;
  showName: string;
  groupName: string;
  groupTargetId: string;
  groupInviteUrl: string;
  notifyPhone: string;
  autoNotify: boolean;
  isActive: boolean;
  orgId: 'framedesk';
  createdBy: string;
  createdAt: unknown;
  updatedAt: unknown;
}

export interface ProductionWorkflow {
  id: string;
  bookingId: string;
  showName: string;
  title: string;
  shootDateMs: number;
  roomName: string;
  recordingReceived: boolean;
  recordingReceivedDateMs: number;
  storageLocation: string;
  assignedToEditor: boolean;
  editorId: string;
  editorName: string;
  givenToEditorDateMs: number;
  editStatus: EditStatus;
  editedCompletedDateMs: number;
  notes: string;
  createdBy: string;
  createdByName: string;
  orgId: 'framedesk';
  createdAt: unknown;
  updatedAt: unknown;
}

export const EDIT_STATUS_LABELS: Record<EditStatus, string> = {
  not_started: 'Not Edited',
  editing: 'Editing',
  in_review: 'In Review',
  edited: 'Edited',
};

export const ROLE_LABELS: Record<UserRole, string> = {
  director: 'Director / Admin',
  hr: 'HR',
  coordinator: 'Coordinator',
  video_editor: 'Video Editor',
  crew: 'Cameraman / Crew',
};

export const LEADERSHIP_ROLES: UserRole[] = ['director', 'hr', 'coordinator'];

export function isLeadershipRole(role?: UserRole | null): boolean {
  return Boolean(role && LEADERSHIP_ROLES.includes(role));
}

export function isAdminRole(role?: UserRole | null): boolean {
  return role === 'director';
}
