import { Router } from 'express';
import { and, count, desc, eq, gte, ne, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  bookingNegotiations,
  bookings,
  cargoImages,
  cargoRequests,
  conversations,
  disputes,
  messages,
  notifications,
  payments,
  reviews,
  shipments,
  shipmentUpdates,
  transportCompanies,
  userProfiles,
  users,
  vehicleDocuments,
  vehicleRoutes,
  vehicles,
} from '../db/schema.ts';
import { ensureSeedData } from '../db/seed.ts';
import { getUserBundle } from '../db/users.ts';
import { AuthRequest, requireAuth } from '../middleware/auth.ts';
import { estimateDeadheadSavings, estimateTransportPrice, evaluateMatch, RouteCandidate } from '../shared/matchingEngine.ts';
import { findCity, getRouteDistanceKm, HIGHWAY_ADVISORIES, isValidNepaliPhone } from '../shared/nepalData.ts';
import { signAdminSessionToken, signDemoSessionToken } from './adminAuth.ts';
import { chatRouter } from './chatRoutes.ts';
import { adminRouter } from './adminRoutes.ts';
import { broadcastToUsers } from './wsHub.ts';

export const apiRouter = Router();
apiRouter.use(chatRouter);
apiRouter.use(adminRouter);

// Helper to load active routes joined with vehicle & company
async function loadActiveRouteCandidates(includePendingVehicles = true): Promise<RouteCandidate[]> {
  const rows = await db
    .select({
      route: vehicleRoutes,
      vehicle: vehicles,
      company: transportCompanies,
    })
    .from(vehicleRoutes)
    .innerJoin(vehicles, eq(vehicleRoutes.vehicleId, vehicles.id))
    .innerJoin(transportCompanies, eq(vehicles.companyId, transportCompanies.id))
    .where(
      and(
        ne(vehicleRoutes.status, 'completed'),
        ne(vehicleRoutes.status, 'cancelled'),
        ne(vehicles.approvalStatus, 'rejected'),
        includePendingVehicles ? sql`true` : eq(vehicles.approvalStatus, 'approved')
      )
    )
    .orderBy(desc(vehicleRoutes.id));

  return rows.map((r) => ({
    ...r.route,
    vehicle: r.vehicle,
    company: {
      companyName: r.company.companyName,
      verificationStatus: r.company.verificationStatus,
      ratingAvg: r.company.ratingAvg,
    },
  }));
}

// 1. Public Marketplace & Real Database Statistics
apiRouter.get('/public/marketplace', async (_req, res) => {
  try {
    await ensureSeedData();

    const routes = await loadActiveRouteCandidates(true);
    const openCargo = await db
      .select({
        cargo: cargoRequests,
        customerName: users.fullName,
      })
      .from(cargoRequests)
      .innerJoin(users, eq(cargoRequests.customerId, users.id))
      .where(or(eq(cargoRequests.status, 'open'), eq(cargoRequests.status, 'matched')))
      .orderBy(desc(cargoRequests.id));

    const cargoIds = openCargo.map((c) => c.cargo.id);
    const imgs =
      cargoIds.length > 0
        ? await db.select().from(cargoImages)
        : [];

    const cargoWithImages = openCargo.map((c) => ({
      ...c.cargo,
      customerName: c.customerName,
      images: imgs.filter((i) => i.cargoRequestId === c.cargo.id),
    }));

    const [{ value: verifiedCompaniesCount }] = await db
      .select({ value: count() })
      .from(transportCompanies)
      .where(eq(transportCompanies.verificationStatus, 'verified'));

    const [{ value: completedBookingsCount }] = await db
      .select({ value: count() })
      .from(bookings)
      .where(or(eq(bookings.status, 'completed'), eq(bookings.status, 'delivered')));

    const [{ value: totalBookingsCount }] = await db.select({ value: count() }).from(bookings);

    const totalAvailableCapacityKg = routes.reduce(
      (sum, r) => sum + Math.max(0, r.availableReturnCapacityKg),
      0
    );

    // Load sample public shipments for tracking explorer
    const sampleShipments = await db
      .select({
        shipment: shipments,
        booking: bookings,
        vehicle: vehicles,
        cargo: cargoRequests,
      })
      .from(shipments)
      .innerJoin(bookings, eq(shipments.bookingId, bookings.id))
      .innerJoin(vehicles, eq(shipments.vehicleId, vehicles.id))
      .innerJoin(cargoRequests, eq(bookings.cargoRequestId, cargoRequests.id))
      .orderBy(desc(shipments.id))
      .limit(5);

    const allUpdates = await db.select().from(shipmentUpdates).orderBy(desc(shipmentUpdates.createdAt));

    res.json({
      routes,
      cargoRequests: cargoWithImages,
      stats: {
        activeReturnRoutes: routes.length,
        totalAvailableCapacityKg,
        openCargoRequests: cargoWithImages.length,
        verifiedOperators: Number(verifiedCompaniesCount),
        completedDeliveries: Number(completedBookingsCount),
        totalBookings: Number(totalBookingsCount),
      },
      sampleShipments: sampleShipments.map((s) => ({
        ...s.shipment,
        bookingCode: s.booking.bookingCode,
        pickupCity: s.cargo.pickupCity,
        deliveryCity: s.cargo.deliveryCity,
        cargoTitle: s.cargo.title,
        weightKg: s.booking.bookedWeightKg,
        vehicleRegistration: s.vehicle.registrationNumber,
        vehicleModel: s.vehicle.makeModel,
        updates: allUpdates.filter((u) => u.shipmentId === s.shipment.id),
      })),
      advisories: HIGHWAY_ADVISORIES,
      integrations: {
        esewaConfigured: Boolean(process.env.ESEWA_MERCHANT_CODE && process.env.ESEWA_SECRET_KEY),
        khaltiConfigured: Boolean(process.env.KHALTI_SECRET_KEY),
        fonepayConfigured: Boolean(process.env.FONEPAY_MERCHANT_CODE),
        smsConfigured: Boolean(process.env.SMS_GATEWAY_API_KEY),
        whatsappConfigured: Boolean(process.env.WHATSAPP_CLOUD_TOKEN),
      },
    });
  } catch (error: any) {
    console.error('Marketplace load error:', error);
    res.status(500).json({ error: error.message || 'Failed to load marketplace data.' });
  }
});

// 2. Intelligent Matching Endpoints
apiRouter.get('/matches/for-cargo/:cargoId', async (req, res) => {
  try {
    await ensureSeedData();
    const cargoId = Number(req.params.cargoId);
    if (!Number.isFinite(cargoId)) {
      return res.status(400).json({ error: 'Invalid cargo request ID.' });
    }

    const [cargo] = await db.select().from(cargoRequests).where(eq(cargoRequests.id, cargoId)).limit(1);
    if (!cargo) {
      return res.status(404).json({ error: 'Cargo request not found.' });
    }

    const routes = await loadActiveRouteCandidates(true);
    const evaluated = routes.map((route) => ({
      route,
      match: evaluateMatch(route, cargo),
    }));

    const compatible = evaluated
      .filter((item) => item.match.compatible)
      .sort((a, b) => b.match.score - a.match.score);

    const incompatible = evaluated
      .filter((item) => !item.match.compatible)
      .slice(0, 4);

    res.json({ cargo, matches: compatible, excluded: incompatible });
  } catch (error: any) {
    console.error('Match calculation error:', error);
    res.status(500).json({ error: error.message || 'Failed to run matching engine.' });
  }
});

const previewMatchSchema = z.object({
  pickupCity: z.string().min(2),
  deliveryCity: z.string().min(2),
  weightKg: z.coerce.number().int().min(10).max(50000),
  volumeM3: z.coerce.number().min(0.1).max(150).default(4),
  pickupDate: z.string().min(8),
  deliveryDeadline: z.string().min(8),
  budgetNpr: z.coerce.number().int().min(500).default(25000),
  category: z.string().default('agricultural_produce'),
  isFragile: z.boolean().default(false),
  isPerishable: z.boolean().default(false),
  requiresRefrigeration: z.boolean().default(false),
});

apiRouter.post('/matches/preview', async (req, res) => {
  try {
    await ensureSeedData();
    const parsed = previewMatchSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid matching parameters.', details: parsed.error.flatten() });
    }

    const data = parsed.data;
    const routes = await loadActiveRouteCandidates(true);
    const virtualCargo = {
      id: 0,
      customerId: 0,
      title: 'Preview Cargo Inquiry',
      category: data.category,
      pickupCity: data.pickupCity,
      deliveryCity: data.deliveryCity,
      weightKg: data.weightKg,
      volumeM3: data.volumeM3,
      packageCount: 10,
      lengthCm: 150,
      widthCm: 120,
      heightCm: 120,
      pickupDate: data.pickupDate,
      deliveryDeadline: data.deliveryDeadline,
      budgetNpr: data.budgetNpr,
      isFragile: data.isFragile,
      isPerishable: data.isPerishable,
      requiresRefrigeration: data.requiresRefrigeration,
      status: 'open',
    };

    const matches = routes
      .map((route) => ({ route, match: evaluateMatch(route, virtualCargo) }))
      .filter((m) => m.match.compatible)
      .sort((a, b) => b.match.score - a.match.score);

    res.json({ matches });
  } catch (error: any) {
    console.error('Preview match error:', error);
    res.status(500).json({ error: error.message || 'Failed to compute preview matches.' });
  }
});

apiRouter.get('/matches/for-operator', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const myRoutes = (await loadActiveRouteCandidates(true)).filter((r) => r.operatorId === userId);
    const openCargo = await db
      .select()
      .from(cargoRequests)
      .where(or(eq(cargoRequests.status, 'open'), eq(cargoRequests.status, 'matched')))
      .orderBy(desc(cargoRequests.id));

    const opportunities = myRoutes.map((route) => {
      const matchedCargos = openCargo
        .map((cargo) => ({ cargo, match: evaluateMatch(route, cargo) }))
        .filter((m) => m.match.compatible)
        .sort((a, b) => b.match.score - a.match.score);
      return { route, matchedCargos };
    });

    res.json({ opportunities });
  } catch (error: any) {
    console.error('Operator matches error:', error);
    res.status(500).json({ error: error.message || 'Failed to compute operator matches.' });
  }
});

// 3. Auth, Profile & Role Management
apiRouter.get('/auth/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeedData();
    const bundle = await getUserBundle(req.dbUser!.id);
    const unreadNotifs = await db
      .select()
      .from(notifications)
      .where(and(eq(notifications.userId, req.dbUser!.id), eq(notifications.isRead, false)))
      .orderBy(desc(notifications.createdAt));

    const myConvs = await db
      .select({ id: conversations.id })
      .from(conversations)
      .where(
        or(
          eq(conversations.participantOneId, req.dbUser!.id),
          eq(conversations.participantTwoId, req.dbUser!.id)
        )
      );
    let unreadMessagesCount = 0;
    if (myConvs.length > 0) {
      const convIds = myConvs.map((c) => c.id);
      const unreadMsgs = await db
        .select({ id: messages.id, conversationId: messages.conversationId })
        .from(messages)
        .where(and(ne(messages.senderId, req.dbUser!.id), eq(messages.isRead, false)));
      unreadMessagesCount = unreadMsgs.filter((m) => convIds.includes(m.conversationId)).length;
    }

    res.json({
      ...bundle,
      unreadNotificationsCount: unreadNotifs.length,
      unreadMessagesCount,
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to load profile.' });
  }
});

const updateProfileSchema = z.object({
  fullName: z.string().min(2).max(100),
  phone: z
    .string()
    .refine((val) => !val || isValidNepaliPhone(val), {
      message: 'Please enter a valid Nepali phone number (e.g., +9779841234567 or 9841234567).',
    })
    .optional(),
  preferredLanguage: z.enum(['en', 'ne']).optional(),
  profileType: z.enum(['personal', 'business', 'farmer']).optional(),
  businessName: z.string().max(150).optional(),
  district: z.string().max(80).optional(),
  city: z.string().max(80).optional(),
  address: z.string().max(200).optional(),
  panVatNumber: z.string().max(30).optional(),
  savedRoutes: z.array(z.object({ origin: z.string(), destination: z.string() })).optional(),
});

apiRouter.patch('/auth/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile input.' });
    }

    const d = parsed.data;
    const userId = req.dbUser!.id;

    await db
      .update(users)
      .set({
        fullName: d.fullName,
        ...(d.phone !== undefined ? { phone: d.phone } : {}),
        ...(d.preferredLanguage ? { preferredLanguage: d.preferredLanguage } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId));

    await db
      .insert(userProfiles)
      .values({
        userId,
        profileType: d.profileType || 'personal',
        businessName: d.businessName || '',
        district: d.district || 'Kathmandu',
        city: d.city || 'Kathmandu',
        address: d.address || '',
        panVatNumber: d.panVatNumber || '',
        savedRoutes: d.savedRoutes || [],
      })
      .onConflictDoUpdate({
        target: userProfiles.userId,
        set: {
          ...(d.profileType ? { profileType: d.profileType } : {}),
          ...(d.businessName !== undefined ? { businessName: d.businessName } : {}),
          ...(d.district !== undefined ? { district: d.district } : {}),
          ...(d.city !== undefined ? { city: d.city } : {}),
          ...(d.address !== undefined ? { address: d.address } : {}),
          ...(d.panVatNumber !== undefined ? { panVatNumber: d.panVatNumber } : {}),
          ...(d.savedRoutes !== undefined ? { savedRoutes: d.savedRoutes } : {}),
          updatedAt: new Date(),
        },
      });

    const bundle = await getUserBundle(userId);
    res.json(bundle);
  } catch (error: any) {
    console.error('Update profile failed:', error);
    res.status(500).json({ error: error.message || 'Failed to update profile.' });
  }
});

apiRouter.post('/auth/demo-login', async (req, res) => {
  try {
    await ensureSeedData();
    const schema = z.object({
      role: z.enum(['customer', 'operator', 'admin']),
      passcode: z.string().max(64).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid role selection.' });
    }

    const { role, passcode } = parsed.data;

    let targetUid = 'demo-customer-farmer';
    if (role === 'operator') targetUid = 'demo-operator-himalayan';
    else if (role === 'admin') {
      if (!passcode || !passcode.trim()) {
        return res.status(400).json({ error: 'Please enter any passcode to open Admin Console.' });
      }
      targetUid = 'demo-admin-dobato';
    }

    let [user] = await db.select().from(users).where(eq(users.uid, targetUid)).limit(1);

    if (!user && role === 'admin') {
      const [createdAdmin] = await db
        .insert(users)
        .values({
          uid: 'demo-admin-dobato',
          email: 'admin.demo@dobato.np',
          fullName: 'Dobato Platform Admin (Demo)',
          phone: '+9779800000001',
          role: 'admin',
          preferredLanguage: 'en',
          isVerified: true,
          isDemo: true,
        })
        .onConflictDoUpdate({
          target: users.uid,
          set: { role: 'admin', isVerified: true, updatedAt: new Date() },
        })
        .returning();
      user = createdAdmin;
    }

    if (!user) {
      return res.status(404).json({ error: 'Demo account is not initialized yet.' });
    }

    if (user.role !== role) {
      const [updated] = await db
        .update(users)
        .set({ role, updatedAt: new Date() })
        .where(eq(users.id, user.id))
        .returning();
      user = updated;
    }

    const bundle = await getUserBundle(user.id);
    const demoSessionToken = signDemoSessionToken(user.uid, user.email);
    const adminSessionToken = role === 'admin' ? signAdminSessionToken(user.uid, user.email) : null;

    res.json({
      ...bundle,
      demoSessionToken,
      adminSessionToken,
      unreadNotificationsCount: 0,
      unreadMessagesCount: 0,
    });
  } catch (error: any) {
    console.error('Demo role login error:', error);
    res.status(500).json({ error: error.message || 'Failed to sign in to role workspace.' });
  }
});

apiRouter.patch('/auth/role', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      role: z.enum(['customer', 'operator', 'admin']),
      passcode: z.string().max(64).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid role selection.' });
    }

    const targetRole = parsed.data.role;
    const passcodeProvided = Boolean(parsed.data.passcode && parsed.data.passcode.trim().length > 0);
    const currentEmail = req.dbUser!.email.toLowerCase();
    if (
      targetRole === 'admin' &&
      !passcodeProvided &&
      currentEmail !== 'thprasin32@gmail.com' &&
      req.dbUser!.role !== 'admin'
    ) {
      return res.status(403).json({ error: 'Enter any admin passcode to switch into Admin Console.' });
    }

    const [updated] = await db
      .update(users)
      .set({ role: targetRole, updatedAt: new Date() })
      .where(eq(users.id, req.dbUser!.id))
      .returning();

    const adminSessionToken =
      targetRole === 'admin' ? signAdminSessionToken(updated.uid, updated.email) : null;

    res.json({ user: updated, adminSessionToken });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to update role.' });
  }
});

const companySchema = z.object({
  companyName: z.string().min(2).max(150),
  registrationNumber: z.string().min(2).max(60),
  panNumber: z.string().max(40).optional(),
  headquartersCity: z.string().min(2).max(80),
  contactPhone: z.string().refine((v) => isValidNepaliPhone(v), {
    message: 'Valid Nepali phone number is required (e.g. 9841234567).',
  }),
});

apiRouter.post('/operator/company', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = companySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid company details.' });
    }

    const userId = req.dbUser!.id;
    const d = parsed.data;

    const [company] = await db
      .insert(transportCompanies)
      .values({
        userId,
        companyName: d.companyName,
        registrationNumber: d.registrationNumber,
        panNumber: d.panNumber || '',
        headquartersCity: d.headquartersCity,
        contactPhone: d.contactPhone,
        verificationStatus: 'pending',
      })
      .onConflictDoUpdate({
        target: transportCompanies.userId,
        set: {
          companyName: d.companyName,
          registrationNumber: d.registrationNumber,
          panNumber: d.panNumber || '',
          headquartersCity: d.headquartersCity,
          contactPhone: d.contactPhone,
        },
      })
      .returning();

    if (req.dbUser!.role === 'customer') {
      await db.update(users).set({ role: 'operator', updatedAt: new Date() }).where(eq(users.id, userId));
    }

    res.json({ company });
  } catch (error: any) {
    console.error('Company registration failed:', error);
    res.status(500).json({ error: error.message || 'Failed to save transport company.' });
  }
});

// 4. Operator Vehicles & Routes
apiRouter.get('/operator/dashboard', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const [company] = await db
      .select()
      .from(transportCompanies)
      .where(eq(transportCompanies.userId, userId))
      .limit(1);

    const myVehicles = await db
      .select()
      .from(vehicles)
      .where(eq(vehicles.operatorId, userId))
      .orderBy(desc(vehicles.id));

    const docs = await db.select().from(vehicleDocuments);

    const myRoutes = await db
      .select()
      .from(vehicleRoutes)
      .where(eq(vehicleRoutes.operatorId, userId))
      .orderBy(desc(vehicleRoutes.id));

    const myBookings = await db
      .select({
        booking: bookings,
        cargo: cargoRequests,
        customer: users,
        vehicle: vehicles,
        route: vehicleRoutes,
        shipment: shipments,
      })
      .from(bookings)
      .innerJoin(cargoRequests, eq(bookings.cargoRequestId, cargoRequests.id))
      .innerJoin(users, eq(bookings.customerId, users.id))
      .innerJoin(vehicles, eq(bookings.vehicleId, vehicles.id))
      .innerJoin(vehicleRoutes, eq(bookings.vehicleRouteId, vehicleRoutes.id))
      .leftJoin(shipments, eq(shipments.bookingId, bookings.id))
      .where(eq(bookings.operatorId, userId))
      .orderBy(desc(bookings.updatedAt));

    const negotiations = await db.select().from(bookingNegotiations).orderBy(bookingNegotiations.createdAt);
    const updates = await db.select().from(shipmentUpdates).orderBy(desc(shipmentUpdates.createdAt));

    const openCargo = await db
      .select()
      .from(cargoRequests)
      .where(or(eq(cargoRequests.status, 'open'), eq(cargoRequests.status, 'matched')))
      .orderBy(desc(cargoRequests.id));

    // Compute "Your Next Return Journey" with matched cargo opportunities
    const routeCandidates: RouteCandidate[] = myRoutes
      .filter((r) => r.status !== 'completed' && r.status !== 'cancelled')
      .map((r) => {
        const v = myVehicles.find((mv) => mv.id === r.vehicleId)!;
        return {
          ...r,
          vehicle: v,
          company: company
            ? {
                companyName: company.companyName,
                verificationStatus: company.verificationStatus,
                ratingAvg: company.ratingAvg,
              }
            : undefined,
        };
      })
      .filter((r) => Boolean(r.vehicle));

    const nextReturnOpportunities = routeCandidates.map((rc) => ({
      route: rc,
      matches: openCargo
        .map((c) => ({ cargo: c, match: evaluateMatch(rc, c) }))
        .filter((m) => m.match.compatible)
        .sort((a, b) => b.match.score - a.match.score),
    }));

    const earningsNpr = myBookings
      .filter((b) => ['confirmed', 'pickup_scheduled', 'picked_up', 'in_transit', 'delivered', 'completed'].includes(b.booking.status))
      .reduce((acc, b) => acc + b.booking.agreedPriceNpr, 0);

    const deadheadSavingsNpr = routeCandidates.reduce(
      (sum, r) =>
        sum +
        (r.estimatedFuelSavedNpr && r.estimatedFuelSavedNpr > 0
          ? r.estimatedFuelSavedNpr
          : estimateDeadheadSavings(r.routeDistanceKm, r.vehicle.vehicleType).fuelCostSavedNpr),
      0
    );

    res.json({
      company: company || null,
      vehicles: myVehicles.map((v) => ({
        ...v,
        documents: docs.filter((d) => d.vehicleId === v.id),
      })),
      routes: myRoutes,
      bookings: myBookings.map((b) => {
        const { pickupOtp: _po, deliveryOtp: _do, ...safeBooking } = b.booking;
        return {
          ...safeBooking,
          cargo: b.cargo,
          customerName: b.customer.fullName || b.customer.email,
          customerPhone: b.customer.phone,
          vehicle: b.vehicle,
          route: b.route,
          shipment: b.shipment
            ? { ...b.shipment, updates: updates.filter((u) => u.shipmentId === b.shipment!.id) }
            : null,
          negotiations: negotiations.filter((n) => n.bookingId === b.booking.id),
        };
      }),
      nextReturnOpportunities,
      metrics: {
        totalVehicles: myVehicles.length,
        activeTrips: routeCandidates.length,
        totalAvailableReturnKg: routeCandidates.reduce((s, r) => s + r.availableReturnCapacityKg, 0),
        earningsNpr,
        deadheadSavingsNpr,
      },
    });
  } catch (error: any) {
    console.error('Operator dashboard error:', error);
    res.status(500).json({ error: error.message || 'Failed to load operator dashboard.' });
  }
});

const createVehicleSchema = z.object({
  registrationNumber: z.string().min(4).max(30),
  vehicleType: z.enum([
    'pickup',
    'mini_truck',
    'medium_truck',
    'heavy_truck',
    'refrigerated',
    'container',
    'agricultural',
  ]),
  makeModel: z.string().min(2).max(100),
  maxCapacityKg: z.coerce.number().int().min(200).max(40000),
  lengthCm: z.coerce.number().int().min(100).max(1500).default(450),
  widthCm: z.coerce.number().int().min(100).max(400).default(200),
  heightCm: z.coerce.number().int().min(100).max(400).default(200),
  currentCity: z.string().min(2),
  isRefrigerated: z.boolean().default(false),
  handlesFragile: z.boolean().default(true),
  handlesAgricultural: z.boolean().default(true),
  photoUrl: z.string().optional(),
  documentType: z.enum(['bluebook', 'route_permit', 'insurance', 'fitness']).optional(),
  documentNumber: z.string().max(60).optional(),
  documentFileName: z.string().max(120).optional(),
  documentDataUrl: z.string().max(2500000).optional(),
});

apiRouter.post('/operator/vehicles', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = createVehicleSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid vehicle details.' });
    }

    const userId = req.dbUser!.id;
    const d = parsed.data;

    let [company] = await db
      .select()
      .from(transportCompanies)
      .where(eq(transportCompanies.userId, userId))
      .limit(1);

    if (!company) {
      const [createdComp] = await db
        .insert(transportCompanies)
        .values({
          userId,
          companyName: `${req.dbUser!.fullName || 'Nepal'} Transport Services`,
          registrationNumber: `REG-NP-${Date.now().toString().slice(-6)}`,
          headquartersCity: d.currentCity,
          contactPhone: req.dbUser!.phone || '+9779800000000',
          verificationStatus: 'pending',
        })
        .returning();
      company = createdComp;
    }

    const defaultPhotoByType: Record<string, string> = {
      refrigerated: '/src/assets/images/vehicle_refrigerated_van_1796460405614.jpg',
      pickup: '/src/assets/images/vehicle_pickup_mini_1796460405588.jpg',
      mini_truck: '/src/assets/images/vehicle_pickup_mini_1796460405588.jpg',
      agricultural: '/src/assets/images/vehicle_pickup_mini_1796460405588.jpg',
      medium_truck: '/src/assets/images/vehicle_medium_cargo_1796460406581.jpg',
      heavy_truck: '/src/assets/images/vehicle_medium_cargo_1796460406581.jpg',
      container: '/src/assets/images/vehicle_medium_cargo_1796460406581.jpg',
    };

    const safePhoto =
      d.photoUrl && (d.photoUrl.startsWith('/src/assets/') || d.photoUrl.startsWith('data:image/'))
        ? d.photoUrl
        : defaultPhotoByType[d.vehicleType];

    const volumeM3 = Math.round(((d.lengthCm * d.widthCm * d.heightCm) / 1000000) * 10) / 10;

    const [createdVehicle] = await db
      .insert(vehicles)
      .values({
        operatorId: userId,
        companyId: company.id,
        registrationNumber: d.registrationNumber.trim().toUpperCase(),
        vehicleType: d.vehicleType,
        makeModel: d.makeModel,
        maxCapacityKg: d.maxCapacityKg,
        availableCapacityKg: d.maxCapacityKg,
        lengthCm: d.lengthCm,
        widthCm: d.widthCm,
        heightCm: d.heightCm,
        volumeM3,
        photoUrl: safePhoto,
        approvalStatus: 'pending',
        isRefrigerated: d.isRefrigerated || d.vehicleType === 'refrigerated',
        handlesFragile: d.handlesFragile,
        handlesAgricultural: d.handlesAgricultural,
        currentCity: d.currentCity,
      })
      .returning();

    if (d.documentNumber) {
      await db.insert(vehicleDocuments).values({
        vehicleId: createdVehicle.id,
        docType: d.documentType || 'bluebook',
        documentNumber: d.documentNumber,
        fileName: d.documentFileName || `${d.registrationNumber.replace(/\s+/g, '_')}_bluebook.pdf`,
        fileDataUrl: d.documentDataUrl || '',
        status: 'pending',
      });
    }

    res.status(201).json({ vehicle: createdVehicle });
  } catch (error: any) {
    if (error?.cause?.code === '23505' || String(error?.message).includes('unique')) {
      return res.status(409).json({ error: 'A vehicle with that registration number already exists.' });
    }
    console.error('Create vehicle failed:', error);
    res.status(500).json({ error: error.message || 'Failed to register vehicle.' });
  }
});

const createRouteSchema = z.object({
  vehicleId: z.coerce.number().int().positive(),
  originCity: z.string().min(2),
  destinationCity: z.string().min(2),
  returnOriginCity: z.string().min(2).optional(),
  returnDestinationCity: z.string().min(2).optional(),
  outboundDepartureDate: z.string().min(8),
  returnDepartureDate: z.string().min(8),
  estimatedArrivalDate: z.string().min(8),
  availableReturnCapacityKg: z.coerce.number().int().min(50),
  pricingModel: z.enum(['fixed', 'per_kg', 'per_vehicle']).default('per_kg'),
  ratePerKgNpr: z.coerce.number().int().min(1).max(200).default(8),
  fixedPriceNpr: z.coerce.number().int().min(500).max(500000).default(18000),
  minPriceNpr: z.coerce.number().int().min(500).max(500000).default(4000),
  minBookingKg: z.coerce.number().int().min(20).max(20000).default(200),
  isNegotiable: z.boolean().default(true),
  corridorStops: z.array(z.string().min(2).max(80)).max(8).optional(),
  isRecurringWeekly: z.boolean().default(false),
  recurringDays: z.array(z.string().min(2).max(12)).max(7).optional(),
});

apiRouter.post('/operator/routes', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = createRouteSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid route details.' });
    }

    const userId = req.dbUser!.id;
    const d = parsed.data;

    const [vehicle] = await db
      .select()
      .from(vehicles)
      .where(and(eq(vehicles.id, d.vehicleId), eq(vehicles.operatorId, userId)))
      .limit(1);

    if (!vehicle) {
      return res.status(404).json({ error: 'Vehicle not found in your fleet.' });
    }

    if (d.availableReturnCapacityKg > vehicle.maxCapacityKg) {
      return res.status(400).json({
        error: `Available return capacity (${d.availableReturnCapacityKg} kg) cannot exceed vehicle maximum capacity (${vehicle.maxCapacityKg} kg).`,
      });
    }

    const retOrig = d.returnOriginCity || d.destinationCity;
    const retDest = d.returnDestinationCity || d.originCity;
    const distanceKm = getRouteDistanceKm(retOrig, retDest);
    const savings = estimateDeadheadSavings(distanceKm, vehicle.vehicleType);

    const [createdRoute] = await db
      .insert(vehicleRoutes)
      .values({
        vehicleId: vehicle.id,
        operatorId: userId,
        originCity: d.originCity,
        destinationCity: d.destinationCity,
        returnOriginCity: retOrig,
        returnDestinationCity: retDest,
        outboundDepartureDate: d.outboundDepartureDate,
        returnDepartureDate: d.returnDepartureDate,
        estimatedArrivalDate: d.estimatedArrivalDate,
        availableReturnCapacityKg: d.availableReturnCapacityKg,
        pricingModel: d.pricingModel,
        ratePerKgNpr: d.ratePerKgNpr,
        fixedPriceNpr: d.fixedPriceNpr,
        minPriceNpr: d.minPriceNpr,
        minBookingKg: d.minBookingKg,
        isNegotiable: d.isNegotiable,
        routeDistanceKm: distanceKm,
        corridorStops: d.corridorStops || [],
        isRecurringWeekly: d.isRecurringWeekly,
        recurringDays: d.recurringDays || [],
        estimatedFuelSavedNpr: savings.fuelCostSavedNpr,
        status: 'scheduled',
      })
      .returning();

    await db
      .update(vehicles)
      .set({ availableCapacityKg: d.availableReturnCapacityKg, currentCity: d.originCity })
      .where(eq(vehicles.id, vehicle.id));

    res.status(201).json({ route: createdRoute });
  } catch (error: any) {
    console.error('Create route failed:', error);
    res.status(500).json({ error: error.message || 'Failed to publish return route.' });
  }
});

// 5. Customer Dashboard & Cargo Posting
apiRouter.get('/customer/dashboard', requireAuth, async (req: AuthRequest, res) => {
  try {
    const userId = req.dbUser!.id;
    const myCargos = await db
      .select()
      .from(cargoRequests)
      .where(eq(cargoRequests.customerId, userId))
      .orderBy(desc(cargoRequests.id));

    const imgs = await db.select().from(cargoImages);

    const myBookings = await db
      .select({
        booking: bookings,
        cargo: cargoRequests,
        vehicle: vehicles,
        route: vehicleRoutes,
        operator: users,
        shipment: shipments,
        payment: payments,
      })
      .from(bookings)
      .innerJoin(cargoRequests, eq(bookings.cargoRequestId, cargoRequests.id))
      .innerJoin(vehicles, eq(bookings.vehicleId, vehicles.id))
      .innerJoin(vehicleRoutes, eq(bookings.vehicleRouteId, vehicleRoutes.id))
      .innerJoin(users, eq(bookings.operatorId, users.id))
      .leftJoin(shipments, eq(shipments.bookingId, bookings.id))
      .leftJoin(payments, eq(payments.bookingId, bookings.id))
      .where(eq(bookings.customerId, userId))
      .orderBy(desc(bookings.updatedAt));

    const negotiations = await db.select().from(bookingNegotiations).orderBy(bookingNegotiations.createdAt);
    const updates = await db.select().from(shipmentUpdates).orderBy(desc(shipmentUpdates.createdAt));

    // Automatically evaluate compatible vehicles for the customer's open cargo requests
    const activeRoutes = await loadActiveRouteCandidates(true);
    const cargoWithMatches = myCargos.map((c) => {
      const matches =
        c.status === 'open' || c.status === 'matched'
          ? activeRoutes
              .filter((r) => r.operatorId !== userId || true) // allow single-user E2E testing while flagging
              .map((route) => ({ route, match: evaluateMatch(route, c) }))
              .filter((m) => m.match.compatible)
              .sort((a, b) => b.match.score - a.match.score)
          : [];
      return {
        ...c,
        images: imgs.filter((i) => i.cargoRequestId === c.id),
        matches,
      };
    });

    const totalSpentNpr = myBookings
      .filter((b) => ['confirmed', 'pickup_scheduled', 'picked_up', 'in_transit', 'delivered', 'completed'].includes(b.booking.status))
      .reduce((sum, b) => sum + b.booking.agreedPriceNpr, 0);

    res.json({
      cargoRequests: cargoWithMatches,
      bookings: myBookings.map((b) => ({
        ...b.booking,
        cargo: b.cargo,
        vehicle: b.vehicle,
        route: b.route,
        operatorName: b.operator.fullName || b.operator.email,
        operatorPhone: b.operator.phone,
        shipment: b.shipment
          ? { ...b.shipment, updates: updates.filter((u) => u.shipmentId === b.shipment!.id) }
          : null,
        payment: b.payment || null,
        negotiations: negotiations.filter((n) => n.bookingId === b.booking.id),
      })),
      metrics: {
        activeCargoCount: myCargos.filter((c) => c.status === 'open' || c.status === 'matched').length,
        activeBookingsCount: myBookings.filter((b) =>
          ['pending', 'negotiating', 'confirmed', 'pickup_scheduled', 'picked_up', 'in_transit'].includes(b.booking.status)
        ).length,
        completedCount: myBookings.filter((b) => b.booking.status === 'completed').length,
        totalSpentNpr,
      },
    });
  } catch (error: any) {
    console.error('Customer dashboard error:', error);
    res.status(500).json({ error: error.message || 'Failed to load customer dashboard.' });
  }
});

const createCargoSchema = z.object({
  title: z.string().min(3).max(150),
  category: z.enum([
    'agricultural_produce',
    'fruits_vegetables',
    'construction_materials',
    'furniture',
    'electronics',
    'retail_inventory',
    'industrial_goods',
    'household_goods',
    'other',
  ]),
  pickupCity: z.string().min(2),
  deliveryCity: z.string().min(2),
  pickupAddress: z.string().max(200).optional(),
  deliveryAddress: z.string().max(200).optional(),
  weightKg: z.coerce.number().int().min(10).max(40000),
  volumeM3: z.coerce.number().min(0.1).max(120).default(4),
  packageCount: z.coerce.number().int().min(1).max(5000).default(10),
  lengthCm: z.coerce.number().int().min(10).max(1200).default(120),
  widthCm: z.coerce.number().int().min(10).max(400).default(100),
  heightCm: z.coerce.number().int().min(10).max(400).default(100),
  pickupDate: z.string().min(8),
  deliveryDeadline: z.string().min(8),
  budgetNpr: z.coerce.number().int().min(500).max(2000000),
  isFragile: z.boolean().default(false),
  isPerishable: z.boolean().default(false),
  requiresRefrigeration: z.boolean().default(false),
  specialHandling: z.string().max(400).optional(),
  imageUrl: z.string().max(2500000).optional(),
});

apiRouter.post('/customer/cargo', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = createCargoSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid cargo request details.' });
    }

    const userId = req.dbUser!.id;
    const d = parsed.data;

    const [createdCargo] = await db
      .insert(cargoRequests)
      .values({
        customerId: userId,
        title: d.title,
        category: d.category,
        pickupCity: d.pickupCity,
        deliveryCity: d.deliveryCity,
        pickupAddress: d.pickupAddress || '',
        deliveryAddress: d.deliveryAddress || '',
        weightKg: d.weightKg,
        volumeM3: d.volumeM3,
        packageCount: d.packageCount,
        lengthCm: d.lengthCm,
        widthCm: d.widthCm,
        heightCm: d.heightCm,
        pickupDate: d.pickupDate,
        deliveryDeadline: d.deliveryDeadline,
        budgetNpr: d.budgetNpr,
        isFragile: d.isFragile,
        isPerishable: d.isPerishable,
        requiresRefrigeration: d.requiresRefrigeration,
        specialHandling: d.specialHandling || '',
        status: 'open',
      })
      .returning();

    const defaultCargoPhoto =
      d.category === 'fruits_vegetables' || d.category === 'agricultural_produce'
        ? '/src/assets/images/cargo_mustang_apples_1796460405794.jpg'
        : '/src/assets/images/cargo_retail_pallets_1796460406439.jpg';

    const safeImg =
      d.imageUrl && (d.imageUrl.startsWith('/src/assets/') || d.imageUrl.startsWith('data:image/'))
        ? d.imageUrl
        : defaultCargoPhoto;

    await db.insert(cargoImages).values({
      cargoRequestId: createdCargo.id,
      imageUrl: safeImg,
      caption: d.title,
    });

    // Run matching engine immediately and notify top compatible operators
    const routes = await loadActiveRouteCandidates(true);
    const matches = routes
      .map((route) => ({ route, match: evaluateMatch(route, createdCargo) }))
      .filter((m) => m.match.compatible)
      .sort((a, b) => b.match.score - a.match.score);

    for (const topMatch of matches.slice(0, 3)) {
      if (topMatch.route.operatorId !== userId) {
        const title = `${topMatch.match.score}% Cargo Match on ${topMatch.route.returnOriginCity} → ${topMatch.route.returnDestinationCity}`;
        await db.insert(notifications).values({
          userId: topMatch.route.operatorId,
          title,
          message: `${createdCargo.title} (${createdCargo.weightKg} kg) matches your return capacity.`,
          type: 'booking',
          relatedId: createdCargo.id,
        });
        broadcastToUsers([topMatch.route.operatorId], 'notification:new', { title });
      }
    }

    res.status(201).json({ cargo: createdCargo, matches });
  } catch (error: any) {
    console.error('Create cargo failed:', error);
    res.status(500).json({ error: error.message || 'Failed to post cargo request.' });
  }
});

// 6. Bookings, Negotiation & Atomic Capacity Updates
const createBookingSchema = z.object({
  cargoRequestId: z.coerce.number().int().positive(),
  vehicleRouteId: z.coerce.number().int().positive(),
  bookedWeightKg: z.coerce.number().int().min(10).optional(),
  customerOfferNpr: z.coerce.number().int().min(500),
  gateway: z.enum(['cash_on_delivery', 'bank_transfer', 'esewa', 'khalti', 'fonepay']).default('cash_on_delivery'),
  notes: z.string().max(400).optional(),
});

apiRouter.post('/bookings', requireAuth, async (req: AuthRequest, res) => {
  try {
    const parsed = createBookingSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid booking request.' });
    }

    const customerId = req.dbUser!.id;
    const d = parsed.data;

    const [cargo] = await db
      .select()
      .from(cargoRequests)
      .where(and(eq(cargoRequests.id, d.cargoRequestId), eq(cargoRequests.customerId, customerId)))
      .limit(1);

    if (!cargo) {
      return res.status(404).json({ error: 'Cargo request not found for your account.' });
    }

    const routes = await loadActiveRouteCandidates(true);
    const route = routes.find((r) => r.id === d.vehicleRouteId);
    if (!route) {
      return res.status(404).json({ error: 'Selected vehicle route is no longer available.' });
    }

    const weightToBook = d.bookedWeightKg || cargo.weightKg;
    if (weightToBook > route.availableReturnCapacityKg) {
      return res.status(409).json({
        error: `Requested ${weightToBook} kg exceeds vehicle's remaining capacity (${route.availableReturnCapacityKg} kg).`,
      });
    }

    const matchEval = evaluateMatch(route, { ...cargo, weightKg: weightToBook });
    if (!matchEval.compatible) {
      return res.status(400).json({ error: matchEval.exclusionReason || 'Vehicle and cargo are incompatible.' });
    }

    const bookingCode = `BKH-2083-${Math.floor(1000 + Math.random() * 9000)}`;
    const isNegotiating = d.customerOfferNpr < matchEval.estimatedPriceNpr && route.isNegotiable;

    const [createdBooking] = await db
      .insert(bookings)
      .values({
        bookingCode,
        cargoRequestId: cargo.id,
        vehicleRouteId: route.id,
        vehicleId: route.vehicleId,
        customerId,
        operatorId: route.operatorId,
        bookedWeightKg: weightToBook,
        estimatedPriceNpr: matchEval.estimatedPriceNpr,
        customerOfferNpr: d.customerOfferNpr,
        agreedPriceNpr: d.customerOfferNpr,
        matchScore: matchEval.score,
        matchSummary: matchEval.explanation,
        status: isNegotiating ? 'negotiating' : 'pending',
        preferredGateway: d.gateway,
        notes: d.notes || '',
      })
      .returning();

    await db.insert(bookingNegotiations).values({
      bookingId: createdBooking.id,
      senderId: customerId,
      senderRole: 'customer',
      proposedPriceNpr: d.customerOfferNpr,
      message: d.notes || `Booking request for ${weightToBook} kg at NPR ${d.customerOfferNpr.toLocaleString()}.`,
      action: 'offer',
    });

    await db.insert(notifications).values({
      userId: route.operatorId,
      title: `New Booking Request (${bookingCode})`,
      message: `${cargo.title} (${weightToBook} kg) offered NPR ${d.customerOfferNpr.toLocaleString()} for ${route.returnOriginCity} → ${route.returnDestinationCity}.`,
      type: 'booking',
      relatedId: createdBooking.id,
    });
    broadcastToUsers([route.operatorId], 'notification:new', {
      title: `New Booking Request (${bookingCode})`,
    });

    res.status(201).json({ booking: createdBooking });
  } catch (error: any) {
    console.error('Create booking failed:', error);
    res.status(500).json({ error: error.message || 'Failed to submit booking request.' });
  }
});

const negotiateSchema = z.object({
  action: z.enum(['counter', 'accept', 'reject']),
  proposedPriceNpr: z.coerce.number().int().min(500).optional(),
  message: z.string().max(400).optional(),
});

apiRouter.post('/bookings/:id/negotiate', requireAuth, async (req: AuthRequest, res) => {
  try {
    const bookingId = Number(req.params.id);
    const parsed = negotiateSchema.safeParse(req.body);
    if (!Number.isFinite(bookingId) || !parsed.success) {
      return res.status(400).json({ error: 'Invalid negotiation action.' });
    }

    const userId = req.dbUser!.id;
    const d = parsed.data;

    const [booking] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
    if (!booking) {
      return res.status(404).json({ error: 'Booking not found.' });
    }

    const isOperator = booking.operatorId === userId;
    const isCustomer = booking.customerId === userId;
    if (!isOperator && !isCustomer) {
      return res.status(403).json({ error: 'You are not authorized to modify this booking.' });
    }

    if (['confirmed', 'picked_up', 'in_transit', 'delivered', 'completed', 'cancelled'].includes(booking.status)) {
      return res.status(400).json({ error: `Cannot negotiate a booking in '${booking.status}' status.` });
    }

    if (d.action === 'reject') {
      const [updated] = await db
        .update(bookings)
        .set({ status: 'cancelled', updatedAt: new Date() })
        .where(eq(bookings.id, bookingId))
        .returning();

      await db.insert(bookingNegotiations).values({
        bookingId,
        senderId: userId,
        senderRole: isOperator ? 'operator' : 'customer',
        proposedPriceNpr: booking.agreedPriceNpr,
        message: d.message || 'Booking request declined.',
        action: 'reject',
      });

      const targetUser = isOperator ? booking.customerId : booking.operatorId;
      await db.insert(notifications).values({
        userId: targetUser,
        title: `Booking ${booking.bookingCode} Declined`,
        message: d.message || 'The booking request was declined.',
        type: 'negotiation',
        relatedId: bookingId,
      });
      broadcastToUsers([targetUser], 'notification:new', {
        title: `Booking ${booking.bookingCode} Declined`,
      });

      return res.json({ booking: updated });
    }

    if (d.action === 'counter') {
      const nextPrice = d.proposedPriceNpr || booking.agreedPriceNpr;
      const [updated] = await db
        .update(bookings)
        .set({
          agreedPriceNpr: nextPrice,
          status: 'negotiating',
          updatedAt: new Date(),
        })
        .where(eq(bookings.id, bookingId))
        .returning();

      await db.insert(bookingNegotiations).values({
        bookingId,
        senderId: userId,
        senderRole: isOperator ? 'operator' : 'customer',
        proposedPriceNpr: nextPrice,
        message: d.message || `Counter-offer: NPR ${nextPrice.toLocaleString()}.`,
        action: 'counter',
      });

      const targetUser = isOperator ? booking.customerId : booking.operatorId;
      await db.insert(notifications).values({
        userId: targetUser,
        title: `Counter-Offer on ${booking.bookingCode}`,
        message: `Proposed NPR ${nextPrice.toLocaleString()}. ${d.message || ''}`,
        type: 'negotiation',
        relatedId: bookingId,
      });
      broadcastToUsers([targetUser], 'notification:new', {
        title: `Counter-Offer on ${booking.bookingCode}`,
      });

      return res.json({ booking: updated });
    }

    // action === 'accept': Execute atomic capacity reservation inside PostgreSQL transaction!
    const finalPrice = d.proposedPriceNpr || booking.agreedPriceNpr;

    const txResult = await db.transaction(async (tx) => {
      // Atomic conditional update to guarantee NO OVERBOOKING under concurrent bookings
      const decrementedRoutes = await tx
        .update(vehicleRoutes)
        .set({
          availableReturnCapacityKg: sql`${vehicleRoutes.availableReturnCapacityKg} - ${booking.bookedWeightKg}`,
        })
        .where(
          and(
            eq(vehicleRoutes.id, booking.vehicleRouteId),
            gte(vehicleRoutes.availableReturnCapacityKg, booking.bookedWeightKg)
          )
        )
        .returning();

      if (decrementedRoutes.length === 0) {
        throw new Error('CAPACITY_CONFLICT');
      }

      const updatedRoute = decrementedRoutes[0];

      // Sync vehicle availableCapacityKg
      await tx
        .update(vehicles)
        .set({
          availableCapacityKg: updatedRoute.availableReturnCapacityKg,
        })
        .where(eq(vehicles.id, booking.vehicleId));

      const pickupOtp = String(Math.floor(1000 + Math.random() * 9000));
      const deliveryOtp = String(Math.floor(1000 + Math.random() * 9000));

      const [confirmedBooking] = await tx
        .update(bookings)
        .set({
          status: 'confirmed',
          agreedPriceNpr: finalPrice,
          pickupOtp,
          deliveryOtp,
          updatedAt: new Date(),
        })
        .where(eq(bookings.id, bookingId))
        .returning();

      await tx
        .update(cargoRequests)
        .set({ status: 'booked' })
        .where(eq(cargoRequests.id, booking.cargoRequestId));

      await tx.insert(bookingNegotiations).values({
        bookingId,
        senderId: userId,
        senderRole: isOperator ? 'operator' : 'customer',
        proposedPriceNpr: finalPrice,
        message: d.message || `Booking confirmed at NPR ${finalPrice.toLocaleString()}.`,
        action: 'accept',
      });

      const originCityInfo = findCity(updatedRoute.returnOriginCity);
      const trackingNumber = `TRK-NP-2083-${Math.floor(1000 + Math.random() * 9000)}`;

      const [createdShipment] = await tx
        .insert(shipments)
        .values({
          bookingId,
          trackingNumber,
          vehicleId: booking.vehicleId,
          currentStatus: 'pickup_scheduled',
          lastReportedCity: updatedRoute.returnOriginCity,
          lastReportedLat: originCityInfo?.lat ?? 28.2096,
          lastReportedLng: originCityInfo?.lng ?? 83.9856,
          locationSource: 'manual_driver',
          estimatedDeliveryAt: updatedRoute.estimatedArrivalDate,
        })
        .returning();

      await tx.insert(shipmentUpdates).values({
        shipmentId: createdShipment.id,
        updatedBy: userId,
        status: 'pickup_scheduled',
        locationName: updatedRoute.returnOriginCity,
        lat: originCityInfo?.lat ?? 28.2096,
        lng: originCityInfo?.lng ?? 83.9856,
        sourceType: 'manual_driver',
        notes: `Booking ${booking.bookingCode} confirmed. Capacity reserved (${booking.bookedWeightKg} kg).`,
      });

      const platformFeeNpr = Math.round(finalPrice * 0.05);
      await tx.insert(payments).values({
        bookingId,
        payerId: booking.customerId,
        payeeId: booking.operatorId,
        amountNpr: finalPrice,
        platformFeeNpr,
        netOperatorNpr: finalPrice - platformFeeNpr,
        gateway: booking.preferredGateway || 'cash_on_delivery',
        gatewayStatus: 'pending_settlement',
        escrowStatus: 'pending',
        referenceNote: 'Hold in escrow or settle on verified delivery.',
      });

      const targetUser = isOperator ? booking.customerId : booking.operatorId;
      await tx.insert(notifications).values({
        userId: targetUser,
        title: `Booking Confirmed (${booking.bookingCode})`,
        message: `Tracking ${trackingNumber} created for ${booking.bookedWeightKg} kg at NPR ${finalPrice.toLocaleString()}.`,
        type: 'shipment',
        relatedId: bookingId,
      });

      return { booking: confirmedBooking, shipment: createdShipment, remainingCapacityKg: updatedRoute.availableReturnCapacityKg, notifyTargetUser: targetUser };
    });

    broadcastToUsers([txResult.notifyTargetUser], 'notification:new', {
      title: `Booking Confirmed (${booking.bookingCode})`,
    });

    res.json(txResult);
  } catch (error: any) {
    if (error.message === 'CAPACITY_CONFLICT') {
      return res.status(409).json({
        error: 'Insufficient remaining capacity on this vehicle route — cannot overbook.',
      });
    }
    console.error('Negotiation/Accept error:', error);
    res.status(500).json({ error: error.message || 'Failed to process booking negotiation.' });
  }
});

const escrowHoldSchema = z.object({
  gateway: z.enum(['esewa', 'khalti', 'fonepay', 'bank_transfer', 'cash_on_delivery']).default('esewa'),
});

apiRouter.post('/bookings/:id/escrow', requireAuth, async (req: AuthRequest, res) => {
  try {
    const bookingId = Number(req.params.id);
    const parsed = escrowHoldSchema.safeParse(req.body);
    if (!Number.isFinite(bookingId) || !parsed.success) {
      return res.status(400).json({ error: 'Invalid escrow request.' });
    }

    const userId = req.dbUser!.id;
    const [booking] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
    if (!booking || booking.customerId !== userId) {
      return res.status(403).json({ error: 'Only the booking customer can lock payment in escrow.' });
    }

    const [updatedPayment] = await db
      .update(payments)
      .set({
        gateway: parsed.data.gateway,
        escrowStatus: 'held_in_escrow',
        gatewayStatus: 'pending_settlement',
        referenceNote: `Held in Dobato Escrow (${parsed.data.gateway}). Releases on delivery confirmation.`,
      })
      .where(eq(payments.bookingId, bookingId))
      .returning();

    await db.insert(notifications).values({
      userId: booking.operatorId,
      title: `Escrow Secured (${booking.bookingCode})`,
      message: `NPR ${booking.agreedPriceNpr.toLocaleString()} held in escrow via ${parsed.data.gateway}.`,
      type: 'booking',
      relatedId: bookingId,
    });
    broadcastToUsers([booking.operatorId], 'notification:new', {
      title: `Escrow Secured (${booking.bookingCode})`,
    });

    res.json({ payment: updatedPayment });
  } catch (error: any) {
    console.error('Escrow hold error:', error);
    res.status(500).json({ error: error.message || 'Failed to hold payment in escrow.' });
  }
});

const statusUpdateSchema = z.object({
  status: z.enum([
    'pickup_scheduled',
    'picked_up',
    'in_transit',
    'delivered',
    'completed',
    'cancelled',
    'disputed',
  ]),
  locationName: z.string().min(2).max(100).optional(),
  notes: z.string().max(400).optional(),
  otp: z.string().max(8).optional(),
  photoUrl: z.string().max(2500000).optional(),
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
});

apiRouter.post('/bookings/:id/status', requireAuth, async (req: AuthRequest, res) => {
  try {
    const bookingId = Number(req.params.id);
    const parsed = statusUpdateSchema.safeParse(req.body);
    if (!Number.isFinite(bookingId) || !parsed.success) {
      return res.status(400).json({ error: 'Invalid status update payload.' });
    }

    const userId = req.dbUser!.id;
    const d = parsed.data;

    if (d.photoUrl && !d.photoUrl.startsWith('data:image/')) {
      return res.status(400).json({ error: 'Invalid proof photo format.' });
    }

    const [booking] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
    if (!booking) {
      return res.status(404).json({ error: 'Booking not found.' });
    }

    const isOperator = booking.operatorId === userId;
    const isCustomer = booking.customerId === userId;
    if (!isOperator && !isCustomer) {
      return res.status(403).json({ error: 'Unauthorized to update this booking.' });
    }

    // Strict role transition rules
    if (['pickup_scheduled', 'picked_up', 'in_transit', 'delivered'].includes(d.status) && !isOperator) {
      return res.status(403).json({ error: 'Only the transport operator can update transit progress.' });
    }

    if (d.status === 'completed' && !isCustomer) {
      return res.status(403).json({ error: 'Only the customer can confirm final delivery completion.' });
    }

    // Handover OTP verification when provided
    let otpNote = '';
    if (d.otp && d.otp.trim()) {
      const cleanOtp = d.otp.trim();
      if (d.status === 'picked_up' && booking.pickupOtp && cleanOtp !== booking.pickupOtp) {
        return res.status(400).json({ error: 'Incorrect Pickup OTP. Ask shipper for the 4-digit Pickup PIN.' });
      }
      if (d.status === 'delivered' && booking.deliveryOtp && cleanOtp !== booking.deliveryOtp) {
        return res.status(400).json({ error: 'Incorrect Delivery OTP. Ask receiver for the 4-digit Delivery PIN.' });
      }
      otpNote = ' · OTP Verified';
    }

    const result = await db.transaction(async (tx) => {
      // Restore capacity if cancelling an already confirmed booking prior to pickup
      if (
        d.status === 'cancelled' &&
        ['confirmed', 'pickup_scheduled'].includes(booking.status)
      ) {
        const [restoredRoute] = await tx
          .update(vehicleRoutes)
          .set({
            availableReturnCapacityKg: sql`${vehicleRoutes.availableReturnCapacityKg} + ${booking.bookedWeightKg}`,
          })
          .where(eq(vehicleRoutes.id, booking.vehicleRouteId))
          .returning();

        if (restoredRoute) {
          await tx
            .update(vehicles)
            .set({ availableCapacityKg: restoredRoute.availableReturnCapacityKg })
            .where(eq(vehicles.id, booking.vehicleId));
        }

        await tx
          .update(cargoRequests)
          .set({ status: 'open' })
          .where(eq(cargoRequests.id, booking.cargoRequestId));
      }

      const [updatedBooking] = await tx
        .update(bookings)
        .set({ status: d.status, updatedAt: new Date() })
        .where(eq(bookings.id, bookingId))
        .returning();

      if (d.status === 'in_transit') {
        await tx
          .update(cargoRequests)
          .set({ status: 'in_transit' })
          .where(eq(cargoRequests.id, booking.cargoRequestId));
      } else if (d.status === 'completed') {
        await tx
          .update(cargoRequests)
          .set({ status: 'completed' })
          .where(eq(cargoRequests.id, booking.cargoRequestId));

        await tx
          .update(transportCompanies)
          .set({
            totalEarningsNpr: sql`${transportCompanies.totalEarningsNpr} + ${booking.agreedPriceNpr}`,
          })
          .where(eq(transportCompanies.userId, booking.operatorId));

        await tx
          .update(payments)
          .set({
            escrowStatus: 'released',
            gatewayStatus: 'cod_recorded',
            referenceNote: 'Escrow released to operator upon customer delivery confirmation.',
          })
          .where(eq(payments.bookingId, bookingId));
      }

      const [shipment] = await tx
        .select()
        .from(shipments)
        .where(eq(shipments.bookingId, bookingId))
        .limit(1);

      if (shipment) {
        const hasGps = typeof d.lat === 'number' && typeof d.lng === 'number';
        const cityMatch = d.locationName ? findCity(d.locationName) : undefined;
        const nextCity = d.locationName || shipment.lastReportedCity;
        const nextLat = hasGps ? d.lat! : (cityMatch?.lat ?? shipment.lastReportedLat);
        const nextLng = hasGps ? d.lng! : (cityMatch?.lng ?? shipment.lastReportedLng);
        const sourceType = hasGps ? 'phone_gps' : 'manual_driver';

        await tx
          .update(shipments)
          .set({
            currentStatus: d.status,
            lastReportedCity: nextCity,
            lastReportedLat: nextLat,
            lastReportedLng: nextLng,
            locationSource: sourceType,
            ...(hasGps ? { driverGpsLat: d.lat, driverGpsLng: d.lng } : {}),
            ...(d.status === 'picked_up' && d.photoUrl ? { pickupPhotoUrl: d.photoUrl } : {}),
            ...(d.status === 'delivered' && d.photoUrl ? { deliveryPhotoUrl: d.photoUrl } : {}),
            ...(d.status === 'delivered' ? { deliveredAt: new Date() } : {}),
            ...(d.status === 'completed' ? { confirmedByCustomerAt: new Date() } : {}),
            updatedAt: new Date(),
          })
          .where(eq(shipments.id, shipment.id));

        await tx.insert(shipmentUpdates).values({
          shipmentId: shipment.id,
          updatedBy: userId,
          status: d.status,
          locationName: nextCity,
          lat: nextLat,
          lng: nextLng,
          sourceType,
          notes: `${d.notes || `Status updated to ${d.status.replace('_', ' ')}.`}${otpNote}${d.photoUrl ? ' · Photo POD attached' : ''}`,
        });
      }

      const notifyUserId = isOperator ? booking.customerId : booking.operatorId;
      await tx.insert(notifications).values({
        userId: notifyUserId,
        title: `Shipment ${booking.bookingCode}: ${d.status.replace('_', ' ')}`,
        message: d.notes || `Location check-in: ${d.locationName || 'Updated by party'}.`,
        type: 'shipment',
        relatedId: bookingId,
      });

      return { updatedBooking, notifyUserId };
    });

    broadcastToUsers([result.notifyUserId], 'notification:new', {
      title: `Shipment ${booking.bookingCode}: ${d.status.replace('_', ' ')}`,
    });

    res.json({ booking: result.updatedBooking });
  } catch (error: any) {
    console.error('Status update error:', error);
    res.status(500).json({ error: error.message || 'Failed to update shipment status.' });
  }
});

// 7. Shipment Tracking Lookup
apiRouter.get('/shipments/:trackingNumber', async (req, res) => {
  try {
    const tracking = req.params.trackingNumber.trim().toUpperCase();
    const [row] = await db
      .select({
        shipment: shipments,
        booking: bookings,
        cargo: cargoRequests,
        vehicle: vehicles,
        route: vehicleRoutes,
      })
      .from(shipments)
      .innerJoin(bookings, eq(shipments.bookingId, bookings.id))
      .innerJoin(cargoRequests, eq(bookings.cargoRequestId, cargoRequests.id))
      .innerJoin(vehicles, eq(shipments.vehicleId, vehicles.id))
      .innerJoin(vehicleRoutes, eq(bookings.vehicleRouteId, vehicleRoutes.id))
      .where(eq(shipments.trackingNumber, tracking))
      .limit(1);

    if (!row) {
      return res.status(404).json({ error: 'Tracking number not found.' });
    }

    const updates = await db
      .select()
      .from(shipmentUpdates)
      .where(eq(shipmentUpdates.shipmentId, row.shipment.id))
      .orderBy(desc(shipmentUpdates.createdAt));

    res.json({
      ...row.shipment,
      bookingCode: row.booking.bookingCode,
      bookedWeightKg: row.booking.bookedWeightKg,
      agreedPriceNpr: row.booking.agreedPriceNpr,
      pickupCity: row.cargo.pickupCity,
      deliveryCity: row.cargo.deliveryCity,
      cargoTitle: row.cargo.title,
      vehicle: row.vehicle,
      route: row.route,
      updates,
    });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to look up tracking number.' });
  }
});

// 8. Reviews, Notifications & Disputes
apiRouter.post('/reviews', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      bookingId: z.coerce.number().int().positive(),
      rating: z.coerce.number().int().min(1).max(5),
      comment: z.string().max(500).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please provide a valid 1-5 rating.' });
    }

    const userId = req.dbUser!.id;
    const [booking] = await db.select().from(bookings).where(eq(bookings.id, parsed.data.bookingId)).limit(1);
    if (!booking || (booking.customerId !== userId && booking.operatorId !== userId)) {
      return res.status(403).json({ error: 'Booking not found for your account.' });
    }

    const isCustomer = booking.customerId === userId;
    const revieweeId = isCustomer ? booking.operatorId : booking.customerId;

    const [created] = await db
      .insert(reviews)
      .values({
        bookingId: booking.id,
        reviewerId: userId,
        revieweeId,
        reviewerRole: isCustomer ? 'customer' : 'operator',
        rating: parsed.data.rating,
        comment: parsed.data.comment || '',
      })
      .returning();

    // Update company rating average if customer reviewed operator
    if (isCustomer) {
      const allOperatorReviews = await db
        .select()
        .from(reviews)
        .where(eq(reviews.revieweeId, booking.operatorId));
      const avg =
        allOperatorReviews.reduce((s, r) => s + r.rating, 0) / Math.max(1, allOperatorReviews.length);
      await db
        .update(transportCompanies)
        .set({ ratingAvg: Math.round(avg * 10) / 10, totalReviews: allOperatorReviews.length })
        .where(eq(transportCompanies.userId, booking.operatorId));
      await db
        .update(vehicles)
        .set({ ratingAvg: Math.round(avg * 10) / 10 })
        .where(eq(vehicles.id, booking.vehicleId));
    }

    res.status(201).json({ review: created });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to submit review.' });
  }
});

apiRouter.get('/notifications', requireAuth, async (req: AuthRequest, res) => {
  try {
    const items = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, req.dbUser!.id))
      .orderBy(desc(notifications.createdAt))
      .limit(30);
    res.json({ notifications: items });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to fetch notifications.' });
  }
});

apiRouter.patch('/notifications/:id/read', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.id, id), eq(notifications.userId, req.dbUser!.id)));
    res.json({ ok: true });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to update notification.' });
  }
});

apiRouter.post('/disputes', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      bookingId: z.coerce.number().int().positive(),
      reason: z.string().min(3).max(120),
      description: z.string().min(5).max(800),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please provide dispute reason and description.' });
    }

    const userId = req.dbUser!.id;
    const [booking] = await db.select().from(bookings).where(eq(bookings.id, parsed.data.bookingId)).limit(1);
    if (!booking || (booking.customerId !== userId && booking.operatorId !== userId)) {
      return res.status(403).json({ error: 'Unauthorized booking access.' });
    }

    const againstUserId = booking.customerId === userId ? booking.operatorId : booking.customerId;
    const [created] = await db
      .insert(disputes)
      .values({
        bookingId: booking.id,
        raisedBy: userId,
        againstUserId,
        reason: parsed.data.reason,
        description: parsed.data.description,
        status: 'open',
      })
      .returning();

    await db.update(bookings).set({ status: 'disputed', updatedAt: new Date() }).where(eq(bookings.id, booking.id));

    res.status(201).json({ dispute: created });
  } catch (error: any) {
    res.status(500).json({ error: error.message || 'Failed to file dispute.' });
  }
});
