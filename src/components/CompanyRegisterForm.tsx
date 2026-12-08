'use client';

import { useState } from 'react';

export function CompanyRegisterForm() {
  const [legalName, setLegalName] = useState('');
  const [tradeName, setTradeName] = useState('');
  const [gstin, setGstin] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    setError(null);
    try {
      const res = await fetch('/api/public/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ legalName, tradeName, gstin, contactEmail, contactPhone }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Registration failed');
        return;
      }
      setMessage(`Application received for ${data.company.tradeName} (Pending Ops Approval).`);
      setLegalName('');
      setTradeName('');
      setGstin('');
      setContactEmail('');
      setContactPhone('');
    } catch {
      setError('Network error while submitting application');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="grid gap-4 md:grid-cols-2">
      <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
        Legal Entity Name
        <input
          required
          value={legalName}
          onChange={(e) => setLegalName(e.target.value)}
          placeholder="e.g., MetroDeliver Logistics Pvt Ltd"
          className="rp-input bg-white"
        />
      </label>
      <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
        Brand / Trade Name
        <input
          required
          value={tradeName}
          onChange={(e) => setTradeName(e.target.value)}
          placeholder="e.g., MetroDeliver"
          className="rp-input bg-white"
        />
      </label>
      <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
        Operations Contact Email
        <input
          required
          type="email"
          value={contactEmail}
          onChange={(e) => setContactEmail(e.target.value)}
          placeholder="ops@company.in"
          className="rp-input bg-white"
        />
      </label>
      <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-700">
        Contact Phone
        <input
          required
          value={contactPhone}
          onChange={(e) => setContactPhone(e.target.value)}
          placeholder="+919845000000"
          className="rp-input bg-white"
        />
      </label>
      <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-700 md:col-span-2">
        GSTIN (Optional)
        <input
          value={gstin}
          onChange={(e) => setGstin(e.target.value.toUpperCase())}
          placeholder="29AABCM1234F1Z5"
          className="rp-input bg-white uppercase"
        />
      </label>
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1 md:col-span-2">
        <button
          type="submit"
          disabled={busy}
          className="rp-btn rounded-full bg-primary px-7 py-3 text-sm font-semibold text-white shadow-sm hover:bg-primary-container disabled:opacity-60"
        >
          {busy ? 'Submitting...' : 'Submit Application'}
        </button>
        {message && (
          <p className="rp-toast-enter text-xs font-medium text-emerald-700">{message}</p>
        )}
        {error && <p className="rp-toast-enter text-xs font-medium text-rose-700">{error}</p>}
      </div>
    </form>
  );
}
