import { Expense, Person, SimplifiedTransaction } from '../types';
import { calculateExpensePayments, calculateSingleExpenseShares } from '../services/settlementEngine';

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function truncateText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed.trimEnd()}…`;
}

function wrapTextLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines = 2): string[] {
  if (ctx.measureText(text).width <= maxWidth) return [text];

  const tokens = text.split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < tokens.length; i++) {
    const word = tokens[i];
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      if (lines.length === maxLines - 1) {
        lines.push(truncateText(ctx, tokens.slice(i).join(' '), maxWidth));
        return lines;
      }
      current = word;
    }
  }

  if (current) lines.push(truncateText(ctx, current, maxWidth));
  return lines;
}

const MONTH_SHORT_TITLE = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function parseIsoDateParts(iso: string): { year: number; monthIdx: number; day: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const monthIdx = Number(m[2]) - 1;
  const day = Number(m[3]);
  if (monthIdx < 0 || monthIdx > 11 || day < 1 || day > 31) return null;
  return { year, monthIdx, day };
}

function formatShortDate(iso: string): string {
  const parts = parseIsoDateParts(iso);
  if (!parts) return iso;
  return `${MONTH_SHORT_TITLE[parts.monthIdx]} ${parts.day}`;
}

function formatReadablePeriod(dateRange: string): string {
  const rangeMatch = /^(\d{4}-\d{2}-\d{2})\s*(?:to|→|-|–)\s*(\d{4}-\d{2}-\d{2})$/i.exec(dateRange.trim());
  if (!rangeMatch) return dateRange;

  const s = parseIsoDateParts(rangeMatch[1]);
  const e = parseIsoDateParts(rangeMatch[2]);
  if (!s || !e) return dateRange;

  if (s.year === e.year && s.monthIdx === e.monthIdx) {
    return `${MONTH_SHORT_TITLE[s.monthIdx]} ${s.day} – ${e.day}, ${s.year}`;
  }
  if (s.year === e.year) {
    return `${MONTH_SHORT_TITLE[s.monthIdx]} ${s.day} – ${MONTH_SHORT_TITLE[e.monthIdx]} ${e.day}, ${s.year}`;
  }
  return `${MONTH_SHORT_TITLE[s.monthIdx]} ${s.day}, ${s.year} – ${MONTH_SHORT_TITLE[e.monthIdx]} ${e.day}, ${e.year}`;
}

function formatCurrencyAmount(currency: string, amount: number, allowDecimals = true): string {
  const rounded = Number(amount.toFixed(2));
  const formatted = allowDecimals
    ? rounded.toLocaleString('en-IN', { maximumFractionDigits: 2 })
    : Math.round(amount).toLocaleString('en-IN');
  return `${currency}${formatted}`;
}

export interface ReceiptTransactionItem {
  fromName: string;
  toName: string;
  amount: number;
}

export interface ReceiptExpenseItem {
  date: string;
  description: string;
  category?: string;
  paidByName: string;
  sharesSummary?: string;
  totalAmount: number;
  isSettled?: boolean;
}

export interface SettlementReceiptData {
  title: string;
  dateRange: string;
  currency: string;
  groupName?: string;
  totalSpent?: number;
  fileName?: string;
  roundTransactions?: boolean;
  transactions: ReceiptTransactionItem[];
  expenses?: ReceiptExpenseItem[];
}

export function buildReceiptTransactions(
  transactions: SimplifiedTransaction[],
  members: Person[]
): ReceiptTransactionItem[] {
  return transactions.map((tx) => {
    const debtor = members.find((m) => m.id === tx.from);
    const creditor = members.find((m) => m.id === tx.to);
    return {
      fromName: debtor ? debtor.name : 'Unknown',
      toName: creditor ? creditor.name : 'Unknown',
      amount: tx.amount
    };
  });
}

export function buildReceiptExpenses(
  expenses: Expense[],
  members: Person[]
): ReceiptExpenseItem[] {
  const getMemberName = (id: string) => members.find((m) => m.id === id)?.name || 'Unknown';
  const formatShareAmt = (val: number) =>
    Number(val.toFixed(2)).toLocaleString('en-IN', { maximumFractionDigits: 2 });

  return [...expenses]
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt))
    .map((exp) => {
      const payments = calculateExpensePayments(exp);
      const payers = Object.entries(payments)
        .filter(([, amt]) => amt > 0)
        .map(([id]) => getMemberName(id));
      const paidByName = payers.length > 1 ? payers.join(' & ') : payers[0] || getMemberName(exp.paidBy);

      const sharesMap = calculateSingleExpenseShares(exp);
      const sharesParts = Object.entries(sharesMap)
        .filter(([, share]) => share > 0)
        .map(([id, share]) => `${getMemberName(id)}(${formatShareAmt(share)})`);

      return {
        date: exp.date,
        description: exp.description,
        category: exp.category,
        paidByName,
        sharesSummary: sharesParts.join(', '),
        totalAmount: exp.totalAmount,
        isSettled: exp.isSettled
      };
    });
}

export function buildReceiptFilename(data: SettlementReceiptData): string {
  if (data.fileName && data.fileName.trim()) {
    const clean = data.fileName.trim().replace(/[\\/:*?"<>|]/g, '-');
    return clean.toLowerCase().endsWith('.jpg') ? clean : `${clean}.jpg`;
  }

  // Match "YYYY-MM-DD to YYYY-MM-DD" -> "Dec-14-20-settlement-receipt.jpg"
  const rangeMatch = /^(\d{4}-\d{2}-\d{2})\s*(?:to|→|-|–)\s*(\d{4}-\d{2}-\d{2})$/i.exec(data.dateRange.trim());
  if (rangeMatch) {
    const s = parseIsoDateParts(rangeMatch[1]);
    const e = parseIsoDateParts(rangeMatch[2]);
    if (s && e) {
      if (s.year === e.year && s.monthIdx === e.monthIdx) {
        return `${MONTH_SHORT_TITLE[s.monthIdx]}-${s.day}-${e.day}-settlement-receipt.jpg`;
      }
      if (s.year === e.year) {
        return `${MONTH_SHORT_TITLE[s.monthIdx]}-${s.day}-${MONTH_SHORT_TITLE[e.monthIdx]}-${e.day}-settlement-receipt.jpg`;
      }
      return `${MONTH_SHORT_TITLE[s.monthIdx]}-${s.day}-${s.year}-${MONTH_SHORT_TITLE[e.monthIdx]}-${e.day}-${e.year}-settlement-receipt.jpg`;
    }
  }

  // Match "Daily Settlement: YYYY-MM-DD" -> "Dec-17-daily-settlement-receipt.jpg"
  const dailyMatch = /(\d{4}-\d{2}-\d{2})/.exec(data.title);
  if (dailyMatch) {
    const d = parseIsoDateParts(dailyMatch[1]);
    if (d) {
      return `${MONTH_SHORT_TITLE[d.monthIdx]}-${d.day}-daily-settlement-receipt.jpg`;
    }
  }

  const safeTitle = data.title
    .replace(/[\\/:*?"<>|]/g, ' ')
    .trim()
    .replace(/\s+/g, '-');

  return safeTitle ? `${safeTitle}-receipt.jpg` : 'settlement-receipt.jpg';
}

export async function generateSettlementReceiptBlob(
  data: SettlementReceiptData,
  mimeType: 'image/jpeg' | 'image/png' = 'image/jpeg'
): Promise<Blob> {
  const width = 760;
  const padding = 40;
  const contentWidth = width - padding * 2;

  const sortedTransactions = [...data.transactions].sort((a, b) => a.fromName.localeCompare(b.fromName));
  const expensesList = data.expenses ?? [];
  const hasExpensesSection = expensesList.length > 0;
  const computedTotalSpent =
    data.totalSpent !== undefined
      ? data.totalSpent
      : expensesList.reduce((sum, e) => sum + e.totalAmount, 0);

  // Dynamic layout heights
  const headerHeight = 148;
  const sectionLabelHeight = 26;
  const txRowHeight = 64;
  const txCount = Math.max(1, sortedTransactions.length);
  const txSectionHeight = sectionLabelHeight + txCount * txRowHeight;

  // Pre-measure expense rows so multi-member share breakdowns can wrap cleanly onto 2 lines if needed
  const measureCanvas = document.createElement('canvas');
  const mCtx = measureCanvas.getContext('2d');
  const measuredExpenseRows = expensesList.map((exp) => {
    const expAmtStr = formatCurrencyAmount(data.currency, exp.totalAmount);
    let expAmtW = 64;
    let metaLines: string[] = [];
    const detailPart = exp.sharesSummary || exp.category || '';
    const metaStr = detailPart
      ? `${formatShortDate(exp.date)}  •  Paid by ${exp.paidByName}  •  ${detailPart}`
      : `${formatShortDate(exp.date)}  •  Paid by ${exp.paidByName}`;

    if (mCtx) {
      mCtx.font = 'bold 14px system-ui, -apple-system, sans-serif';
      expAmtW = mCtx.measureText(expAmtStr).width;
      mCtx.font = '500 11.5px system-ui, -apple-system, sans-serif';
      metaLines = wrapTextLines(mCtx, metaStr, contentWidth - expAmtW - 52, 2);
    } else {
      metaLines = [metaStr];
    }

    const rowHeight = metaLines.length > 1 ? 72 : 56;
    return { exp, expAmtStr, expAmtW, metaLines, rowHeight };
  });

  const expenseSectionGap = hasExpensesSection ? 22 : 0;
  const expenseSectionHeaderHeight = hasExpensesSection ? 32 : 0;
  const expensesBoxHeight = hasExpensesSection
    ? measuredExpenseRows.reduce((sum, r) => sum + r.rowHeight, 0)
    : 0;
  const footerHeight = 52;

  const totalHeight =
    headerHeight +
    txSectionHeight +
    expenseSectionGap +
    expenseSectionHeaderHeight +
    expensesBoxHeight +
    footerHeight;

  const canvas = document.createElement('canvas');
  canvas.width = width * 2; // 2x retina DPI
  canvas.height = totalHeight * 2;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not get canvas context');

  ctx.scale(2, 2);

  // Clean Light Background
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, totalHeight);

  // Top emerald accent bar
  const topBarGrad = ctx.createLinearGradient(0, 0, width, 0);
  topBarGrad.addColorStop(0, '#10b981');
  topBarGrad.addColorStop(1, '#059669');
  ctx.fillStyle = topBarGrad;
  ctx.fillRect(0, 0, width, 6);

  // Header Badge: "ShareSplit" (soft mint + emerald border matching ShareSplit UI)
  ctx.fillStyle = '#ecfdf5';
  roundRect(ctx, padding, 28, 104, 28, 9);
  ctx.fill();
  ctx.strokeStyle = '#a7f3d0';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = '#047857';
  ctx.font = 'bold 13px system-ui, -apple-system, sans-serif';
  ctx.fillText('ShareSplit', padding + 18, 46);

  // Optional Group Name Tag next to badge
  if (data.groupName) {
    ctx.fillStyle = '#64748b';
    ctx.font = '600 13px system-ui, -apple-system, sans-serif';
    ctx.fillText(`•  ${data.groupName}`, padding + 116, 46);
  }

  // Right-side Total Spent summary chip (when total or expenses are present)
  if (data.totalSpent !== undefined || hasExpensesSection) {
    const chipW = 166;
    const chipH = 58;
    const chipX = width - padding - chipW;
    const chipY = 34;

    ctx.fillStyle = '#f8fafc';
    roundRect(ctx, chipX, chipY, chipW, chipH, 12);
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#64748b';
    ctx.font = 'bold 10px system-ui, -apple-system, sans-serif';
    ctx.fillText('TOTAL SPENT', chipX + 16, chipY + 21);

    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
    const totalStr = formatCurrencyAmount(data.currency, computedTotalSpent);
    ctx.fillText(truncateText(ctx, totalStr, chipW - 32), chipX + 16, chipY + 45);
  }

  // Main Title
  const titleMaxWidth = data.totalSpent !== undefined || hasExpensesSection ? contentWidth - 186 : contentWidth;
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 24px system-ui, -apple-system, sans-serif';
  ctx.fillText(truncateText(ctx, data.title, titleMaxWidth), padding, 88);

  // Readable Date Range Subtitle
  ctx.fillStyle = '#64748b';
  ctx.font = '500 14px system-ui, -apple-system, sans-serif';
  ctx.fillText(`Period: ${formatReadablePeriod(data.dateRange)}`, padding, 114);

  // Crisp subtle divider
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padding, 132);
  ctx.lineTo(width - padding, 132);
  ctx.stroke();

  // Section 1: NET SETTLEMENT
  let y = 154;
  ctx.fillStyle = '#64748b';
  ctx.font = 'bold 11px system-ui, -apple-system, sans-serif';
  ctx.fillText('NET SETTLEMENT', padding, y);
  y += 14;

  if (sortedTransactions.length === 0) {
    ctx.fillStyle = '#ecfdf5';
    roundRect(ctx, padding, y, contentWidth, 54, 14);
    ctx.fill();
    ctx.strokeStyle = '#a7f3d0';
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = '#047857';
    ctx.font = 'bold 14px system-ui, -apple-system, sans-serif';
    ctx.fillText('✓  All settled — no debt transfers needed for this period', padding + 20, y + 32);
    y += txRowHeight;
  } else {
    for (const tx of sortedTransactions) {
      // Soft clean row card
      ctx.fillStyle = '#f8fafc';
      roundRect(ctx, padding, y, contentWidth, 54, 14);
      ctx.fill();
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Left emerald indicator bar inside row
      ctx.fillStyle = '#10b981';
      roundRect(ctx, padding + 10, y + 13, 4, 28, 2);
      ctx.fill();

      const amtStr = formatCurrencyAmount(data.currency, tx.amount, data.roundTransactions === false);
      ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
      const amtWidth = ctx.measureText(amtStr).width;

      // Debtor -> Creditor
      const maxNamesWidth = contentWidth - amtWidth - 70;
      ctx.font = 'bold 15px system-ui, -apple-system, sans-serif';
      const debtorText = truncateText(ctx, tx.fromName, maxNamesWidth * 0.45);
      const debtorWidth = ctx.measureText(debtorText).width;

      ctx.fillStyle = '#0f172a';
      ctx.fillText(debtorText, padding + 26, y + 33);

      const arrowLabel = 'pays →';
      ctx.fillStyle = '#059669';
      ctx.font = 'bold 12px system-ui, -apple-system, sans-serif';
      const arrowX = padding + 36 + debtorWidth;
      ctx.fillText(arrowLabel, arrowX, y + 32);
      const arrowWidth = ctx.measureText(arrowLabel).width;

      const creditorX = arrowX + arrowWidth + 10;
      const remainingCreditorW = Math.max(60, width - padding - amtWidth - 36 - creditorX);
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 15px system-ui, -apple-system, sans-serif';
      ctx.fillText(truncateText(ctx, tx.toName, remainingCreditorW), creditorX, y + 33);

      // Amount right-aligned
      ctx.fillStyle = '#059669';
      ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
      ctx.fillText(amtStr, width - padding - 20 - amtWidth, y + 34);

      y += txRowHeight;
    }
  }

  // Section 2: EXPENSE DETAILS BELOW SETTLEMENT
  if (hasExpensesSection) {
    y += 10;
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padding, y);
    ctx.lineTo(width - padding, y);
    ctx.stroke();

    y += 26;
    ctx.fillStyle = '#64748b';
    ctx.font = 'bold 11px system-ui, -apple-system, sans-serif';
    ctx.fillText(`EXPENSE DETAILS (${expensesList.length})`, padding, y);

    const totalHeaderStr = `Total: ${formatCurrencyAmount(data.currency, computedTotalSpent)}`;
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 12px system-ui, -apple-system, sans-serif';
    const thW = ctx.measureText(totalHeaderStr).width;
    ctx.fillText(totalHeaderStr, width - padding - thW, y);

    y += 14;

    // Expenses container card (clipped for crisp rounded corners on zebra rows)
    ctx.save();
    roundRect(ctx, padding, y, contentWidth, expensesBoxHeight, 14);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.clip();

    let currentRowY = y;
    measuredExpenseRows.forEach((row, idx) => {
      const { exp, expAmtStr, expAmtW, metaLines, rowHeight } = row;
      const rowY = currentRowY;

      // Alternating subtle zebra tint
      if (idx % 2 === 1) {
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(padding, rowY, contentWidth, rowHeight);
      }

      // Row bottom border
      if (idx < measuredExpenseRows.length - 1) {
        ctx.strokeStyle = '#f1f5f9';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(padding + 16, rowY + rowHeight);
        ctx.lineTo(width - padding - 16, rowY + rowHeight);
        ctx.stroke();
      }

      // Right-aligned amount
      ctx.font = 'bold 14px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = exp.isSettled ? '#64748b' : '#0f172a';
      ctx.fillText(expAmtStr, width - padding - 18 - expAmtW, rowY + 32);

      // Left Line 1: Expense Title (+ optional Settled pill)
      const badgeW = exp.isSettled ? 62 : 0;
      const maxTitleW = contentWidth - expAmtW - 56 - badgeW;
      ctx.font = '600 13.5px system-ui, -apple-system, sans-serif';
      const titleTxt = truncateText(ctx, exp.description || 'Expense', maxTitleW);
      ctx.fillStyle = '#0f172a';
      ctx.fillText(titleTxt, padding + 18, rowY + 24);

      if (exp.isSettled) {
        const tW = ctx.measureText(titleTxt).width;
        const bX = padding + 26 + tW;
        const bY = rowY + 12;
        ctx.fillStyle = '#ecfdf5';
        roundRect(ctx, bX, bY, 52, 17, 6);
        ctx.fill();
        ctx.fillStyle = '#059669';
        ctx.font = 'bold 10px system-ui, -apple-system, sans-serif';
        ctx.fillText('Settled', bX + 8, bY + 12);
      }

      // Left Line 2(+3): Date • Paid by Name • Member Shares
      ctx.fillStyle = '#64748b';
      ctx.font = '500 11.5px system-ui, -apple-system, sans-serif';
      metaLines.forEach((line, lineIdx) => {
        ctx.fillText(line, padding + 18, rowY + 42 + lineIdx * 15);
      });

      currentRowY += rowHeight;
    });

    ctx.restore();
    roundRect(ctx, padding, y, contentWidth, expensesBoxHeight, 14);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.stroke();

    y += expensesBoxHeight;
  }

  // Footer
  ctx.fillStyle = '#94a3b8';
  ctx.font = '500 11px system-ui, -apple-system, sans-serif';
  const footerText = 'Generated with ShareSplit';
  const footerW = ctx.measureText(footerText).width;
  ctx.fillText(footerText, (width - footerW) / 2, totalHeight - 18);

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('Canvas toBlob failed'));
      },
      mimeType,
      0.95
    );
  });
}

/**
 * Native Mobile Share: Shares strictly the JPEG image file with NO text message or caption.
 * Android OS treats this purely as an image intent, putting WhatsApp directly in the first row.
 */
export async function shareOrDownloadReceipt(
  data: SettlementReceiptData,
  onToast?: (msg: string, type?: 'info' | 'error' | 'success') => void
) {
  const filename = buildReceiptFilename(data);
  try {
    const blob = await generateSettlementReceiptBlob(data, 'image/jpeg');
    const file = new File([blob], filename, { type: 'image/jpeg' });

    // 1. Mobile native share sheet: Share ONLY image file, NO text message
    if (navigator.share && navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({
        files: [file]
      });
      return;
    }

    // 2. Desktop / Laptop: Copy image to clipboard & open WhatsApp Web for seamless Ctrl+V pasting
    try {
      const pngBlob = await generateSettlementReceiptBlob(data, 'image/png');
      if (navigator.clipboard && window.ClipboardItem) {
        await navigator.clipboard.write([
          new ClipboardItem({ 'image/png': pngBlob })
        ]);
        downloadBlobFile(blob, filename);
        window.open('https://web.whatsapp.com', '_blank', 'noopener,noreferrer');
        onToast?.('Receipt image copied! Opening WhatsApp Web (press Ctrl+V to paste).', 'success');
        return;
      }
    } catch (clipErr) {
      console.warn('Clipboard write skipped or failed:', clipErr);
    }

    // 3. Fallback to direct download
    downloadBlobFile(blob, filename);
    onToast?.(`Saved "${filename}" to your device!`, 'success');
  } catch (err: any) {
    if (err.name === 'AbortError') return; // User simply closed the share sheet
    console.error('Share receipt error:', err);
    try {
      const blob = await generateSettlementReceiptBlob(data, 'image/jpeg');
      downloadBlobFile(blob, filename);
      onToast?.(`Saved "${filename}" to downloads!`, 'success');
    } catch {
      onToast?.('Could not share or download receipt image', 'error');
    }
  }
}

/**
 * Direct Download: Saves the settlement receipt image directly to user's device/gallery.
 */
export async function downloadReceiptImage(
  data: SettlementReceiptData,
  onToast?: (msg: string, type?: 'info' | 'error' | 'success') => void
) {
  const filename = buildReceiptFilename(data);
  try {
    const blob = await generateSettlementReceiptBlob(data, 'image/jpeg');
    downloadBlobFile(blob, filename);
    onToast?.(`Downloaded "${filename}"!`, 'success');
  } catch (err: any) {
    console.error('Download receipt error:', err);
    onToast?.('Could not download receipt image', 'error');
  }
}

/**
 * Copy to Clipboard: Copies image directly so user can paste it into WhatsApp or any chat.
 */
export async function copyReceiptImage(
  data: SettlementReceiptData,
  onToast?: (msg: string, type?: 'info' | 'error' | 'success') => void
) {
  try {
    const blob = await generateSettlementReceiptBlob(data, 'image/png');
    if (navigator.clipboard && window.ClipboardItem) {
      await navigator.clipboard.write([
        new ClipboardItem({ 'image/png': blob })
      ]);
      onToast?.('Receipt image copied! You can paste directly into WhatsApp', 'success');
      return true;
    }
    throw new Error('Clipboard image not supported');
  } catch (err) {
    console.warn('Clipboard copy failed:', err);
    onToast?.('Copy not supported on this browser. Use Share or Download.', 'info');
    return false;
  }
}

function downloadBlobFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Universal WhatsApp sharing link:
 * Works on both Mobile devices (launches WhatsApp mobile app) and Laptop / Desktop (opens WhatsApp Web).
 */
export function openWhatsApp(text: string) {
  const encoded = encodeURIComponent(text);
  const isMobile = typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
  const url = isMobile
    ? `https://api.whatsapp.com/send?text=${encoded}`
    : `https://web.whatsapp.com/send?text=${encoded}`;
  window.open(url, '_blank', 'noopener,noreferrer');
}
