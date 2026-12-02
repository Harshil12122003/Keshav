interface StatusBadgeProps {
  status: 'Present' | 'Absent' | 'Not Marked' | 'Active' | 'Inactive';
}

export function StatusBadge({ status }: StatusBadgeProps) {
  const styles: Record<string, string> = {
    Present: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Active: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Absent: 'bg-red-50 text-red-700 border-red-200',
    Inactive: 'bg-stone-100 text-stone-600 border-stone-200',
    'Not Marked': 'bg-amber-50 text-amber-800 border-amber-200',
  };

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${
        styles[status] || 'bg-cream-100 text-charcoal-800 border-cream-200'
      }`}
    >
      {status}
    </span>
  );
}
