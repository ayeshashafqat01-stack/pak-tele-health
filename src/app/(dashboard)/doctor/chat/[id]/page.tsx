"use client";

import { use } from "react";
import { useSession } from "next-auth/react";
import Link from "next/link";
import { Button } from "@/shared/ui/components/button";
import { ChatInterface } from "@/shared/ui/components/chat-interface";
import type { SessionUser } from "@/shared/auth/types";

export default function DoctorChatPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: sessionId } = use(params);
  const { data: session } = useSession();

  if (!session?.user) return null;
  const user = session.user as SessionUser;

  return (
    <>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Chat</h1>
        <Link href="/doctor">
          <Button variant="ghost" size="sm">
            Back to dashboard
          </Button>
        </Link>
      </div>
      <ChatInterface
        sessionId={sessionId}
        currentUserId={user.id}
        currentUserRole="DOCTOR"
      />
    </>
  );
}
