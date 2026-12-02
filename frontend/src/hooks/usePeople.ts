import { useCallback, useEffect, useState } from 'react';
import { peopleService } from '../services/peopleService';
import { Person } from '../types/person';

export function usePeople(initialStatus: string = 'All') {
  const [people, setPeople] = useState<Person[]>([]);
  const [nextPersonCode, setNextPersonCode] = useState<string>('BAPS-001');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState(initialStatus);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchPeople = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await peopleService.list({ search, status: statusFilter });
      setPeople(data.people);
      setNextPersonCode(data.next_person_code);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load people');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    fetchPeople();
  }, [fetchPeople]);

  return {
    people,
    nextPersonCode,
    search,
    setSearch,
    statusFilter,
    setStatusFilter,
    loading,
    error,
    refresh: fetchPeople,
  };
}
