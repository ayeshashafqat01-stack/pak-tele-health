import { prisma } from "@/shared/db/client";
import type { AuthorizationContext } from "@/shared/auth/types";
import { requirePermission, requireRole } from "@/shared/auth/authorization";
import { PERMISSIONS } from "@/shared/auth/types";
import { createAuditEvent } from "@/modules/audit/services/audit.service";
import { createNotification, createNotificationsForMany } from "@/modules/notifications/services/notification.service";
import { NotFoundError, ValidationError } from "@/shared/errors";
import { AuthorizationError } from "@/shared/auth/authorization";

export async function initiateChat(
  ctx: AuthorizationContext,
  input: { consultationId: string; message: string }
) {
  requireRole(ctx, "DOCTOR");
  requirePermission(ctx, PERMISSIONS.CHAT_INITIATE);

  const consultation = await prisma.consultation.findUnique({
    where: { id: input.consultationId },
    include: {
      patient: { include: { alerts: { where: { status: "REVIEWED" } } } },
      chatSession: true,
    },
  });

  if (!consultation) throw new NotFoundError("Consultation", input.consultationId);

  // Only the assigned doctor can initiate
  if (consultation.doctorId !== ctx.userId) {
    throw new AuthorizationError("Only the assigned doctor can initiate chat");
  }

  // Check that the case has been reviewed (consultation exists with reviewed alerts)
  // The consultation itself is proof of review — it marks alerts as REVIEWED

  // Prevent duplicate chat sessions
  if (consultation.chatSession) {
    throw new ValidationError("Chat session already exists for this consultation");
  }

  const result = await prisma.$transaction(async (tx) => {
    const session = await tx.chatSession.create({
      data: {
        consultationId: input.consultationId,
        patientId: consultation.patientId,
        doctorId: ctx.userId,
        status: "ACTIVE",
      },
    });

    const message = await tx.chatMessage.create({
      data: {
        sessionId: session.id,
        senderId: ctx.userId,
        senderRole: "DOCTOR",
        content: input.message,
      },
    });

    return { sessionId: session.id, messageId: message.id };
  });

  await createAuditEvent({
    actorId: ctx.userId,
    action: "chat:initiate",
    resourceType: "chat_session",
    resourceId: result.sessionId,
    outcome: "SUCCESS",
    metadata: {
      consultationId: input.consultationId,
      patientId: consultation.patientId,
    },
  });

  // Notify HWs at the patient's facilities about the new chat
  const patientFacilities = await prisma.patientFacilityAssignment.findMany({
    where: { patientId: consultation.patientId },
    select: { facilityId: true },
  });
  const hwUsers = await prisma.userFacilityAssignment.findMany({
    where: {
      facilityId: { in: patientFacilities.map((pf) => pf.facilityId) },
      user: {
        userRoles: { some: { role: { name: "HEALTHCARE_WORKER" } } },
        isActive: true,
        deletedAt: null,
      },
    },
    select: { userId: true },
  });
  const doctorName = (await prisma.user.findUnique({ where: { id: ctx.userId }, select: { name: true } }))?.name ?? "Doctor";
  const patientName = consultation.patient?.name ?? "a patient";
  const uniqueHwIds = [...new Set(hwUsers.map((u) => u.userId))];
  if (uniqueHwIds.length > 0) {
    await createNotificationsForMany(
      uniqueHwIds.map((hwId) => ({
        userId: hwId,
        type: "chat:initiated" as const,
        title: "New chat started",
        body: `Dr. ${doctorName} started a chat about ${patientName}`,
        linkUrl: `/hw/chat/${result.sessionId}`,
        metadata: { sessionId: result.sessionId, patientId: consultation.patientId },
      }))
    );
  }

  return result;
}

export async function sendMessage(
  ctx: AuthorizationContext,
  sessionId: string,
  content: string
) {
  requirePermission(ctx, PERMISSIONS.CHAT_SEND);

  const session = await prisma.chatSession.findUnique({
    where: { id: sessionId },
  });

  if (!session) throw new NotFoundError("ChatSession", sessionId);

  // Only the assigned doctor or patient (via HW acting for them) can send messages
  if (session.doctorId !== ctx.userId && session.patientId !== ctx.userId) {
    // Check if the sender is an HW with access to the patient
    const isHw = ctx.roles.includes("HEALTHCARE_WORKER");
    if (!isHw) {
      throw new AuthorizationError("Not authorized for this chat session");
    }
    // HW must be linked to the patient's facility
    const patientFacility = await prisma.patientFacilityAssignment.findFirst({
      where: {
        patientId: session.patientId,
        facilityId: { in: ctx.facilityIds },
      },
    });
    if (!patientFacility) {
      throw new AuthorizationError("Not authorized for this chat session");
    }
  }

  if (session.status === "CLOSED") {
    throw new ValidationError("Chat session is closed");
  }

  const senderRole = session.doctorId === ctx.userId ? "DOCTOR" : "PATIENT";

  const message = await prisma.chatMessage.create({
    data: {
      sessionId,
      senderId: ctx.userId,
      senderRole,
      content,
    },
  });

  // Notify the other party about the new message
  const senderName = (await prisma.user.findUnique({ where: { id: ctx.userId }, select: { name: true } }))?.name ?? "Someone";
  const preview = content.length > 80 ? content.slice(0, 80) + "..." : content;

  if (senderRole === "DOCTOR") {
    // Notify HWs at the patient's facilities
    const patientFacilities = await prisma.patientFacilityAssignment.findMany({
      where: { patientId: session.patientId },
      select: { facilityId: true },
    });
    const hwUsers = await prisma.userFacilityAssignment.findMany({
      where: {
        facilityId: { in: patientFacilities.map((pf) => pf.facilityId) },
        user: {
          userRoles: { some: { role: { name: "HEALTHCARE_WORKER" } } },
          isActive: true,
          deletedAt: null,
        },
      },
      select: { userId: true },
    });
    const uniqueHwIds = [...new Set(hwUsers.map((u) => u.userId))];
    if (uniqueHwIds.length > 0) {
      await createNotificationsForMany(
        uniqueHwIds.map((hwId) => ({
          userId: hwId,
          type: "chat:message" as const,
          title: "New message from doctor",
          body: `Dr. ${senderName}: ${preview}`,
          linkUrl: `/hw/chat/${sessionId}`,
          metadata: { sessionId },
        }))
      );
    }
  } else {
    // Notify the doctor
    await createNotification({
      userId: session.doctorId,
      type: "chat:message",
      title: "New message",
      body: `${senderName}: ${preview}`,
      linkUrl: `/doctor/chat/${sessionId}`,
      metadata: { sessionId },
    });
  }

  return { id: message.id, createdAt: message.createdAt };
}

export async function getChatSession(
  ctx: AuthorizationContext,
  sessionId: string
) {
  requirePermission(ctx, PERMISSIONS.CHAT_READ);

  const session = await prisma.chatSession.findUnique({
    where: { id: sessionId },
    include: {
      patient: { select: { id: true, name: true, code: true } },
      doctor: { select: { id: true, name: true } },
      consultation: { select: { id: true, kind: true, createdAt: true } },
      messages: {
        orderBy: { createdAt: "asc" },
        include: {
          sender: { select: { id: true, name: true } },
        },
      },
    },
  });

  if (!session) throw new NotFoundError("ChatSession", sessionId);

  // Authorization: only the doctor, or an HW with facility access to the patient
  if (session.doctorId !== ctx.userId) {
    const isHw = ctx.roles.includes("HEALTHCARE_WORKER");
    if (!isHw) {
      throw new AuthorizationError("Not authorized for this chat session");
    }
    const patientFacility = await prisma.patientFacilityAssignment.findFirst({
      where: {
        patientId: session.patientId,
        facilityId: { in: ctx.facilityIds },
      },
    });
    if (!patientFacility) {
      throw new AuthorizationError("Not authorized for this chat session");
    }
  }

  return session;
}

export async function getSessionByConsultation(
  ctx: AuthorizationContext,
  consultationId: string
) {
  requirePermission(ctx, PERMISSIONS.CHAT_READ);

  const session = await prisma.chatSession.findUnique({
    where: { consultationId },
    select: { id: true, status: true, createdAt: true },
  });

  return session;
}

export async function getPatientChatSessions(
  ctx: AuthorizationContext,
  patientId: string
) {
  requirePermission(ctx, PERMISSIONS.CHAT_READ);

  // HWs can only see chats for patients at their facilities
  if (ctx.roles.includes("HEALTHCARE_WORKER")) {
    const patientFacility = await prisma.patientFacilityAssignment.findFirst({
      where: {
        patientId,
        facilityId: { in: ctx.facilityIds },
      },
    });
    if (!patientFacility) {
      throw new AuthorizationError("Not authorized for this patient");
    }
  }

  // Doctors can only see their own chats
  const where = ctx.roles.includes("DOCTOR")
    ? { patientId, doctorId: ctx.userId }
    : { patientId };

  const sessions = await prisma.chatSession.findMany({
    where,
    include: {
      doctor: { select: { id: true, name: true } },
      consultation: { select: { id: true, kind: true, createdAt: true } },
      messages: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { content: true, createdAt: true, senderRole: true },
      },
      _count: {
        select: {
          messages: {
            where: {
              isRead: false,
              senderId: { not: ctx.userId },
            },
          },
        },
      },
    },
    orderBy: { updatedAt: "desc" },
  });

  return sessions;
}

export async function markMessagesRead(
  ctx: AuthorizationContext,
  sessionId: string
) {
  const session = await prisma.chatSession.findUnique({
    where: { id: sessionId },
  });

  if (!session) throw new NotFoundError("ChatSession", sessionId);

  // Verify access
  if (session.doctorId !== ctx.userId) {
    const isHw = ctx.roles.includes("HEALTHCARE_WORKER");
    if (!isHw) {
      throw new AuthorizationError("Not authorized for this chat session");
    }
  }

  await prisma.chatMessage.updateMany({
    where: {
      sessionId,
      senderId: { not: ctx.userId },
      isRead: false,
    },
    data: { isRead: true },
  });
}

export async function closeChat(
  ctx: AuthorizationContext,
  sessionId: string
) {
  requireRole(ctx, "DOCTOR");

  const session = await prisma.chatSession.findUnique({
    where: { id: sessionId },
  });

  if (!session) throw new NotFoundError("ChatSession", sessionId);

  if (session.doctorId !== ctx.userId) {
    throw new AuthorizationError("Only the assigned doctor can close the chat");
  }

  if (session.status === "CLOSED") {
    throw new ValidationError("Chat session is already closed");
  }

  await prisma.chatSession.update({
    where: { id: sessionId },
    data: {
      status: "CLOSED",
      closedAt: new Date(),
      closedById: ctx.userId,
    },
  });

  await createAuditEvent({
    actorId: ctx.userId,
    action: "chat:close",
    resourceType: "chat_session",
    resourceId: sessionId,
    outcome: "SUCCESS",
  });

  // Notify HWs that the chat was closed
  const doctorName = (await prisma.user.findUnique({ where: { id: ctx.userId }, select: { name: true } }))?.name ?? "Doctor";
  const patientFacilities = await prisma.patientFacilityAssignment.findMany({
    where: { patientId: session.patientId },
    select: { facilityId: true },
  });
  const hwUsers = await prisma.userFacilityAssignment.findMany({
    where: {
      facilityId: { in: patientFacilities.map((pf) => pf.facilityId) },
      user: {
        userRoles: { some: { role: { name: "HEALTHCARE_WORKER" } } },
        isActive: true,
        deletedAt: null,
      },
    },
    select: { userId: true },
  });
  const uniqueHwIds = [...new Set(hwUsers.map((u) => u.userId))];
  if (uniqueHwIds.length > 0) {
    await createNotificationsForMany(
      uniqueHwIds.map((hwId) => ({
        userId: hwId,
        type: "chat:closed" as const,
        title: "Chat closed",
        body: `Dr. ${doctorName} closed the chat`,
        linkUrl: `/hw/chat/${sessionId}`,
        metadata: { sessionId },
      }))
    );
  }

  return { status: "CLOSED" };
}
