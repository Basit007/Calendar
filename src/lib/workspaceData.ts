import type { User } from 'firebase/auth';
import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  clampStringList,
  cleanText,
  extractMentionedMembers,
  makeSafeId,
  pickMemberColor,
  SCHEMA_LIMITS,
} from './validation';
import type {
  BookingType,
  EditStatus,
  MemberColorToken,
  NotificationType,
  ProductionWorkflow,
  RecurrencePattern,
  RoomCategory,
  RoomColor,
  StudioBooking,
  StudioRoom,
  TaskPriority,
  TaskStatus,
  TaskType,
  TeamMember,
  UserRole,
  WhatsAppRoute,
} from '../types';

const BOOTSTRAP_DIRECTOR_EMAIL = 'basitabbas67@gmail.com';

export async function ensureUserBootstrap(user: User): Promise<TeamMember> {
  const uid = user.uid;
  const email = (user.email || '').trim().toLowerCase();
  const defaultRole: UserRole =
    email === BOOTSTRAP_DIRECTOR_EMAIL && user.emailVerified ? 'director' : 'video_editor';
  const displayName = cleanText(
    user.displayName || email.split('@')[0] || 'Studio Member',
    SCHEMA_LIMITS.NAME_MAX
  );

  const memberRef = doc(db, 'teamDirectory', uid);
  const privateRef = doc(db, 'users', uid);

  let existingMember: TeamMember | null = null;
  try {
    const memberSnap = await getDoc(memberRef);
    if (memberSnap.exists()) {
      existingMember = memberSnap.data() as TeamMember;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `teamDirectory/${uid}`);
  }

  if (!existingMember) {
    const newMember: TeamMember = {
      uid,
      displayName,
      role: defaultRole,
      department: defaultRole === 'director' ? 'Production & Direction' : 'Video Editing',
      jobTitle: defaultRole === 'director' ? 'Director / Boss' : 'Video Editor',
      colorToken: pickMemberColor(uid),
      isActive: true,
      orgId: 'framedesk',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(memberRef, newMember);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `teamDirectory/${uid}`);
    }
    existingMember = newMember;
  } else if (
    email === BOOTSTRAP_DIRECTOR_EMAIL &&
    user.emailVerified &&
    existingMember.role !== 'director'
  ) {
    try {
      await updateDoc(memberRef, {
        role: 'director',
        updatedAt: serverTimestamp(),
      });
      existingMember = { ...existingMember, role: 'director' };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `teamDirectory/${uid}`);
    }
  }

  try {
    const privateSnap = await getDoc(privateRef);
    if (!privateSnap.exists()) {
      await setDoc(privateRef, {
        uid,
        email: cleanText(user.email || `${uid}@studio.local`, 254),
        displayName: existingMember.displayName,
        role: existingMember.role,
        department: existingMember.department,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `users/${uid}`);
  }

  return existingMember;
}

async function sendNotifications(params: {
  recipientIds: string[];
  senderId: string;
  senderName: string;
  type: NotificationType;
  title: string;
  message: string;
  relatedId: string;
}): Promise<void> {
  const uniqueRecipients = Array.from(new Set(params.recipientIds)).filter(
    (id) => id && id !== params.senderId
  );
  if (uniqueRecipients.length === 0) return;

  const batch = writeBatch(db);
  for (const recipientId of uniqueRecipients.slice(0, 15)) {
    const id = makeSafeId('notif');
    batch.set(doc(db, 'notifications', id), {
      id,
      recipientId,
      senderId: params.senderId,
      senderName: cleanText(params.senderName, SCHEMA_LIMITS.NAME_MAX),
      type: params.type,
      title: cleanText(params.title, SCHEMA_LIMITS.NOTIFICATION_TITLE_MAX),
      message: cleanText(params.message, SCHEMA_LIMITS.NOTIFICATION_MSG_MAX),
      relatedId: cleanText(params.relatedId, SCHEMA_LIMITS.ID_MAX),
      isRead: false,
      createdAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'notifications');
  }
}

export async function saveBooking(params: {
  existingId?: string;
  title: string;
  description: string;
  room: StudioRoom;
  bookingType: BookingType;
  showName: string;
  usesCameraman: boolean;
  fullDayLock: boolean;
  customLocation?: string;
  mapLink?: string;
  startMs: number;
  endMs: number;
  recurrence: RecurrencePattern;
  recurrenceEndMs: number;
  excludedDates?: string[];
  attendees: TeamMember[];
  allMembers: TeamMember[];
  currentUser: TeamMember;
}): Promise<string> {
  const id = params.existingId || makeSafeId('bk');
  const mentionedMembers = extractMentionedMembers(
    `${params.title} ${params.description}`,
    params.allMembers
  );
  const mentionLabels = clampStringList(
    mentionedMembers.map((m) => `@${m.displayName}`),
    SCHEMA_LIMITS.MENTIONS_MAX,
    SCHEMA_LIMITS.NAME_MAX
  );

  const attendeeIds = clampStringList(
    params.attendees.map((a) => a.uid),
    SCHEMA_LIMITS.ATTENDEES_MAX,
    SCHEMA_LIMITS.ID_MAX
  );
  const attendeeNames = clampStringList(
    params.attendees.map((a) => a.displayName),
    SCHEMA_LIMITS.ATTENDEES_MAX,
    SCHEMA_LIMITS.NAME_MAX
  );

  if (params.existingId) {
    try {
      await updateDoc(doc(db, 'bookings', id), {
        title: cleanText(params.title, SCHEMA_LIMITS.TITLE_MAX),
        description: cleanText(params.description, SCHEMA_LIMITS.BOOKING_DESC_MAX),
        roomId: params.room.id,
        roomName: cleanText(params.room.name, SCHEMA_LIMITS.NAME_MAX),
        bookingType: params.bookingType,
        showName: cleanText(params.showName, SCHEMA_LIMITS.NAME_MAX),
        usesCameraman: params.usesCameraman,
        fullDayLock: params.fullDayLock,
        customLocation: cleanText(params.customLocation || '', SCHEMA_LIMITS.CUSTOM_LOCATION_MAX),
        mapLink: cleanText(params.mapLink || '', SCHEMA_LIMITS.MAP_LINK_MAX),
        startMs: params.startMs,
        endMs: params.endMs,
        recurrence: params.recurrence,
        recurrenceEndMs: params.recurrence === 'none' ? 0 : params.recurrenceEndMs,
        excludedDates: clampStringList(
          params.excludedDates || [],
          SCHEMA_LIMITS.EXCLUDED_DATES_MAX,
          12
        ),
        attendeeIds,
        attendeeNames,
        mentions: mentionLabels,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `bookings/${id}`);
    }
  } else {
    try {
      await setDoc(doc(db, 'bookings', id), {
        id,
        title: cleanText(params.title, SCHEMA_LIMITS.TITLE_MAX),
        description: cleanText(params.description, SCHEMA_LIMITS.BOOKING_DESC_MAX),
        roomId: params.room.id,
        roomName: cleanText(params.room.name, SCHEMA_LIMITS.NAME_MAX),
        bookingType: params.bookingType,
        showName: cleanText(params.showName, SCHEMA_LIMITS.NAME_MAX),
        usesCameraman: params.usesCameraman,
        fullDayLock: params.fullDayLock,
        customLocation: cleanText(params.customLocation || '', SCHEMA_LIMITS.CUSTOM_LOCATION_MAX),
        mapLink: cleanText(params.mapLink || '', SCHEMA_LIMITS.MAP_LINK_MAX),
        startMs: params.startMs,
        endMs: params.endMs,
        recurrence: params.recurrence,
        recurrenceEndMs: params.recurrence === 'none' ? 0 : params.recurrenceEndMs,
        excludedDates: [],
        attendeeIds,
        attendeeNames,
        mentions: mentionLabels,
        status: 'confirmed',
        ownerId: params.currentUser.uid,
        ownerName: cleanText(params.currentUser.displayName, SCHEMA_LIMITS.NAME_MAX),
        orgId: 'framedesk',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `bookings/${id}`);
    }
  }

  const timeLabel = new Date(params.startMs).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  if (mentionedMembers.length > 0) {
    await sendNotifications({
      recipientIds: mentionedMembers.map((m) => m.uid),
      senderId: params.currentUser.uid,
      senderName: params.currentUser.displayName,
      type: 'mention',
      title: `Mentioned in ${cleanText(params.showName, 40)}`,
      message: `${params.currentUser.displayName} mentioned you for ${params.room.name} (${timeLabel}).`,
      relatedId: id,
    });
  }

  const nonMentionedAttendees = attendeeIds.filter(
    (uid) => !mentionedMembers.some((m) => m.uid === uid)
  );
  if (nonMentionedAttendees.length > 0 && !params.existingId) {
    await sendNotifications({
      recipientIds: nonMentionedAttendees,
      senderId: params.currentUser.uid,
      senderName: params.currentUser.displayName,
      type: 'booking_invite',
      title: `${cleanText(params.showName, 40)}: ${cleanText(params.title, 40)}`,
      message: `${params.room.name} booked for ${timeLabel} by ${params.currentUser.displayName}.`,
      relatedId: id,
    });
  }

  return id;
}

export async function cancelBooking(booking: StudioBooking): Promise<void> {
  try {
    await updateDoc(doc(db, 'bookings', booking.id), {
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `bookings/${booking.id}`);
  }
}

export async function skipRecurringOccurrence(
  booking: StudioBooking,
  dateKey: string
): Promise<void> {
  const nextExcluded = clampStringList(
    Array.from(new Set([...(booking.excludedDates || []), dateKey])),
    SCHEMA_LIMITS.EXCLUDED_DATES_MAX,
    12
  );
  try {
    await updateDoc(doc(db, 'bookings', booking.id), {
      excludedDates: nextExcluded,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `bookings/${booking.id}`);
  }
}

export async function removeBooking(bookingId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'bookings', bookingId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `bookings/${bookingId}`);
  }
}

export async function saveTask(params: {
  existingId?: string;
  title: string;
  description: string;
  taskType: TaskType;
  showName: string;
  priority: TaskPriority;
  status: TaskStatus;
  assignee: TeamMember;
  dueDateMs: number;
  linkedBookingId?: string;
  allMembers: TeamMember[];
  currentUser: TeamMember;
}): Promise<string> {
  const id = params.existingId || makeSafeId('task');
  const mentionedMembers = extractMentionedMembers(
    `${params.title} ${params.description}`,
    params.allMembers
  );
  const mentionLabels = clampStringList(
    mentionedMembers.map((m) => `@${m.displayName}`),
    SCHEMA_LIMITS.MENTIONS_MAX,
    SCHEMA_LIMITS.NAME_MAX
  );

  if (params.existingId) {
    try {
      await updateDoc(doc(db, 'tasks', id), {
        title: cleanText(params.title, SCHEMA_LIMITS.TITLE_MAX),
        description: cleanText(params.description, SCHEMA_LIMITS.TASK_DESC_MAX),
        taskType: params.taskType,
        showName: cleanText(params.showName, SCHEMA_LIMITS.NAME_MAX),
        priority: params.priority,
        status: params.status,
        assigneeId: params.assignee.uid,
        assigneeName: cleanText(params.assignee.displayName, SCHEMA_LIMITS.NAME_MAX),
        dueDateMs: params.dueDateMs,
        linkedBookingId: cleanText(params.linkedBookingId || '', SCHEMA_LIMITS.ID_MAX),
        mentions: mentionLabels,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `tasks/${id}`);
    }
  } else {
    try {
      await setDoc(doc(db, 'tasks', id), {
        id,
        title: cleanText(params.title, SCHEMA_LIMITS.TITLE_MAX),
        description: cleanText(params.description, SCHEMA_LIMITS.TASK_DESC_MAX),
        taskType: params.taskType,
        showName: cleanText(params.showName, SCHEMA_LIMITS.NAME_MAX),
        priority: params.priority,
        status: params.status,
        assigneeId: params.assignee.uid,
        assigneeName: cleanText(params.assignee.displayName, SCHEMA_LIMITS.NAME_MAX),
        dueDateMs: params.dueDateMs,
        linkedBookingId: cleanText(params.linkedBookingId || '', SCHEMA_LIMITS.ID_MAX),
        mentions: mentionLabels,
        createdBy: params.currentUser.uid,
        createdByName: cleanText(params.currentUser.displayName, SCHEMA_LIMITS.NAME_MAX),
        orgId: 'framedesk',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `tasks/${id}`);
    }
  }

  const deadlineLabel = new Date(params.dueDateMs).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  await sendNotifications({
    recipientIds: [params.assignee.uid],
    senderId: params.currentUser.uid,
    senderName: params.currentUser.displayName,
    type: 'task_assigned',
    title: `Assigned: ${cleanText(params.title, 60)}`,
    message: `${params.showName ? `${params.showName} · ` : ''}Due ${deadlineLabel} · Assigned by ${params.currentUser.displayName}.`,
    relatedId: id,
  });

  const mentionRecipients = mentionedMembers
    .map((m) => m.uid)
    .filter((uid) => uid !== params.assignee.uid);
  if (mentionRecipients.length > 0) {
    await sendNotifications({
      recipientIds: mentionRecipients,
      senderId: params.currentUser.uid,
      senderName: params.currentUser.displayName,
      type: 'mention',
      title: `Mentioned in task: ${cleanText(params.title, 50)}`,
      message: `${params.currentUser.displayName} mentioned you on a deadline due ${deadlineLabel}.`,
      relatedId: id,
    });
  }

  return id;
}

export async function updateTaskStatus(taskId: string, status: TaskStatus): Promise<void> {
  try {
    await updateDoc(doc(db, 'tasks', taskId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `tasks/${taskId}`);
  }
}

export async function removeTask(taskId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'tasks', taskId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `tasks/${taskId}`);
  }
}

export async function saveRoom(params: {
  existingId?: string;
  name: string;
  category: RoomCategory;
  capacity: number;
  equipment: string[];
  color: RoomColor;
  isActive: boolean;
  currentUserId: string;
}): Promise<string> {
  const id = params.existingId || makeSafeId('room');
  const cleanEquipment = clampStringList(
    params.equipment,
    SCHEMA_LIMITS.EQUIPMENT_MAX_ITEMS,
    SCHEMA_LIMITS.EQUIPMENT_ITEM_MAX
  );

  if (params.existingId) {
    try {
      await updateDoc(doc(db, 'rooms', id), {
        name: cleanText(params.name, SCHEMA_LIMITS.NAME_MAX),
        category: params.category,
        capacity: Math.max(1, Math.min(200, Math.round(params.capacity))),
        equipment: cleanEquipment,
        color: params.color,
        isActive: params.isActive,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `rooms/${id}`);
    }
  } else {
    try {
      await setDoc(doc(db, 'rooms', id), {
        id,
        name: cleanText(params.name, SCHEMA_LIMITS.NAME_MAX),
        category: params.category,
        capacity: Math.max(1, Math.min(200, Math.round(params.capacity))),
        equipment: cleanEquipment,
        color: params.color,
        isActive: params.isActive,
        orgId: 'framedesk',
        createdBy: params.currentUserId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `rooms/${id}`);
    }
  }
  return id;
}

export async function updateMemberRoleAndProfile(params: {
  targetUid: string;
  role: UserRole;
  department: string;
  jobTitle: string;
  isActive: boolean;
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'teamDirectory', params.targetUid), {
      role: params.role,
      department: cleanText(params.department, SCHEMA_LIMITS.DEPARTMENT_MAX),
      jobTitle: cleanText(params.jobTitle, SCHEMA_LIMITS.NAME_MAX),
      isActive: params.isActive,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `teamDirectory/${params.targetUid}`);
  }
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notificationId), {
      isRead: true,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `notifications/${notificationId}`);
  }
}

export async function markAllNotificationsRead(notificationIds: string[]): Promise<void> {
  if (notificationIds.length === 0) return;
  const batch = writeBatch(db);
  for (const id of notificationIds.slice(0, 50)) {
    batch.update(doc(db, 'notifications', id), { isRead: true });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, 'notifications');
  }
}

export const PRESET_STUDIO_LOCATIONS: Array<{
  id: string;
  name: string;
  category: RoomCategory;
  capacity: number;
  equipment: string[];
  color: RoomColor;
}> = [
  {
    id: 'podcast_studio',
    name: 'Podcast Studio',
    category: 'video_studio',
    capacity: 6,
    equipment: ['Podcast Mics', 'Acoustic Booth', 'Studio Lights', 'Teleprompter'],
    color: 'indigo',
  },
  {
    id: 'kitchen_set',
    name: 'Kitchen (Cooking Show)',
    category: 'kitchen',
    capacity: 5,
    equipment: ['Overhead Camera Rig', 'Prep Counter', 'Wireless Lav Mics'],
    color: 'amber',
  },
  {
    id: 'gym_set',
    name: 'Gym (Gymbhai)',
    category: 'gym',
    capacity: 6,
    equipment: ['Gimbal Rig', 'Wireless Mics', 'LED Panels'],
    color: 'emerald',
  },
  {
    id: 'ammars_studio',
    name: "Ammar's Studio",
    category: 'video_studio',
    capacity: 5,
    equipment: ['A-Cam Rig', 'Key & Fill Lights', 'Shotgun Mic'],
    color: 'rose',
  },
  {
    id: 'doctors_clinic',
    name: "Doctor's Clinic",
    category: 'clinic',
    capacity: 4,
    equipment: ['Compact LED Kit', 'Dual Lav Mics', 'Teleprompter'],
    color: 'sky',
  },
  {
    id: 'other_location',
    name: 'Other (Custom Location / Map Link)',
    category: 'outdoor',
    capacity: 10,
    equipment: ['Portable Rig', 'Action Cams', 'Drone & Wireless Audio'],
    color: 'sky',
  },
];

export async function addMissingPresetLocations(
  existingRooms: StudioRoom[],
  currentUserId: string
): Promise<number> {
  const existingIds = new Set(existingRooms.map((r) => r.id));
  const existingNames = new Set(existingRooms.map((r) => r.name.toLowerCase()));
  const missing = PRESET_STUDIO_LOCATIONS.filter(
    (preset) => !existingIds.has(preset.id) && !existingNames.has(preset.name.toLowerCase())
  );
  if (missing.length === 0) return 0;

  const batch = writeBatch(db);
  for (const preset of missing) {
    batch.set(doc(db, 'rooms', preset.id), {
      ...preset,
      isActive: true,
      orgId: 'framedesk',
      createdBy: currentUserId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'rooms');
  }
  return missing.length;
}

export async function seedSampleStudioWorkspace(currentUser: TeamMember): Promise<boolean> {
  const sentinelRef = doc(db, 'meta', 'seedStatus');
  try {
    const sentinelSnap = await getDoc(sentinelRef);
    if (sentinelSnap.exists()) {
      return false;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'meta/seedStatus');
  }

  // Step 1: Create all 6 office & external shoot locations
  const roomBatch = writeBatch(db);
  for (const room of PRESET_STUDIO_LOCATIONS) {
    roomBatch.set(doc(db, 'rooms', room.id), {
      ...room,
      isActive: true,
      orgId: 'framedesk',
      createdBy: currentUser.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await roomBatch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'rooms');
  }

  // Step 2: Seed 2 bookings + 1 editor task + 1 sentinel (total <= 10 docs)
  const now = new Date();
  const baseDay = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const atHour = (dayOffset: number, hour: number, minute = 0) =>
    new Date(
      baseDay.getFullYear(),
      baseDay.getMonth(),
      baseDay.getDate() + dayOffset,
      hour,
      minute,
      0,
      0
    ).getTime();

  const dataBatch = writeBatch(db);

  dataBatch.set(doc(db, 'bookings', 'bk_sample_podcast_today'), {
    id: 'bk_sample_podcast_today',
    title: 'Podcast Episode Recording (Studio & Cameraman Locked)',
    description:
      'Full-day Podcast shoot in Podcast Studio. Single cameraman booked; no other podcast or studio recording allowed today.',
    roomId: 'podcast_studio',
    roomName: 'Podcast Studio',
    bookingType: 'shoot',
    showName: 'Podcast',
    usesCameraman: true,
    fullDayLock: true,
    customLocation: '',
    mapLink: '',
    startMs: atHour(0, 10, 0),
    endMs: atHour(0, 17, 0),
    recurrence: 'none',
    recurrenceEndMs: 0,
    excludedDates: [],
    attendeeIds: [currentUser.uid],
    attendeeNames: [currentUser.displayName],
    mentions: [],
    status: 'confirmed',
    ownerId: currentUser.uid,
    ownerName: currentUser.displayName,
    orgId: 'framedesk',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  dataBatch.set(doc(db, 'bookings', 'bk_sample_cooking_tomorrow'), {
    id: 'bk_sample_cooking_tomorrow',
    title: 'Cooking Show — Kitchen Episode Shoot',
    description: 'Kitchen prep and two-camera recipe shoot with single office cameraman.',
    roomId: 'kitchen_set',
    roomName: 'Kitchen (Cooking Show)',
    bookingType: 'shoot',
    showName: 'Cooking Show',
    usesCameraman: true,
    fullDayLock: false,
    customLocation: '',
    mapLink: '',
    startMs: atHour(1, 11, 0),
    endMs: atHour(1, 14, 30),
    recurrence: 'weekly',
    recurrenceEndMs: atHour(60, 23, 59),
    excludedDates: [],
    attendeeIds: [currentUser.uid],
    attendeeNames: [currentUser.displayName],
    mentions: [],
    status: 'confirmed',
    ownerId: currentUser.uid,
    ownerName: currentUser.displayName,
    orgId: 'framedesk',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  dataBatch.set(doc(db, 'tasks', 'task_sample_amaar_edit'), {
    id: 'task_sample_amaar_edit',
    title: "Edit Ammar's Studio & Doctors Recording — Final Cut",
    description: 'Sync audio, trim pauses, color balance, and export 1080p/4K master.',
    taskType: 'video_edit',
    showName: 'Amaar Shigri',
    priority: 'urgent',
    status: 'in_progress',
    assigneeId: currentUser.uid,
    assigneeName: currentUser.displayName,
    dueDateMs: atHour(1, 18, 0),
    linkedBookingId: '',
    mentions: [],
    createdBy: currentUser.uid,
    createdByName: currentUser.displayName,
    orgId: 'framedesk',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  dataBatch.set(sentinelRef, {
    seeded: true,
    seededBy: currentUser.uid,
    seededAt: serverTimestamp(),
  });

  try {
    await dataBatch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'bookings/tasks/meta');
  }

  return true;
}

export const PRESET_WHATSAPP_ROUTES: Array<{
  id: string;
  showName: string;
  groupName: string;
}> = [
  {
    id: 'wa_podcast',
    showName: 'Podcast',
    groupName: 'Podcast Production Group',
  },
  {
    id: 'wa_cooking_show',
    showName: 'Cooking Show',
    groupName: 'Kitchen / Cooking Show Group',
  },
  {
    id: 'wa_gymbhai',
    showName: 'Gymbhai',
    groupName: 'Gymbhai Shoot Group',
  },
  {
    id: 'wa_amaar_shigri',
    showName: 'Amaar Shigri',
    groupName: "Ammar's Studio Group",
  },
  {
    id: 'wa_doctors_recording',
    showName: 'Doctors Recording',
    groupName: "Doctor's Clinic Recording Group",
  },
  {
    id: 'wa_moto_adventure',
    showName: 'Moto Adventure',
    groupName: 'Moto Adventure Shoot Group',
  },
  {
    id: 'wa_all_bookings',
    showName: 'All Bookings',
    groupName: 'Studio Master Schedule & Cameraman',
  },
];

export async function saveWhatsAppRoute(params: {
  existingId?: string;
  showName: string;
  groupName: string;
  groupTargetId: string;
  groupInviteUrl: string;
  notifyPhone: string;
  autoNotify: boolean;
  isActive: boolean;
  currentUserId: string;
}): Promise<string> {
  const id = params.existingId || makeSafeId('wa');

  if (params.existingId) {
    try {
      await updateDoc(doc(db, 'whatsappRoutes', id), {
        showName: cleanText(params.showName, SCHEMA_LIMITS.NAME_MAX),
        groupName: cleanText(params.groupName, SCHEMA_LIMITS.NAME_MAX),
        groupTargetId: cleanText(params.groupTargetId, SCHEMA_LIMITS.WHATSAPP_GROUP_TARGET_MAX),
        groupInviteUrl: cleanText(params.groupInviteUrl, SCHEMA_LIMITS.WHATSAPP_URL_MAX),
        notifyPhone: cleanText(params.notifyPhone, SCHEMA_LIMITS.WHATSAPP_PHONE_MAX),
        autoNotify: params.autoNotify,
        isActive: params.isActive,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `whatsappRoutes/${id}`);
    }
  } else {
    try {
      await setDoc(doc(db, 'whatsappRoutes', id), {
        id,
        showName: cleanText(params.showName, SCHEMA_LIMITS.NAME_MAX),
        groupName: cleanText(params.groupName, SCHEMA_LIMITS.NAME_MAX),
        groupTargetId: cleanText(params.groupTargetId, SCHEMA_LIMITS.WHATSAPP_GROUP_TARGET_MAX),
        groupInviteUrl: cleanText(params.groupInviteUrl, SCHEMA_LIMITS.WHATSAPP_URL_MAX),
        notifyPhone: cleanText(params.notifyPhone, SCHEMA_LIMITS.WHATSAPP_PHONE_MAX),
        autoNotify: params.autoNotify,
        isActive: params.isActive,
        orgId: 'framedesk',
        createdBy: params.currentUserId,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `whatsappRoutes/${id}`);
    }
  }
  return id;
}

export async function removeWhatsAppRoute(routeId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'whatsappRoutes', routeId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `whatsappRoutes/${routeId}`);
  }
}

export async function seedDefaultWhatsAppRoutes(
  existingRoutes: WhatsAppRoute[],
  currentUserId: string
): Promise<number> {
  const existingIds = new Set(existingRoutes.map((r) => r.id));
  const existingShows = new Set(existingRoutes.map((r) => r.showName.toLowerCase()));
  const missing = PRESET_WHATSAPP_ROUTES.filter(
    (preset) => !existingIds.has(preset.id) && !existingShows.has(preset.showName.toLowerCase())
  );
  if (missing.length === 0) return 0;

  const batch = writeBatch(db);
  for (const preset of missing) {
    batch.set(doc(db, 'whatsappRoutes', preset.id), {
      id: preset.id,
      showName: preset.showName,
      groupName: preset.groupName,
      groupTargetId: '',
      groupInviteUrl: '',
      notifyPhone: '',
      autoNotify: true,
      isActive: true,
      orgId: 'framedesk',
      createdBy: currentUserId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'whatsappRoutes');
  }
  return missing.length;
}

export async function addTeamMember(params: {
  displayName: string;
  role: UserRole;
  department: string;
  jobTitle: string;
  colorToken?: MemberColorToken;
  isActive: boolean;
}): Promise<string> {
  const uid = makeSafeId('member');
  const newMember: TeamMember = {
    uid,
    displayName: cleanText(params.displayName, SCHEMA_LIMITS.NAME_MAX),
    role: params.role,
    department: cleanText(params.department || 'Production', SCHEMA_LIMITS.DEPARTMENT_MAX),
    jobTitle: cleanText(params.jobTitle || 'Team Member', SCHEMA_LIMITS.NAME_MAX),
    colorToken: params.colorToken || pickMemberColor(uid),
    isActive: params.isActive,
    orgId: 'framedesk',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'teamDirectory', uid), newMember);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `teamDirectory/${uid}`);
  }
  return uid;
}

export async function removeTeamMember(targetUid: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'teamDirectory', targetUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `teamDirectory/${targetUid}`);
  }
}

export async function saveProductionWorkflow(params: {
  existingId?: string;
  previousEditorId?: string;
  bookingId?: string;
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
  currentUser: TeamMember;
}): Promise<string> {
  const id = params.existingId || makeSafeId('wf');
  const normalizedReceivedDate = params.recordingReceived ? params.recordingReceivedDateMs : 0;
  const normalizedAssigned = params.recordingReceived && params.assignedToEditor;
  const normalizedEditorId = normalizedAssigned ? cleanText(params.editorId, SCHEMA_LIMITS.ID_MAX) : '';
  const normalizedEditorName = normalizedAssigned ? cleanText(params.editorName, SCHEMA_LIMITS.NAME_MAX) : '';
  const normalizedGivenDate = normalizedAssigned ? params.givenToEditorDateMs : 0;
  const normalizedCompletedDate =
    params.editStatus === 'edited' ? params.editedCompletedDateMs || Date.now() : 0;

  if (params.existingId) {
    try {
      await updateDoc(doc(db, 'productionWorkflows', id), {
        bookingId: cleanText(params.bookingId || '', SCHEMA_LIMITS.ID_MAX),
        showName: cleanText(params.showName, SCHEMA_LIMITS.NAME_MAX),
        title: cleanText(params.title, SCHEMA_LIMITS.TITLE_MAX),
        shootDateMs: params.shootDateMs,
        roomName: cleanText(params.roomName || '', SCHEMA_LIMITS.NAME_MAX),
        recordingReceived: params.recordingReceived,
        recordingReceivedDateMs: normalizedReceivedDate,
        storageLocation: cleanText(params.storageLocation || '', SCHEMA_LIMITS.WORKFLOW_STORAGE_MAX),
        assignedToEditor: normalizedAssigned,
        editorId: normalizedEditorId,
        editorName: normalizedEditorName,
        givenToEditorDateMs: normalizedGivenDate,
        editStatus: params.editStatus,
        editedCompletedDateMs: normalizedCompletedDate,
        notes: cleanText(params.notes || '', SCHEMA_LIMITS.WORKFLOW_NOTES_MAX),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `productionWorkflows/${id}`);
    }
  } else {
    try {
      await setDoc(doc(db, 'productionWorkflows', id), {
        id,
        bookingId: cleanText(params.bookingId || '', SCHEMA_LIMITS.ID_MAX),
        showName: cleanText(params.showName, SCHEMA_LIMITS.NAME_MAX),
        title: cleanText(params.title, SCHEMA_LIMITS.TITLE_MAX),
        shootDateMs: params.shootDateMs,
        roomName: cleanText(params.roomName || '', SCHEMA_LIMITS.NAME_MAX),
        recordingReceived: params.recordingReceived,
        recordingReceivedDateMs: normalizedReceivedDate,
        storageLocation: cleanText(params.storageLocation || '', SCHEMA_LIMITS.WORKFLOW_STORAGE_MAX),
        assignedToEditor: normalizedAssigned,
        editorId: normalizedEditorId,
        editorName: normalizedEditorName,
        givenToEditorDateMs: normalizedGivenDate,
        editStatus: params.editStatus,
        editedCompletedDateMs: normalizedCompletedDate,
        notes: cleanText(params.notes || '', SCHEMA_LIMITS.WORKFLOW_NOTES_MAX),
        createdBy: params.currentUser.uid,
        createdByName: cleanText(params.currentUser.displayName, SCHEMA_LIMITS.NAME_MAX),
        orgId: 'framedesk',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `productionWorkflows/${id}`);
    }
  }

  if (
    normalizedAssigned &&
    normalizedEditorId &&
    normalizedEditorId !== params.previousEditorId &&
    normalizedEditorId !== params.currentUser.uid
  ) {
    const dateLabel = new Date(normalizedGivenDate).toLocaleDateString([], {
      month: 'short',
      day: 'numeric',
    });
    await sendNotifications({
      recipientIds: [normalizedEditorId],
      senderId: params.currentUser.uid,
      senderName: params.currentUser.displayName,
      type: 'task_assigned',
      title: `Footage Handed Over: ${cleanText(params.showName, 40)}`,
      message: `${cleanText(params.title, 70)} given to you for editing on ${dateLabel}.${
        params.storageLocation.trim() ? ` Location: ${cleanText(params.storageLocation, 80)}.` : ''
      }`,
      relatedId: id,
    });
  }

  return id;
}

export async function updateWorkflowEditStatus(
  workflow: ProductionWorkflow,
  editStatus: EditStatus
): Promise<void> {
  try {
    await updateDoc(doc(db, 'productionWorkflows', workflow.id), {
      editStatus,
      editedCompletedDateMs: editStatus === 'edited' ? Date.now() : 0,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `productionWorkflows/${workflow.id}`);
  }
}

export async function quickToggleRecordingReceived(
  workflow: ProductionWorkflow,
  received: boolean
): Promise<void> {
  try {
    const payload: Record<string, unknown> = {
      recordingReceived: received,
      recordingReceivedDateMs: received ? Date.now() : 0,
      updatedAt: serverTimestamp(),
    };
    if (!received) {
      payload.assignedToEditor = false;
      payload.editorId = '';
      payload.editorName = '';
      payload.givenToEditorDateMs = 0;
    }
    await updateDoc(doc(db, 'productionWorkflows', workflow.id), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `productionWorkflows/${workflow.id}`);
  }
}

export async function removeProductionWorkflow(workflowId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'productionWorkflows', workflowId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `productionWorkflows/${workflowId}`);
  }
}


