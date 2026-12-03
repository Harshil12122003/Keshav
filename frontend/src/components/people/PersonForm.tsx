import React, { useEffect, useState } from 'react';
import { Check } from 'lucide-react';
import { Person, PersonPayload, PersonStatus } from '../../types/person';
import { formatKolkataDate, getTodayKolkataDate } from '../../utils/dateFormat';
import { Button } from '../common/Button';
import { Input } from '../common/Input';

interface PersonFormProps {
  initialPerson?: Person | null;
  nextPersonCode: string;
  onSubmit: (payload: PersonPayload) => Promise<void>;
  onCancel: () => void;
}

function extractIndianDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length > 10 && digits.startsWith('91')) {
    return digits.slice(2, 12);
  }
  return digits.slice(0, 10);
}

function formatIndianDigits(digits: string): string {
  if (digits.length <= 5) return digits;
  return `${digits.slice(0, 5)} ${digits.slice(5)}`;
}

export function PersonForm({
  initialPerson,
  nextPersonCode,
  onSubmit,
  onCancel,
}: PersonFormProps) {
  const [fullName, setFullName] = useState('');
  const [mobileDigits, setMobileDigits] = useState('');
  const [address, setAddress] = useState('');
  const [status, setStatus] = useState<PersonStatus>('Active');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialPerson) {
      setFullName(initialPerson.full_name);
      setMobileDigits(extractIndianDigits(initialPerson.mobile_number || ''));
      setAddress(initialPerson.address || '');
      setStatus(initialPerson.status);
    } else {
      setFullName('');
      setMobileDigits('');
      setAddress('');
      setStatus('Active');
    }
  }, [initialPerson]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (fullName.trim().length < 2) {
      setError('Full name must be at least 2 characters.');
      return;
    }
    if (mobileDigits.length > 0 && mobileDigits.length < 10) {
      setError('Please enter a valid 10-digit mobile number (or leave it blank).');
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({
        full_name: fullName.trim(),
        mobile_number: mobileDigits,
        address: address.trim(),
        status,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save member');
    } finally {
      setSubmitting(false);
    }
  };

  const isPartialMobile = mobileDigits.length > 0 && mobileDigits.length < 10;
  const isCompleteMobile = mobileDigits.length === 10;

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Input
          label="Permanent Member ID"
          value={initialPerson ? initialPerson.person_code : nextPersonCode}
          readOnly
          helperText="Permanent sequential ID"
        />
        <Input
          label="Registration Date"
          value={formatKolkataDate(
            initialPerson ? initialPerson.registration_date : getTodayKolkataDate()
          )}
          readOnly
          helperText="Auto-assigned (IST)"
        />
      </div>

      <Input
        label="Full Name"
        required
        value={fullName}
        onChange={(e) => setFullName(e.target.value)}
        placeholder="Enter full name"
      />

      <div>
        <label htmlFor="mobileNumber" className="block text-sm font-medium text-charcoal-800 mb-1.5">
          Mobile Number
        </label>
        <div
          className={`flex items-center rounded-xl border bg-white overflow-hidden transition-all ${
            isPartialMobile
              ? 'border-rose-400 ring-2 ring-rose-100'
              : isCompleteMobile
              ? 'border-emerald-400 ring-2 ring-emerald-100'
              : 'border-cream-200 focus-within:border-saffron-600 focus-within:ring-2 focus-within:ring-saffron-500/30'
          }`}
        >
          <div className="flex items-center gap-1.5 px-3 py-2.5 bg-cream-50/70 border-r border-cream-200 shrink-0 select-none">
            <span className="text-[11px] font-bold tracking-wide text-charcoal-700/75">IN</span>
            <span className="text-sm font-semibold text-charcoal-800">+91</span>
          </div>

          <input
            id="mobileNumber"
            type="tel"
            inputMode="numeric"
            value={formatIndianDigits(mobileDigits)}
            onChange={(e) => setMobileDigits(extractIndianDigits(e.target.value))}
            placeholder="98765 43210"
            className="w-full px-3 py-2 text-sm text-charcoal-900 placeholder:text-charcoal-700/40 focus:outline-none bg-transparent tracking-wide"
          />

          <div className="pr-2.5 shrink-0 flex items-center">
            {isPartialMobile && (
              <span className="px-2 py-0.5 rounded-md bg-rose-50 border border-rose-200 text-rose-600 text-xs font-semibold tabular-nums">
                {mobileDigits.length}/10
              </span>
            )}
            {isCompleteMobile && (
              <Check className="h-4 w-4 text-emerald-600 stroke-[2.5]" aria-label="Valid 10-digit number" />
            )}
          </div>
        </div>
      </div>

      <div>
        <label htmlFor="address" className="block text-sm font-medium text-charcoal-800 mb-1.5">
          Address
        </label>
        <textarea
          id="address"
          rows={2}
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="Optional residential address"
          className="w-full rounded-xl border border-cream-200 bg-white px-3.5 py-2 text-sm text-charcoal-900 placeholder:text-charcoal-700/40 focus:outline-none focus:ring-2 focus:ring-saffron-500/30 focus:border-saffron-600"
        />
      </div>

      <div>
        <label htmlFor="status" className="block text-sm font-medium text-charcoal-800 mb-1.5">
          Status
        </label>
        <select
          id="status"
          value={status}
          onChange={(e) => setStatus(e.target.value as PersonStatus)}
          className="w-full rounded-xl border border-cream-200 bg-white px-3.5 py-2 text-sm text-charcoal-900 focus:outline-none focus:ring-2 focus:ring-saffron-500/30 focus:border-saffron-600"
        >
          <option value="Active">Active</option>
          <option value="Inactive">Inactive</option>
        </select>
      </div>

      <div className="flex items-center justify-end gap-3 pt-3 border-t border-cream-200">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" loading={submitting}>
          {initialPerson ? 'Save Changes' : 'Register Member'}
        </Button>
      </div>
    </form>
  );
}
