import React from 'react';

interface SummaryCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: React.ReactNode;
  accentClass?: string;
}

export function SummaryCard({
  title,
  value,
  subtitle,
  icon,
  accentClass = 'bg-saffron-50 text-saffron-600 border-saffron-100',
}: SummaryCardProps) {
  return (
    <div className="bg-white rounded-2xl border border-cream-200 p-3.5 sm:p-5 shadow-sm flex items-start justify-between gap-2.5 sm:gap-4">
      <div className="min-w-0">
        <p className="text-[11px] sm:text-xs font-medium uppercase tracking-wider text-charcoal-700/70 leading-tight">
          {title}
        </p>
        <p className="mt-1.5 sm:mt-2 text-xl sm:text-2xl font-bold text-charcoal-900">{value}</p>
        {subtitle && (
          <p className="mt-1 text-[11px] sm:text-xs text-charcoal-700/70 truncate">{subtitle}</p>
        )}
      </div>
      <div
        className={`h-9 w-9 sm:h-11 sm:w-11 rounded-xl border flex items-center justify-center shrink-0 ${accentClass}`}
      >
        {icon}
      </div>
    </div>
  );
}
