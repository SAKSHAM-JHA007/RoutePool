import { NextRequest, NextResponse } from 'next/server';
import { getRequestActor } from '@/lib/auth';
import { readState } from '@/lib/store';
import { hydrateStoreFromDb } from '@/lib/store-db';
import { formatInrFromPaise, formatIstDateTime } from '@/lib/time';

export async function GET(req: NextRequest, context: { params: Promise<{ id: string }> }) {
  const actor = getRequestActor(req);
  if (!actor) {
    return new NextResponse('Unauthorized', { status: 401 });
  }
  if (actor.role !== 'SUPER_ADMIN' && actor.role !== 'COMPANY_ADMIN') {
    return new NextResponse('Forbidden: Billing access restricted to admins', { status: 403 });
  }

  const { id } = await context.params;
  await hydrateStoreFromDb();
  const state = readState();
  const invoice = state.invoices.find(
    (i) => i.id === id && (actor.role === 'SUPER_ADMIN' || i.companyId === actor.companyId),
  );
  if (!invoice) {
    return new NextResponse('Invoice not found', { status: 404 });
  }

  const company = state.companies.find((c) => c.id === invoice.companyId);
  const escapeHtml = (value: string) =>
    value
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');

  const linesHtml = invoice.lines
    .map(
      (line) => `<tr>
        <td>${escapeHtml(line.description)}</td>
        <td style="text-align:right">${line.quantity}</td>
        <td style="text-align:right">${formatInrFromPaise(line.unitPricePaise)}</td>
        <td style="text-align:right">${formatInrFromPaise(line.lineTotalPaise)}</td>
      </tr>`,
    )
    .join('');

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>GST Invoice ${escapeHtml(invoice.invoiceNumber)}</title>
  <style>
    body { font-family: Inter, system-ui, sans-serif; color: #0B1C30; margin: 40px; max-width: 780px; }
    h1 { color: #0F1E36; margin: 0 0 4px; }
    table { width: 100%; border-collapse: collapse; margin-top: 24px; }
    th, td { border-bottom: 1px solid #C5C6CE; padding: 10px 8px; text-align: left; font-size: 14px; }
    th { background: #EFF4FF; }
    .totals { margin-top: 20px; width: 320px; margin-left: auto; }
    .totals td { border: none; padding: 4px 8px; }
    @media print { button { display: none; } }
  </style>
</head>
<body>
  <div style="display:flex;justify-content:space-between;align-items:flex-start;">
    <div>
      <h1>RoutePool Tax Invoice</h1>
      <div>Invoice #: <strong>${escapeHtml(invoice.invoiceNumber)}</strong></div>
      <div>Issued: ${escapeHtml(formatIstDateTime(invoice.issuedAt))} IST · SAC: ${escapeHtml(invoice.sacCode)}</div>
    </div>
    <button onclick="window.print()" style="padding:8px 14px;background:#0F1E36;color:#fff;border:none;border-radius:6px;cursor:pointer;">Print / Save PDF</button>
  </div>
  <hr style="margin:20px 0;border:none;border-top:1px solid #C5C6CE;" />
  <div><strong>Billed To:</strong> ${escapeHtml(company?.legalName ?? 'Company')}</div>
  <div><strong>GSTIN:</strong> ${escapeHtml(invoice.gstin ?? 'Unregistered')} · <strong>Status:</strong> ${escapeHtml(invoice.status)}</div>
  <table>
    <thead><tr><th>Description</th><th style="text-align:right">Qty</th><th style="text-align:right">Unit</th><th style="text-align:right">Total</th></tr></thead>
    <tbody>${linesHtml}</tbody>
  </table>
  <table class="totals">
    <tr><td>Subtotal</td><td style="text-align:right">${formatInrFromPaise(invoice.subtotalPaise)}</td></tr>
    <tr><td>CGST (9%)</td><td style="text-align:right">${formatInrFromPaise(invoice.cgstPaise)}</td></tr>
    <tr><td>SGST (9%)</td><td style="text-align:right">${formatInrFromPaise(invoice.sgstPaise)}</td></tr>
    <tr style="font-weight:700;font-size:16px;"><td>Total</td><td style="text-align:right">${formatInrFromPaise(invoice.totalPaise)}</td></tr>
  </table>
</body>
</html>`;

  return new NextResponse(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy':
        "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'",
    },
  });
}
