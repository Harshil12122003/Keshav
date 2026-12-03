import { NavLink } from 'react-router-dom';
import {
  LayoutDashboard,
  Users,
  ClipboardCheck,
  History,
  FileBarChart2,
  CalendarDays,
  Settings,
  LogOut,
  X,
} from 'lucide-react';

interface SidebarProps {
  isOpen: boolean;
  onClose: () => void;
  onLogout: () => void;
}

const navItems = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/take-attendance', label: 'Take Attendance', icon: ClipboardCheck },
  { to: '/events', label: 'Sabha Events', icon: CalendarDays },
  { to: '/people', label: 'People Management', icon: Users },
  { to: '/history', label: 'Attendance History', icon: History },
  { to: '/reports', label: 'Reports & Analytics', icon: FileBarChart2 },
  { to: '/settings', label: 'Settings & Sessions', icon: Settings },
];

export function Sidebar({ isOpen, onClose, onLogout }: SidebarProps) {
  return (
    <>
      {isOpen && (
        <div
          className="fixed inset-0 z-30 bg-charcoal-900/40 lg:hidden"
          onClick={onClose}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed top-0 left-0 z-40 h-full w-64 bg-white border-r border-cream-200 flex flex-col transition-transform duration-200 lg:translate-x-0 ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-cream-200 bg-cream-50">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-white border border-cream-200 flex items-center justify-center p-1 shadow-sm shrink-0">
              <img
                src="/baps-logo.png"
                alt="Keshavpark Sabha Logo"
                className="h-full w-full object-contain"
              />
            </div>
            <div>
              <h1 className="text-sm font-bold text-charcoal-900 leading-tight">
                Keshavpark Sabha
              </h1>
              <p className="text-[11px] text-saffron-700 font-medium">Admin Attendance</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="lg:hidden rounded-lg p-1 text-charcoal-700 hover:bg-cream-200/60"
            aria-label="Close sidebar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={onClose}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-saffron-50 text-saffron-700 border border-saffron-200'
                      : 'text-charcoal-700 hover:bg-cream-100 hover:text-charcoal-900'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="p-3 border-t border-cream-200">
          <button
            onClick={onLogout}
            className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-charcoal-700 hover:bg-red-50 hover:text-red-700 transition-colors"
          >
            <LogOut className="h-4 w-4 shrink-0" />
            <span>Logout</span>
          </button>
        </div>
      </aside>
    </>
  );
}
