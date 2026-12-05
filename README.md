# दोबाटो Dobato — Shared-Capacity Backhaul Freight Marketplace for Nepal

**Turning empty return trucks into affordable, trackable cargo capacity across Nepal's highway corridors.**

---

## The Problem

Every day, commercial trucks deliver goods along Nepal's steep mountain and Terai corridors—**Kathmandu ↔ Pokhara**, **Chitwan**, **Biratnagar**, and **Butwal**—and frequently return empty (**deadhead backhauls**). Meanwhile, smallholder farmers, agro-cooperatives, and regional wholesalers struggle with fragmented phone-broker freight, opaque NPR pricing, zero live visibility, and unverified carriers.

## Our Solution

**Dobato (दोबाटो)** connects cargo owners with verified operators already running scheduled return trips or spare truck bed capacity along the same highway corridor—cutting deadhead fuel waste for transporters while lowering freight costs for shippers.

---

## Key Features

### 1. Corridor-Aware Backhaul Matching Engine
- Scores compatible return routes by **origin/destination**, **mid-route corridor stops** (*Mugling, Chitwan, Hetauda, Butwal, Itahari, Janakpur*), **available weight/volume**, **vehicle type** (including cold-chain/refrigerated), and **date windows**.
- Displays **estimated deadhead fuel savings (NPR)** and supports **recurring weekly schedules**.

### 2. Google Maps Live Highway Tracking & Driver Mode
- Interactive **Google Maps Platform** view (`LiveTruckMap`) showing corridor waypoints, highway stops, live heading, ETA, and approval status.
- **Minimalistic Driver Mode** for operators:
  - One-tap **Phone GPS** location sharing (`navigator.geolocation`).
  - Optional 4-digit **Handover PIN** check and **Proof of Delivery (POD) photo upload**.
  - **Offline Check-In Queue** (`localStorage`) that automatically syncs updates when mobile data returns in mountain pass dead zones.

### 3. Escrow Payments, Handover PINs & Freight Receipts
- Customers can lock agreed freight charges into **Dobato Escrow** (`eSewa`, `Khalti`, `ConnectIPS`, or `Cash on Delivery`) and automatically release funds upon confirmed delivery.
- **4-digit Pickup & Delivery Handover PINs** are generated upon booking acceptance and visible **only to the customer** until handover verification.
- Clean **Dobato Freight Receipt** modal summarizing corridor, pricing, escrow status, and verification PINs.

### 4. Real-Time In-App Chat & Price Negotiation
- **WebSocket-powered live messaging** backed by persistent Cloud SQL storage.
- Conversations link directly to bookings, cargo requests, or vehicle routes so shippers and operators can negotiate NPR rates, confirm pickup spots, and share updates with unread indicators and notifications.

### 5. Dedicated 10-Module Admin Control Panel
- Protected by **separate administrator authentication and session verification** (never accessible to normal customer/operator accounts):
  1. Platform Overview KPIs
  2. User Management (verify, suspend, deactivate)
  3. Vehicle & Operator Document Verification
  4. Cargo Listing Moderation
  5. Booking & Pricing Oversight
  6. Live Shipment Monitoring
  7. Reports & Dispute Resolution
  8. Corridor & Utilization Analytics
  9. Platform Broadcast Notifications
  10. Admin Roles & Permission Controls

### 6. Built for Nepal
- **Bilingual Toggle (`EN / नेपाली`)** across navigation, marketplace, cargo/route workflows, and tracking.
- **Dual Bikram Sambat (BS) & Gregorian Dates** (`formatDualDate`).
- **Highway Advisories** on active corridors (e.g., roadwork/monsoon cautions along Mugling–Pokhara and Narayangadh–Butwal).
- **iOS-Inspired Liquid Glass UI** with high-contrast WCAG-conscious typography and smooth `motion/react` transitions.

---

## Google & Full-Stack Architecture

| Layer | Technology |
| --- | --- |
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS v4, `motion/react`, Lucide Icons |
| **Maps & Geolocation** | Google Maps Platform (`@vis.gl/react-google-maps`) + Browser Geolocation API |
| **Authentication** | Firebase Authentication + Signed Role-Based Demo Sessions |
| **Backend & Real-Time** | Node.js, Express, WebSockets (`ws`), Zod validation |
| **Database** | Google Cloud SQL (PostgreSQL in `asia-south1`) + Drizzle ORM |

---

## Quick Demo Walkthrough

On launch, the **Role Entry Gate** lets judges test every persona immediately without manual account setup:

1. **Customer (`Shipper / Farmer`)**: Browse matched return trucks, post cargo, lock escrow, inspect private Pickup/Delivery PINs, chat with operators, and view receipts.
2. **Operator (`Transporter / Fleet`)**: Publish return routes with mid-route stops & weekly schedules, accept/counter booking offers, and switch to **Driver Mode** to share live GPS and upload proof photos.
3. **Admin (`Platform Console`)**: Enter any passcode in the demo prompt to inspect KYC verification queues, disputes, cargo moderation, live shipments, and broadcast alerts.

---

## Local Setup

### Prerequisites
- Node.js 20+
- Google Cloud SQL (PostgreSQL) connection configured
- Firebase & Google Maps Platform credentials configured

### Install & Run
```bash
npm install
npm run dev
