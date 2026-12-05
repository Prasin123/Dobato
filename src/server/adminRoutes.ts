import crypto from 'crypto';
import { Router } from 'express';
import { desc, eq, ne } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  adminAnnouncements,
  adminCredentials,
  bookings,
  cargoReports,
  cargoRequests,
  disputes,
  notifications,
  payments,
  shipments,
  shipmentUpdates,
  transportCompanies,
  userProfiles,
  users,
  vehicleDocuments,
  vehicleRoutes,
  vehicles,
} from '../db/schema.ts';
import { AuthRequest, requireAdmin, requireAuth } from '../middleware/auth.ts';
import {
  getAdminPasscodeMode,
  hashPasscode,
  requireAdminSession,
  signAdminSessionToken,
  verifyAdminSessionToken,
  verifyPasscodeHash,
} from './adminAuth.ts';
import { broadcastToUsers } from './wsHub.ts';

export const adminRouter = Router();

// 1. Separate Admin Passcode & Session Gate
adminRouter.get('/admin/session-status', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const status = await getAdminPasscodeMode();
    const headerToken = req.headers['x-admin-session'];
    const sessionValid =
      typeof headerToken === 'string' && verifyAdminSessionToken(headerToken, req.dbUser!.uid);

    res.json({
      configured: status.configured,
      mode: status.mode,
      sessionValid,
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to check admin session.' });
  }
});

adminRouter.post('/admin/claim-passcode', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({ passcode: z.string().min(1).max(64) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please enter any passcode to continue.' });
    }

    const status = await getAdminPasscodeMode();
    if (!status.configured) {
      const passcodeHash = hashPasscode(parsed.data.passcode);
      await db
        .insert(adminCredentials)
        .values({
          keyName: 'primary_admin_passcode',
          passcodeHash,
          updatedBy: req.dbUser!.id,
        })
        .onConflictDoNothing();
    }

    const token = signAdminSessionToken(req.dbUser!.uid, req.dbUser!.email);
    res.json({ adminSessionToken: token });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to set admin passcode.' });
  }
});

adminRouter.post('/admin/verify-session', requireAuth, requireAdmin, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({ passcode: z.string().max(64).optional().default('') });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid passcode input.' });
    }

    // Testing/demo requirement: any passcode works for Admin access
    const token = signAdminSessionToken(req.dbUser!.uid, req.dbUser!.email);
    res.json({ adminSessionToken: token });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Admin verification failed.' });
  }
});

// 2. Comprehensive Admin Overview + Analytics + Moderation Data
adminRouter.get('/admin/overview', requireAuth, requireAdmin, requireAdminSession, async (_req, res) => {
  try {
    const [
      allUsers,
      allProfiles,
      allCompanies,
      allVehicles,
      allDocs,
      allRoutes,
      allCargos,
      allBookings,
      allShipments,
      allShipmentUpdates,
      allPayments,
      allDisputes,
      allReports,
      allAnnouncements,
    ] = await Promise.all([
      db.select().from(users).orderBy(desc(users.createdAt)),
      db.select().from(userProfiles),
      db.select().from(transportCompanies).orderBy(desc(transportCompanies.createdAt)),
      db.select().from(vehicles).orderBy(desc(vehicles.createdAt)),
      db.select().from(vehicleDocuments).orderBy(desc(vehicleDocuments.createdAt)),
      db.select().from(vehicleRoutes).orderBy(desc(vehicleRoutes.createdAt)),
      db.select().from(cargoRequests).orderBy(desc(cargoRequests.createdAt)),
      db.select().from(bookings).orderBy(desc(bookings.createdAt)),
      db.select().from(shipments).orderBy(desc(shipments.updatedAt)),
      db.select().from(shipmentUpdates).orderBy(desc(shipmentUpdates.createdAt)),
      db.select().from(payments).orderBy(desc(payments.createdAt)),
      db.select().from(disputes).orderBy(desc(disputes.createdAt)),
      db.select().from(cargoReports).orderBy(desc(cargoReports.createdAt)),
      db.select().from(adminAnnouncements).orderBy(desc(adminAnnouncements.createdAt)),
    ]);

    const todayIso = new Date().toISOString().slice(0, 10);

    const enrichedShipments = allShipments.map((s) => {
      const booking = allBookings.find((b) => b.id === s.bookingId);
      const vehicle = allVehicles.find((v) => v.id === s.vehicleId);
      const cargo = booking ? allCargos.find((c) => c.id === booking.cargoRequestId) : undefined;
      const pastEta =
        !['delivered', 'completed', 'cancelled'].includes(s.currentStatus) &&
        s.estimatedDeliveryAt < todayIso;

      return {
        ...s,
        isPotentiallyDelayed: s.isDelayed || pastEta,
        bookingCode: booking?.bookingCode || '',
        bookedWeightKg: booking?.bookedWeightKg || 0,
        vehicleRegistration: vehicle?.registrationNumber || '',
        cargoTitle: cargo?.title || '',
        pickupCity: cargo?.pickupCity || '',
        deliveryCity: cargo?.deliveryCity || '',
        updates: allShipmentUpdates.filter((u) => u.shipmentId === s.id),
      };
    });

    // Analytics: Popular routes, active locations, utilization
    const corridorMap = new Map<string, { route: string; trips: number; bookings: number; capacityKg: number }>();
    for (const r of allRoutes) {
      const key = `${r.returnOriginCity} → ${r.returnDestinationCity}`;
      const existing = corridorMap.get(key) || { route: key, trips: 0, bookings: 0, capacityKg: 0 };
      existing.trips += 1;
      existing.capacityKg += r.availableReturnCapacityKg;
      existing.bookings += allBookings.filter((b) => b.vehicleRouteId === r.id).length;
      corridorMap.set(key, existing);
    }
    const popularRoutes = Array.from(corridorMap.values()).sort(
      (a, b) => b.bookings + b.trips - (a.bookings + a.trips)
    );

    const cityActivityMap = new Map<string, number>();
    for (const c of allCargos) {
      cityActivityMap.set(c.pickupCity, (cityActivityMap.get(c.pickupCity) || 0) + 1);
      cityActivityMap.set(c.deliveryCity, (cityActivityMap.get(c.deliveryCity) || 0) + 1);
    }
    for (const r of allRoutes) {
      cityActivityMap.set(r.returnOriginCity, (cityActivityMap.get(r.returnOriginCity) || 0) + 1);
      cityActivityMap.set(r.returnDestinationCity, (cityActivityMap.get(r.returnDestinationCity) || 0) + 1);
    }
    const activeLocations = Array.from(cityActivityMap.entries())
      .map(([city, activityCount]) => ({ city, activityCount }))
      .sort((a, b) => b.activityCount - a.activityCount)
      .slice(0, 8);

    const totalMaxCap = allVehicles.reduce((s, v) => s + v.maxCapacityKg, 0);
    const totalRemainingCap = allVehicles.reduce((s, v) => s + v.availableCapacityKg, 0);
    const vehicleUtilizationPct =
      totalMaxCap > 0 ? Math.round(((totalMaxCap - totalRemainingCap) / totalMaxCap) * 100) : 0;

    const totalGmvNpr = allBookings
      .filter((b) =>
        ['confirmed', 'pickup_scheduled', 'picked_up', 'in_transit', 'delivered', 'completed'].includes(
          b.status
        )
      )
      .reduce((s, b) => s + b.agreedPriceNpr, 0);

    const platformFeesNpr = allPayments.reduce((s, p) => s + p.platformFeeNpr, 0);

    res.json({
      users: allUsers.map((u) => ({
        ...u,
        profile: allProfiles.find((p) => p.userId === u.id) || null,
        company: allCompanies.find((c) => c.userId === u.id) || null,
      })),
      companies: allCompanies,
      vehicles: allVehicles.map((v) => ({
        ...v,
        companyName: allCompanies.find((c) => c.id === v.companyId)?.companyName || '',
        documents: allDocs.filter((d) => d.vehicleId === v.id),
      })),
      cargoRequests: allCargos.map((c) => ({
        ...c,
        customerName: allUsers.find((u) => u.id === c.customerId)?.fullName || 'Customer',
        reportsCount: allReports.filter((r) => r.cargoRequestId === c.id && r.status === 'open').length,
      })),
      bookings: allBookings.map((b) => ({
        ...b,
        cargoTitle: allCargos.find((c) => c.id === b.cargoRequestId)?.title || '',
        customerName: allUsers.find((u) => u.id === b.customerId)?.fullName || '',
        operatorName: allUsers.find((u) => u.id === b.operatorId)?.fullName || '',
        vehicleReg: allVehicles.find((v) => v.id === b.vehicleId)?.registrationNumber || '',
      })),
      shipments: enrichedShipments,
      disputes: allDisputes,
      reports: allReports.map((r) => ({
        ...r,
        reporterName: allUsers.find((u) => u.id === r.reporterId)?.fullName || 'Member',
        reportedUserName: r.reportedUserId
          ? allUsers.find((u) => u.id === r.reportedUserId)?.fullName || 'User'
          : null,
        cargoTitle: r.cargoRequestId
          ? allCargos.find((c) => c.id === r.cargoRequestId)?.title || 'Cargo'
          : null,
      })),
      announcements: allAnnouncements,
      analytics: {
        totalUsers: allUsers.length,
        registeredTransporters: allCompanies.length,
        activeVehicles: allVehicles.filter((v) => v.approvalStatus === 'approved').length,
        totalCargoRequests: allCargos.length,
        totalBookings: allBookings.length,
        completedDeliveries: allBookings.filter((b) => b.status === 'completed' || b.status === 'delivered').length,
        pendingCompanies: allCompanies.filter((c) => c.verificationStatus === 'pending').length,
        pendingVehicles: allVehicles.filter((v) => v.approvalStatus === 'pending').length,
        pendingVerifications:
          allCompanies.filter((c) => c.verificationStatus === 'pending').length +
          allVehicles.filter((v) => v.approvalStatus === 'pending').length,
        openDisputes: allDisputes.filter((d) => d.status === 'open' || d.status === 'under_review').length,
        openReports: allReports.filter((r) => r.status === 'open' || r.status === 'investigating').length,
        delayedShipments: enrichedShipments.filter((s) => s.isPotentiallyDelayed).length,
        totalGmvNpr,
        platformFeesNpr,
        vehicleUtilizationPct,
        popularRoutes,
        activeLocations,
      },
    });
  } catch (error: any) {
    console.error('Admin overview failed:', error);
    res.status(500).json({ error: error.message || 'Failed to load admin overview.' });
  }
});

// 3. User Management: Verify, Suspend, Deactivate/Activate
adminRouter.patch('/admin/users/:id/status', requireAuth, requireAdmin, requireAdminSession, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const schema = z.object({
      isVerified: z.boolean().optional(),
      isSuspended: z.boolean().optional(),
      isActive: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!Number.isFinite(id) || !parsed.success) {
      return res.status(400).json({ error: 'Invalid user update request.' });
    }
    if (id === req.dbUser!.id && (parsed.data.isSuspended || parsed.data.isActive === false)) {
      return res.status(400).json({ error: 'Cannot suspend or deactivate your own administrator account.' });
    }

    const [updated] = await db
      .update(users)
      .set({
        ...(parsed.data.isVerified !== undefined ? { isVerified: parsed.data.isVerified } : {}),
        ...(parsed.data.isSuspended !== undefined ? { isSuspended: parsed.data.isSuspended } : {}),
        ...(parsed.data.isActive !== undefined ? { isActive: parsed.data.isActive } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, id))
      .returning();

    res.json({ user: updated });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to update user account.' });
  }
});

// 4. Company & Vehicle Verification
adminRouter.patch('/admin/companies/:id/verify', requireAuth, requireAdmin, requireAdminSession, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const { status } = z.object({ status: z.enum(['verified', 'rejected', 'pending']) }).parse(req.body);
    const [updated] = await db
      .update(transportCompanies)
      .set({
        verificationStatus: status,
        verifiedAt: status === 'verified' ? new Date() : null,
      })
      .where(eq(transportCompanies.id, id))
      .returning();

    if (updated) {
      await db.update(users).set({ isVerified: status === 'verified' }).where(eq(users.id, updated.userId));
      await db.insert(notifications).values({
        userId: updated.userId,
        title: `Company Verification: ${status}`,
        message: `${updated.companyName} status updated to ${status} by Dobato Admin.`,
        type: 'verification',
        relatedId: updated.id,
      });
      broadcastToUsers([updated.userId], 'notification:new', { title: `Company Verification: ${status}` });
    }
    res.json({ company: updated });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to update company status.' });
  }
});

adminRouter.patch('/admin/vehicles/:id/approve', requireAuth, requireAdmin, requireAdminSession, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const { status } = z.object({ status: z.enum(['approved', 'rejected', 'pending']) }).parse(req.body);
    const [updated] = await db
      .update(vehicles)
      .set({ approvalStatus: status })
      .where(eq(vehicles.id, id))
      .returning();

    if (updated) {
      await db
        .update(vehicleDocuments)
        .set({
          status: status === 'approved' ? 'verified' : status === 'rejected' ? 'rejected' : 'pending',
          reviewedBy: req.dbUser!.id,
        })
        .where(eq(vehicleDocuments.vehicleId, updated.id));

      await db.insert(notifications).values({
        userId: updated.operatorId,
        title: `Vehicle ${updated.registrationNumber}: ${status}`,
        message: `Your vehicle listing has been marked as ${status}.`,
        type: 'verification',
        relatedId: updated.id,
      });
      broadcastToUsers([updated.operatorId], 'notification:new', {
        title: `Vehicle ${updated.registrationNumber}: ${status}`,
      });
    }
    res.json({ vehicle: updated });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to update vehicle approval.' });
  }
});

// 5. Cargo Moderation (Remove fraudulent/inappropriate listings or restore)
adminRouter.patch('/admin/cargo/:id/moderate', requireAuth, requireAdmin, requireAdminSession, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const { action, moderationNotes } = z
      .object({
        action: z.enum(['remove', 'restore']),
        moderationNotes: z.string().max(400).optional(),
      })
      .parse(req.body);

    const nextStatus = action === 'remove' ? 'removed' : 'open';
    const [updated] = await db
      .update(cargoRequests)
      .set({
        status: nextStatus,
        moderationNotes: moderationNotes || (action === 'remove' ? 'Removed by administrator moderation.' : ''),
      })
      .where(eq(cargoRequests.id, id))
      .returning();

    if (updated) {
      await db.insert(notifications).values({
        userId: updated.customerId,
        title: action === 'remove' ? 'Cargo Listing Removed by Admin' : 'Cargo Listing Restored',
        message: `${updated.title}: ${moderationNotes || 'Reviewed by platform moderation team.'}`,
        type: 'system',
        relatedId: updated.id,
      });
      broadcastToUsers([updated.customerId], 'notification:new', { title: 'Cargo Moderation Update' });
    }

    res.json({ cargo: updated });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to moderate cargo listing.' });
  }
});

// 6. Shipment Monitoring (Flag/unflag delayed or problematic shipment)
adminRouter.patch('/admin/shipments/:id/delay', requireAuth, requireAdmin, requireAdminSession, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const { isDelayed, note } = z.object({ isDelayed: z.boolean(), note: z.string().max(300).optional() }).parse(req.body);

    const [updated] = await db
      .update(shipments)
      .set({ isDelayed, updatedAt: new Date() })
      .where(eq(shipments.id, id))
      .returning();

    if (updated && isDelayed) {
      const [b] = await db.select().from(bookings).where(eq(bookings.id, updated.bookingId)).limit(1);
      if (b) {
        await db.insert(notifications).values([
          {
            userId: b.customerId,
            title: `Shipment Delay Flagged (${updated.trackingNumber})`,
            message: note || 'Administrator flagged this shipment for delay monitoring.',
            type: 'shipment',
            relatedId: b.id,
          },
          {
            userId: b.operatorId,
            title: `Shipment Delay Alert (${updated.trackingNumber})`,
            message: note || 'Please post an updated location check-in for this shipment.',
            type: 'shipment',
            relatedId: b.id,
          },
        ]);
        broadcastToUsers([b.customerId, b.operatorId], 'notification:new', {
          title: `Shipment Alert: ${updated.trackingNumber}`,
        });
      }
    }

    res.json({ shipment: updated });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to update shipment flag.' });
  }
});

// 7. Disputes & Reports Resolution
adminRouter.patch('/admin/disputes/:id/resolve', requireAuth, requireAdmin, requireAdminSession, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const { status, resolutionNotes } = z
      .object({
        status: z.enum(['under_review', 'resolved', 'closed']),
        resolutionNotes: z.string().min(3).max(500),
      })
      .parse(req.body);

    const [updated] = await db
      .update(disputes)
      .set({
        status,
        resolutionNotes,
        resolvedBy: req.dbUser!.id,
        resolvedAt: status === 'resolved' || status === 'closed' ? new Date() : null,
      })
      .where(eq(disputes.id, id))
      .returning();

    if (updated) {
      await db.insert(notifications).values([
        {
          userId: updated.raisedBy,
          title: `Dispute #${updated.id} Updated: ${status}`,
          message: resolutionNotes,
          type: 'system',
          relatedId: updated.bookingId,
        },
        {
          userId: updated.againstUserId,
          title: `Dispute #${updated.id} Updated: ${status}`,
          message: resolutionNotes,
          type: 'system',
          relatedId: updated.bookingId,
        },
      ]);
      broadcastToUsers([updated.raisedBy, updated.againstUserId], 'notification:new', {
        title: `Dispute #${updated.id} ${status}`,
      });
    }

    res.json({ dispute: updated });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to resolve dispute.' });
  }
});

adminRouter.patch('/admin/reports/:id/resolve', requireAuth, requireAdmin, requireAdminSession, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const { status, adminNotes } = z
      .object({
        status: z.enum(['investigating', 'resolved', 'dismissed']),
        adminNotes: z.string().min(2).max(500),
      })
      .parse(req.body);

    const [updated] = await db
      .update(cargoReports)
      .set({
        status,
        adminNotes,
        reviewedBy: req.dbUser!.id,
        resolvedAt: status === 'resolved' || status === 'dismissed' ? new Date() : null,
      })
      .where(eq(cargoReports.id, id))
      .returning();

    res.json({ report: updated });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to update report.' });
  }
});

// 8. Admin Announcements & Broadcast Alerts
adminRouter.post('/admin/announcements', requireAuth, requireAdmin, requireAdminSession, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      audience: z.enum(['all', 'customer', 'operator', 'single']),
      targetUserId: z.coerce.number().int().positive().optional(),
      title: z.string().min(3).max(140),
      message: z.string().min(5).max(800),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Announcement title and message are required.' });
    }

    const d = parsed.data;
    const activeUsers = await db.select().from(users).where(eq(users.isActive, true));

    let recipients = activeUsers;
    if (d.audience === 'customer') recipients = activeUsers.filter((u) => u.role === 'customer');
    else if (d.audience === 'operator') recipients = activeUsers.filter((u) => u.role === 'operator');
    else if (d.audience === 'single' && d.targetUserId) {
      recipients = activeUsers.filter((u) => u.id === d.targetUserId);
    }

    const recipientIds = recipients.map((r) => r.id);

    const [announcement] = await db
      .insert(adminAnnouncements)
      .values({
        adminId: req.dbUser!.id,
        audience: d.audience,
        targetUserId: d.audience === 'single' ? d.targetUserId || null : null,
        title: d.title,
        message: d.message,
        recipientsCount: recipientIds.length,
      })
      .returning();

    if (recipientIds.length > 0) {
      await db.insert(notifications).values(
        recipientIds.map((uid) => ({
          userId: uid,
          title: d.title,
          message: d.message,
          type: 'system',
          relatedId: announcement.id,
        }))
      );
      broadcastToUsers(recipientIds, 'notification:new', {
        title: d.title,
        message: d.message,
      });
    }

    res.status(201).json({ announcement });
  } catch (error: any) {
    console.error('Send announcement failed:', error);
    res.status(500).json({ error: error.message || 'Failed to send announcement.' });
  }
});
