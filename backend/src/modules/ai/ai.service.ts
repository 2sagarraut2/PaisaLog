import { BadRequestException, Injectable, NotImplementedException } from '@nestjs/common';
import { toPaise } from '../../common/money';
import { InjectPrisma } from '../../common/decorators';
import type { Prisma } from '../../common/prisma.module';

export type ParsedProposal = {
  kind: 'EXPENSE' | 'INCOME' | 'TRANSFER';
  title: string;
  amountPaise: string | null;
  occurredAt: string;
  categoryId: string | null;
  categoryName: string | null;
  paymentMethod: string | null;
  confidence: number; // 0..100
  needs: { amount?: boolean; category?: boolean; accounts?: boolean };
  original: string;
};

const INCOME_WORDS = /\b(received|got|earned|credited|salary|paycheck|pay cheque|refund|interest|dividend|won|reimburs\w*|sold)\b/;
const TRANSFER_WORDS = /\btransfer(red)?\b|\bsent?\s+(₹|rs|rupees|\d)/;

const MONTHS: Record<string, number> = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
  jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
};
const WEEKDAYS: Record<string, number> = {
  sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6,
};

/** Keyword aliases -> canonical category names (matched against workspace categories). */
const CATEGORY_ALIASES: Record<string, string[]> = {
  food: ['food', 'eat', 'lunch', 'dinner', 'breakfast', 'brunch', 'restaurant', 'cafe', 'coffee', 'chai', 'swiggy', 'zomato', 'blinkit', 'pizza', 'biryani'],
  groceries: ['grocery', 'groceries', 'supermarket', 'vegetables', 'fruits', 'milk', 'daal', 'atta'],
  transport: ['transport', 'uber', 'ola', 'rickshaw', 'auto', 'cab', 'bus', 'metro', 'local train', 'fuel', 'petrol', 'diesel', 'parking', 'toll'],
  rent: ['rent', 'house rent', 'landlord'],
  bills: ['bill', 'bills', 'electricity', 'electric', 'water bill', 'internet', 'broadband', 'recharge', 'phone bill', 'gas bill', 'pipeline'],
  shopping: ['shopping', 'bought', 'clothes', 'shoes', 'shirt', 'kurti', 'amazon', 'flipkart', 'myntra', 'decathlon'],
  entertainment: ['movie', 'movies', 'cinema', 'netflix', 'prime video', 'concert', 'game', 'gaming', 'spotify'],
  health: ['medicine', 'medical', 'pharmacy', 'doctor', 'hospital', 'clinic', 'gym', 'fitness', 'checkup'],
  travel: ['travel', 'flight', 'ticket', 'hotel', 'trip', 'vacation', 'irctc'],
  salary: ['salary', 'paycheck', 'pay slip', 'stipend'],
  subscriptions: ['subscription', 'subscription', 'icloud', 'youtube premium', 'membership'],
};

const PAYMENT_METHODS: Array<[RegExp, string]> = [
  [/\b(credit card|cc)\b/, 'CREDIT_CARD'],
  [/\b(debit card)\b/, 'DEBIT_CARD'],
  [/\b(upi|gpay|google pay|phonepe|phone pe|paytm|bhim)\b/, 'UPI'],
  [/\b(cash)\b/, 'CASH'],
  [/\b(net banking|netbanking|neft|imps|rtgs)\b/, 'NETBANKING'],
];

@Injectable()
export class AiService {
  constructor(@InjectPrisma() private readonly prisma: Prisma) {}

  /**
   * Deterministic local parser: NEVER writes. Returns a proposal the client must
   * confirm before posting (blueprint: AI/voice entry is confirmation-gated).
   */
  async parse(workspaceId: string, text: string, now = new Date()): Promise<ParsedProposal> {
    const clean = String(text ?? '').trim();
    if (!clean) throw new BadRequestException('Nothing to parse');
    const lower = clean.toLowerCase();

    let confidence = 0;
    const needs: ParsedProposal['needs'] = {};

    // 1) Direction
    const isTransfer = TRANSFER_WORDS.test(lower);
    const kind: ParsedProposal['kind'] = isTransfer
      ? 'TRANSFER'
      : INCOME_WORDS.test(lower)
        ? 'INCOME'
        : 'EXPENSE';
    if (!isTransfer) confidence += 20; // direction from keywords

    // 2) Date phrases are removed first so their digits can't masquerade as amounts.
    const { date, dateUsed, rest } = this.extractDate(lower, now);
    if (dateUsed) confidence += 25;

    // 3) Amount: first number in what's left after date removal.
    let amountPaise: string | null = null;
    const amountMatch = rest.match(/(?:₹\s*|rs\.?\s+|rupees?\s+)?(\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/);
    if (amountMatch) {
      try {
        amountPaise = toPaise(amountMatch[1]).toString();
        confidence += 30;
      } catch {
        /* fall through: needs.amount */
      }
    }
    if (!amountPaise) needs.amount = true;

    // 4) Category: workspace categories (exact name) first, then alias map.
    const cats = await this.prisma.category.findMany({
      where: { workspaceId, type: kind === 'INCOME' ? 'INCOME' : 'EXPENSE' },
    });
    let categoryId: string | null = null;
    let categoryName: string | null = null;
    const exact = cats.find((c) => lower.includes(c.name.toLowerCase()));
    if (exact) {
      categoryId = exact.id;
      categoryName = exact.name;
    } else {
      outer: for (const [canonical, aliases] of Object.entries(CATEGORY_ALIASES)) {
        for (const alias of aliases) {
          if (lower.includes(alias)) {
            const wsCat = cats.find((c) => c.name.toLowerCase() === canonical);
            categoryId = wsCat?.id ?? null;
            categoryName = wsCat?.name ?? canonical.charAt(0).toUpperCase() + canonical.slice(1);
            break outer;
          }
        }
      }
    }
    if (categoryId) confidence += 25;
    else needs.category = true;

    // 5) Payment method
    const pm = PAYMENT_METHODS.find(([re]) => re.test(lower));
    if (pm) confidence += 10;

    // 6) Title: "to/at <Merchant>" or first capitalized token, else category.
    let title = clean.match(/\b(?:to|at)\s+([A-Z][\w&'.-]{1,29})/)?.[1] ?? null;
    if (!title && kind === 'INCOME') {
      const word = clean.match(INCOME_WORDS)?.[0];
      if (word) title = word.charAt(0).toUpperCase() + word.slice(1);
    }
    if (!title) {
      const midSentenceCapital = clean.match(/(?<!^)\s[A-Z][a-z]{2,20}/);
      title = midSentenceCapital?.[0].trim() ?? null;
    }
    if (!title) title = categoryName ?? (kind === 'INCOME' ? 'Income' : 'Expense');

    if (isTransfer) needs.accounts = true;

    return {
      kind,
      title: title.slice(0, 60),
      amountPaise,
      occurredAt: date.toISOString(),
      categoryId,
      categoryName,
      paymentMethod: pm ? pm[1] : null,
      confidence: Math.min(95, confidence),
      needs,
      original: clean.slice(0, 200),
    };
  }

  /**
   * Receipt intake. Real OCR (Tesseract/GCV/AWS Textract) plugs in here via
   * OCR_PROVIDER; without it the endpoint returns 501 with actionable guidance.
   */
  async receipt(_workspaceId: string, _imageBase64?: string, _mimeType?: string) {
    const provider = process.env.OCR_PROVIDER;
    if (!provider) {
      throw new NotImplementedException(
        'OCR provider not configured. Set OCR_PROVIDER (tesseract|gcv|textract); then receipt text flows through POST /ai/parse for confirmation before posting.',
      );
    }
    throw new NotImplementedException(`OCR provider "${provider}" adapter not implemented yet.`);
  }

  private extractDate(lower: string, now: Date): { date: Date; dateUsed: boolean; rest: string } {
    let rest = lower;
    const dayMs = 86400_000;
    const mk = (offsetDays: number) => new Date(now.getTime() - offsetDays * dayMs);

    let m: RegExpExecArray | null;
    if ((m = /\bday before yesterday\b/.exec(rest))) return { date: mk(2), dateUsed: true, rest: rest.replace(m[0], ' ') };
    if ((m = /\b(yesterday|last night)\b/.exec(rest))) return { date: mk(1), dateUsed: true, rest: rest.replace(m[0], ' ') };
    if ((m = /\b(today|tonight|this morning|just now)\b/.exec(rest))) return { date: new Date(now), dateUsed: true, rest: rest.replace(m[0], ' ') };
    if ((m = /\b(\d{1,2}) (?:days?|weeks?|months?) ago\b/.exec(rest))) {
      const n = Number(m[1]);
      const days = rest.includes('week') ? n * 7 : rest.includes('month') ? n * 30 : n;
      return { date: mk(days), dateUsed: true, rest: rest.replace(m[0], ' ') };
    }
    if ((m = /\blast (sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/.exec(rest))) {
      const target = WEEKDAYS[m[1]];
      let diff = (now.getUTCDay() - target + 7) % 7;
      if (diff === 0) diff = 7;
      return { date: mk(diff), dateUsed: true, rest: rest.replace(m[0], ' ') };
    }
    if ((m = /\b(\d{1,2})(?:st|nd|rd|th)? (jan\w*|feb\w*|mar\w*|apr\w*|may|jun\w*|jul\w*|aug\w*|sep\w*|oct\w*|nov\w*|dec\w*)\b(?: (\d{4}))?/.exec(rest))) {
      const month = MONTHS[m[2].slice(0, 3)];
      const year = m[3] ? Number(m[3]) : now.getUTCFullYear();
      const d = new Date(Date.UTC(year, month, Number(m[1])));
      if (!Number.isNaN(d.getTime())) {
        if (!m[3] && d > now) d.setUTCFullYear(year - 1); // "25 dec" in March means last year
        return { date: d, dateUsed: true, rest: rest.replace(m[0], ' ') };
      }
    }
    if ((m = /\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/.exec(rest))) {
      const [, dd, mm, yy] = m;
      const year = yy ? (yy.length === 2 ? 2000 + Number(yy) : Number(yy)) : now.getUTCFullYear();
      const d = new Date(Date.UTC(year, Number(mm) - 1, Number(dd)));
      if (!Number.isNaN(d.getTime()) && Number(mm) >= 1 && Number(mm) <= 12) {
        return { date: d, dateUsed: true, rest: rest.replace(m[0], ' ') };
      }
    }
    return { date: new Date(now), dateUsed: false, rest };
  }
}
