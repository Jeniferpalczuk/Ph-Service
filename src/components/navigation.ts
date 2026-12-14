import {
    Barcode, Calculator, CircleDollarSign, Handshake, LayoutDashboard, Settings,
    TrendingDown, Users, UsersRound, Utensils, type LucideIcon,
} from 'lucide-react';
import type { AppModule, AppModuleKey } from '@/lib/modules';

const icons: Record<AppModuleKey, LucideIcon> = {
    convenios: Handshake, boletos: Barcode, caixa: Calculator, saidas: TrendingDown,
    vales: CircleDollarSign, marmitas: Utensils, pagamentos: Users,
};

export function navigationGroups(modules: AppModule[]) {
    const links = modules.map(({ href, key, shortLabel }) => ({
        href, icon: icons[key], label: key === 'pagamentos' ? 'Folha de pagamento' : shortLabel,
    }));
    return [
        {
            title: 'Principal',
            items: [
                { href: '/', icon: LayoutDashboard, label: 'Dashboard' },
                ...links.filter(item => !['/folha-pagamento', '/vales'].includes(item.href)),
            ],
        },
        {
            title: 'Gestão',
            items: [
                ...links.filter(item => ['/folha-pagamento', '/vales'].includes(item.href)),
                { href: '/funcionarios', icon: UsersRound, label: 'Funcionários' },
                { href: '/cadastros', icon: Settings, label: 'Configurações' },
            ],
        },
    ];
}
