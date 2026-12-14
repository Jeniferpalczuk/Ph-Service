'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import * as Dialog from '@radix-ui/react-dialog';
import { LogOut, Menu, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import BrandLogo from '@/components/BrandLogo';
import { useAuth } from '@/context/AuthContext';
import { useApp } from '@/context/AppContext';
import { isAdminUser } from '@/lib/admin';
import { useBoletosStats } from '@/hooks/financeiro/useBoletos';
import { navigationGroups } from './navigation';
import './Sidebar.css';

function MenuContent({ onToggle, collapsed = false, onNavigate }: {
    onToggle?: () => void;
    collapsed?: boolean;
    onNavigate?: () => void;
}) {
    const pathname = usePathname();
    const { logout, user } = useAuth();
    const { visibleModules } = useApp();
    const { data } = useBoletosStats();
    const overdue = data?.quantidadeVencido ?? 0;
    const name = String(user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Usuário');
    const toggleLabel = collapsed ? 'Expandir menu' : 'Recolher menu';
    const reduceMotion = useReducedMotion();

    return (
        <>
            <div className="sidebar-header">
                {!collapsed && <Link href="/" onClick={onNavigate}><BrandLogo className="sidebar-logo-image" priority /></Link>}
                {onToggle ? (
                    <button type="button" onClick={onToggle} title={toggleLabel} aria-label={toggleLabel} aria-expanded={!collapsed}>
                        {collapsed ? <PanelLeftOpen size={19} /> : <PanelLeftClose size={19} />}
                    </button>
                ) : <Dialog.Close aria-label="Fechar menu"><X size={20} /></Dialog.Close>}
            </div>

            <nav className="sidebar-nav" aria-label="Navegação principal">
                {navigationGroups(visibleModules).map(group => (
                    <div key={group.title} className="sidebar-group">
                        {!collapsed && <span className="sidebar-nav-label">{group.title}</span>}
                        {group.items.map(({ href, icon: Icon, label }) => {
                            const active = pathname === href;
                            const count = href === '/boletos' ? overdue : 0;
                            const title = count ? `${label} (${count} em atraso)` : label;
                            return (
                                <Link key={href} href={href} onClick={onNavigate} className="sidebar-nav-item"
                                    aria-label={title} title={collapsed || count ? title : undefined}
                                    aria-current={active ? 'page' : undefined}>
                                    {active && <motion.span className="sidebar-selection" layoutId="active-module"
                                        transition={{ duration: reduceMotion ? 0 : .22, ease: [0.2, 0.8, 0.2, 1] }} />}
                                    <Icon size={19} aria-hidden />
                                    {!collapsed && label}
                                    {!!count && !collapsed && <span className="sidebar-count">{count}</span>}
                                </Link>
                            );
                        })}
                    </div>
                ))}
            </nav>

            <div className="sidebar-profile">
                {!collapsed && <>
                    <span className="sidebar-avatar">{name.charAt(0).toUpperCase()}</span>
                    <div className="tw:min-w-0 tw:grow">
                        <strong className="tw:block tw:truncate" title={name}>{name}</strong>
                        <span>{isAdminUser(user) ? 'Administrador' : 'Operador'}</span>
                    </div>
                </>}
                <button type="button" title="Sair do sistema" aria-label="Sair do sistema" onClick={logout}><LogOut size={18} /></button>
            </div>
        </>
    );
}

export default function Sidebar() {
    const [collapsed, setCollapsed] = useState(false);
    return (
        <aside className="shell-menu sidebar" data-collapsed={collapsed}>
            <MenuContent collapsed={collapsed} onToggle={() => setCollapsed(value => !value)} />
        </aside>
    );
}

export function MobileMenu() {
    const [open, setOpen] = useState(false);
    return (
        <Dialog.Root open={open} onOpenChange={setOpen}>
            <Dialog.Trigger className="topbar-action mobile-trigger" aria-label="Abrir menu"><Menu size={20} /></Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Overlay className="shell-overlay" />
                <Dialog.Content className="shell-menu mobile-menu" aria-describedby={undefined}>
                    <Dialog.Title className="tw:sr-only">Menu principal</Dialog.Title>
                    <MenuContent onNavigate={() => setOpen(false)} />
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}
