'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import * as Dialog from '@radix-ui/react-dialog';
import { ArrowRight, Bell, Maximize, Minimize, Moon, Search, Sun, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { useApp } from '@/context/AppContext';
import BrandLogo from '@/components/BrandLogo';
import { useBoletosStats } from '@/hooks/financeiro/useBoletos';
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from './ui/popover';
import { MobileMenu } from './Sidebar';
import { navigationGroups } from './navigation';
import './TopBar.css';

const normalize = (value: string) => value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

function ModuleSearch() {
    const router = useRouter();
    const { visibleModules } = useApp();
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState('');
    const results = navigationGroups(visibleModules).flatMap(group => group.items)
        .filter(item => normalize(item.label).includes(normalize(query.trim())));

    useEffect(() => {
        function shortcut(event: KeyboardEvent) {
            if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
                event.preventDefault();
                setQuery('');
                setOpen(true);
            }
        }
        window.addEventListener('keydown', shortcut);
        return () => window.removeEventListener('keydown', shortcut);
    }, []);

    return (
        <Dialog.Root open={open} onOpenChange={value => { setQuery(''); setOpen(value); }}>
            <Dialog.Trigger className="topbar-search" aria-label="Buscar módulos">
                <Search size={18} /><span>Buscar módulos</span><kbd>Ctrl K</kbd>
            </Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Overlay className="shell-overlay" />
                <Dialog.Content className="shell-search" aria-describedby={undefined}>
                    <Dialog.Title className="tw:sr-only">Buscar módulos</Dialog.Title>
                    <div className="tw:flex tw:items-center tw:gap-3 tw:px-4">
                        <Search size={20} />
                        <input type="search" aria-label="Nome do módulo" placeholder="Buscar módulos"
                            value={query} onChange={event => setQuery(event.target.value)}
                            onKeyDown={event => {
                                if (event.key === 'Enter' && results.length) {
                                    setOpen(false);
                                    router.push(results[0].href);
                                }
                            }} />
                        <Dialog.Close aria-label="Fechar busca" className="topbar-action"><X size={18} /></Dialog.Close>
                    </div>
                    <div className="shell-results">
                        {results.map(({ href, label, icon: Icon }) => (
                            <Dialog.Close asChild key={href}>
                                <Link href={href}><Icon size={18} />{label}</Link>
                            </Dialog.Close>
                        ))}
                        {!results.length && <p role="status">Nenhum módulo encontrado.</p>}
                    </div>
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}

function FullscreenButton() {
    const [fullscreen, setFullscreen] = useState(false);
    const label = fullscreen ? 'Sair da tela cheia' : 'Tela cheia';
    useEffect(() => {
        const update = () => setFullscreen(!!document.fullscreenElement);
        document.addEventListener('fullscreenchange', update);
        return () => document.removeEventListener('fullscreenchange', update);
    }, []);
    async function toggle() {
        try {
            if (document.fullscreenElement) await document.exitFullscreen();
            else await document.documentElement.requestFullscreen();
        } catch {
            toast.error('Tela cheia indisponível neste navegador.');
        }
    }
    return (
        <button className="topbar-action fullscreen-action" onClick={toggle} title={label} aria-label={label}>
            {fullscreen ? <Minimize size={18} /> : <Maximize size={18} />}
        </button>
    );
}

function Notifications() {
    const { data, isError } = useBoletosStats();
    const count = data?.quantidadeVencido ?? 0;
    const message = isError ? 'Não foi possível consultar os boletos.' : !data ? 'Consultando boletos…'
        : !count ? 'Nenhum boleto vencido.' : count === 1 ? '1 boleto vencido.' : `${count} boletos vencidos.`;
    return (
        <Popover>
            <PopoverTrigger className="topbar-action" aria-label={`Notificações. ${message}`} title="Notificações">
                <Bell size={19} />
                {count > 0 && <span className="action-badge" />}
            </PopoverTrigger>
            <PopoverContent aria-label="Notificações">
                <strong>Notificações</strong>
                <p>{message}</p>
                <PopoverClose asChild>
                    <Link href="/boletos" className="tw:flex tw:items-center tw:gap-2">Ver boletos <ArrowRight size={15} /></Link>
                </PopoverClose>
            </PopoverContent>
        </Popover>
    );
}

export default function TopBar() {
    const { theme, toggleTheme, isModuleVisible } = useApp();
    const label = theme === 'light' ? 'Ativar tema escuro' : 'Ativar tema claro';
    return (
        <header className="topbar">
            <div className="topbar-inner">
                <MobileMenu />
                <Link href="/" className="topbar-mobile-logo"><BrandLogo priority /></Link>
                <ModuleSearch />
                <button className="topbar-action" onClick={toggleTheme} title={label} aria-label={label}>
                    {theme === 'light' ? <Moon size={19} /> : <Sun size={19} />}
                </button>
                <FullscreenButton />
                {isModuleVisible('boletos') && <Notifications />}
            </div>
        </header>
    );
}
