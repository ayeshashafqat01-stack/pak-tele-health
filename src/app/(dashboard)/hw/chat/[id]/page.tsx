"use client";

import { use } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/shared/ui/components/button";
import { ChatInterface } from "@/shared/ui/components/chat-interface";
import type { SessionUser } from "@/shared/auth/types";

export default function HwChatPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: sessionId } = use(params);
  const { data: session } = useSession();

  // Fetch the chat session to get patient ID for back link
  const { data: chatSession } = useQuery({
    queryKey: ["chat-session-meta", sessionId],
    queryFn: async () => {
      const res = await fetch(`/api/v1/chat/sessions/${sessionId}`);
      if (!res.ok) throw new Error("Failed to load chat");
      return res.json();
    },
  });

  if (!session?.user) return null;
  const user = session.user as SessionUser;

  return (
    <>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Chat with doctor</h1>
        <Link href={chatSession?.patient?.id ? `/hw/patients/${chatSession.patient.id}` : "/hw"}>
          <Button variant="ghost" size="sm">
            Back
          </Button>
        </Link>
      </div>
      <ChatInterface
        sessionId={sessionId}
        currentUserId={user.id}
        currentUserRole="PATIENT"
      />
    </>
  );
}
