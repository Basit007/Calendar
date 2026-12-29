import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  MessageSquare,
  Pencil,
  Plus,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  buildWhatsAppShareUrl,
  dispatchBookingWhatsAppNotification,
  fetchWhatsAppWebhookStatus,
  formatBookingWhatsAppMessage,
} from '../lib/whatsapp';
import { validateWhatsAppRouteInput } from '../lib/validation';
import {
  PRESET_WHATSAPP_ROUTES,
  removeWhatsAppRoute,
  saveWhatsAppRoute,
  seedDefaultWhatsAppRoutes,
} from '../lib/workspaceData';
import type { TeamMember, WhatsAppRoute } from '../types';
import { isLeadershipRole, PRODUCTION_SHOWS } from '../types';

interface WhatsAppPanelProps {
  routes: WhatsAppRoute[];
  currentUser: TeamMember;
}

const SHOW_ROUTE_OPTIONS = [...PRODUCTION_SHOWS, 'All Bookings'];

export const WhatsAppPanel: React.FC<WhatsAppPanelProps> = ({ routes, currentUser }) => {
  const canManage = isLeadershipRole(currentUser.role);
  const [webhookConfigured, setWebhookConfigured] = useState<boolean>(false);
  const [statusLoading, setStatusLoading] = useState<boolean>(true);

  const [formOpen, setFormOpen] = useState<boolean>(false);
  const [editingRoute, setEditingRoute] = useState<WhatsAppRoute | null>(null);
  const [showName, setShowName] = useState<string>('Podcast');
  const [groupName, setGroupName] = useState<string>('');
  const [groupInviteUrl, setGroupInviteUrl] = useState<string>('');
  const [notifyPhone, setNotifyPhone] = useState<string>('');
  const [groupTargetId, setGroupTargetId] = useState<string>('');
  const [autoNotify, setAutoNotify] = useState<boolean>(true);
  const [isActive, setIsActive] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [seedingPresets, setSeedingPresets] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setStatusLoading(true);
    fetchWhatsAppWebhookStatus()
      .then((res) => {
        if (active) setWebhookConfigured(res.webhookConfigured);
      })
      .finally(() => {
        if (active) setStatusLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const sortedRoutes = useMemo(() => {
    return [...routes].sort((a, b) => {
      if (a.isActive !== b.isActive) return a.isActive ? -1 : 1;
      return a.showName.localeCompare(b.showName);
    });
  }, [routes]);

  const missingPresetCount = useMemo(() => {
    const existingIds = new Set(routes.map((r) => r.id));
    const existingShows = new Set(routes.map((r) => r.showName.toLowerCase()));
    return PRESET_WHATSAPP_ROUTES.filter(
      (p) => !existingIds.has(p.id) && !existingShows.has(p.showName.toLowerCase())
    ).length;
  }, [routes]);

  const openCreateForm = () => {
    setEditingRoute(null);
    setShowName('Podcast');
    setGroupName('Podcast Production Group');
    setGroupInviteUrl('');
    setNotifyPhone('');
    setGroupTargetId('');
    setAutoNotify(true);
    setIsActive(true);
    setErrorMsg(null);
    setFormOpen(true);
  };

  const openEditForm = (route: WhatsAppRoute) => {
    setEditingRoute(route);
    setShowName(route.showName);
    setGroupName(route.groupName);
    setGroupInviteUrl(route.groupInviteUrl);
    setNotifyPhone(route.notifyPhone);
    setGroupTargetId(route.groupTargetId);
    setAutoNotify(route.autoNotify);
    setIsActive(route.isActive);
    setErrorMsg(null);
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;

    const validationError = validateWhatsAppRouteInput({
      showName,
      groupName,
      groupTargetId,
      groupInviteUrl,
      notifyPhone,
    });
    if (validationError) {
      setErrorMsg(validationError);
      return;
    }

    setSaving(true);
    setErrorMsg(null);
    try {
      await saveWhatsAppRoute({
        existingId: editingRoute?.id,
        showName,
        groupName,
        groupTargetId,
        groupInviteUrl,
        notifyPhone,
        autoNotify,
        isActive,
        currentUserId: currentUser.uid,
      });
      setFormOpen(false);
      setFeedbackBanner(`Saved WhatsApp group mapping for ${showName}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save WhatsApp group route.');
    } finally {
      setSaving(false);
    }
  };

  const handleSeedPresets = async () => {
    if (!canManage) return;
    setSeedingPresets(true);
    setFeedbackBanner(null);
    try {
      const added = await seedDefaultWhatsAppRoutes(routes, currentUser.uid);
      if (added > 0) {
        setFeedbackBanner(`Added ${added} default show WhatsApp group mappings.`);
      }
    } finally {
      setSeedingPresets(false);
    }
  };

  const buildSampleMessage = (route: WhatsAppRoute) => {
    const startMs = Date.now() + 24 * 60 * 60 * 1000;
    const endMs = startMs + 3 * 60 * 60 * 1000;
    return formatBookingWhatsAppMessage(
      {
        showName: route.showName === 'All Bookings' ? 'Podcast' : route.showName,
        title: `${route.showName === 'All Bookings' ? 'Podcast' : route.showName} — Test Notification`,
        roomName:
          route.showName === 'Cooking Show'
            ? 'Kitchen (Cooking Show)'
            : route.showName === 'Gymbhai'
              ? 'Gym (Gymbhai)'
              : 'Podcast Studio',
        startMs,
        endMs,
        usesCameraman: true,
        fullDayLock: route.showName === 'Podcast',
        recurrence: 'none',
        bookedBy: currentUser.displayName,
        notes: 'Test booking alert from FrameDesk.',
      },
      route.groupName
    );
  };

  const handleCopySample = async (route: WhatsAppRoute) => {
    const text = buildSampleMessage(route);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(route.id);
      window.setTimeout(() => setCopiedId((prev) => (prev === route.id ? null : prev)), 2000);
    } catch {
      setFeedbackBanner('Clipboard access blocked. Use "Send on WhatsApp" directly.');
    }
  };

  const handleTestWebhook = async (route: WhatsAppRoute) => {
    setTestingId(route.id);
    setFeedbackBanner(null);
    const startMs = Date.now() + 24 * 60 * 60 * 1000;
    const endMs = startMs + 3 * 60 * 60 * 1000;
    const msg = buildSampleMessage(route);
    try {
      const res = await dispatchBookingWhatsAppNotification({
        details: {
          showName: route.showName === 'All Bookings' ? 'Podcast' : route.showName,
          title: `${route.showName} — Test Alert`,
          roomName: 'Studio / Shoot Location',
          startMs,
          endMs,
          usesCameraman: true,
          fullDayLock: route.showName === 'Podcast',
          recurrence: 'none',
          bookedBy: currentUser.displayName,
        },
        route,
        message: msg,
      });
      if (res.dispatched) {
        setFeedbackBanner(`Sent test notification for "${route.groupName}" via webhook.`);
      } else {
        setFeedbackBanner(
          res.error ||
            res.detail ||
            'Webhook not configured; use Send on WhatsApp or Copy Message.'
        );
      }
    } finally {
      setTestingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-semibold">WhatsApp Group Notifications</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Map each show (Podcast, Cooking Show, Gymbhai, Ammar&apos;s Studio, Doctor&apos;s Clinic,
            Moto) to its relevant WhatsApp group or cameraman chat.
          </p>
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            {missingPresetCount > 0 && (
              <button
                type="button"
                disabled={seedingPresets}
                onClick={handleSeedPresets}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 bg-indigo-50/70 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 rounded-lg transition-colors whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>
                  {seedingPresets
                    ? 'Loading Groups...'
                    : `Load Default Show Groups (${missingPresetCount})`}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={openCreateForm}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Add Group Route</span>
            </button>
          </div>
        )}
      </div>

      {/* Dual-mode WhatsApp explanation & Webhook Status */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
              <MessageSquare className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <span>Instant 1-Click WhatsApp Group Share</span>
            </div>
            <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
              Ready
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Whenever anyone books a shoot, FrameDesk formats the exact day, time, location, map link,
            and cameraman note for the matching show group so you can post it in WhatsApp with one click.
          </p>
        </div>

        <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
              <Send className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
              <span>Automatic Background Group Dispatch</span>
            </div>
            <span
              className={`text-[11px] font-semibold ${
                statusLoading
                  ? 'text-slate-400'
                  : webhookConfigured
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-400'
              }`}
            >
              {statusLoading
                ? 'Checking...'
                : webhookConfigured
                  ? 'Webhook Connected'
                  : 'Optional Webhook Not Set'}
            </span>
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            To send alerts automatically without clicking WhatsApp, add{' '}
            <code className="font-mono text-[11px] bg-slate-100 dark:bg-slate-800 px-1 py-0.5 rounded">
              WHATSAPP_WEBHOOK_URL
            </code>{' '}
            (from Make, Zapier, n8n, Whapi.Cloud, Green-API, or UltraMsg) in AI Studio Secrets and
            paste each group&apos;s ID below.
          </p>
        </div>
      </div>

      {feedbackBanner && (
        <div className="px-4 py-3 rounded-lg border border-indigo-200 dark:border-indigo-900 bg-indigo-50/70 dark:bg-indigo-950/40 text-xs text-indigo-800 dark:text-indigo-200 flex items-center justify-between gap-3">
          <span>{feedbackBanner}</span>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            className="text-indigo-600 dark:text-indigo-400 hover:underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {formOpen && canManage && (
        <form
          onSubmit={handleSave}
          className="p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-semibold">
              {editingRoute ? `Edit Route: ${editingRoute.showName}` : 'Add WhatsApp Group Route'}
            </h3>
            <button
              type="button"
              onClick={() => setFormOpen(false)}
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Show / Booking Type
              </label>
              <select
                value={showName}
                onChange={(e) => {
                  const next = e.target.value;
                  setShowName(next);
                  if (!editingRoute && !groupName.trim()) {
                    setGroupName(`${next} Group`);
                  }
                }}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              >
                {SHOW_ROUTE_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                WhatsApp Group Name
              </label>
              <input
                type="text"
                required
                maxLength={80}
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="e.g., Podcast Production Group"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                WhatsApp Group Invite Link (optional)
              </label>
              <input
                type="url"
                maxLength={300}
                value={groupInviteUrl}
                onChange={(e) => setGroupInviteUrl(e.target.value)}
                placeholder="https://chat.whatsapp.com/..."
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Direct WhatsApp Number (optional, e.g., Cameraman)
              </label>
              <input
                type="text"
                maxLength={32}
                value={notifyPhone}
                onChange={(e) => setNotifyPhone(e.target.value)}
                placeholder="+92 300 1234567"
                className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Group JID / Webhook Target ID (optional — for automated Whapi / Green-API / n8n)
              </label>
              <input
                type="text"
                maxLength={120}
                value={groupTargetId}
                onChange={(e) => setGroupTargetId(e.target.value)}
                placeholder="e.g., 120363012345678901@g.us"
                className="w-full px-3 py-2 text-sm font-mono-tabular rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={autoNotify}
                onChange={(e) => setAutoNotify(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-700 text-indigo-600"
              />
              <span>Suggest / notify automatically on booking confirm</span>
            </label>

            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="rounded border-slate-300 dark:border-slate-700 text-indigo-600"
              />
              <span>Active route</span>
            </label>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-lg"
            >
              {saving ? 'Saving...' : editingRoute ? 'Save Group Route' : 'Create Group Route'}
            </button>
          </div>
        </form>
      )}

      {sortedRoutes.length === 0 ? (
        <div className="p-10 text-center border border-dashed border-slate-300 dark:border-slate-700 rounded-xl bg-white dark:bg-slate-900 space-y-3">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            No WhatsApp group mappings configured yet.
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Load the default groups for Podcast, Cooking Show, Gymbhai, Ammar&apos;s Studio,
            Doctor&apos;s Clinic, and Moto Adventure in one click.
          </p>
          {canManage && (
            <button
              type="button"
              disabled={seedingPresets}
              onClick={handleSeedPresets}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>{seedingPresets ? 'Loading...' : 'Load All Show Groups'}</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {sortedRoutes.map((route) => {
            const sampleMsg = buildSampleMessage(route);
            const shareUrl = buildWhatsAppShareUrl(sampleMsg, route.notifyPhone);
            return (
              <div
                key={route.id}
                className={`p-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-3 ${
                  !route.isActive ? 'opacity-60' : ''
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                      {route.showName}
                    </div>
                    <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {route.groupName}
                    </h3>
                  </div>

                  {canManage && (
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditForm(route)}
                        aria-label={`Edit ${route.groupName}`}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 dark:hover:text-indigo-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void removeWhatsAppRoute(route.id)}
                        aria-label={`Delete ${route.groupName}`}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="space-y-1 text-xs text-slate-600 dark:text-slate-400">
                  <div>
                    Auto-prompt:{' '}
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {route.autoNotify ? 'Enabled on confirm' : 'Manual only'}
                    </span>
                    {!route.isActive && ' · Inactive'}
                  </div>
                  {route.notifyPhone && (
                    <div className="font-mono-tabular">
                      Direct chat: <span className="text-slate-800 dark:text-slate-200">{route.notifyPhone}</span>
                    </div>
                  )}
                  {route.groupTargetId && (
                    <div className="font-mono-tabular truncate">
                      Webhook Target ID:{' '}
                      <span className="text-slate-800 dark:text-slate-200">{route.groupTargetId}</span>
                    </div>
                  )}
                </div>

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-2">
                  <a
                    href={shareUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/70 dark:bg-emerald-950/40 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 rounded-lg transition-colors whitespace-nowrap"
                  >
                    <Send className="w-3 h-3" />
                    <span>Test in WhatsApp</span>
                  </a>

                  {route.groupInviteUrl && (
                    <a
                      href={route.groupInviteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>Open Group</span>
                    </a>
                  )}

                  <button
                    type="button"
                    onClick={() => void handleCopySample(route)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
                  >
                    {copiedId === route.id ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Copy Sample</span>
                      </>
                    )}
                  </button>

                  {webhookConfigured && canManage && (
                    <button
                      type="button"
                      disabled={testingId === route.id}
                      onClick={() => void handleTestWebhook(route)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 rounded-lg transition-colors whitespace-nowrap disabled:opacity-50"
                    >
                      <Send className="w-3 h-3" />
                      <span>{testingId === route.id ? 'Sending...' : 'Test Webhook'}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
