import { jsPDF } from 'jspdf';
import { resolveApiUrl } from '../lib/platform.ts';

export interface PrintablePass {
  passCode: string;
  passengerName: string;
  phone: string;
  photoUrl?: string | null;
  guardianName?: string | null;
  guardianPhone?: string | null;
  category: string;
  source: string;
  destination: string;
  validity: string;
  applyDate?: string | null;
  issueDate: string;
  expiryDate: string;
  status: string;
  qrGuardHash?: string | null;
  cardPassword?: string | null;
  routeCode?: string | null;
  routeName?: string | null;
  busNumber?: string | null;
  qrDataUrl?: string | null;
}

function formatPdfDateTime(value?: string | null): string {
  if (!value) return '—';
  return new Date(value).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function loadImageElement(src: string, useCors = false): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (useCors) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to load image'));
    img.src = src;
  });
}

function renderCroppedJpegDataUrl(img: HTMLImageElement, targetWidth = 250, targetHeight = 310): string | null {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetWidth, targetHeight);

    const srcW = img.naturalWidth || img.width || targetWidth;
    const srcH = img.naturalHeight || img.height || targetHeight;
    const targetRatio = targetWidth / targetHeight;
    const srcRatio = srcW / srcH;

    let sx = 0;
    let sy = 0;
    let sw = srcW;
    let sh = srcH;

    if (srcRatio > targetRatio) {
      sw = srcH * targetRatio;
      sx = (srcW - sw) / 2;
    } else if (srcRatio < targetRatio) {
      sh = srcW / targetRatio;
      sy = (srcH - sh) / 2;
    }

    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetWidth, targetHeight);
    return canvas.toDataURL('image/jpeg', 0.92);
  } catch {
    return null;
  }
}

async function resolvePhotoForPdf(photoUrl?: string | null, passCode?: string | null): Promise<string | null> {
  // 1. If remote URL (e.g. Google avatar https://lh3.googleusercontent.com/...) fetch via our CORS-free backend proxy first
  if (passCode && (!photoUrl || photoUrl.startsWith('http://') || photoUrl.startsWith('https://'))) {
    try {
      const resp = await fetch(resolveApiUrl(`/api/passes/photo-proxy/${encodeURIComponent(passCode)}`));
      if (resp.ok) {
        const blob = await resp.blob();
        const objectUrl = URL.createObjectURL(blob);
        try {
          const img = await loadImageElement(objectUrl);
          const jpeg = renderCroppedJpegDataUrl(img);
          if (jpeg) return jpeg;
        } finally {
          URL.revokeObjectURL(objectUrl);
        }
      }
    } catch {
      // Fall through to direct loading strategies
    }
  }

  if (!photoUrl) return null;

  // 2. If data:image/* (including webp, avif, gif, png, jpeg), normalize via canvas to baseline JPEG
  if (photoUrl.startsWith('data:image/')) {
    try {
      const img = await loadImageElement(photoUrl);
      const jpeg = renderCroppedJpegDataUrl(img);
      if (jpeg) return jpeg;
    } catch {
      if (photoUrl.includes('image/png') || photoUrl.includes('image/jpeg') || photoUrl.includes('image/jpg')) {
        return photoUrl;
      }
    }
  }

  // 3. Fallback direct CORS load for any remaining HTTP(S) photo URLs
  if (photoUrl.startsWith('http://') || photoUrl.startsWith('https://')) {
    try {
      const img = await loadImageElement(photoUrl, true);
      return renderCroppedJpegDataUrl(img);
    } catch {
      return null;
    }
  }

  return null;
}

export async function downloadDigitalPassPdf(pass: PrintablePass): Promise<void> {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: [148, 98] });

  // Deep Navy Header Band
  doc.setFillColor(11, 31, 58);
  doc.rect(0, 0, 148, 21, 'F');

  // Cyan Accent Strip
  doc.setFillColor(8, 145, 178);
  doc.rect(0, 21, 148, 2, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('TN DIGITAL PASS — TAMIL NADU TRANSIT AUTHORITY', 8, 9.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(
    `PASS ID: ${pass.passCode}   |   ${pass.category.toUpperCase()}   |   ${pass.validity.toUpperCase()}`,
    8,
    16.5
  );

  // Passenger Photo Frame
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.rect(8, 28, 27, 33, 'FD');

  const resolvedPhoto = await resolvePhotoForPdf(pass.photoUrl, pass.passCode);
  if (resolvedPhoto) {
    try {
      const format = resolvedPhoto.includes('image/png') ? 'PNG' : 'JPEG';
      doc.addImage(resolvedPhoto, format, 8.6, 28.6, 25.8, 31.8);
    } catch {
      doc.setTextColor(100, 116, 139);
      doc.setFontSize(8);
      doc.text('PHOTO', 16, 46);
    }
  } else {
    doc.setTextColor(100, 116, 139);
    doc.setFontSize(8);
    doc.text('PASSENGER', 11.5, 46);
  }

  // Details Column
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.text(pass.passengerName, 40, 32.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(`Mobile: ${pass.phone}`, 40, 38);
  doc.text(
    pass.busNumber
      ? `Bus No: ${pass.busNumber.slice(0, 38)}`
      : `Route: ${pass.routeCode || 'TN-STD'} ${pass.routeName ? `(${pass.routeName.slice(0, 26)})` : ''}`,
    40,
    43
  );

  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.text(`From: ${pass.source?.trim() || 'All Route Stops'}`, 40, 49);
  doc.text(`To:     ${pass.destination?.trim() || 'All Route Stops'}`, 40, 54);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(71, 85, 105);
  doc.text(`Applied: ${formatPdfDateTime(pass.applyDate || pass.issueDate)}`, 40, 60);
  doc.text(`Expires: ${formatPdfDateTime(pass.expiryDate)}`, 40, 65);

  if (pass.guardianName || pass.guardianPhone) {
    doc.text(
      `Guardian: ${pass.guardianName || '—'} ${pass.guardianPhone ? `(${pass.guardianPhone})` : ''}`,
      40,
      70
    );
  }

  // Status Indicator
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  if (pass.status === 'Active') {
    doc.setTextColor(22, 163, 74);
  } else if (pass.status === 'Suspended' || pass.status === 'Pending') {
    doc.setTextColor(217, 119, 6);
  } else {
    doc.setTextColor(220, 38, 38);
  }
  doc.text(`STATUS: ${pass.status.toUpperCase()}`, 8, 69);

  // QR Guard & Card Password Bar
  doc.setFillColor(241, 245, 249);
  doc.rect(8, 74, 96, 11, 'F');
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text(`QR GUARD: ${pass.qrGuardHash || 'PENDING'}`, 10, 79);
  doc.text(`CARD PASSWORD: ${pass.cardPassword || 'PENDING'}`, 10, 83);

  // QR Code Box
  if (pass.qrDataUrl) {
    try {
      doc.addImage(pass.qrDataUrl, 'PNG', 109, 27, 31, 31);
    } catch {
      // Skip if invalid image
    }
  }
  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.text('Scan QR to verify & view', 109, 62);
  doc.text('card password on device', 109, 66);

  // Footer
  doc.setDrawColor(226, 232, 240);
  doc.line(8, 88, 140, 88);
  doc.setFontSize(6.8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Non-transferable digital transit pass secured by HMAC-SHA256 QR Guard.',
    8,
    93
  );

  doc.save(`${pass.passCode}.pdf`);
}

export function downloadPassHistoryPdf(
  userName: string,
  records: Array<{
    applicationCode: string;
    passCode?: string | null;
    source: string;
    destination: string;
    validity: string;
    amount: number;
    paymentStatus: string;
    applicationStatus: string;
    createdAt: string;
  }>
) {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  doc.setFillColor(11, 31, 58);
  doc.rect(0, 0, 210, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('TN DIGITAL PASS — PASS HISTORY STATEMENT', 14, 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Commuter: ${userName}   |   Generated: ${new Date().toLocaleString('en-IN')}`, 14, 19);

  let y = 34;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('App ID', 14, y);
  doc.text('Pass ID', 48, y);
  doc.text('From / To Stops', 80, y);
  doc.text('Plan', 132, y);
  doc.text('Amount', 152, y);
  doc.text('Status', 174, y);
  y += 3;
  doc.setDrawColor(203, 213, 225);
  doc.line(14, y, 196, y);
  y += 6;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);

  records.forEach((r) => {
    if (y > 275) {
      doc.addPage();
      y = 20;
    }
    doc.text(r.applicationCode, 14, y);
    doc.text(r.passCode || '—', 48, y);
    const fromStop = r.source?.trim();
    const toStop = r.destination?.trim();
    const stopSummary =
      !fromStop && !toStop
        ? 'All Route Stops'
        : [fromStop ? `From: ${fromStop}` : null, toStop ? `To: ${toStop}` : null]
            .filter(Boolean)
            .join(' | ');
    doc.text(stopSummary.slice(0, 28), 80, y);
    doc.text(r.validity, 132, y);
    doc.text(`INR ${r.amount}`, 152, y);
    doc.text(`${r.applicationStatus} / ${r.paymentStatus}`, 174, y);
    y += 7;
  });

  doc.save(`TN_Digital_Pass_History_${Date.now()}.pdf`);
}
