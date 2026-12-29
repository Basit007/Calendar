import { auth } from './firebase';
import { formatTimeShort } from './scheduleEngine';
import type { RecurrencePattern, WhatsAppRoute } from '../types';

export interface BookingAlertDetails {
  showName: string;
  title: string;
  roomName: string;
  customLocation?: string;
  mapLink?: string;
  startMs: number;
  endMs: number;
  usesCameraman: boolean;
  fullDayLock: boolean;
  recurrence: RecurrencePattern;
  bookedBy: string;
  attendeeNames?: string[];
  notes?: string;
  isUpdate?: boolean;
}

export interface WhatsAppDispatchResult {
  dispatched: boolean;
  mode: 'webhook' | 'manual_only';
  detail?: string;
  error?: string;
}

export function formatBookingDateLabel(ms: number): string {
  return new Date(ms).toLocaleDateString([], {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatBookingTimeLabel(startMs: number, endMs: number, fullDayLock: boolean): string {
  const range = `${formatTimeShort(startMs)} - ${formatTimeShort(endMs)}`;
  return fullDayLock ? `${range} (Full-Day Studio Lock)` : range;
}

export function formatBookingWhatsAppMessage(
  details: BookingAlertDetails,
  targetGroupName?: string
): string {
  const dateLabel = formatBookingDateLabel(details.startMs);
  const timeLabel = formatBookingTimeLabel(
    details.startMs,
    details.endMs,
    details.fullDayLock
  );
  const locationParts = [details.roomName];
  if (details.customLocation?.trim()) {
    locationParts.push(details.customLocation.trim());
  }
  const locationLabel = locationParts.join(' — ');

  const header = details.isUpdate
    ? `*Studio Schedule Updated — ${details.showName}*`
    : `*New ${details.showName} Booking*`;

  const lines: string[] = [
    header,
    targetGroupName ? `Group: ${targetGroupName}` : '',
    `Session: ${details.title}`,
    `Date: ${dateLabel}`,
    `Time: ${timeLabel}`,
    `Location: ${locationLabel}`,
    details.mapLink?.trim() ? `Map Link: ${details.mapLink.trim()}` : '',
    `Cameraman: ${details.usesCameraman ? 'Booked (Single Office Cameraman)' : 'Not required'}`,
    details.recurrence !== 'none' ? `Repeat: ${details.recurrence}` : '',
    details.attendeeNames && details.attendeeNames.length > 0
      ? `Crew: ${details.attendeeNames.join(', ')}`
      : '',
    `Booked by: ${details.bookedBy}`,
    details.notes?.trim() ? `Notes: ${details.notes.trim()}` : '',
  ].filter(Boolean);

  return lines.join('\n');
}

export function findMatchingWhatsAppRoutes(
  showName: string,
  routes: WhatsAppRoute[]
): WhatsAppRoute[] {
  const normalizedShow = showName.trim().toLowerCase();
  const active = routes.filter((r) => r.isActive);
  const exact = active.filter((r) => r.showName.trim().toLowerCase() === normalizedShow);
  const catchAll = active.filter((r) => {
    const s = r.showName.trim().toLowerCase();
    return s === 'all bookings' || s === 'all';
  });

  const combined: WhatsAppRoute[] = [...exact];
  for (const item of catchAll) {
    if (!combined.some((c) => c.id === item.id)) {
      combined.push(item);
    }
  }
  return combined;
}

export function buildWhatsAppShareUrl(message: string, notifyPhone?: string): string {
  const encodedText = encodeURIComponent(message);
  const digits = (notifyPhone || '').replace(/[^\d]/g, '');
  if (digits.length >= 6) {
    return `https://wa.me/${digits}?text=${encodedText}`;
  }
  return `https://wa.me/?text=${encodedText}`;
}

export async function fetchWhatsAppWebhookStatus(): Promise<{ webhookConfigured: boolean }> {
  const user = auth.currentUser;
  if (!user) return { webhookConfigured: false };
  try {
    const token = await user.getIdToken();
    const res = await fetch('/api/whatsapp/status', {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    if (!res.ok) return { webhookConfigured: false };
    return (await res.json()) as { webhookConfigured: boolean };
  } catch {
    return { webhookConfigured: false };
  }
}

export async function dispatchBookingWhatsAppNotification(params: {
  details: BookingAlertDetails;
  route?: WhatsAppRoute | null;
  message: string;
}): Promise<WhatsAppDispatchResult> {
  const user = auth.currentUser;
  if (!user) {
    return {
      dispatched: false,
      mode: 'manual_only',
      error: 'You must be signed in to dispatch notifications.',
    };
  }

  try {
    const token = await user.getIdToken();
    const locationParts = [params.details.roomName];
    if (params.details.customLocation?.trim()) {
      locationParts.push(params.details.customLocation.trim());
    }

    const res = await fetch('/api/whatsapp/notify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        showName: params.details.showName,
        groupName: params.route?.groupName || `${params.details.showName} Team`,
        groupTargetId: params.route?.groupTargetId || '',
        notifyPhone: params.route?.notifyPhone || '',
        title: params.details.title,
        dateLabel: formatBookingDateLabel(params.details.startMs),
        timeLabel: formatBookingTimeLabel(
          params.details.startMs,
          params.details.endMs,
          params.details.fullDayLock
        ),
        location: locationParts.join(' — '),
        bookedBy: params.details.bookedBy,
        message: params.message,
      }),
    });

    const data = (await res.json()) as WhatsAppDispatchResult;
    if (!res.ok) {
      return {
        dispatched: false,
        mode: data.mode || 'webhook',
        error: data.error || 'Webhook delivery failed.',
      };
    }
    return data;
  } catch {
    return {
      dispatched: false,
      mode: 'manual_only',
      error: 'Could not reach server notification endpoint.',
    };
  }
}
