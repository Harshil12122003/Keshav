import { Menu, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';
import { formatKolkataDate, getTodayKolkataDate } from '../../utils/dateFormat';

interface HeaderProps {
  title: string;
  onMenuClick: () => void;
}

export function Header({ title, onMenuClick }: HeaderProps) {
  const { admin } = useAuth();
  const todayFormatted = formatKolkataDate(getTodayKolkataDate());

  return (
    <header className="sticky top-0 z-20 bg-white/90 backdrop-blur border-b border-cream-200 px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3">
        <button
          onClick={onMenuClick}
          className="lg:hidden rounded-xl p-2 text-charcoal-800 hover:bg-cream-100 border border-cream-200"
          aria-label="Open navigation menu"
        >
          <Menu className="h-5 w-5" />
        </button>
        <div>
          <h2 className="text-lg font-semibold text-charcoal-900 leading-tight">{title}</h2>
          <p className="text-xs text-charcoal-700/70">{todayFormatted} (IST)</p>
        </div>
      </div>

      <div className="flex items-center gap-2.5 px-3 py-1.5 rounded-xl bg-cream-50 border border-cream-200">
        <ShieldCheck className="h-4 w-4 text-saffron-600" />
        <span className="text-xs font-medium text-charcoal-800 hidden sm:inline">
          {admin?.username || 'Administrator'}
        </span>
      </div>
    </header>
  );
}
