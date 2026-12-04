# TN Digital Pass — Smart Bus Pass Management System

A full-stack civic transit pass platform for Tamil Nadu passengers and Transit Authority administrators, built with React, Vite, Tailwind CSS, Express, Socket.IO, PostgreSQL (Cloud SQL), Drizzle ORM, Firebase Authentication, Leaflet + OpenStreetMap, QR Code verification, jsPDF, Nodemailer, and Razorpay Test Mode.

## Architecture Overview

- **Frontend**: React 19, Vite, TypeScript, Tailwind CSS v4, React Router DOM, Axios, Recharts, Leaflet, jsPDF, Lucide React.
- **Backend**: Node.js, Express.js, Socket.IO, Helmet, CORS, Express Rate Limit, bcryptjs, JWT, Zod.
- **Database**: PostgreSQL (Cloud SQL) managed via Drizzle ORM (`src/db/schema.ts`, `src/db/index.ts`).
- **Authentication**:
  - Google Sign-In via Firebase Auth (`src/lib/firebase.ts`, `src/lib/firebase-admin.ts`).
  - Email/Password registration & login with bcrypt hashing, 6-digit email OTP verification, and password reset.
  - Role-based access control (`USER` and `ADMIN`) enforced on all protected backend routes.

## Database Tables (PostgreSQL)

- `users`, `passenger_profiles`, `otp_verifications`
- `bus_routes`, `buses`
- `pass_applications`, `digital_passes`, `payments`
- `notifications`, `sos_alerts`, `announcements`
- `rewards`, `reward_transactions`

## Local Setup & Installation

1. **Install dependencies**:
   ```bash
   npm install
   ```
2. **Configure environment variables**:
   Copy `.env.example` to `.env` and populate `SQL_HOST`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD`, `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`, `JWT_SECRET`, and optional credentials (`SMTP_*`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`).
3. **Push schema to PostgreSQL**:
   ```bash
   npx drizzle-kit push --config=src/db/drizzle.config.ts
   ```
4. **Run development server** (port `3000`):
   ```bash
   npm run dev
   ```
5. **Production build & start**:
   ```bash
   npm run build
   npm start
   ```

## External Credentials & Hardware Notes

- **Email OTP (Nodemailer)**: When `SMTP_HOST`, `SMTP_USER`, and `SMTP_PASS` are configured, OTPs are delivered by email. When unset, the server hashes the OTP in PostgreSQL and provides an in-app preview code for testing.
- **Razorpay Payments**: When `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` are configured, live Razorpay Test Checkout opens. When unset, a server-signed HMAC-SHA256 Razorpay Test Sandbox mode verifies orders without storing card/CVV/UPI data.
- **Live Bus GPS Tracking**: Buses initialize with clearly labeled `DEMO` corridor coordinates until a driver/conductor device broadcasts real GPS coordinates via the **Share Driver/Conductor GPS** control or `POST /api/tracking/update-gps`.
- **SOS Emergency**: Transmits alerts with GPS coordinates via Socket.IO and PostgreSQL directly to the Admin SOS Queue (does not claim automated external police/ambulance dispatch).

## REST API Summary

- `POST /api/auth/register`, `POST /api/auth/verify-otp`, `POST /api/auth/login`, `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`, `GET /api/auth/me`, `POST /api/auth/logout`
- `GET /api/user/dashboard`, `GET /api/user/profile`, `PUT /api/user/profile`, `PUT /api/user/password`
- `GET /api/routes`, `GET /api/routes/calculate-fare`
- `POST /api/applications`, `GET /api/applications/my`
- `GET /api/passes/my`, `GET /api/passes/verify/:passCode` (Public Conductor Verification)
- `POST /api/payments/create-order`, `POST /api/payments/verify`, `POST /api/payments/sandbox-authorize`, `POST /api/payments/webhook`, `GET /api/payments/wallet`
- `GET /api/tracking/buses`, `POST /api/tracking/update-gps`
- `POST /api/sos`, `GET /api/sos/my`
- `GET /api/community/news`, `GET /api/community/rewards`, `POST /api/community/rewards/claim`
- `GET /api/admin/*` (Protected by `requireAuth` + `requireAdmin`)
