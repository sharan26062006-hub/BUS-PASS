import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  fullName: text('full_name').notNull(),
  email: text('email').notNull().unique(),
  phone: text('phone'),
  passwordHash: text('password_hash'),
  role: text('role').notNull().default('USER'),
  isVerified: boolean('is_verified').notNull().default(false),
  avatarUrl: text('avatar_url'),
  rewardPoints: integer('reward_points').notNull().default(50),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const passengerProfiles = pgTable('passenger_profiles', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  gender: text('gender'),
  dateOfBirth: text('date_of_birth'),
  address: text('address'),
  district: text('district'),
  institutionName: text('institution_name'),
  studentIdNumber: text('student_id_number'),
  photoUrl: text('photo_url'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const busRoutes = pgTable('bus_routes', {
  id: serial('id').primaryKey(),
  routeCode: text('route_code').notNull().unique(),
  routeName: text('route_name').notNull(),
  source: text('source').notNull(),
  destination: text('destination').notNull(),
  stopsJson: text('stops_json').notNull(),
  distanceKm: integer('distance_km').notNull(),
  dailyPricePublic: integer('daily_price_public').notNull(),
  weeklyPricePublic: integer('weekly_price_public').notNull(),
  monthlyPricePublic: integer('monthly_price_public').notNull(),
  yearlyPricePublic: integer('yearly_price_public').notNull(),
  dailyPriceStudent: integer('daily_price_student').notNull(),
  weeklyPriceStudent: integer('weekly_price_student').notNull(),
  monthlyPriceStudent: integer('monthly_price_student').notNull(),
  yearlyPriceStudent: integer('yearly_price_student').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const officialBusRoutes = pgTable('official_bus_routes', {
  id: serial('id').primaryKey(),
  routeOrder: integer('route_order').notNull().unique(),
  busNumber: text('bus_number').notNull(),
  individualBusNumbers: text('individual_bus_numbers').notNull(),
  fromLocation: text('from_location').notNull(),
  toLocation: text('to_location').notNull(),
  normalizedFrom: text('normalized_from').notNull(),
  normalizedTo: text('normalized_to').notNull(),
  stopsJson: text('stops_json').notNull().default('[]'),
  stopsVerified: boolean('stops_verified').notNull().default(false),
  isBidirectional: boolean('is_bidirectional').notNull().default(false),
  isCircular: boolean('is_circular').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const buses = pgTable('buses', {
  id: serial('id').primaryKey(),
  busNumber: text('bus_number').notNull().unique(),
  routeId: integer('route_id')
    .references(() => busRoutes.id, { onDelete: 'cascade' })
    .notNull(),
  driverName: text('driver_name').notNull(),
  conductorName: text('conductor_name').notNull(),
  currentLat: doublePrecision('current_lat').notNull(),
  currentLng: doublePrecision('current_lng').notNull(),
  speedKmh: integer('speed_kmh').notNull().default(0),
  heading: integer('heading').notNull().default(0),
  trackingSource: text('tracking_source').notNull().default('DEMO'),
  lastUpdatedAt: timestamp('last_updated_at').defaultNow().notNull(),
});

export const passApplications = pgTable('pass_applications', {
  id: serial('id').primaryKey(),
  applicationCode: text('application_code').notNull().unique(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  routeId: integer('route_id')
    .references(() => busRoutes.id)
    .notNull(),
  fullName: text('full_name').notNull(),
  phone: text('phone').notNull(),
  email: text('email').notNull(),
  gender: text('gender').notNull(),
  dateOfBirth: text('date_of_birth').notNull(),
  photoUrl: text('photo_url').notNull(),
  category: text('category').notNull(),
  institutionName: text('institution_name'),
  studentIdNumber: text('student_id_number'),
  studentDocUrl: text('student_doc_url'),
  source: text('source').notNull(),
  destination: text('destination').notNull(),
  busNumber: text('bus_number'),
  validity: text('validity').notNull(),
  amount: integer('amount').notNull(),
  guardianName: text('guardian_name'),
  guardianPhone: text('guardian_phone'),
  expectedExpiryDate: timestamp('expected_expiry_date'),
  applicationStatus: text('application_status').notNull().default('Pending'),
  paymentStatus: text('payment_status').notNull().default('Pending'),
  adminRemarks: text('admin_remarks'),
  reviewedBy: integer('reviewed_by').references(() => users.id),
  reviewedAt: timestamp('reviewed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const digitalPasses = pgTable('digital_passes', {
  id: serial('id').primaryKey(),
  passCode: text('pass_code').notNull().unique(),
  applicationId: integer('application_id')
    .references(() => passApplications.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  routeId: integer('route_id')
    .references(() => busRoutes.id)
    .notNull(),
  passengerName: text('passenger_name').notNull(),
  phone: text('phone').notNull(),
  photoUrl: text('photo_url').notNull(),
  guardianName: text('guardian_name'),
  guardianPhone: text('guardian_phone'),
  category: text('category').notNull(),
  source: text('source').notNull(),
  destination: text('destination').notNull(),
  busNumber: text('bus_number'),
  validity: text('validity').notNull(),
  applyDate: timestamp('apply_date').defaultNow().notNull(),
  issueDate: timestamp('issue_date').notNull(),
  expiryDate: timestamp('expiry_date').notNull(),
  status: text('status').notNull().default('Active'),
  verificationToken: text('verification_token').notNull().unique(),
  qrGuardHash: text('qr_guard_hash').notNull().default(''),
  cardPassword: text('card_password').notNull().default(''),
  qrVerifyUrl: text('qr_verify_url'),
  qrDataUrl: text('qr_data_url'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  applicationId: integer('application_id')
    .references(() => passApplications.id, { onDelete: 'cascade' })
    .notNull(),
  orderId: text('order_id').notNull().unique(),
  razorpayPaymentId: text('razorpay_payment_id'),
  razorpaySignature: text('razorpay_signature'),
  amount: integer('amount').notNull(),
  currency: text('currency').notNull().default('INR'),
  gatewayMode: text('gateway_mode').notNull().default('RAZORPAY_TEST'),
  status: text('status').notNull().default('Pending'),
  refundStatus: text('refund_status').notNull().default('None'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  message: text('message').notNull(),
  type: text('type').notNull().default('info'),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const sosAlerts = pgTable('sos_alerts', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  userName: text('user_name').notNull(),
  userPhone: text('user_phone').notNull(),
  routeName: text('route_name'),
  latitude: doublePrecision('latitude'),
  longitude: doublePrecision('longitude'),
  note: text('note'),
  priority: text('priority').notNull().default('Normal'),
  status: text('status').notNull().default('Pending'),
  adminNote: text('admin_note'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const announcements = pgTable('announcements', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  category: text('category').notNull(),
  summary: text('summary').notNull(),
  content: text('content').notNull(),
  isPublished: boolean('is_published').notNull().default(true),
  publishedAt: timestamp('published_at').defaultNow().notNull(),
  createdBy: integer('created_by').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const rewards = pgTable('rewards', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  pointsRequired: integer('points_required').notNull(),
  discountAmount: integer('discount_amount').notNull(),
  promoCode: text('promo_code').notNull().unique(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const rewardTransactions = pgTable(
  'reward_transactions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    rewardId: integer('reward_id')
      .references(() => rewards.id, { onDelete: 'cascade' })
      .notNull(),
    pointsSpent: integer('points_spent').notNull(),
    voucherCode: text('voucher_code').notNull().unique(),
    status: text('status').notNull().default('Claimed'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('user_reward_unique_idx').on(table.userId, table.rewardId)]
);

export const otpVerifications = pgTable('otp_verifications', {
  id: serial('id').primaryKey(),
  email: text('email').notNull(),
  purpose: text('purpose').notNull(),
  otpHash: text('otp_hash').notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  attempts: integer('attempts').notNull().default(0),
  used: boolean('used').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const dailyNewsArticles = pgTable(
  'daily_news_articles',
  {
    id: serial('id').primaryKey(),
    dedupeKey: text('dedupe_key').notNull().unique(),
    category: text('category').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    imageUrl: text('image_url'),
    sourceName: text('source_name').notNull(),
    articleUrl: text('article_url').notNull(),
    publishedAt: timestamp('published_at').notNull(),
    fetchedAt: timestamp('fetched_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('daily_news_dedupe_idx').on(table.dedupeKey)]
);

export const dailyNewsSyncState = pgTable('daily_news_sync_state', {
  id: serial('id').primaryKey(),
  syncKey: text('sync_key').notNull().unique(),
  lastRefreshAt: timestamp('last_refresh_at'),
  lastScheduledDateIst: text('last_scheduled_date_ist'),
  lastStatus: text('last_status').notNull().default('idle'),
  lastError: text('last_error'),
  articleCount: integer('article_count').notNull().default(0),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ one, many }) => ({
  profile: one(passengerProfiles, {
    fields: [users.id],
    references: [passengerProfiles.userId],
  }),
  applications: many(passApplications),
  passes: many(digitalPasses),
  payments: many(payments),
  notifications: many(notifications),
  sosAlerts: many(sosAlerts),
  rewardTransactions: many(rewardTransactions),
}));

export const busRoutesRelations = relations(busRoutes, ({ many }) => ({
  buses: many(buses),
  applications: many(passApplications),
  passes: many(digitalPasses),
}));

export const passApplicationsRelations = relations(passApplications, ({ one, many }) => ({
  user: one(users, {
    fields: [passApplications.userId],
    references: [users.id],
  }),
  route: one(busRoutes, {
    fields: [passApplications.routeId],
    references: [busRoutes.id],
  }),
  digitalPass: one(digitalPasses, {
    fields: [passApplications.id],
    references: [digitalPasses.applicationId],
  }),
  payments: many(payments),
}));
