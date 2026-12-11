import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/shared/auth/authorization";
import { markMessagesRead } from "@/modules/chat/services/chat.service";
import { toApiError } from "@/shared/errors";

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth();
    const { id: sessionId } = await params;
    await markMessagesRead(ctx, sessionId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    const { status, body } = toApiError(error);
    return NextResponse.json(body, { status });
  }
}
