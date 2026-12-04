import { Pool } from 'pg';
import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { busRoutes, digitalPasses, passApplications, users } from '../../db/schema.ts';
import { computeQrGuardHash } from '../routes/passRoutes.ts';

declare global {
  var _prodSyncPool: Pool | undefined;
}

const PRODUCTION_DB_NAME = 'cloud_sql_production_database';

export function isSplitDevDatabase(): boolean {
  const activeDb = (process.env.SQL_DB_NAME || '').trim();
  return Boolean(activeDb && activeDb !== PRODUCTION_DB_NAME && process.env.SQL_HOST);
}

function getProductionPool(): Pool | null {
  if (!isSplitDevDatabase()) return null;
  if (!global._prodSyncPool) {
    global._prodSyncPool = new Pool({
      host: process.env.SQL_HOST,
      port: process.env.SQL_PORT ? Number(process.env.SQL_PORT) : undefined,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: PRODUCTION_DB_NAME,
      max: 4,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 10000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10000,
      allowExitOnIdle: true,
    });

    global._prodSyncPool.on('error', (err) => {
      const msg = err instanceof Error ? err.message : String(err);
      console.warn(`[prod-sync] Recycled closed idle SQL client: ${msg}`);
    });
  }
  return global._prodSyncPool;
}

export async function syncPassRecordToProductionDb(passCode: string): Promise<boolean> {
  const pool = getProductionPool();
  if (!pool || !passCode) return false;

  try {
    const devRows = await db
      .select({
        pass: digitalPasses,
        app: passApplications,
        user: users,
        route: busRoutes,
      })
      .from(digitalPasses)
      .innerJoin(passApplications, eq(digitalPasses.applicationId, passApplications.id))
      .innerJoin(users, eq(digitalPasses.userId, users.id))
      .leftJoin(busRoutes, eq(digitalPasses.routeId, busRoutes.id))
      .where(eq(digitalPasses.passCode, passCode))
      .limit(1);

    if (devRows.length === 0) return false;
    const { pass, app, user, route } = devRows[0];

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // 1. Resolve or create matching user in production DB by email or uid
      const existingProdUser = await client.query<{ id: number }>(
        'SELECT id FROM users WHERE LOWER(email) = LOWER($1) OR uid = $2 LIMIT 1',
        [user.email, user.uid]
      );
      let prodUserId: number;
      if (existingProdUser.rows.length > 0) {
        prodUserId = existingProdUser.rows[0].id;
      } else {
        const insertedUser = await client.query<{ id: number }>(
          `INSERT INTO users (uid, full_name, email, phone, password_hash, role, is_verified, avatar_url, reward_points, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
           ON CONFLICT (email) DO UPDATE SET full_name = EXCLUDED.full_name
           RETURNING id`,
          [
            user.uid,
            user.fullName,
            user.email,
            user.phone,
            user.passwordHash,
            user.role,
            user.isVerified,
            user.avatarUrl,
            user.rewardPoints,
            user.createdAt,
            user.updatedAt,
          ]
        );
        prodUserId = insertedUser.rows[0].id;
      }

      // 2. Resolve matching bus route in production DB by route_code (or fallback active route)
      let prodRouteId: number;
      if (route?.routeCode) {
        const matchedRoute = await client.query<{ id: number }>(
          'SELECT id FROM bus_routes WHERE route_code = $1 LIMIT 1',
          [route.routeCode]
        );
        if (matchedRoute.rows.length > 0) {
          prodRouteId = matchedRoute.rows[0].id;
        } else {
          const fallbackRoute = await client.query<{ id: number }>(
            'SELECT id FROM bus_routes ORDER BY id ASC LIMIT 1'
          );
          if (fallbackRoute.rows.length === 0) {
            await client.query('ROLLBACK');
            return false;
          }
          prodRouteId = fallbackRoute.rows[0].id;
        }
      } else {
        const fallbackRoute = await client.query<{ id: number }>(
          'SELECT id FROM bus_routes ORDER BY id ASC LIMIT 1'
        );
        if (fallbackRoute.rows.length === 0) {
          await client.query('ROLLBACK');
          return false;
        }
        prodRouteId = fallbackRoute.rows[0].id;
      }

      // 3. Upsert pass_applications by application_code
      const existingProdApp = await client.query<{ id: number }>(
        'SELECT id FROM pass_applications WHERE application_code = $1 LIMIT 1',
        [app.applicationCode]
      );
      let prodAppId: number;
      if (existingProdApp.rows.length > 0) {
        prodAppId = existingProdApp.rows[0].id;
        await client.query(
          `UPDATE pass_applications
           SET application_status = $1,
               payment_status = $2,
               bus_number = $3,
               expected_expiry_date = $4,
               reviewed_at = $5,
               updated_at = $6
           WHERE id = $7`,
          [
            app.applicationStatus,
            app.paymentStatus,
            app.busNumber,
            app.expectedExpiryDate,
            app.reviewedAt,
            app.updatedAt,
            prodAppId,
          ]
        );
      } else {
        const insertedApp = await client.query<{ id: number }>(
          `INSERT INTO pass_applications (
            application_code, user_id, route_id, full_name, phone, email, gender, date_of_birth,
            photo_url, guardian_name, guardian_phone, expected_expiry_date, category,
            institution_name, student_id_number, student_doc_url, source, destination, bus_number,
            validity, amount, application_status, payment_status, admin_remarks, reviewed_by,
            reviewed_at, created_at, updated_at
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7, $8,
            $9, $10, $11, $12, $13,
            $14, $15, $16, $17, $18, $19,
            $20, $21, $22, $23, $24, $25,
            $26, $27, $28
          )
          ON CONFLICT (application_code) DO UPDATE SET
            application_status = EXCLUDED.application_status,
            payment_status = EXCLUDED.payment_status,
            updated_at = EXCLUDED.updated_at
          RETURNING id`,
          [
            app.applicationCode,
            prodUserId,
            prodRouteId,
            app.fullName,
            app.phone,
            app.email,
            app.gender,
            app.dateOfBirth,
            app.photoUrl,
            app.guardianName,
            app.guardianPhone,
            app.expectedExpiryDate,
            app.category,
            app.institutionName,
            app.studentIdNumber,
            app.studentDocUrl,
            app.source,
            app.destination,
            app.busNumber,
            app.validity,
            app.amount,
            app.applicationStatus,
            app.paymentStatus,
            app.adminRemarks,
            null,
            app.reviewedAt,
            app.createdAt,
            app.updatedAt,
          ]
        );
        prodAppId = insertedApp.rows[0].id;
      }

      // 4. Recompute qrGuardHash using prodUserId so production server's HMAC check matches 100%
      const applyDate = pass.applyDate || pass.createdAt || pass.issueDate;
      const prodQrGuardHash = computeQrGuardHash({
        passCode: pass.passCode,
        userId: prodUserId,
        phone: pass.phone,
        source: pass.source,
        destination: pass.destination,
        applyDate,
        expiryDate: pass.expiryDate,
        cardPassword: pass.cardPassword,
      });

      const existingProdPass = await client.query<{ id: number }>(
        'SELECT id FROM digital_passes WHERE pass_code = $1 LIMIT 1',
        [pass.passCode]
      );

      if (existingProdPass.rows.length > 0) {
        await client.query(
          `UPDATE digital_passes
           SET status = $1,
               issue_date = $2,
               expiry_date = $3,
               apply_date = $4,
               bus_number = $5,
               qr_guard_hash = $6,
               card_password = $7,
               qr_verify_url = $8,
               qr_data_url = $9
           WHERE id = $10`,
          [
            pass.status,
            pass.issueDate,
            pass.expiryDate,
            applyDate,
            pass.busNumber,
            prodQrGuardHash,
            pass.cardPassword,
            pass.qrVerifyUrl,
            pass.qrDataUrl,
            existingProdPass.rows[0].id,
          ]
        );
      } else {
        await client.query(
          `INSERT INTO digital_passes (
            pass_code, application_id, user_id, route_id, passenger_name, phone, photo_url,
            guardian_name, guardian_phone, category, source, destination, bus_number, validity,
            apply_date, issue_date, expiry_date, status, verification_token, qr_guard_hash,
            card_password, qr_verify_url, qr_data_url, created_at
          ) VALUES (
            $1, $2, $3, $4, $5, $6, $7,
            $8, $9, $10, $11, $12, $13, $14,
            $15, $16, $17, $18, $19, $20,
            $21, $22, $23, $24
          )`,
          [
            pass.passCode,
            prodAppId,
            prodUserId,
            prodRouteId,
            pass.passengerName,
            pass.phone,
            pass.photoUrl,
            pass.guardianName,
            pass.guardianPhone,
            pass.category,
            pass.source,
            pass.destination,
            pass.busNumber,
            pass.validity,
            applyDate,
            pass.issueDate,
            pass.expiryDate,
            pass.status,
            pass.verificationToken,
            prodQrGuardHash,
            pass.cardPassword,
            pass.qrVerifyUrl,
            pass.qrDataUrl,
            pass.createdAt,
          ]
        );
      }

      await client.query('COMMIT');
      return true;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      console.warn('[prod-sync] Failed to mirror pass to production DB:', passCode, err instanceof Error ? err.message : String(err));
      return false;
    } finally {
      client.release();
    }
  } catch (err) {
    console.warn('[prod-sync] Sync error:', err instanceof Error ? err.message : String(err));
    return false;
  }
}

export async function syncAllDevPassesToProductionDb(): Promise<void> {
  if (!isSplitDevDatabase()) return;
  try {
    const allDevPasses = await db
      .select({ passCode: digitalPasses.passCode })
      .from(digitalPasses);
    for (const row of allDevPasses) {
      await syncPassRecordToProductionDb(row.passCode);
    }
  } catch (err) {
    console.warn('[prod-sync] Batch sync warning:', err instanceof Error ? err.message : String(err));
  }
}

export interface ProductionPassLookupRow {
  pass: typeof digitalPasses.$inferSelect;
  routeCode: string | null;
  routeName: string | null;
  applicationCode: string | null;
  applicationStatus: string | null;
  institutionName: string | null;
  dateOfBirth: string | null;
  gender: string | null;
}

export async function lookupPassInProductionDb(
  rawIdentifier: string,
  upperIdentifier: string
): Promise<ProductionPassLookupRow | null> {
  const pool = getProductionPool();
  if (!pool) return null;

  try {
    const res = await pool.query<{
      id: number;
      pass_code: string;
      application_id: number;
      user_id: number;
      route_id: number;
      passenger_name: string;
      phone: string;
      photo_url: string | null;
      guardian_name: string | null;
      guardian_phone: string | null;
      category: string;
      source: string;
      destination: string;
      bus_number: string | null;
      validity: string;
      apply_date: Date | null;
      issue_date: Date;
      expiry_date: Date;
      status: string;
      verification_token: string;
      qr_guard_hash: string;
      card_password: string;
      qr_verify_url: string | null;
      qr_data_url: string | null;
      created_at: Date;
      route_code: string | null;
      route_name: string | null;
      application_code: string | null;
      application_status: string | null;
      institution_name: string | null;
      date_of_birth: string | null;
      gender: string | null;
    }>(
      `SELECT dp.*, br.route_code, br.route_name,
              pa.application_code, pa.application_status, pa.institution_name, pa.date_of_birth, pa.gender
       FROM digital_passes dp
       LEFT JOIN bus_routes br ON dp.route_id = br.id
       LEFT JOIN pass_applications pa ON dp.application_id = pa.id
       WHERE dp.pass_code = $1 OR dp.verification_token = $2
       LIMIT 1`,
      [upperIdentifier, rawIdentifier]
    );

    if (res.rows.length === 0) return null;
    const r = res.rows[0];
    return {
      pass: {
        id: r.id,
        passCode: r.pass_code,
        applicationId: r.application_id,
        userId: r.user_id,
        routeId: r.route_id,
        passengerName: r.passenger_name,
        phone: r.phone,
        photoUrl: r.photo_url || '',
        guardianName: r.guardian_name,
        guardianPhone: r.guardian_phone,
        category: r.category,
        source: r.source,
        destination: r.destination,
        busNumber: r.bus_number,
        validity: r.validity,
        applyDate: r.apply_date || r.issue_date || r.created_at,
        issueDate: r.issue_date,
        expiryDate: r.expiry_date,
        status: r.status,
        verificationToken: r.verification_token,
        qrGuardHash: r.qr_guard_hash,
        cardPassword: r.card_password,
        qrVerifyUrl: r.qr_verify_url,
        qrDataUrl: r.qr_data_url,
        createdAt: r.created_at,
      },
      routeCode: r.route_code,
      routeName: r.route_name,
      applicationCode: r.application_code,
      applicationStatus: r.application_status,
      institutionName: r.institution_name,
      dateOfBirth: r.date_of_birth,
      gender: r.gender,
    };
  } catch (err) {
    console.warn('[prod-sync] Production pass lookup warning:', err instanceof Error ? err.message : String(err));
    return null;
  }
}

export async function lookupPhotoInProductionDb(
  rawIdentifier: string,
  upperIdentifier: string
): Promise<string | null> {
  const pool = getProductionPool();
  if (!pool) return null;

  try {
    const res = await pool.query<{ photo_url: string | null }>(
      `SELECT photo_url FROM digital_passes
       WHERE verification_token = $1 OR pass_code = $2
       LIMIT 1`,
      [rawIdentifier, upperIdentifier]
    );
    return res.rows[0]?.photo_url || null;
  } catch {
    return null;
  }
}
