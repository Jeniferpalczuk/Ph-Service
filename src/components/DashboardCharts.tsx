import Link from 'next/link';
import { useState } from 'react';
import { ChartColumn, ChartNoAxesCombined, ChartSpline, ChevronRight, Info } from 'lucide-react';
import {
    Area, Bar, CartesianGrid, ComposedChart, Pie, PieChart, ResponsiveContainer,
    Tooltip, XAxis, YAxis,
} from 'recharts';
import { useApp } from '@/context/AppContext';
import type { buildDashboard } from '@/lib/dashboard';
import { Popover, PopoverContent, PopoverTrigger } from './ui/popover';

type Dashboard = ReturnType<typeof buildDashboard>;
const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const compact = new Intl.NumberFormat('pt-BR', { notation: 'compact', maximumFractionDigits: 1 });

export function FinancialChart({ chart }: Pick<Dashboard, 'chart'>) {
    const { theme } = useApp();
    const [bars, setBars] = useState(false);
    const hasData = chart.some(point => point.receitas !== 0 || point.despesas !== 0);
    const dark = theme === 'dark';
    const series = [
        { key: 'receitas', name: 'Receitas', color: dark ? '#78aaff' : '#1a65f5' },
        { key: 'despesas', name: 'Despesas', color: dark ? '#ffab87' : '#d95829' },
    ];
    const tick = { fill: 'var(--text-secondary)', fontSize: 11 };
    return (
        <section className="dashboard-panel financial-chart" aria-labelledby="chart-title">
            <div className="dashboard-panel-heading">
                <h2 id="chart-title">Evolução financeira</h2>
                <Popover>
                    <PopoverTrigger className="chart-info" aria-label="Como o gráfico é calculado"><Info size={16} /></PopoverTrigger>
                    <PopoverContent align="start" className="tw:w-80" aria-label="Cálculo do gráfico">
                        <p>Receitas incluem entradas do caixa, Pix BB incluídos e convênios pagos.</p>
                        <p>Despesas incluem saídas, boletos pagos, vales e folha paga.</p>
                        <p>Boletos e convênios são agrupados pelo vencimento.</p>
                    </PopoverContent>
                </Popover>
                {hasData && <div className="chart-mode" role="group" aria-label="Tipo de gráfico">
                    <button aria-label="Linhas" aria-pressed={!bars} onClick={() => setBars(false)}><ChartSpline size={17} /></button>
                    <button aria-label="Barras" aria-pressed={bars} onClick={() => setBars(true)}><ChartColumn size={17} /></button>
                </div>}
            </div>
            <div className="dashboard-legend">
                {series.map(({ name, color }) => <span key={name}><i style={{ background: color }} />{name}</span>)}
            </div>
            {hasData ? (
                <div className="dashboard-chart">
                    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                        <ComposedChart data={chart} margin={{ top: 12, right: 12, left: 0, bottom: 0 }}>
                            <defs>
                                {series.map(({ key, color }) => (
                                    <linearGradient key={key} id={`fill-${key}`} x1="0" y1="0" x2="0" y2="1">
                                        <stop offset="0%" stopColor={color} stopOpacity={.21} />
                                        <stop offset="100%" stopColor={color} stopOpacity={.01} />
                                    </linearGradient>
                                ))}
                            </defs>
                            <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="4 4" />
                            <XAxis dataKey="label" axisLine={false} tickLine={false} tick={tick} tickMargin={10} minTickGap={22} />
                            <YAxis axisLine={false} tickLine={false} width={76} tick={tick} tickMargin={8}
                                tickFormatter={value => `R$\u00a0${compact.format(value).replaceAll(' ', '\u00a0')}`} />
                            <Tooltip formatter={value => currency.format(Number(value))}
                                labelFormatter={label => chart.length === 12 ? label : `Dia ${label}`}
                                cursor={bars ? { fill: 'var(--shell-tint)' } : { stroke: 'var(--text-tertiary)', strokeDasharray: '4 4' }}
                                contentStyle={{ borderRadius: 12, border: '1px solid var(--border)', background: 'var(--surface)', boxShadow: 'var(--shell-shadow)', fontSize: 13 }}
                                itemStyle={{ color: 'var(--text-primary)' }} />
                            {series.map(({ key, name, color }) => bars
                                ? <Bar key={key} dataKey={key} name={name} fill={color} radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />
                                : <Area key={key} type="monotone" dataKey={key} name={name} stroke={color} strokeWidth={2.6}
                                    fill={`url(#fill-${key})`} activeDot={{ r: 5, strokeWidth: 2 }} isAnimationActive={false} />)}
                        </ComposedChart>
                    </ResponsiveContainer>
                </div>
            ) : <div className="dashboard-empty"><ChartNoAxesCombined size={30} />Nenhuma movimentação neste período.</div>}
        </section>
    );
}

export function PendingChart({ dashboard }: { dashboard: Dashboard }) {
    const { isModuleVisible } = useApp();
    const items = [
        { key: 'boletos', name: 'Boletos', value: dashboard.boletosPendentes, fill: '#246bfa' },
        { key: 'convenios', name: 'Convênios', value: dashboard.conveniosPendentes, fill: '#29bba7' },
        { key: 'marmitas', name: 'Marmitas', value: dashboard.marmitasPendentes, fill: '#ffac55' },
    ] as const;
    const total = items.reduce((sum, item) => sum + item.value, 0);
    const segments = items.filter(item => item.value > 0);
    return (
        <section className="dashboard-panel dashboard-pending" aria-labelledby="pending-title">
            <h2 id="pending-title">Pendências</h2>
            <div className="pending-wheel" aria-hidden="true">
                {total > 0 && <PieChart width={158} height={158} accessibilityLayer={false}>
                    <Pie data={segments} dataKey="value" innerRadius={59} outerRadius={76}
                        startAngle={90} endAngle={-270} stroke="none" cornerRadius={4}
                        paddingAngle={segments.length > 1 ? 3 : 0} isAnimationActive={false} />
                </PieChart>}
                <div><strong>{total}</strong>{total ? 'em aberto' : 'pendências'}</div>
            </div>
            <span className="tw:sr-only">Total de pendências em aberto, {total}</span>
            <div className="pending-list">
                {items.map(({ key, name, value, fill }) => {
                    const row = <><i style={{ background: fill }} />{name}<strong>{value}</strong></>;
                    return isModuleVisible(key)
                        ? <Link key={key} href={`/${key}`}>{row}<ChevronRight size={16} /></Link>
                        : <div key={key}>{row}</div>;
                })}
            </div>
        </section>
    );
}
