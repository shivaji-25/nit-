import React, { useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  ClipboardList,
  FileText,
  Truck,
  IndianRupee,
  Database,
  Layers,
  Settings,
  Factory,
  PackagePlus,
  Warehouse,
  BarChart3,
  LayoutDashboard,
  ShieldCheck,
  TrendingUp,
  PanelLeftClose,
  PanelLeftOpen,
  LogOut,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

const MENUS = {
  admin: [
    { to: '/admin', label: 'Orders', icon: ClipboardList, end: true },
    { to: '/admin/invoices', label: 'Invoices', icon: FileText },
    { to: '/admin/dispatch', label: 'Dispatch', icon: Truck },
    { to: '/admin/payments', label: 'Payments', icon: IndianRupee },
    { to: '/admin/masters', label: 'Masters', icon: Database },
    { to: '/admin/bom', label: 'BOM Editor', icon: Layers },
    { to: '/admin/settings', label: 'Settings', icon: Settings },
    { to: '/reports', label: 'Reports Hub', icon: BarChart3 },
  ],
  production: [
    { to: '/production', label: 'New Production Run', icon: Factory, end: true },
    { to: '/production/purchases', label: 'Material Receipts', icon: PackagePlus },
    { to: '/production/stock', label: 'Stock Summary & Ledger', icon: Warehouse },
  ],
  accountant: [
    { to: '/reports', label: 'Reports Hub', icon: BarChart3, end: true },
    { to: '/reports/invoices', label: 'Invoices & Credit Notes', icon: FileText },
    { to: '/reports/payments', label: 'Payments & Receivables', icon: IndianRupee },
    { to: '/reports/purchases', label: 'Purchase Register', icon: PackagePlus },
    { to: '/reports/stock', label: 'Stock Valuation & Ledger', icon: Warehouse },
    { to: '/reports/costing', label: 'Costing & Margins', icon: TrendingUp },
    { to: '/reports/audit', label: 'Audit Trail', icon: ShieldCheck },
  ],
  owner: [
    { to: '/dashboard', label: 'Executive Dashboard', icon: LayoutDashboard, end: true },
    { to: '/reports', label: 'Reports Hub', icon: BarChart3, end: true },
    { to: '/reports/invoices', label: 'Invoices & Credit Notes', icon: FileText },
    { to: '/reports/payments', label: 'Payments & Receivables', icon: IndianRupee },
    { to: '/reports/stock', label: 'Stock Valuation & Ledger', icon: Warehouse },
    { to: '/reports/costing', label: 'Costing & Margins', icon: TrendingUp },
    { to: '/dashboard/audit', label: 'Audit Trail', icon: ShieldCheck },
  ],
};

export default function DesktopLayout() {
  const { user, logout } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const items = MENUS[user?.role] || [];

  return (
    <div className="flex min-h-screen bg-canvas text-ink">
      <aside
        className={`flex flex-col border-r border-gray-200 bg-white transition-all duration-200 ${
          collapsed ? 'w-16' : 'w-60'
        }`}
      >
        <div className="flex h-14 items-center justify-between border-b border-gray-200 px-3">
          {!collapsed && (
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-sm font-bold text-white">
                K
              </span>
              <div className="leading-tight">
                <div className="text-sm font-bold text-primary">Kaveri Snacks</div>
                <div className="text-[11px] text-muted">Order-to-Audit</div>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="rounded-lg p-1.5 text-muted hover:bg-gray-100 hover:text-ink"
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 space-y-1 p-2">
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center gap-3 rounded-input px-3 py-2.5 text-sm font-medium transition ${
                    isActive
                      ? 'bg-primary text-white shadow-sm'
                      : 'text-gray-700 hover:bg-gray-100'
                  }`
                }
              >
                <Icon className="h-4 w-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-gray-200 p-3">
          {!collapsed && (
            <div className="mb-2 rounded-lg bg-canvas px-2.5 py-2 text-xs text-muted">
              <div className="font-semibold text-ink truncate">{user?.name}</div>
              <div className="capitalize">{user?.role}</div>
            </div>
          )}
          <button
            type="button"
            onClick={logout}
            className="flex w-full items-center justify-center gap-2 rounded-input border border-gray-200 px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50"
          >
            <LogOut className="h-4 w-4" />
            {!collapsed && <span>Logout</span>}
          </button>
        </div>
      </aside>

      <div className="flex flex-1 flex-col min-w-0">
        <header className="flex h-14 items-center justify-between border-b border-gray-200 bg-white px-6">
          <div className="text-sm font-medium text-muted">
            Tamil Nadu Snack Manufacturing &middot; Ledger-Driven ERP
          </div>
          <div className="flex items-center gap-3">
            <span className="rounded-full bg-primary-light px-3 py-1 text-xs font-semibold capitalize text-primary">
              {user?.role}
            </span>
            <span className="text-sm font-medium text-ink">{user?.name}</span>
            <button
              type="button"
              onClick={logout}
              className="rounded-input border border-gray-200 px-2.5 py-1 text-xs text-muted hover:text-ink"
            >
              Sign out
            </button>
          </div>
        </header>

        <main className="flex-1 p-6">
          <div className="mx-auto max-w-6xl">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
