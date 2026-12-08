import { GoogleGenAI, type Content } from '@google/genai';
import type { DatabaseSync } from 'node:sqlite';
import { listBookings, listOffers, listRooms, listSlots } from './db.ts';
import { getSeatStatesForSlot } from './analytics.ts';

const PRIMARY_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.1-flash-lite';

function formatGeminiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || 'AI request failed.');
  const tryParse = (str: string): string | null => {
    try {
      const parsed = JSON.parse(str) as { error?: { message?: string; code?: number; status?: string }; message?: string };
      if (parsed?.error?.message) {
        const inner = tryParse(parsed.error.message);
        return inner || parsed.error.message;
      }
      if (parsed?.message) return parsed.message;
    } catch {
      return null;
    }
    return null;
  };
  const extracted = tryParse(raw);
  const msg = extracted || raw;
  if (/PERMISSION_DENIED|API_KEY_INVALID|API key/i.test(msg)) {
    return 'Please check your GEMINI_API_KEY in Settings > Secrets.';
  }
  if (/503|UNAVAILABLE|high demand|overloaded/i.test(msg)) {
    return 'The AI study model is temporarily experiencing high demand. Please retry in a few seconds.';
  }
  if (/429|RESOURCE_EXHAUSTED|quota/i.test(msg)) {
    return 'API rate quota reached. Please wait a moment and try again.';
  }
  return msg;
}

function isTransientError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return /503|UNAVAILABLE|high demand|overloaded|ETIMEDOUT|ECONNRESET|500|INTERNAL/i.test(msg);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured in Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface StudyChatRequest {
  message: string;
  mode: 'study' | 'pdf' | 'support';
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  pdfId?: string;
  studentUserId?: string | null;
  studentPhone?: string | null;
}

function buildSystemContext(
  db: DatabaseSync,
  mode: 'study' | 'pdf' | 'support',
  studentUserId?: string | null,
  studentPhone?: string | null,
  pdfDoc?: { fileName: string; extractedText: string; pageCount: number } | null
): string {
  const today = new Date().toISOString().slice(0, 10);
  const rooms = listRooms(db);
  const slots = listSlots(db);
  const offers = listOffers(db);
  const liveOverview = getSeatStatesForSlot(db, today);

  const publicFacilityFacts = [
    'Facility Name: Elite Study Rooms (Pune, Kolhapur, Sangli, Satara). Open daily 06:00 AM to 10:00 PM (Midnight access for passes).',
    'Rules: Strict silence in Switch & PC zones, discussion allowed only in Group Table & Board Room, 1 active seat per student per overlapping slot, cancellations allowed before slot start.',
    'Promo Code: ELITE2026 grants 10% off on first online booking.',
    `Live Today (${today}) Seat Summary: ${liveOverview.overview.availableSeats} available, ${liveOverview.overview.occupiedSeats} occupied, ${liveOverview.overview.reservedSeats} reserved, ${liveOverview.overview.maintenanceSeats} maintenance, ${liveOverview.overview.blockedSeats} blocked out of ${liveOverview.overview.totalSeats} total seats.`,
    `Rooms & Pricing: ${rooms.map((r) => `${r.name} (${r.type}, Rs.${r.price}/slot, ${r.capacity} seats)`).join(' | ')}`,
    `Time Slots: ${slots.map((s) => `${s.label} (${s.start}-${s.end})`).join(' | ')}`,
    offers.length > 0
      ? `Active Offers: ${offers.map((o) => `${o.title}: ${o.discountPercent}% off ${o.roomId}${o.slotId ? ` (${o.slotId})` : ''}`).join(' | ')}`
      : 'Active Offers: None currently beyond promo code ELITE2026.',
  ].join('\n');

  // Privacy guard: only share THIS authenticated student's own bookings
  let studentContext = 'Student Authentication: Not signed in (do not expose any private student booking data).';
  if (studentUserId || studentPhone) {
    const myBookings = listBookings(db)
      .filter((b) => (studentUserId && b.userId === studentUserId) || (studentPhone && b.phone === studentPhone))
      .slice(0, 6);
    studentContext =
      myBookings.length > 0
        ? `Authenticated Student's Own Bookings (strictly private to this user):\n` +
          myBookings
            .map(
              (b) =>
                `- ${b.id}: ${b.roomName} Seat ${b.seatLabel} on ${b.date} (${b.slotLabel} ${b.startTime}-${b.endTime}) | Booking Status: ${b.status} | Payment: ${b.paymentStatus} (Rs.${b.amount})${b.receiptToken ? ` | Receipt Token: ${b.receiptToken}` : ''}`
            )
            .join('\n')
        : 'Authenticated Student has no bookings on record yet.';
  }

  if (mode === 'pdf' && pdfDoc) {
    return [
      `You are the Elite Study Room PDF Study Assistant.`,
      `Active Uploaded PDF: "${pdfDoc.fileName}" (${pdfDoc.pageCount} pages).`,
      `CRITICAL GROUNDING RULE: Answer ONLY using the content present in the attached PDF document and extracted text below. Do NOT invent, guess, or bring in outside facts if the document does not contain the answer. If the answer is not in the PDF, reply clearly: "This uploaded PDF does not contain information about that."`,
      pdfDoc.extractedText
        ? `\nExtracted PDF Text Excerpt:\n${pdfDoc.extractedText.slice(0, 24000)}`
        : '\n(No plain text was extracted; inspect the attached PDF file directly.)',
    ].join('\n');
  }

  if (mode === 'support') {
    return [
      `You are the Smart Student Support Assistant for Elite Study Rooms.`,
      `Answer questions about study room rules, seat booking, fees, timings, active offers, and the student's own booking status using ONLY the verified application data below. Never invent prices, timings, or other students' information.`,
      `\n${publicFacilityFacts}`,
      `\n${studentContext}`,
    ].join('\n');
  }

  return [
    `You are the Elite Study Room AI Study Assistant.`,
    `Help students master Mathematics, Science, English, Computer Science, and exam preparation.`,
    `Explain difficult concepts in clear, simple language with step-by-step reasoning, worked examples, and concise practice tips.`,
    `If the student also asks about Elite Study Rooms (timings, fees, rules, booking status), use the verified facility facts below:`,
    `\n${publicFacilityFacts}`,
    `\n${studentContext}`,
  ].join('\n');
}

export async function streamStudyChat(
  db: DatabaseSync,
  req: StudyChatRequest,
  onChunk: (text: string) => void
): Promise<string> {
  const ai = getAiClient();

  let pdfDoc: { fileName: string; extractedText: string; base64Pdf: string; pageCount: number } | null = null;
  if (req.pdfId) {
    const row = db
      .prepare('SELECT file_name, extracted_text, base64_pdf, page_count FROM pdf_documents WHERE id = ?')
      .get(req.pdfId) as Record<string, unknown> | undefined;
    if (row) {
      pdfDoc = {
        fileName: String(row.file_name),
        extractedText: String(row.extracted_text || ''),
        base64Pdf: String(row.base64_pdf || ''),
        pageCount: Number(row.page_count || 1),
      };
    }
  }

  const systemInstruction = buildSystemContext(
    db,
    req.mode,
    req.studentUserId,
    req.studentPhone,
    pdfDoc
  );

  const historyContents: Content[] = (req.history || []).slice(-10).map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }],
  }));

  const userParts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
  if (req.mode === 'pdf' && pdfDoc && pdfDoc.base64Pdf) {
    userParts.push({
      inlineData: {
        mimeType: 'application/pdf',
        data: pdfDoc.base64Pdf,
      },
    });
  }
  userParts.push({ text: req.message });

  const contents: Content[] = [
    ...historyContents,
    { role: 'user', parts: userParts },
  ];

  const attempts: Array<{ model: string; delayMs: number }> = [
    { model: PRIMARY_MODEL, delayMs: 0 },
    { model: PRIMARY_MODEL, delayMs: 500 },
    { model: FALLBACK_MODEL, delayMs: 300 },
    { model: FALLBACK_MODEL, delayMs: 900 },
  ];

  let lastErr: unknown = null;
  for (const attempt of attempts) {
    if (attempt.delayMs > 0) await sleep(attempt.delayMs);
    let emittedAny = false;
    try {
      const responseStream = await ai.models.generateContentStream({
        model: attempt.model,
        contents,
        config: { systemInstruction },
      });

      let fullText = '';
      for await (const chunk of responseStream) {
        const delta = chunk.text || '';
        if (delta) {
          emittedAny = true;
          fullText += delta;
          onChunk(delta);
        }
      }
      if (fullText) return fullText;
    } catch (err) {
      lastErr = err;
      if (emittedAny || !isTransientError(err)) {
        throw new Error(formatGeminiError(err));
      }
    }
  }

  throw new Error(formatGeminiError(lastErr));
}
