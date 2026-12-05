import { count, eq } from 'drizzle-orm';
import { db } from './index.ts';
import {
  adminAnnouncements,
  bookingNegotiations,
  bookings,
  cargoImages,
  cargoReports,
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
} from './schema.ts';

let seedPromise: Promise<void> | null = null;

export async function ensureSeedData(): Promise<void> {
  if (seedPromise) return seedPromise;

  seedPromise = (async () => {
    try {
      const [{ value: existingVehicles }] = await db.select({ value: count() }).from(vehicles);
      if (Number(existingVehicles) > 0) {
        const [{ value: existingConvs }] = await db.select({ value: count() }).from(conversations);
        if (Number(existingConvs) === 0) {
          const [demoBooking] = await db
            .select()
            .from(bookings)
            .where(eq(bookings.bookingCode, 'BKH-2083-1042'))
            .limit(1);
          if (demoBooking) {
            const [conv] = await db
              .insert(conversations)
              .values({
                participantOneId: Math.min(demoBooking.customerId, demoBooking.operatorId),
                participantTwoId: Math.max(demoBooking.customerId, demoBooking.operatorId),
                bookingId: demoBooking.id,
                vehicleRouteId: demoBooking.vehicleRouteId,
                cargoRequestId: demoBooking.cargoRequestId,
                subject: `${demoBooking.bookingCode} · Chitwan → Kathmandu`,
                lastMessagePreview: 'Driver is crossing Mugling bridge now; Kuleshwor ETA 16:30.',
                lastMessageAt: new Date(),
              })
              .returning();
            await db.insert(messages).values([
              {
                conversationId: conv.id,
                senderId: demoBooking.customerId,
                body: 'Namaste Ramesh ji, please confirm Narayangadh dock pickup time for the 38 cartons.',
                isRead: true,
                readAt: new Date(),
              },
              {
                conversationId: conv.id,
                senderId: demoBooking.operatorId,
                body: 'Driver is crossing Mugling bridge now; Kuleshwor ETA 16:30.',
                isRead: false,
              },
            ]);
          }
          const [{ value: existingReports }] = await db.select({ value: count() }).from(cargoReports);
          if (Number(existingReports) === 0) {
            const [openCargo] = await db.select().from(cargoRequests).where(eq(cargoRequests.status, 'open')).limit(1);
            const [opUser] = await db.select().from(users).where(eq(users.role, 'operator')).limit(1);
            if (openCargo && opUser) {
              await db.insert(cargoReports).values({
                reporterId: opUser.id,
                targetType: 'cargo',
                cargoRequestId: openCargo.id,
                reportedUserId: openCargo.customerId,
                reason: 'Verify Pallet Packaging Compliance (Sample Report)',
                details: 'Demonstration moderation report to verify pallet shrink-wrap weight declaration.',
                status: 'open',
              });
            }
          }
        }
        // Backfill OTPs, escrow status, and route deadhead savings on existing seeded demo rows
        const [existingDemoBooking] = await db
          .select()
          .from(bookings)
          .where(eq(bookings.bookingCode, 'BKH-2083-1042'))
          .limit(1);
        if (existingDemoBooking && !existingDemoBooking.pickupOtp) {
          await db
            .update(bookings)
            .set({ pickupOtp: '4821', deliveryOtp: '7394', preferredGateway: 'esewa' })
            .where(eq(bookings.id, existingDemoBooking.id));
          await db
            .update(payments)
            .set({ escrowStatus: 'held_in_escrow', gateway: 'esewa' })
            .where(eq(payments.bookingId, existingDemoBooking.id));
        }
        return;
      }

      console.log('Seeding Dobato Nepal demonstration data...');

      // 1. Seed clearly labeled Demo Users
      const demoUsers = await db
        .insert(users)
        .values([
          {
            uid: 'demo-operator-himalayan',
            email: 'demo.operator1@dobato.np',
            fullName: 'Ramesh Adhikari (Demo Operator)',
            phone: '+9779841234567',
            role: 'operator',
            preferredLanguage: 'en',
            isVerified: true,
            isDemo: true,
          },
          {
            uid: 'demo-operator-gandaki',
            email: 'demo.operator2@dobato.np',
            fullName: 'Sita Gurung (Demo Cold-Chain Operator)',
            phone: '+9779856011223',
            role: 'operator',
            preferredLanguage: 'en',
            isVerified: true,
            isDemo: true,
          },
          {
            uid: 'demo-customer-farmer',
            email: 'demo.farmer@dobato.np',
            fullName: 'Bikram Thakali (Demo Agro Farmer)',
            phone: '+9779803456789',
            role: 'customer',
            preferredLanguage: 'en',
            isVerified: true,
            isDemo: true,
          },
          {
            uid: 'demo-customer-wholesaler',
            email: 'demo.wholesaler@dobato.np',
            fullName: 'Sunita Shrestha (Demo Wholesaler)',
            phone: '+9779818765432',
            role: 'customer',
            preferredLanguage: 'en',
            isVerified: true,
            isDemo: true,
          },
        ])
        .returning();

      const [op1, op2, cust1, cust2] = demoUsers;

      // 2. User Profiles
      await db.insert(userProfiles).values([
        {
          userId: cust1.id,
          profileType: 'farmer',
          businessName: 'Mustang & Pokhara Fresh Produce Cooperative (Demo)',
          district: 'Kaski',
          city: 'Pokhara',
          address: 'Lakeside Agro Collection Center, Ward 6',
          savedRoutes: [
            { origin: 'Pokhara', destination: 'Kathmandu' },
            { origin: 'Pokhara', destination: 'Butwal' },
          ],
        },
        {
          userId: cust2.id,
          profileType: 'business',
          businessName: 'Narayani Retail Distributors (Demo)',
          district: 'Chitwan',
          city: 'Chitwan',
          address: 'Pulchowk Wholesale Yard, Bharatpur',
          panVatNumber: '604829104',
          savedRoutes: [{ origin: 'Chitwan', destination: 'Kathmandu' }],
        },
      ]);

      // 3. Transport Companies
      const companies = await db
        .insert(transportCompanies)
        .values([
          {
            userId: op1.id,
            companyName: 'Himalayan Freight Carriers Pvt. Ltd. (Demo)',
            registrationNumber: 'REG-KTM-2079-4412',
            panNumber: '302918475',
            headquartersCity: 'Kathmandu',
            contactPhone: '+9779841234567',
            verificationStatus: 'verified',
            verifiedAt: new Date(),
            totalEarningsNpr: 142500,
            ratingAvg: 4.8,
            totalReviews: 14,
            isDemo: true,
          },
          {
            userId: op2.id,
            companyName: 'Gandaki Cold-Chain & Agro Logistics (Demo)',
            registrationNumber: 'REG-PKR-2080-1198',
            panNumber: '309481203',
            headquartersCity: 'Pokhara',
            contactPhone: '+9779856011223',
            verificationStatus: 'verified',
            verifiedAt: new Date(),
            totalEarningsNpr: 96000,
            ratingAvg: 4.9,
            totalReviews: 9,
            isDemo: true,
          },
        ])
        .returning();

      const [comp1, comp2] = companies;

      // 4. Vehicles (Using generated assets)
      const seededVehicles = await db
        .insert(vehicles)
        .values([
          {
            operatorId: op1.id,
            companyId: comp1.id,
            registrationNumber: 'BA 2 KHA 4821',
            vehicleType: 'medium_truck',
            makeModel: 'Isuzu NPR 75 Medium Cargo',
            maxCapacityKg: 5000,
            availableCapacityKg: 3000,
            lengthCm: 520,
            widthCm: 210,
            heightCm: 210,
            volumeM3: 22.9,
            photoUrl: '/src/assets/images/vehicle_medium_cargo_1796460406581.jpg',
            approvalStatus: 'approved',
            isRefrigerated: false,
            handlesFragile: true,
            handlesAgricultural: true,
            currentCity: 'Pokhara',
            ratingAvg: 4.8,
            isDemo: true,
          },
          {
            operatorId: op2.id,
            companyId: comp2.id,
            registrationNumber: 'GA 1 KHA 2904',
            vehicleType: 'refrigerated',
            makeModel: 'Tata Ultra Cold-Chain Reefer',
            maxCapacityKg: 4000,
            availableCapacityKg: 4000,
            lengthCm: 480,
            widthCm: 205,
            heightCm: 200,
            volumeM3: 19.6,
            photoUrl: '/src/assets/images/vehicle_refrigerated_van_1796460405614.jpg',
            approvalStatus: 'approved',
            isRefrigerated: true,
            handlesFragile: true,
            handlesAgricultural: true,
            currentCity: 'Pokhara',
            ratingAvg: 4.9,
            isDemo: true,
          },
          {
            operatorId: op1.id,
            companyId: comp1.id,
            registrationNumber: 'PR 2-03-001 KHA 1456',
            vehicleType: 'pickup',
            makeModel: 'Mahindra Bolero Pik-Up Agro',
            maxCapacityKg: 1500,
            availableCapacityKg: 1500,
            lengthCm: 310,
            widthCm: 175,
            heightCm: 155,
            volumeM3: 8.4,
            photoUrl: '/src/assets/images/vehicle_pickup_mini_1796460405588.jpg',
            approvalStatus: 'approved',
            isRefrigerated: false,
            handlesFragile: true,
            handlesAgricultural: true,
            currentCity: 'Chitwan',
            ratingAvg: 4.7,
            isDemo: true,
          },
          {
            operatorId: op1.id,
            companyId: comp1.id,
            registrationNumber: 'NA 5 KHA 8832',
            vehicleType: 'container',
            makeModel: 'Ashok Leyland Ecomet 1215 Container',
            maxCapacityKg: 8000,
            availableCapacityKg: 6200,
            lengthCm: 640,
            widthCm: 225,
            heightCm: 220,
            volumeM3: 31.6,
            photoUrl: '/src/assets/images/vehicle_medium_cargo_1796460406581.jpg',
            approvalStatus: 'approved',
            isRefrigerated: false,
            handlesFragile: true,
            handlesAgricultural: false,
            currentCity: 'Biratnagar',
            ratingAvg: 4.6,
            isDemo: true,
          },
          {
            operatorId: op2.id,
            companyId: comp2.id,
            registrationNumber: 'LU 1 KHA 5519',
            vehicleType: 'agricultural',
            makeModel: 'Eicher Pro 2059 Agro Carrier',
            maxCapacityKg: 3500,
            availableCapacityKg: 3500,
            lengthCm: 430,
            widthCm: 195,
            heightCm: 185,
            volumeM3: 15.5,
            photoUrl: '/src/assets/images/vehicle_pickup_mini_1796460405588.jpg',
            approvalStatus: 'pending',
            isRefrigerated: false,
            handlesFragile: false,
            handlesAgricultural: true,
            currentCity: 'Butwal',
            ratingAvg: 4.5,
            isDemo: true,
          },
        ])
        .returning();

      const [v1, v2, v3, v4, v5] = seededVehicles;

      // 5. Vehicle Documents
      await db.insert(vehicleDocuments).values([
        {
          vehicleId: v1.id,
          docType: 'bluebook',
          documentNumber: 'BB-KTM-984122',
          fileName: 'ba2kha4821_bluebook.pdf',
          status: 'verified',
        },
        {
          vehicleId: v1.id,
          docType: 'route_permit',
          documentNumber: 'RP-PRITHVI-2083',
          fileName: 'ba2kha4821_prithvi_permit.pdf',
          status: 'verified',
        },
        {
          vehicleId: v2.id,
          docType: 'bluebook',
          documentNumber: 'BB-PKR-220481',
          fileName: 'ga1kha2904_bluebook.pdf',
          status: 'verified',
        },
        {
          vehicleId: v5.id,
          docType: 'bluebook',
          documentNumber: 'BB-LUM-773109',
          fileName: 'lu1kha5519_bluebook.pdf',
          status: 'pending',
        },
      ]);

      // 6. Vehicle Routes (including exact Kathmandu -> Pokhara -> Kathmandu Dec 8 return scenario)
      const seededRoutes = await db
        .insert(vehicleRoutes)
        .values([
          {
            vehicleId: v1.id,
            operatorId: op1.id,
            originCity: 'Kathmandu',
            destinationCity: 'Pokhara',
            returnOriginCity: 'Pokhara',
            returnDestinationCity: 'Kathmandu',
            outboundDepartureDate: '2026-12-06',
            returnDepartureDate: '2026-12-08',
            estimatedArrivalDate: '2026-12-09',
            availableReturnCapacityKg: 3000,
            pricingModel: 'per_kg',
            ratePerKgNpr: 8,
            fixedPriceNpr: 22000,
            minPriceNpr: 4500,
            minBookingKg: 300,
            isNegotiable: true,
            routeDistanceKm: 205,
            corridorStops: ['Pokhara', 'Mugling', 'Kathmandu'],
            isRecurringWeekly: true,
            recurringDays: ['Sun', 'Wed'],
            estimatedFuelSavedNpr: 3840,
            status: 'scheduled',
            isDemo: true,
          },
          {
            vehicleId: v2.id,
            operatorId: op2.id,
            originCity: 'Kathmandu',
            destinationCity: 'Pokhara',
            returnOriginCity: 'Pokhara',
            returnDestinationCity: 'Kathmandu',
            outboundDepartureDate: '2026-12-07',
            returnDepartureDate: '2026-12-08',
            estimatedArrivalDate: '2026-12-09',
            availableReturnCapacityKg: 4000,
            pricingModel: 'per_kg',
            ratePerKgNpr: 10,
            fixedPriceNpr: 34000,
            minPriceNpr: 6000,
            minBookingKg: 400,
            isNegotiable: true,
            routeDistanceKm: 205,
            status: 'scheduled',
            isDemo: true,
          },
          {
            vehicleId: v3.id,
            operatorId: op1.id,
            originCity: 'Kathmandu',
            destinationCity: 'Chitwan',
            returnOriginCity: 'Chitwan',
            returnDestinationCity: 'Kathmandu',
            outboundDepartureDate: '2026-12-06',
            returnDepartureDate: '2026-12-07',
            estimatedArrivalDate: '2026-12-08',
            availableReturnCapacityKg: 1500,
            pricingModel: 'per_kg',
            ratePerKgNpr: 7,
            fixedPriceNpr: 10500,
            minPriceNpr: 2800,
            minBookingKg: 200,
            isNegotiable: true,
            routeDistanceKm: 162,
            corridorStops: ['Chitwan', 'Mugling', 'Kathmandu'],
            isRecurringWeekly: true,
            recurringDays: ['Mon', 'Thu'],
            estimatedFuelSavedNpr: 1760,
            status: 'returning',
            isDemo: true,
          },
          {
            vehicleId: v4.id,
            operatorId: op1.id,
            originCity: 'Kathmandu',
            destinationCity: 'Biratnagar',
            returnOriginCity: 'Biratnagar',
            returnDestinationCity: 'Kathmandu',
            outboundDepartureDate: '2026-12-06',
            returnDepartureDate: '2026-12-09',
            estimatedArrivalDate: '2026-12-10',
            availableReturnCapacityKg: 6200,
            pricingModel: 'per_kg',
            ratePerKgNpr: 11,
            fixedPriceNpr: 62000,
            minPriceNpr: 12000,
            minBookingKg: 500,
            isNegotiable: true,
            routeDistanceKm: 398,
            status: 'outbound',
            isDemo: true,
          },
          {
            vehicleId: v5.id,
            operatorId: op2.id,
            originCity: 'Pokhara',
            destinationCity: 'Butwal',
            returnOriginCity: 'Butwal',
            returnDestinationCity: 'Pokhara',
            outboundDepartureDate: '2026-12-07',
            returnDepartureDate: '2026-12-10',
            estimatedArrivalDate: '2026-12-10',
            availableReturnCapacityKg: 3500,
            pricingModel: 'fixed',
            ratePerKgNpr: 6,
            fixedPriceNpr: 18500,
            minPriceNpr: 14000,
            minBookingKg: 500,
            isNegotiable: true,
            routeDistanceKm: 158,
            status: 'scheduled',
            isDemo: true,
          },
        ])
        .returning();

      const [r1, , r3] = seededRoutes;

      // 7. Cargo Requests (including Mustang Apples 1,500 kg Pokhara -> Kathmandu)
      const seededCargo = await db
        .insert(cargoRequests)
        .values([
          {
            customerId: cust1.id,
            title: 'Mustang Fresh Apples (60 Ventilated Crates)',
            category: 'fruits_vegetables',
            pickupCity: 'Pokhara',
            deliveryCity: 'Kathmandu',
            pickupAddress: 'Prithvi Chowk Agro Collection Yard, Pokhara',
            deliveryAddress: 'Kalimati Fruits & Vegetable Wholesale Market, Kathmandu',
            weightKg: 1500,
            volumeM3: 6.5,
            packageCount: 60,
            lengthCm: 200,
            widthCm: 150,
            heightCm: 140,
            pickupDate: '2026-12-08',
            deliveryDeadline: '2026-12-09',
            budgetNpr: 14500,
            isFragile: true,
            isPerishable: true,
            requiresRefrigeration: false,
            specialHandling: 'Keep ventilated and shaded; stack max 4 crates high.',
            status: 'open',
            isDemo: true,
          },
          {
            customerId: cust2.id,
            title: 'Chitwan Organic Mustard Oil & Lentils',
            category: 'agricultural_produce',
            pickupCity: 'Chitwan',
            deliveryCity: 'Kathmandu',
            pickupAddress: 'Narayangadh Agro Mill, Bharatpur',
            deliveryAddress: 'Kuleshwor Wholesale Depot, Kathmandu',
            weightKg: 950,
            volumeM3: 3.8,
            packageCount: 38,
            lengthCm: 160,
            widthCm: 120,
            heightCm: 120,
            pickupDate: '2026-12-07',
            deliveryDeadline: '2026-12-08',
            budgetNpr: 8200,
            isFragile: false,
            isPerishable: false,
            requiresRefrigeration: false,
            specialHandling: 'Keep cartons dry with tarpaulin cover.',
            status: 'in_transit',
            isDemo: true,
          },
          {
            customerId: cust2.id,
            title: 'Retail Packaging & FMCG Pallets',
            category: 'retail_inventory',
            pickupCity: 'Biratnagar',
            deliveryCity: 'Kathmandu',
            pickupAddress: 'Duhabi Industrial Corridor Gate 4',
            deliveryAddress: 'Balaju Distribution Warehouse, Kathmandu',
            weightKg: 2400,
            volumeM3: 11.2,
            packageCount: 48,
            lengthCm: 240,
            widthCm: 160,
            heightCm: 160,
            pickupDate: '2026-12-09',
            deliveryDeadline: '2026-12-10',
            budgetNpr: 28000,
            isFragile: false,
            isPerishable: false,
            requiresRefrigeration: false,
            specialHandling: 'Closed body container preferred for weather protection.',
            status: 'open',
            isDemo: true,
          },
        ])
        .returning();

      const [c1, c2, c3] = seededCargo;

      await db.insert(cargoImages).values([
        {
          cargoRequestId: c1.id,
          imageUrl: '/src/assets/images/cargo_mustang_apples_1796460405794.jpg',
          caption: 'Packed Mustang apples in ventilated wooden crates',
        },
        {
          cargoRequestId: c3.id,
          imageUrl: '/src/assets/images/cargo_retail_pallets_1796460406439.jpg',
          caption: 'Shrink-wrapped retail inventory pallets at loading dock',
        },
      ]);

      // 8. Seed a live in-transit demo booking + shipment timeline + negotiation + payment + notification
      const [demoBooking] = await db
        .insert(bookings)
        .values({
          bookingCode: 'BKH-2083-1042',
          cargoRequestId: c2.id,
          vehicleRouteId: r3.id,
          vehicleId: v3.id,
          customerId: cust2.id,
          operatorId: op1.id,
          bookedWeightKg: 950,
          estimatedPriceNpr: 6650,
          customerOfferNpr: 7000,
          agreedPriceNpr: 7000,
          matchScore: 94,
          matchSummary:
            '94% Match — Your 950 kg cargo fits available return capacity on Chitwan → Kathmandu.',
          status: 'in_transit',
          pickupOtp: '4821',
          deliveryOtp: '7394',
          preferredGateway: 'esewa',
          notes: 'Pickup completed at Narayangadh Agro Mill.',
          isDemo: true,
        })
        .returning();

      await db.insert(bookingNegotiations).values([
        {
          bookingId: demoBooking.id,
          senderId: cust2.id,
          senderRole: 'customer',
          proposedPriceNpr: 7000,
          message: 'Offering NPR 7,000 for 950 kg pickup from Narayangadh to Kuleshwor.',
          action: 'offer',
        },
        {
          bookingId: demoBooking.id,
          senderId: op1.id,
          senderRole: 'operator',
          proposedPriceNpr: 7000,
          message: 'Accepted. Return pickup scheduled at 08:30 AM.',
          action: 'accept',
        },
      ]);

      const [demoShipment] = await db
        .insert(shipments)
        .values({
          bookingId: demoBooking.id,
          trackingNumber: 'TRK-NP-2083-1042',
          vehicleId: v3.id,
          currentStatus: 'in_transit',
          lastReportedCity: 'Mugling',
          lastReportedLat: 27.8548,
          lastReportedLng: 84.5608,
          locationSource: 'manual_driver',
          estimatedDeliveryAt: '2026-12-08',
        })
        .returning();

      await db.insert(shipmentUpdates).values([
        {
          shipmentId: demoShipment.id,
          updatedBy: op1.id,
          status: 'pickup_scheduled',
          locationName: 'Chitwan',
          lat: 27.6833,
          lng: 84.4333,
          sourceType: 'manual_driver',
          notes: 'Driver assigned for morning loading at Narayangadh.',
        },
        {
          shipmentId: demoShipment.id,
          updatedBy: op1.id,
          status: 'picked_up',
          locationName: 'Chitwan',
          lat: 27.6833,
          lng: 84.4333,
          sourceType: 'manual_driver',
          notes: '38 cartons loaded and tarpaulin secured.',
        },
        {
          shipmentId: demoShipment.id,
          updatedBy: op1.id,
          status: 'in_transit',
          locationName: 'Mugling',
          lat: 27.8548,
          lng: 84.5608,
          sourceType: 'manual_driver',
          notes: 'Crossed Mugling junction on Prithvi Highway toward Kathmandu.',
        },
      ]);

      await db.insert(payments).values({
        bookingId: demoBooking.id,
        payerId: cust2.id,
        payeeId: op1.id,
        amountNpr: 7000,
        platformFeeNpr: 350,
        netOperatorNpr: 6650,
        gateway: 'esewa',
        gatewayStatus: 'pending_settlement',
        escrowStatus: 'held_in_escrow',
        referenceNote: 'Escrow held via eSewa; released upon customer delivery confirmation.',
      });

      await db.insert(reviews).values({
        bookingId: demoBooking.id,
        reviewerId: cust2.id,
        revieweeId: op1.id,
        reviewerRole: 'customer',
        rating: 5,
        comment: 'Demonstration review: Prompt return pickup from Bharatpur and dry cargo delivery.',
      });

      await db.insert(notifications).values([
        {
          userId: op1.id,
          title: 'Compatible Return Cargo Found',
          message: `60 crates of Mustang Fresh Apples (1,500 kg) match your Pokhara → Kathmandu return leg (Route #${r1.id}).`,
          type: 'booking',
          relatedId: c1.id,
          isRead: false,
        },
      ]);

      await db.insert(disputes).values({
        bookingId: demoBooking.id,
        raisedBy: cust2.id,
        againstUserId: op1.id,
        reason: 'Sample Highway Delay Check (Demo)',
        description: 'Demonstration dispute record showing how administrators review and resolve highway delay reports.',
        status: 'resolved',
        resolutionNotes: 'Verified 2-hour roadwork delay near Malekhu; delivery completed intact.',
        resolvedAt: new Date(),
      });

      const [demoConv] = await db
        .insert(conversations)
        .values({
          participantOneId: cust2.id,
          participantTwoId: op1.id,
          bookingId: demoBooking.id,
          vehicleRouteId: r3.id,
          cargoRequestId: c2.id,
          subject: `${demoBooking.bookingCode} · Chitwan → Kathmandu`,
          lastMessagePreview: 'Driver is crossing Mugling bridge now; Kuleshwor ETA 16:30.',
          lastMessageAt: new Date(),
        })
        .returning();

      await db.insert(messages).values([
        {
          conversationId: demoConv.id,
          senderId: cust2.id,
          body: 'Namaste Ramesh ji, please confirm Narayangadh dock pickup time for the 38 cartons.',
          isRead: true,
          readAt: new Date(),
        },
        {
          conversationId: demoConv.id,
          senderId: op1.id,
          body: 'Namaste Sunita ji! Our pickup reached Narayangadh at 08:30 AM, cartons loaded and covered.',
          isRead: true,
          readAt: new Date(),
        },
        {
          conversationId: demoConv.id,
          senderId: op1.id,
          body: 'Driver is crossing Mugling bridge now; Kuleshwor ETA 16:30.',
          isRead: false,
        },
      ]);

      await db.insert(cargoReports).values({
        reporterId: op2.id,
        targetType: 'cargo',
        cargoRequestId: c3.id,
        reportedUserId: cust2.id,
        reason: 'Verify Pallet Packaging Compliance (Sample Report)',
        details: 'Demonstration moderation report to verify pallet shrink-wrap weight declaration.',
        status: 'open',
      });

      console.log('Dobato seed data created successfully.');
    } catch (err) {
      console.error('Seed error (will retry on next request if incomplete):', err);
      seedPromise = null;
    }
  })();

  return seedPromise;
}
