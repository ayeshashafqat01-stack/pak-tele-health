import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/shared/auth/authorization";
import {
  getNotifications,
  getUnreadCount,
  markAllAsRead,
  markAsRead,
} from "@/modules/notifications/services/notification.service";
import { toApiError } from "@/shared/errors";

export async function GET(request: NextRequest) {
  try {
    const ctx = await requireAuth();
    const { searchParams } = request.nextUrl;

    // If ?count=true, return just the unread count
    if (searchParams.get("count") === "true") {
      const count = await getUnreadCount(ctx);
      return NextResponse.json({ unreadCount: count });
    }

    const limit = parseInt(searchParams.get("limit") ?? "20", 10);
    const cursor = searchParams.get("cursor") ?? undefined;
    const result = await getNotifications(ctx, { limit, cursor });
    return NextResponse.json(result);
  } catch (error) {
    const { status, body } = toApiError(error);
    return NextResponse.json(body, { status });
  }
}

export async function POST(request: NextRequest) {
  try {
    const ctx = await requireAuth();
    const body = await request.json();

    if (body.markAll) {
      await markAllAsRead(ctx);
      return NextResponse.json({ ok: true });
    }

    if (Array.isArray(body.ids) && body.ids.length > 0) {
      await markAsRead(ctx, body.ids);
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json(
      { type: "urn:pak-tele-health:error:validation", title: "Validation Error", status: 400, detail: "Provide ids array or markAll: true" },
      { status: 400 }
    );
  } catch (error) {
    const { status, body } = toApiError(error);
    return NextResponse.json(body, { status });
  }
}
