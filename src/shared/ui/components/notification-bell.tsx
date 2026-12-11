"use client";

import { useState, useRef, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { cn } from "@/shared/lib/utils";

interface Notification {
  id: string;
  type: string;
  title: string;
  body: string;
  linkUrl: string | null;
  isRead: boolean;
  createdAt: string;
}

function timeAgo(dateStr: string): string {
  const seconds = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

const TYPE_ICONS: Record<string, string> = {
  "chat:initiated": "\u{1F4AC}",
  "chat:message": "\u{1F4E9}",
  "chat:closed": "\u{1F512}",
};

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();
  const router = useRouter();

  // Poll unread count every 10s
  const { data: countData } = useQuery<{ unreadCount: number }>({
    queryKey: ["notifications-count"],
    queryFn: async () => {
      const res = await fetch("/api/v1/notifications?count=true");
      if (!res.ok) return { unreadCount: 0 };
      return res.json();
    },
    refetchInterval: 10000,
  });

  // Fetch notifications when dropdown is open
  const { data: notifData } = useQuery<{
    notifications: Notification[];
    hasMore: boolean;
  }>({
    queryKey: ["notifications-list"],
    queryFn: async () => {
      const res = await fetch("/api/v1/notifications?limit=15");
      if (!res.ok) return { notifications: [], hasMore: false };
      return res.json();
    },
    enabled: open,
    refetchInterval: open ? 10000 : false,
  });

  const markAllMutation = useMutation({
    mutationFn: async () => {
      await fetch("/api/v1/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ markAll: true }),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notifications-count"] });
      queryClient.invalidateQueries({ queryKey: ["notifications-list"] });
    },
  });

  const markReadMutation = useMutation({
    mutationFn: async (ids: string[]) => {
      await fetch("/api/v1/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids }),
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notifications-count"] });
      queryClient.invalidateQueries({ queryKey: ["notifications-list"] });
    },
  });

  // Close on click outside
  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [open]);

  const unreadCount = countData?.unreadCount ?? 0;
  const notifications = notifData?.notifications ?? [];

  function handleNotificationClick(notif: Notification) {
    if (!notif.isRead) {
      markReadMutation.mutate([notif.id]);
    }
    setOpen(false);
    if (notif.linkUrl) {
      router.push(notif.linkUrl);
    }
  }

  return (
    <div ref={panelRef} className="relative">
      <button
        onClick={() => setOpen((prev) => !prev)}
        className={cn(
          "relative p-1.5 rounded-[var(--radius-md)] hover:bg-white/10 transition-colors cursor-pointer",
          "focus-visible:outline-3 focus-visible:outline-white focus-visible:outline-offset-2"
        )}
        aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ""}`}
      >
        {/* Bell SVG */}
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] flex items-center justify-center rounded-full bg-[var(--color-danger)] text-white text-[0.65rem] font-bold px-1">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-2 w-80 max-h-[420px] overflow-hidden rounded-[var(--radius-lg)] bg-[var(--color-surface-raised)] border border-[var(--color-border-default)] shadow-lg z-50 flex flex-col">
          {/* Header */}
          <div className="flex items-center justify-between px-3 py-2 border-b border-[var(--color-border-default)]">
            <span className="font-bold text-sm text-[var(--color-text-primary)]">
              Notifications
            </span>
            {unreadCount > 0 && (
              <button
                onClick={() => markAllMutation.mutate()}
                className="text-xs text-[var(--color-action-primary)] hover:underline cursor-pointer"
                disabled={markAllMutation.isPending}
              >
                Mark all read
              </button>
            )}
          </div>

          {/* List */}
          <div className="overflow-y-auto flex-1">
            {notifications.length === 0 ? (
              <div className="text-center text-sm text-[var(--color-text-muted)] py-8">
                No notifications yet
              </div>
            ) : (
              notifications.map((notif) => (
                <button
                  key={notif.id}
                  onClick={() => handleNotificationClick(notif)}
                  className={cn(
                    "w-full text-left px-3 py-2.5 border-b border-[var(--color-border-default)] last:border-b-0 hover:bg-[var(--color-surface-base)] transition-colors cursor-pointer",
                    !notif.isRead && "bg-[var(--color-info-bg)]"
                  )}
                >
                  <div className="flex items-start gap-2">
                    <span className="text-base mt-0.5 shrink-0">
                      {TYPE_ICONS[notif.type] ?? "\u{1F514}"}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className={cn(
                          "text-sm truncate",
                          !notif.isRead ? "font-bold text-[var(--color-text-primary)]" : "text-[var(--color-text-primary)]"
                        )}>
                          {notif.title}
                        </span>
                        {!notif.isRead && (
                          <span className="w-2 h-2 rounded-full bg-[var(--color-action-primary)] shrink-0" />
                        )}
                      </div>
                      <p className="text-xs text-[var(--color-text-muted)] mt-0.5 line-clamp-2">
                        {notif.body}
                      </p>
                      <span className="text-[0.65rem] text-[var(--color-text-muted)] mt-0.5 block">
                        {timeAgo(notif.createdAt)}
                      </span>
                    </div>
                  </div>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
