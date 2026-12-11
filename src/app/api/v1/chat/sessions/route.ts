import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/shared/auth/authorization";
import { initiateChat, getSessionByConsultation } from "@/modules/chat/services/chat.service";
import { chatInitiateSchema } from "@/shared/validation/schemas";
import { toApiError } from "@/shared/errors";

export async function POST(request: NextRequest) {
  try {
    const ctx = await requireAuth();
    const body = await request.json();

    const parsed = chatInitiateSchema.safeParse(body);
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

    const result = await initiateChat(ctx, parsed.data);
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    const { status, body } = toApiError(error);
    return NextResponse.json(body, { status });
  }
}

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireAuth();
    const consultationId = request.nextUrl.searchParams.get("consultationId");

    if (!consultationId) {
      return NextResponse.json(
        { type: "urn:pak-tele-health:error:validation", title: "Validation Error", status: 400, detail: "consultationId is required" },
        { status: 400 }
      );
    }

    const session = await getSessionByConsultation(ctx, consultationId);
    return NextResponse.json(session);
  } catch (error) {
    const { status, body } = toApiError(error);
    return NextResponse.json(body, { status });
  }
}
