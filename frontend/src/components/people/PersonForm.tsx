import React, { useEffect, useState } from 'react';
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

export function PersonForm({
  initialPerson,
  nextPersonCode,
  onSubmit,
  onCancel,
}: PersonFormProps) {
  const [fullName, setFullName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [address, setAddress] = useState('');
  const [status, setStatus] = useState<PersonStatus>('Active');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialPerson) {
      setFullName(initialPerson.full_name);
      setMobileNumber(initialPerson.mobile_number || '');
      setAddress(initialPerson.address || '');
      setStatus(initialPerson.status);
    } else {
      setFullName('');
      setMobileNumber('');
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

    setSubmitting(true);
    try {
      await onSubmit({
        full_name: fullName.trim(),
        mobile_number: mobileNumber.trim(),
        address: address.trim(),
        status,
        ...(initialPerson ? {} : { person_code: nextPersonCode }),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save person');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Input
          label="Unique Person ID"
          value={initialPerson ? initialPerson.person_code : nextPersonCode}
          readOnly
          helperText="Automatically generated"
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

      <Input
        label="Mobile Number"
        type="tel"
        value={mobileNumber}
        onChange={(e) => setMobileNumber(e.target.value)}
        placeholder="Optional (e.g., 9876543210)"
      />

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
          {initialPerson ? 'Save Changes' : 'Register Person'}
        </Button>
      </div>
    </form>
  );
}
