"use client";

import { useState, useRef, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "./button";
import { Badge } from "./badge";
import { Card, CardTitle, CardContent } from "./card";
import { Skeleton } from "./skeleton";
import { cn } from "@/shared/lib/utils";
import { formatDateTime } from "@/shared/lib/utils";

interface ChatMessage {
  id: string;
  senderRole: string;
  content: string;
  isRead: boolean;
  createdAt: string;
  sender: { id: string; name: string };
}

interface ChatSessionData {
  id: string;
  status: string;
  createdAt: string;
  patient: { id: string; name: string; code: string };
  doctor: { id: string; name: string };
  consultation: { id: string; kind: string; createdAt: string };
  messages: ChatMessage[];
}

interface ChatInterfaceProps {
  sessionId: string;
  currentUserId: string;
  currentUserRole: "DOCTOR" | "PATIENT";
}

export function ChatInterface({
  sessionId,
  currentUserId,
  currentUserRole,
}: ChatInterfaceProps) {
  const [message, setMessage] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const queryClient = useQueryClient();

  const { data: session, isLoading } = useQuery<ChatSessionData>({
    queryKey: ["chat-session", sessionId],
    queryFn: async () => {
      const res = await fetch(`/api/v1/chat/sessions/${sessionId}`);
      if (!res.ok) throw new Error("Failed to load chat");
      return res.json();
    },
    refetchInterval: 5000,
  });

  const sendMutation = useMutation({
    mutationFn: async (content: string) => {
      const res = await fetch(`/api/v1/chat/sessions/${sessionId}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ content }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.detail || "Failed to send message");
      }
      return res.json();
    },
    onSuccess: () => {
      setMessage("");
      queryClient.invalidateQueries({ queryKey: ["chat-session", sessionId] });
    },
  });

  const closeMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/v1/chat/sessions/${sessionId}/close`, {
        method: "POST",
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.detail || "Failed to close chat");
      }
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["chat-session", sessionId] });
    },
  });

  // Mark messages as read when viewing
  useEffect(() => {
    if (session?.messages?.some((m) => !m.isRead && m.sender.id !== currentUserId)) {
      fetch(`/api/v1/chat/sessions/${sessionId}/read`, { method: "POST" });
    }
  }, [session?.messages, sessionId, currentUserId]);

  // Scroll to bottom on new messages
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [session?.messages?.length]);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!message.trim() || sendMutation.isPending) return;
    sendMutation.mutate(message.trim());
  }

  if (isLoading) {
    return (
      <Card>
        <CardContent>
          <Skeleton className="h-64" />
        </CardContent>
      </Card>
    );
  }

  if (!session) return null;

  const isClosed = session.status === "CLOSED";

  return (
    <Card>
      <div className="flex items-center justify-between px-4 pt-4">
        <CardTitle>
          Chat — {session.patient.name} ({session.patient.code})
        </CardTitle>
        <div className="flex items-center gap-2">
          <Badge variant={isClosed ? "neutral" : "success"}>
            {isClosed ? "Closed" : "Active"}
          </Badge>
          {currentUserRole === "DOCTOR" && !isClosed && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => closeMutation.mutate()}
              disabled={closeMutation.isPending}
            >
              Close chat
            </Button>
          )}
        </div>
      </div>

      <CardContent>
        <div className="text-sm text-[var(--color-text-muted)] mb-3">
          Dr. {session.doctor.name} · Case from{" "}
          {formatDateTime(session.consultation.createdAt)}
        </div>

        {/* Messages */}
        <div className="border border-[var(--color-border-default)] rounded-[var(--radius-lg)] bg-[var(--color-surface-base)] overflow-hidden">
          <div className="max-h-[400px] overflow-y-auto p-4 space-y-3">
            {session.messages.length === 0 ? (
              <div className="text-center text-[var(--color-text-muted)] py-8">
                No messages yet.
              </div>
            ) : (
              session.messages.map((msg) => {
                const isOwn = msg.sender.id === currentUserId;
                return (
                  <div
                    key={msg.id}
                    className={cn(
                      "flex flex-col max-w-[80%]",
                      isOwn ? "ml-auto items-end" : "items-start"
                    )}
                  >
                    <div className="text-[0.75rem] text-[var(--color-text-muted)] mb-0.5">
                      {msg.sender.name} · {msg.senderRole === "DOCTOR" ? "Doctor" : "Patient"}
                    </div>
                    <div
                      className={cn(
                        "px-3 py-2 rounded-[var(--radius-lg)] text-sm",
                        isOwn
                          ? "bg-[var(--color-action-primary)] text-[var(--color-action-primary-text)]"
                          : "bg-[var(--color-surface-raised)] border border-[var(--color-border-default)]"
                      )}
                    >
                      {msg.content}
                    </div>
                    <div className="text-[0.7rem] text-[var(--color-text-muted)] mt-0.5 flex items-center gap-1">
                      {formatDateTime(msg.createdAt)}
                      {isOwn && msg.isRead && (
                        <span className="text-[var(--color-success)]">Read</span>
                      )}
                    </div>
                  </div>
                );
              })
            )}
            <div ref={messagesEndRef} />
          </div>

          {/* Input area */}
          {!isClosed ? (
            <form
              onSubmit={handleSubmit}
              className="border-t border-[var(--color-border-default)] p-3 flex gap-2"
            >
              <input
                type="text"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Type a message..."
                className="flex-1 px-3 py-2 border border-[var(--color-border-strong)] rounded-[var(--radius-md)] bg-[var(--color-surface-raised)] text-[var(--color-text-primary)]"
              />
              <Button
                type="submit"
                disabled={!message.trim() || sendMutation.isPending}
              >
                {sendMutation.isPending ? "Sending..." : "Send"}
              </Button>
            </form>
          ) : (
            <div className="border-t border-[var(--color-border-default)] p-3 text-center text-sm text-[var(--color-text-muted)]">
              This chat has been closed. Messages are read-only.
            </div>
          )}
        </div>

        {sendMutation.isError && (
          <div
            className="bg-[var(--color-danger-bg)] text-[var(--color-danger)] rounded-[var(--radius-md)] px-3 py-2 mt-2 text-sm"
            role="alert"
          >
            {sendMutation.error.message}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
