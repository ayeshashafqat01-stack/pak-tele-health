import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/shared/auth/authorization";
import { sendMessage } from "@/modules/chat/services/chat.service";
import { chatSendMessageSchema } from "@/shared/validation/schemas";
import { toApiError } from "@/shared/errors";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const ctx = await requireAuth();
    const { id: sessionId } = await params;
    const body = await request.json();

    const parsed = chatSendMessageSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        {
          type: "urn:pak-tele-health:error:validation",
          title: "Validation Error",
          status: 400,
          errors: parsed.error.flatten().fieldErrors,
        },
        { status: 400 }
      );
    }

    const result = await sendMessage(ctx, sessionId, parsed.data.content);
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    const { status, body } = toApiError(error);
    return NextResponse.json(body, { status });
  }
}
