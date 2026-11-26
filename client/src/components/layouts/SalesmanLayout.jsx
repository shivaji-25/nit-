import React, { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { PlusCircle, ClipboardList, Users, Wifi, WifiOff, LogOut, RefreshCw } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { getOutboxOrders, syncOutbox } from '../../utils/offlineStore';

export default function SalesmanLayout() {
  const { user, logout } = useAuth();
  const [online, setOnline] = useState(navigator.onLine);
  const [pendingCount, setPendingCount] = useState(0);

  useEffect(() => {
    getOutboxOrders().then((list) => setPendingCount(list.length)).catch(() => {});
    const updateOnline = () => {
      setOnline(navigator.onLine);
      if (navigator.onLine) {
        syncOutbox().catch(() => {});
      }
    };
    const updatePending = (e) => {
      if (typeof e?.detail?.count === 'number') setPendingCount(e.detail.count);
    };
    window.addEventListener('online', updateOnline);
    window.addEventListener('offline', updateOnline);
    window.addEventListener('ota-outbox-changed', updatePending);
    return () => {
      window.removeEventListener('online', updateOnline);
      window.removeEventListener('offline', updateOnline);
      window.removeEventListener('ota-outbox-changed', updatePending);
    };
  }, []);

  const tabs = [
    { to: '/sales', label: 'New Order', icon: PlusCircle, end: true },
    { to: '/sales/orders', label: 'My Orders', icon: ClipboardList },
    { to: '/sales/customers', label: 'Customers', icon: Users },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-canvas pb-20">
      <header className="sticky top-0 z-30 border-b border-gray-200 bg-primary text-white">
        <div className="mx-auto flex max-w-lg items-center justify-between px-4 py-3">
          <div>
            <div className="text-base font-bold leading-tight">Kaveri Field Sales</div>
            <div className="text-xs text-white/80">{user?.name}</div>
          </div>
          <div className="flex items-center gap-2">
            {pendingCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-1 text-xs font-semibold text-ink">
                <RefreshCw className="h-3 w-3" />
                {pendingCount} pending
              </span>
            )}
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium ${
                online ? 'bg-emerald-700 text-white' : 'bg-amber-500 text-ink'
              }`}
            >
              {online ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
              {online ? 'Online' : 'Offline'}
            </span>
            <button
              type="button"
              onClick={logout}
              className="flex h-10 w-10 items-center justify-center rounded-lg bg-white/10 text-white hover:bg-white/20"
              aria-label="Logout"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-lg flex-1 p-4">
        <Outlet />
      </main>

      <nav className="fixed bottom-0 left-0 right-0 z-30 border-t border-gray-200 bg-white">
        <div className="mx-auto grid max-w-lg grid-cols-3">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            return (
              <NavLink
                key={tab.to}
                to={tab.to}
                end={tab.end}
                className={({ isActive }) =>
                  `flex min-h-[56px] flex-col items-center justify-center gap-1 text-xs font-medium ${
                    isActive ? 'text-primary font-semibold bg-primary-light/50' : 'text-muted'
                  }`
                }
              >
                <Icon className="h-5 w-5" />
                <span>{tab.label}</span>
              </NavLink>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
