import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

// 1. Users
export const users = pgTable(
  'users',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull(),
    fullName: text('full_name').notNull().default(''),
    phone: text('phone').default(''),
    role: text('role').notNull().default('customer'), // 'customer' | 'operator' | 'admin'
    preferredLanguage: text('preferred_language').notNull().default('en'), // 'en' | 'ne'
    isVerified: boolean('is_verified').notNull().default(false),
    isSuspended: boolean('is_suspended').notNull().default(false),
    isActive: boolean('is_active').notNull().default(true),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('users_role_idx').on(table.role),
    index('users_email_idx').on(table.email),
  ]
);

// 2. User Profiles
export const userProfiles = pgTable('user_profiles', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  profileType: text('profile_type').notNull().default('personal'), // 'personal' | 'business' | 'farmer'
  businessName: text('business_name').default(''),
  district: text('district').default('Kathmandu'),
  city: text('city').default('Kathmandu'),
  address: text('address').default(''),
  panVatNumber: text('pan_vat_number').default(''),
  savedRoutes: jsonb('saved_routes').$type<Array<{ origin: string; destination: string }>>().default([]),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 3. Transport Companies
export const transportCompanies = pgTable(
  'transport_companies',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    companyName: text('company_name').notNull(),
    registrationNumber: text('registration_number').notNull(),
    panNumber: text('pan_number').default(''),
    headquartersCity: text('headquarters_city').notNull(),
    contactPhone: text('contact_phone').notNull(),
    verificationStatus: text('verification_status').notNull().default('pending'), // 'pending' | 'verified' | 'rejected'
    verifiedAt: timestamp('verified_at'),
    totalEarningsNpr: integer('total_earnings_npr').notNull().default(0),
    ratingAvg: doublePrecision('rating_avg').notNull().default(0),
    totalReviews: integer('total_reviews').notNull().default(0),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('transport_companies_status_idx').on(table.verificationStatus),
  ]
);

// 4. Vehicles
export const vehicles = pgTable(
  'vehicles',
  {
    id: serial('id').primaryKey(),
    operatorId: integer('operator_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    companyId: integer('company_id')
      .references(() => transportCompanies.id, { onDelete: 'cascade' })
      .notNull(),
    registrationNumber: text('registration_number').notNull().unique(),
    vehicleType: text('vehicle_type').notNull(), // 'pickup' | 'mini_truck' | 'medium_truck' | 'heavy_truck' | 'refrigerated' | 'container' | 'agricultural'
    makeModel: text('make_model').notNull(),
    maxCapacityKg: integer('max_capacity_kg').notNull(),
    availableCapacityKg: integer('available_capacity_kg').notNull(),
    lengthCm: integer('length_cm').notNull().default(420),
    widthCm: integer('width_cm').notNull().default(190),
    heightCm: integer('height_cm').notNull().default(190),
    volumeM3: doublePrecision('volume_m3').notNull().default(15),
    photoUrl: text('photo_url').notNull(),
    approvalStatus: text('approval_status').notNull().default('pending'), // 'pending' | 'approved' | 'rejected'
    isRefrigerated: boolean('is_refrigerated').notNull().default(false),
    handlesFragile: boolean('handles_fragile').notNull().default(true),
    handlesAgricultural: boolean('handles_agricultural').notNull().default(true),
    currentCity: text('current_city').notNull(),
    ratingAvg: doublePrecision('rating_avg').notNull().default(0),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('vehicles_operator_idx').on(table.operatorId),
    index('vehicles_approval_idx').on(table.approvalStatus),
    index('vehicles_type_idx').on(table.vehicleType),
  ]
);

// 5. Vehicle Documents
export const vehicleDocuments = pgTable('vehicle_documents', {
  id: serial('id').primaryKey(),
  vehicleId: integer('vehicle_id')
    .references(() => vehicles.id, { onDelete: 'cascade' })
    .notNull(),
  docType: text('doc_type').notNull(), // 'bluebook' | 'route_permit' | 'insurance' | 'fitness'
  documentNumber: text('document_number').notNull(),
  fileName: text('file_name').notNull(),
  fileDataUrl: text('file_data_url').default(''),
  status: text('status').notNull().default('pending'), // 'pending' | 'verified' | 'rejected'
  reviewedBy: integer('reviewed_by').references(() => users.id),
  notes: text('notes').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 6. Vehicle Routes (Active Outbound + Return Trips)
export const vehicleRoutes = pgTable(
  'vehicle_routes',
  {
    id: serial('id').primaryKey(),
    vehicleId: integer('vehicle_id')
      .references(() => vehicles.id, { onDelete: 'cascade' })
      .notNull(),
    operatorId: integer('operator_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    originCity: text('origin_city').notNull(),
    destinationCity: text('destination_city').notNull(),
    returnOriginCity: text('return_origin_city').notNull(),
    returnDestinationCity: text('return_destination_city').notNull(),
    outboundDepartureDate: text('outbound_departure_date').notNull(), // YYYY-MM-DD
    returnDepartureDate: text('return_departure_date').notNull(), // YYYY-MM-DD
    estimatedArrivalDate: text('estimated_arrival_date').notNull(), // YYYY-MM-DD
    availableReturnCapacityKg: integer('available_return_capacity_kg').notNull(),
    pricingModel: text('pricing_model').notNull().default('per_kg'), // 'fixed' | 'per_kg' | 'per_vehicle'
    ratePerKgNpr: integer('rate_per_kg_npr').notNull().default(8),
    fixedPriceNpr: integer('fixed_price_npr').notNull().default(18000),
    minPriceNpr: integer('min_price_npr').notNull().default(10000),
    minBookingKg: integer('min_booking_kg').notNull().default(200),
    isNegotiable: boolean('is_negotiable').notNull().default(true),
    routeDistanceKm: integer('route_distance_km').notNull().default(200),
    corridorStops: jsonb('corridor_stops').$type<string[]>().default([]),
    isRecurringWeekly: boolean('is_recurring_weekly').notNull().default(false),
    recurringDays: jsonb('recurring_days').$type<string[]>().default([]),
    estimatedFuelSavedNpr: integer('estimated_fuel_saved_npr').notNull().default(0),
    status: text('status').notNull().default('scheduled'), // 'scheduled' | 'outbound' | 'returning' | 'completed' | 'cancelled'
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('vehicle_routes_return_idx').on(table.returnOriginCity, table.returnDestinationCity),
    index('vehicle_routes_status_idx').on(table.status),
    index('vehicle_routes_operator_idx').on(table.operatorId),
  ]
);

// 7. Cargo Requests
export const cargoRequests = pgTable(
  'cargo_requests',
  {
    id: serial('id').primaryKey(),
    customerId: integer('customer_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    category: text('category').notNull(), // 'agricultural_produce' | 'fruits_vegetables' | 'construction_materials' | 'furniture' | 'electronics' | 'retail_inventory' | 'industrial_goods' | 'household_goods' | 'other'
    pickupCity: text('pickup_city').notNull(),
    deliveryCity: text('delivery_city').notNull(),
    pickupAddress: text('pickup_address').default(''),
    deliveryAddress: text('delivery_address').default(''),
    weightKg: integer('weight_kg').notNull(),
    volumeM3: doublePrecision('volume_m3').notNull().default(4),
    packageCount: integer('package_count').notNull().default(10),
    lengthCm: integer('length_cm').notNull().default(120),
    widthCm: integer('width_cm').notNull().default(100),
    heightCm: integer('height_cm').notNull().default(100),
    pickupDate: text('pickup_date').notNull(), // YYYY-MM-DD
    deliveryDeadline: text('delivery_deadline').notNull(), // YYYY-MM-DD
    budgetNpr: integer('budget_npr').notNull(),
    isFragile: boolean('is_fragile').notNull().default(false),
    isPerishable: boolean('is_perishable').notNull().default(false),
    requiresRefrigeration: boolean('requires_refrigeration').notNull().default(false),
    specialHandling: text('special_handling').default(''),
    status: text('status').notNull().default('open'), // 'open' | 'matched' | 'booked' | 'in_transit' | 'completed' | 'cancelled' | 'removed'
    moderationNotes: text('moderation_notes').default(''),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('cargo_requests_cities_idx').on(table.pickupCity, table.deliveryCity),
    index('cargo_requests_status_idx').on(table.status),
    index('cargo_requests_customer_idx').on(table.customerId),
  ]
);

// 8. Cargo Images
export const cargoImages = pgTable('cargo_images', {
  id: serial('id').primaryKey(),
  cargoRequestId: integer('cargo_request_id')
    .references(() => cargoRequests.id, { onDelete: 'cascade' })
    .notNull(),
  imageUrl: text('image_url').notNull(),
  caption: text('caption').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 9. Bookings
export const bookings = pgTable(
  'bookings',
  {
    id: serial('id').primaryKey(),
    bookingCode: text('booking_code').notNull().unique(),
    cargoRequestId: integer('cargo_request_id')
      .references(() => cargoRequests.id, { onDelete: 'cascade' })
      .notNull(),
    vehicleRouteId: integer('vehicle_route_id')
      .references(() => vehicleRoutes.id, { onDelete: 'cascade' })
      .notNull(),
    vehicleId: integer('vehicle_id')
      .references(() => vehicles.id, { onDelete: 'cascade' })
      .notNull(),
    customerId: integer('customer_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    operatorId: integer('operator_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    bookedWeightKg: integer('booked_weight_kg').notNull(),
    estimatedPriceNpr: integer('estimated_price_npr').notNull(),
    customerOfferNpr: integer('customer_offer_npr').notNull(),
    agreedPriceNpr: integer('agreed_price_npr').notNull(),
    matchScore: integer('match_score').notNull().default(0),
    matchSummary: text('match_summary').default(''),
    status: text('status').notNull().default('pending'), // 'pending' | 'negotiating' | 'confirmed' | 'pickup_scheduled' | 'picked_up' | 'in_transit' | 'delivered' | 'completed' | 'cancelled' | 'disputed'
    pickupOtp: text('pickup_otp').default(''),
    deliveryOtp: text('delivery_otp').default(''),
    preferredGateway: text('preferred_gateway').notNull().default('cash_on_delivery'),
    notes: text('notes').default(''),
    isDemo: boolean('is_demo').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('bookings_customer_idx').on(table.customerId),
    index('bookings_operator_idx').on(table.operatorId),
    index('bookings_route_idx').on(table.vehicleRouteId),
    index('bookings_status_idx').on(table.status),
  ]
);

// 10. Booking Negotiations
export const bookingNegotiations = pgTable('booking_negotiations', {
  id: serial('id').primaryKey(),
  bookingId: integer('booking_id')
    .references(() => bookings.id, { onDelete: 'cascade' })
    .notNull(),
  senderId: integer('sender_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  senderRole: text('sender_role').notNull(),
  proposedPriceNpr: integer('proposed_price_npr').notNull(),
  message: text('message').default(''),
  action: text('action').notNull(), // 'offer' | 'counter' | 'accept' | 'reject'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 11. Shipments
export const shipments = pgTable('shipments', {
  id: serial('id').primaryKey(),
  bookingId: integer('booking_id')
    .references(() => bookings.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  trackingNumber: text('tracking_number').notNull().unique(),
  vehicleId: integer('vehicle_id')
    .references(() => vehicles.id, { onDelete: 'cascade' })
    .notNull(),
  currentStatus: text('current_status').notNull().default('pickup_scheduled'),
  lastReportedCity: text('last_reported_city').notNull(),
  lastReportedLat: doublePrecision('last_reported_lat').notNull(),
  lastReportedLng: doublePrecision('last_reported_lng').notNull(),
  locationSource: text('location_source').notNull().default('manual_driver'), // 'manual_driver' | 'gps_hardware' | 'phone_gps'
  pickupPhotoUrl: text('pickup_photo_url').default(''),
  deliveryPhotoUrl: text('delivery_photo_url').default(''),
  driverGpsLat: doublePrecision('driver_gps_lat'),
  driverGpsLng: doublePrecision('driver_gps_lng'),
  isDelayed: boolean('is_delayed').notNull().default(false),
  estimatedDeliveryAt: text('estimated_delivery_at').notNull(),
  deliveredAt: timestamp('delivered_at'),
  confirmedByCustomerAt: timestamp('confirmed_by_customer_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 12. Shipment Updates
export const shipmentUpdates = pgTable('shipment_updates', {
  id: serial('id').primaryKey(),
  shipmentId: integer('shipment_id')
    .references(() => shipments.id, { onDelete: 'cascade' })
    .notNull(),
  updatedBy: integer('updated_by')
    .references(() => users.id)
    .notNull(),
  status: text('status').notNull(),
  locationName: text('location_name').notNull(),
  lat: doublePrecision('lat').notNull(),
  lng: doublePrecision('lng').notNull(),
  sourceType: text('source_type').notNull().default('manual_driver'), // 'manual_driver' | 'gps_hardware'
  notes: text('notes').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 13. Payments
export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  bookingId: integer('booking_id')
    .references(() => bookings.id, { onDelete: 'cascade' })
    .notNull(),
  payerId: integer('payer_id')
    .references(() => users.id)
    .notNull(),
  payeeId: integer('payee_id')
    .references(() => users.id)
    .notNull(),
  amountNpr: integer('amount_npr').notNull(),
  platformFeeNpr: integer('platform_fee_npr').notNull(),
  netOperatorNpr: integer('net_operator_npr').notNull(),
  gateway: text('gateway').notNull().default('cash_on_delivery'), // 'esewa' | 'khalti' | 'fonepay' | 'cash_on_delivery' | 'bank_transfer'
  gatewayStatus: text('gateway_status').notNull().default('pending_settlement'), // 'awaiting_gateway_credentials' | 'pending_settlement' | 'cod_recorded'
  escrowStatus: text('escrow_status').notNull().default('pending'), // 'pending' | 'held_in_escrow' | 'released'
  referenceNote: text('reference_note').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 14. Reviews
export const reviews = pgTable('reviews', {
  id: serial('id').primaryKey(),
  bookingId: integer('booking_id')
    .references(() => bookings.id, { onDelete: 'cascade' })
    .notNull(),
  reviewerId: integer('reviewer_id')
    .references(() => users.id)
    .notNull(),
  revieweeId: integer('reviewee_id')
    .references(() => users.id)
    .notNull(),
  reviewerRole: text('reviewer_role').notNull(),
  rating: integer('rating').notNull(),
  comment: text('comment').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 15. Notifications
export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    message: text('message').notNull(),
    type: text('type').notNull().default('system'), // 'booking' | 'negotiation' | 'shipment' | 'verification' | 'system'
    relatedId: integer('related_id'),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('notifications_user_idx').on(table.userId, table.isRead),
  ]
);

// 16. Disputes
export const disputes = pgTable('disputes', {
  id: serial('id').primaryKey(),
  bookingId: integer('booking_id')
    .references(() => bookings.id, { onDelete: 'cascade' })
    .notNull(),
  raisedBy: integer('raised_by')
    .references(() => users.id)
    .notNull(),
  againstUserId: integer('against_user_id')
    .references(() => users.id)
    .notNull(),
  reason: text('reason').notNull(),
  description: text('description').notNull(),
  status: text('status').notNull().default('open'), // 'open' | 'under_review' | 'resolved' | 'closed'
  resolutionNotes: text('resolution_notes').default(''),
  resolvedBy: integer('resolved_by').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  resolvedAt: timestamp('resolved_at'),
});

// 17. In-App Chat Conversations
export const conversations = pgTable(
  'conversations',
  {
    id: serial('id').primaryKey(),
    participantOneId: integer('participant_one_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    participantTwoId: integer('participant_two_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    vehicleRouteId: integer('vehicle_route_id').references(() => vehicleRoutes.id, { onDelete: 'set null' }),
    cargoRequestId: integer('cargo_request_id').references(() => cargoRequests.id, { onDelete: 'set null' }),
    bookingId: integer('booking_id').references(() => bookings.id, { onDelete: 'set null' }),
    subject: text('subject').notNull(),
    lastMessagePreview: text('last_message_preview').default(''),
    lastMessageAt: timestamp('last_message_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('conversations_p1_idx').on(table.participantOneId),
    index('conversations_p2_idx').on(table.participantTwoId),
    index('conversations_booking_idx').on(table.bookingId),
  ]
);

// 18. In-App Chat Messages
export const messages = pgTable(
  'messages',
  {
    id: serial('id').primaryKey(),
    conversationId: integer('conversation_id')
      .references(() => conversations.id, { onDelete: 'cascade' })
      .notNull(),
    senderId: integer('sender_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    body: text('body').notNull(),
    proposedPriceNpr: integer('proposed_price_npr'),
    isRead: boolean('is_read').notNull().default(false),
    readAt: timestamp('read_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('messages_conv_idx').on(table.conversationId, table.createdAt),
    index('messages_unread_idx').on(table.conversationId, table.isRead),
  ]
);

// 19. Reports (Cargo Listings & Accounts Moderation)
export const cargoReports = pgTable('cargo_reports', {
  id: serial('id').primaryKey(),
  reporterId: integer('reporter_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  targetType: text('target_type').notNull(), // 'cargo' | 'user' | 'vehicle'
  cargoRequestId: integer('cargo_request_id').references(() => cargoRequests.id, { onDelete: 'cascade' }),
  reportedUserId: integer('reported_user_id').references(() => users.id, { onDelete: 'cascade' }),
  reason: text('reason').notNull(),
  details: text('details').default(''),
  status: text('status').notNull().default('open'), // 'open' | 'investigating' | 'resolved' | 'dismissed'
  adminNotes: text('admin_notes').default(''),
  reviewedBy: integer('reviewed_by').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  resolvedAt: timestamp('resolved_at'),
});

// 20. Admin Broadcast Announcements
export const adminAnnouncements = pgTable('admin_announcements', {
  id: serial('id').primaryKey(),
  adminId: integer('admin_id')
    .references(() => users.id)
    .notNull(),
  audience: text('audience').notNull().default('all'), // 'all' | 'customer' | 'operator' | 'single'
  targetUserId: integer('target_user_id').references(() => users.id),
  title: text('title').notNull(),
  message: text('message').notNull(),
  recipientsCount: integer('recipients_count').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 21. Admin Separate Passcode Credentials
export const adminCredentials = pgTable('admin_credentials', {
  id: serial('id').primaryKey(),
  keyName: text('key_name').notNull().unique(),
  passcodeHash: text('passcode_hash').notNull(),
  updatedBy: integer('updated_by').references(() => users.id),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Relations
export const usersRelations = relations(users, ({ one, many }) => ({
  profile: one(userProfiles, {
    fields: [users.id],
    references: [userProfiles.userId],
  }),
  company: one(transportCompanies, {
    fields: [users.id],
    references: [transportCompanies.userId],
  }),
  vehicles: many(vehicles),
  cargoRequests: many(cargoRequests),
  notifications: many(notifications),
}));

export const transportCompaniesRelations = relations(transportCompanies, ({ one, many }) => ({
  owner: one(users, {
    fields: [transportCompanies.userId],
    references: [users.id],
  }),
  vehicles: many(vehicles),
}));

export const vehiclesRelations = relations(vehicles, ({ one, many }) => ({
  operator: one(users, {
    fields: [vehicles.operatorId],
    references: [users.id],
  }),
  company: one(transportCompanies, {
    fields: [vehicles.companyId],
    references: [transportCompanies.id],
  }),
  documents: many(vehicleDocuments),
  routes: many(vehicleRoutes),
}));

export const vehicleRoutesRelations = relations(vehicleRoutes, ({ one, many }) => ({
  vehicle: one(vehicles, {
    fields: [vehicleRoutes.vehicleId],
    references: [vehicles.id],
  }),
  operator: one(users, {
    fields: [vehicleRoutes.operatorId],
    references: [users.id],
  }),
  bookings: many(bookings),
}));

export const cargoRequestsRelations = relations(cargoRequests, ({ one, many }) => ({
  customer: one(users, {
    fields: [cargoRequests.customerId],
    references: [users.id],
  }),
  images: many(cargoImages),
  bookings: many(bookings),
}));

export const bookingsRelations = relations(bookings, ({ one, many }) => ({
  cargoRequest: one(cargoRequests, {
    fields: [bookings.cargoRequestId],
    references: [cargoRequests.id],
  }),
  vehicleRoute: one(vehicleRoutes, {
    fields: [bookings.vehicleRouteId],
    references: [vehicleRoutes.id],
  }),
  vehicle: one(vehicles, {
    fields: [bookings.vehicleId],
    references: [vehicles.id],
  }),
  customer: one(users, {
    fields: [bookings.customerId],
    references: [users.id],
  }),
  negotiations: many(bookingNegotiations),
  shipment: one(shipments, {
    fields: [bookings.id],
    references: [shipments.bookingId],
  }),
  payment: one(payments, {
    fields: [bookings.id],
    references: [payments.bookingId],
  }),
}));

export const shipmentsRelations = relations(shipments, ({ one, many }) => ({
  booking: one(bookings, {
    fields: [shipments.bookingId],
    references: [bookings.id],
  }),
  updates: many(shipmentUpdates),
}));
