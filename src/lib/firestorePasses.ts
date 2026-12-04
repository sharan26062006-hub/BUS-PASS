import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase.ts';

export interface FirestorePublicPassRecord {
  passCode: string;
  applicationCode: string;
  ownerUid: string;
  passengerName: string;
  maskedPhone: string;
  maskedDob: string;
  photoPath: string;
  category: 'Student' | 'Public';
  institutionName: string;
  department: string;
  validity: 'Daily' | 'Weekly' | 'Monthly' | 'Yearly';
  source: string;
  destination: string;
  busNumber: string;
  routeCode: string;
  routeName: string;
  applyDate: string;
  issueDate: string;
  expiryDate: string;
  status: 'Active' | 'Expired' | 'Pending' | 'Rejected' | 'Cancelled' | 'Revoked' | 'Suspended';
  applicationStatus: 'Pending' | 'Approved' | 'Rejected';
  qrGuardHash: string;
}

function clamp(value: unknown, maxLen: number, fallback = ''): string {
  const str = String(value ?? fallback).trim();
  return str.length > maxLen ? str.slice(0, maxLen) : str;
}

export function maskPhoneForFirestore(phone?: string | null): string {
  const clean = String(phone || '').trim();
  if (!clean) return 'Not Provided';
  if (clean.includes('X')) return clamp(clean, 24, 'Not Provided');
  if (clean.length <= 4) return 'XXXX';
  return clamp(`${clean.slice(0, 2)}${'X'.repeat(clean.length - 4)}${clean.slice(-2)}`, 24);
}

export function maskDobForFirestore(dob?: string | null): string {
  const clean = String(dob || '').trim();
  if (!clean) return '';
  if (clean.includes('*') || clean.includes('X')) return clamp(clean, 24);
  const yearMatch = clean.match(/\b(19\d{2}|20\d{2})\b/);
  if (yearMatch) {
    return `**/**/${yearMatch[1]}`;
  }
  return '**/**/****';
}

function normalizeCategory(val?: string | null): 'Student' | 'Public' {
  return val === 'Student' ? 'Student' : 'Public';
}

function normalizeValidity(val?: string | null): 'Daily' | 'Weekly' | 'Monthly' | 'Yearly' {
  if (val === 'Daily' || val === 'Weekly' || val === 'Monthly' || val === 'Yearly') {
    return val;
  }
  return 'Monthly';
}

function normalizeStatus(
  val?: string | null
): 'Active' | 'Expired' | 'Pending' | 'Rejected' | 'Cancelled' | 'Revoked' | 'Suspended' {
  const allowed = ['Active', 'Expired', 'Pending', 'Rejected', 'Cancelled', 'Revoked', 'Suspended'] as const;
  return (allowed as readonly string[]).includes(String(val))
    ? (val as FirestorePublicPassRecord['status'])
    : 'Pending';
}

function normalizeAppStatus(val?: string | null): 'Pending' | 'Approved' | 'Rejected' {
  if (val === 'Approved' || val === 'Rejected' || val === 'Pending') return val;
  return 'Approved';
}

function isKnownAdminEmail(email?: string | null): boolean {
  const lower = String(email || '').trim().toLowerCase();
  return (
    lower === 'sharan26.06.2006@gmail.com' ||
    lower === 'admin@tndigitalpass.gov.in'
  );
}

export async function syncPublicPassToFirestore(input: {
  passCode?: string | null;
  applicationCode?: string | null;
  passengerName?: string | null;
  fullName?: string | null;
  phone?: string | null;
  dateOfBirth?: string | null;
  photoUrl?: string | null;
  category?: string | null;
  institutionName?: string | null;
  department?: string | null;
  validity?: string | null;
  source?: string | null;
  destination?: string | null;
  busNumber?: string | null;
  routeCode?: string | null;
  routeName?: string | null;
  applyDate?: string | Date | null;
  issueDate?: string | Date | null;
  expiryDate?: string | Date | null;
  status?: string | null;
  passStatus?: string | null;
  applicationStatus?: string | null;
  qrGuardHash?: string | null;
}): Promise<{ synced: boolean; reason?: string }> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified) {
    return { synced: false, reason: 'firebase-auth-required' };
  }

  const passCode = clamp(input.passCode, 40);
  if (!passCode || passCode.length < 6 || !/^[a-zA-Z0-9_-]+$/.test(passCode)) {
    return { synced: false, reason: 'invalid-pass-code' };
  }

  const docPath = `public_passes/${passCode}`;
  const ref = doc(db, 'public_passes', passCode);

  // Never store giant base64 strings inside Firestore documents (1MB limit); use lightweight proxy path
  const rawPhoto = String(input.photoUrl || '').trim();
  const photoPath =
    rawPhoto.startsWith('https://') && rawPhoto.length <= 512
      ? rawPhoto
      : `/api/passes/photo-proxy/${encodeURIComponent(passCode)}`;

  try {
    const existingSnap = await getDoc(ref);
    const resolvedName = clamp(input.passengerName || input.fullName, 100, 'Passenger');
    const resolvedStatus = normalizeStatus(input.passStatus || input.status);
    const resolvedAppStatus = normalizeAppStatus(
      input.applicationStatus || (resolvedStatus === 'Active' ? 'Approved' : 'Pending')
    );

    const basePayload: FirestorePublicPassRecord = {
      passCode,
      applicationCode: clamp(input.applicationCode || passCode, 40, passCode),
      ownerUid: clamp(
        existingSnap.exists() ? existingSnap.data()?.ownerUid || currentUser.uid : currentUser.uid,
        128
      ),
      passengerName: resolvedName,
      maskedPhone: maskPhoneForFirestore(input.phone),
      maskedDob: maskDobForFirestore(input.dateOfBirth),
      photoPath: clamp(photoPath, 512),
      category: normalizeCategory(input.category),
      institutionName: clamp(input.institutionName || '', 150),
      department: clamp(input.department || '', 120),
      validity: normalizeValidity(input.validity),
      source: clamp(input.source || '', 120),
      destination: clamp(input.destination || '', 120),
      busNumber: clamp(input.busNumber || '', 200),
      routeCode: clamp(input.routeCode || '', 40),
      routeName: clamp(input.routeName || '', 160),
      applyDate: clamp(
        input.applyDate instanceof Date ? input.applyDate.toISOString() : input.applyDate || '',
        64
      ),
      issueDate: clamp(
        input.issueDate instanceof Date ? input.issueDate.toISOString() : input.issueDate || '',
        64
      ),
      expiryDate: clamp(
        input.expiryDate instanceof Date ? input.expiryDate.toISOString() : input.expiryDate || '',
        64
      ),
      status: resolvedStatus,
      applicationStatus: resolvedAppStatus,
      qrGuardHash: clamp(input.qrGuardHash || '', 64),
    };

    if (existingSnap.exists()) {
      const existingData = existingSnap.data() as FirestorePublicPassRecord & {
        createdAt?: unknown;
      };
      const isSameCore =
        existingData.status === basePayload.status &&
        existingData.applicationStatus === basePayload.applicationStatus &&
        existingData.qrGuardHash === basePayload.qrGuardHash &&
        existingData.issueDate === basePayload.issueDate &&
        existingData.expiryDate === basePayload.expiryDate;

      if (isSameCore) {
        if (
          existingData.busNumber === basePayload.busNumber &&
          existingData.photoPath === basePayload.photoPath
        ) {
          return { synced: true };
        }
        await updateDoc(ref, {
          busNumber: basePayload.busNumber,
          photoPath: basePayload.photoPath,
          updatedAt: serverTimestamp(),
        });
        return { synced: true };
      }

      const adminDoc = await getDoc(doc(db, 'admins', currentUser.uid)).catch(() => null);
      const userIsAdmin = isKnownAdminEmail(currentUser.email) || Boolean(adminDoc?.exists());
      if (!userIsAdmin) {
        return { synced: false, reason: 'admin-approval-sync-required' };
      }

      await setDoc(ref, {
        ...basePayload,
        createdAt: existingData.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...basePayload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    return { synced: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }
}

export async function getPublicPassFromFirestore(
  passId: string
): Promise<(FirestorePublicPassRecord & { id: string }) | null> {
  const cleanId = clamp(passId, 128).toUpperCase();
  if (!cleanId || cleanId.length < 3 || !/^[a-zA-Z0-9_-]+$/.test(cleanId)) {
    return null;
  }

  const docPath = `public_passes/${cleanId}`;
  try {
    const snap = await getDoc(doc(db, 'public_passes', cleanId));
    if (!snap.exists()) return null;
    const data = snap.data() as FirestorePublicPassRecord;
    return { ...data, id: snap.id };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }
}
