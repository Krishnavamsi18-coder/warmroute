import type { TFunction } from 'i18next';
import { client, call } from '../../lib/api';

/** Open a tab synchronously inside the click, so the browser does not block it after the async work. */
export function openCertificateTab(): Window | null {
  const w = window.open('', '_blank');
  if (w) {
    w.document.title = 'WarmRoute certificate';
    w.document.body.style.cssText = 'margin:0;display:grid;place-items:center;height:100vh;background:#070B18;color:#F4F6FB;font:18px system-ui,sans-serif';
    w.document.body.textContent = 'Preparing your certificate...';
  }
  return w;
}

/**
 * PDF certificate of verified help (English PDF; Devanagari shaping in PDFs is unreliable) with a verify QR.
 * Opens it in `tab` (from openCertificateTab) and also saves a copy to Downloads.
 */
export async function downloadCertificate(t: TFunction, lang: string, tab: Window | null = null) {
  const [{ PDFDocument, StandardFonts, rgb }, QR] = await Promise.all([import('pdf-lib'), import('qrcode')]);
  const c = await call<{ ok: boolean; certId: string; name: string; jobs: number; verified: number; blankets: number; surveys: number; hours: number; points: number; issuedAt: string }>(client.mutations.issueCertificate());
  if (!c.ok) throw new Error('cert');
  const url = `${window.location.origin}/verify/${c.certId}`;
  const qr = await QR.toDataURL(url, { margin: 1, width: 260, color: { dark: '#070B18', light: '#FFFFFF' } });
  const doc = await PDFDocument.create();
  const page = doc.addPage([842, 595]);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const ital = await doc.embedFont(StandardFonts.TimesRomanItalic);
  const ascii = (s: string) => s.replace(/[^\x20-\x7E]/g, '');
  page.drawRectangle({ x: 0, y: 0, width: 842, height: 595, color: rgb(0.043, 0.078, 0.149) });
  page.drawRectangle({ x: 24, y: 24, width: 794, height: 547, borderColor: rgb(0.96, 0.62, 0.04), borderWidth: 2 });
  page.drawText('WarmRoute', { x: 60, y: 520, size: 20, font: bold, color: rgb(0.96, 0.62, 0.04) });
  page.drawText('Certificate of verified volunteer service', { x: 60, y: 470, size: 30, font: bold, color: rgb(0.96, 0.94, 0.9) });
  page.drawText('This certifies that', { x: 60, y: 420, size: 14, font, color: rgb(0.8, 0.82, 0.86) });
  page.drawText(ascii(c.name) || 'WarmRoute volunteer', { x: 60, y: 380, size: 34, font: bold, color: rgb(1, 1, 1) });
  const lines = [
    `helped people through winter nights in Delhi, verified by NGO officers on WarmRoute:`,
    `${c.verified} verified report(s), ${c.jobs} officer job(s), ${c.surveys} survey(s), ${c.blankets} blanket deliveries.`,
    `Estimated service: ${c.hours} hour(s)  |  Warmth Points: ${c.points}`,
    `Issued ${new Date(c.issuedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}  |  Certificate ID ${c.certId}`,
  ];
  lines.forEach((l, i) => page.drawText(l, { x: 60, y: 335 - i * 24, size: 13, font, color: rgb(0.85, 0.87, 0.9) }));
  page.drawText('"They alone live who live for others." - Swami Vivekananda', { x: 60, y: 120, size: 15, font: ital, color: rgb(0.99, 0.9, 0.55) });
  page.drawText('Simulated hackathon deployment. Hours are estimated: 30 min per officer job, 15 min per verified report or survey.', { x: 60, y: 70, size: 9, font, color: rgb(0.6, 0.63, 0.7) });
  const png = await doc.embedPng(qr);
  page.drawImage(png, { x: 640, y: 90, width: 140, height: 140 });
  page.drawText('Scan to verify', { x: 665, y: 75, size: 10, font, color: rgb(0.8, 0.82, 0.86) });
  const bytes = await doc.save();
  const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' });
  const href = URL.createObjectURL(blob);
  // Show it: the browser's PDF viewer in the tab opened during the click.
  if (tab && !tab.closed) tab.location.href = href;
  // And keep a copy in Downloads.
  const a = document.createElement('a');
  a.href = href;
  a.download = `warmroute-certificate-${c.certId.slice(0, 8)}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Keep the URL alive long enough for the viewer tab and the download to read it.
  window.setTimeout(() => URL.revokeObjectURL(href), 5 * 60_000);
  void t; void lang;
  return c;
}
