import { Router } from 'express';
import { and, desc, eq, ne, or } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  bookings,
  cargoReports,
  cargoRequests,
  conversations,
  messages,
  notifications,
  users,
  vehicleRoutes,
  vehicles,
} from '../db/schema.ts';
import { AuthRequest, requireAuth } from '../middleware/auth.ts';
import { broadcastToUsers } from './wsHub.ts';

export const chatRouter = Router();

// List conversations for the signed-in user only
chatRouter.get('/conversations', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const rows = await db
      .select()
      .from(conversations)
      .where(
        or(eq(conversations.participantOneId, userId), eq(conversations.participantTwoId, userId))
      )
      .orderBy(desc(conversations.lastMessageAt));

    const allUsers = await db.select().from(users);
    const allMessages = await db.select().from(messages);
    const allBookings = await db.select().from(bookings);
    const allCargos = await db.select().from(cargoRequests);

    const enriched = rows.map((c) => {
      const otherUserId = c.participantOneId === userId ? c.participantTwoId : c.participantOneId;
      const otherUser = allUsers.find((u) => u.id === otherUserId);
      const unreadCount = allMessages.filter(
        (m) => m.conversationId === c.id && m.senderId !== userId && !m.isRead
      ).length;
      const linkedBooking = c.bookingId ? allBookings.find((b) => b.id === c.bookingId) : null;
      const linkedCargo = c.cargoRequestId ? allCargos.find((cg) => cg.id === c.cargoRequestId) : null;

      return {
        ...c,
        otherParticipant: otherUser
          ? {
              id: otherUser.id,
              fullName: otherUser.fullName || otherUser.email,
              role: otherUser.role,
              isVerified: otherUser.isVerified,
            }
          : { id: otherUserId, fullName: 'Platform Member', role: 'user', isVerified: false },
        unreadCount,
        bookingCode: linkedBooking?.bookingCode || null,
        bookingStatus: linkedBooking?.status || null,
        cargoTitle: linkedCargo?.title || null,
      };
    });

    res.json({ conversations: enriched });
  } catch (error: any) {
    console.error('List conversations failed:', error);
    res.status(500).json({ error: error.message || 'Failed to load conversations.' });
  }
});

// Start or reopen a conversation from a vehicle listing, cargo request, or booking
const startConvSchema = z.object({
  bookingId: z.coerce.number().int().positive().optional(),
  vehicleRouteId: z.coerce.number().int().positive().optional(),
  cargoRequestId: z.coerce.number().int().positive().optional(),
  recipientId: z.coerce.number().int().positive().optional(),
  initialMessage: z.string().max(1000).optional(),
});

chatRouter.post('/conversations', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = startConvSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid conversation context.' });
    }

    const userId = req.dbUser!.id;
    const d = parsed.data;

    let otherUserId = d.recipientId || 0;
    let subject = 'Dobato Freight Discussion';
    let bookingId = d.bookingId || null;
    let vehicleRouteId = d.vehicleRouteId || null;
    let cargoRequestId = d.cargoRequestId || null;

    if (bookingId) {
      const [b] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
      if (!b || (b.customerId !== userId && b.operatorId !== userId)) {
        return res.status(403).json({ error: 'Not authorized to message on this booking.' });
      }
      otherUserId = b.customerId === userId ? b.operatorId : b.customerId;
      vehicleRouteId = b.vehicleRouteId;
      cargoRequestId = b.cargoRequestId;
      const [cargo] = await db.select().from(cargoRequests).where(eq(cargoRequests.id, b.cargoRequestId)).limit(1);
      subject = `${b.bookingCode} · ${cargo ? `${cargo.pickupCity} → ${cargo.deliveryCity}` : 'Booking Chat'}`;
    } else if (vehicleRouteId) {
      const [route] = await db
        .select({ route: vehicleRoutes, vehicle: vehicles })
        .from(vehicleRoutes)
        .innerJoin(vehicles, eq(vehicleRoutes.vehicleId, vehicles.id))
        .where(eq(vehicleRoutes.id, vehicleRouteId))
        .limit(1);
      if (!route) return res.status(404).json({ error: 'Vehicle listing not found.' });
      otherUserId = route.route.operatorId;
      subject = `${route.vehicle.registrationNumber} · ${route.route.returnOriginCity} → ${route.route.returnDestinationCity}`;
    } else if (cargoRequestId) {
      const [cargo] = await db.select().from(cargoRequests).where(eq(cargoRequests.id, cargoRequestId)).limit(1);
      if (!cargo) return res.status(404).json({ error: 'Cargo request not found.' });
      otherUserId = cargo.customerId;
      subject = `Cargo: ${cargo.title} (${cargo.pickupCity} → ${cargo.deliveryCity})`;
    }

    if (!otherUserId || otherUserId === userId) {
      return res.status(400).json({ error: 'Cannot start a conversation with yourself.' });
    }

    const p1 = Math.min(userId, otherUserId);
    const p2 = Math.max(userId, otherUserId);

    // Reuse existing conversation matching the participants & context
    const existingList = await db
      .select()
      .from(conversations)
      .where(and(eq(conversations.participantOneId, p1), eq(conversations.participantTwoId, p2)));

    let conv = existingList.find(
      (c) =>
        (bookingId && c.bookingId === bookingId) ||
        (!bookingId && vehicleRouteId && c.vehicleRouteId === vehicleRouteId) ||
        (!bookingId && cargoRequestId && c.cargoRequestId === cargoRequestId)
    );

    if (!conv) {
      const [created] = await db
        .insert(conversations)
        .values({
          participantOneId: p1,
          participantTwoId: p2,
          bookingId,
          vehicleRouteId,
          cargoRequestId,
          subject,
          lastMessagePreview: d.initialMessage || 'Conversation started',
          lastMessageAt: new Date(),
        })
        .returning();
      conv = created;
    }

    if (d.initialMessage && d.initialMessage.trim()) {
      const [msg] = await db
        .insert(messages)
        .values({
          conversationId: conv.id,
          senderId: userId,
          body: d.initialMessage.trim(),
          isRead: false,
        })
        .returning();

      await db
        .update(conversations)
        .set({ lastMessagePreview: d.initialMessage.trim().slice(0, 120), lastMessageAt: new Date() })
        .where(eq(conversations.id, conv.id));

      await db.insert(notifications).values({
        userId: otherUserId,
        title: `New message: ${subject}`,
        message: d.initialMessage.trim().slice(0, 120),
        type: 'system',
        relatedId: conv.id,
      });

      broadcastToUsers([userId, otherUserId], 'chat:message', {
        conversationId: conv.id,
        message: msg,
      });
      broadcastToUsers([otherUserId], 'notification:new', {
        title: `New message: ${subject}`,
      });
    }

    res.status(201).json({ conversation: conv });
  } catch (error: any) {
    console.error('Create conversation error:', error);
    res.status(500).json({ error: error.message || 'Failed to start conversation.' });
  }
});

// Get messages inside a conversation (strict participant check)
chatRouter.get('/conversations/:id/messages', requireAuth, async (req: AuthRequest, res) => {
  try {
    const convId = Number(req.params.id);
    const userId = req.dbUser!.id;
    if (!Number.isFinite(convId)) return res.status(400).json({ error: 'Invalid conversation ID.' });

    const [conv] = await db.select().from(conversations).where(eq(conversations.id, convId)).limit(1);
    if (!conv) return res.status(404).json({ error: 'Conversation not found.' });
    if (conv.participantOneId !== userId && conv.participantTwoId !== userId) {
      return res.status(403).json({ error: 'Unauthorized: You are not a participant in this conversation.' });
    }

    // Mark incoming messages as read
    await db
      .update(messages)
      .set({ isRead: true, readAt: new Date() })
      .where(
        and(
          eq(messages.conversationId, convId),
          ne(messages.senderId, userId),
          eq(messages.isRead, false)
        )
      );

    const msgs = await db
      .select()
      .from(messages)
      .where(eq(messages.conversationId, convId))
      .orderBy(messages.createdAt);

    const otherId = conv.participantOneId === userId ? conv.participantTwoId : conv.participantOneId;
    broadcastToUsers([otherId], 'chat:read', { conversationId: convId, readerId: userId });

    res.json({ conversation: conv, messages: msgs });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to load messages.' });
  }
});

// Send message in a conversation (persists + broadcasts via WebSocket)
const sendMessageSchema = z.object({
  body: z.string().trim().min(1).max(2000),
  proposedPriceNpr: z.coerce.number().int().positive().optional(),
});

chatRouter.post('/conversations/:id/messages', requireAuth, async (req: AuthRequest, res) => {
  try {
    const convId = Number(req.params.id);
    const userId = req.dbUser!.id;
    const parsed = sendMessageSchema.safeParse(req.body);
    if (!Number.isFinite(convId) || !parsed.success) {
      return res.status(400).json({ error: 'Message text is required.' });
    }

    const [conv] = await db.select().from(conversations).where(eq(conversations.id, convId)).limit(1);
    if (!conv) return res.status(404).json({ error: 'Conversation not found.' });
    if (conv.participantOneId !== userId && conv.participantTwoId !== userId) {
      return res.status(403).json({ error: 'Unauthorized: Cannot post in this conversation.' });
    }

    const [msg] = await db
      .insert(messages)
      .values({
        conversationId: convId,
        senderId: userId,
        body: parsed.data.body,
        proposedPriceNpr: parsed.data.proposedPriceNpr ?? null,
        isRead: false,
      })
      .returning();

    await db
      .update(conversations)
      .set({
        lastMessagePreview: parsed.data.body.slice(0, 140),
        lastMessageAt: new Date(),
      })
      .where(eq(conversations.id, convId));

    const recipientId = conv.participantOneId === userId ? conv.participantTwoId : conv.participantOneId;
    await db.insert(notifications).values({
      userId: recipientId,
      title: `Message from ${req.dbUser!.fullName || req.dbUser!.email}`,
      message: parsed.data.body.slice(0, 120),
      type: 'system',
      relatedId: convId,
    });

    broadcastToUsers([userId, recipientId], 'chat:message', {
      conversationId: convId,
      message: msg,
    });
    broadcastToUsers([recipientId], 'notification:new', {
      title: `New message in ${conv.subject}`,
      conversationId: convId,
    });

    res.status(201).json({ message: msg });
  } catch (error: any) {
    console.error('Send message failed:', error);
    res.status(500).json({ error: error.message || 'Failed to send message.' });
  }
});

// Mark conversation read
chatRouter.patch('/conversations/:id/read', requireAuth, async (req: AuthRequest, res) => {
  try {
    const convId = Number(req.params.id);
    const userId = req.dbUser!.id;
    const [conv] = await db.select().from(conversations).where(eq(conversations.id, convId)).limit(1);
    if (!conv || (conv.participantOneId !== userId && conv.participantTwoId !== userId)) {
      return res.status(403).json({ error: 'Unauthorized.' });
    }

    await db
      .update(messages)
      .set({ isRead: true, readAt: new Date() })
      .where(and(eq(messages.conversationId, convId), ne(messages.senderId, userId), eq(messages.isRead, false)));

    res.json({ ok: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to mark messages read.' });
  }
});

// Submit a report against a cargo listing or user account for Admin moderation
chatRouter.post('/reports', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      targetType: z.enum(['cargo', 'user', 'vehicle']),
      cargoRequestId: z.coerce.number().int().positive().optional(),
      reportedUserId: z.coerce.number().int().positive().optional(),
      reason: z.string().min(3).max(160),
      details: z.string().max(800).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please provide report reason and target.' });
    }

    const [created] = await db
      .insert(cargoReports)
      .values({
        reporterId: req.dbUser!.id,
        targetType: parsed.data.targetType,
        cargoRequestId: parsed.data.cargoRequestId ?? null,
        reportedUserId: parsed.data.reportedUserId ?? null,
        reason: parsed.data.reason,
        details: parsed.data.details || '',
        status: 'open',
      })
      .returning();

    res.status(201).json({ report: created });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to submit report.' });
  }
});
