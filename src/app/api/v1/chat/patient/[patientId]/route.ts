import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/shared/auth/authorization";
import { getPatientChatSessions } from "@/modules/chat/services/chat.service";
import { toApiError } from "@/shared/errors";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ patientId: string }> }
) {
  try {
    const ctx = await requireAuth();
    const { patientId } = await params;
    const sessions = await getPatientChatSessions(ctx, patientId);
    return NextResponse.json(sessions);
  } catch (error) {
    const { status, body } = toApiError(error);
    return NextResponse.json(body, { status });
  }
}
