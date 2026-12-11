import { prisma } from "@/shared/db/client";
import type { AuthorizationContext } from "@/shared/auth/types";
import type { Prisma } from "@prisma/client";

export type NotificationType = "chat:initiated" | "chat:message" | "chat:closed";

interface CreateNotificationInput {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  linkUrl?: string;
  metadata?: Prisma.InputJsonValue;
}

export async function createNotification(input: CreateNotificationInput) {
  return prisma.notification.create({
    data: {
      userId: input.userId,
      type: input.type,
      title: input.title,
      body: input.body,
      linkUrl: input.linkUrl ?? null,
      metadata: input.metadata ?? undefined,
    },
  });
}

export async function createNotificationsForMany(
  inputs: CreateNotificationInput[]
) {
  if (inputs.length === 0) return;
  return prisma.notification.createMany({
    data: inputs.map((input) => ({
      userId: input.userId,
      type: input.type,
      title: input.title,
      body: input.body,
      linkUrl: input.linkUrl ?? null,
      metadata: input.metadata ?? undefined,
    })),
  });
}

export async function getNotifications(
  ctx: AuthorizationContext,
  options: { limit?: number; cursor?: string } = {}
) {
  const limit = options.limit ?? 20;

  const notifications = await prisma.notification.findMany({
    where: {
      userId: ctx.userId,
      ...(options.cursor ? { createdAt: { lt: new Date(options.cursor) } } : {}),
    },
    orderBy: { createdAt: "desc" },
    take: limit + 1,
  });

  const hasMore = notifications.length > limit;
  if (hasMore) notifications.pop();

  return { notifications, hasMore };
}

export async function getUnreadCount(ctx: AuthorizationContext) {
  return prisma.notification.count({
    where: { userId: ctx.userId, isRead: false },
  });
}

export async function markAsRead(ctx: AuthorizationContext, ids: string[]) {
  return prisma.notification.updateMany({
    where: {
      id: { in: ids },
      userId: ctx.userId,
    },
    data: { isRead: true },
  });
}

export async function markAllAsRead(ctx: AuthorizationContext) {
  return prisma.notification.updateMany({
    where: { userId: ctx.userId, isRead: false },
    data: { isRead: true },
  });
}
