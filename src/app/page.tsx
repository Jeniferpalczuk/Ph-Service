'use client';

import Link from 'next/link';
import { useApp } from '@/context/AppContext';
import { useDashboardStatistics } from '@/hooks/financeiro/useDashboard';
import { useUrlFilters } from '@/hooks/useUrlFilters';
import { buildDashboard } from '@/lib/dashboard';
import {
  ArrowDownLeft, ArrowUpRight, Barcode, Calculator, CalendarDays, ChevronDown, ChevronRight,
  Clock3, Handshake, Info, Plus, RefreshCw, TriangleAlert, Utensils, Wallet, Zap,
} from 'lucide-react';
import { FinancialChart, PendingChart } from '@/components/DashboardCharts';
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import './dashboard.css';

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

function QuickActions() {
  const { isModuleVisible } = useApp();
  const actions = ([
    { key: 'caixa', icon: Calculator, label: 'Caixa' },
    { key: 'boletos', icon: Barcode, label: 'Boletos' },
    { key: 'marmitas', icon: Utensils, label: 'Marmitas' },
    { key: 'saidas', icon: Plus, label: 'Saídas' },
  ] as const).filter(item => isModuleVisible(item.key));
  if (!actions.length) return null;
  return (
    <Popover>
      <PopoverTrigger className="dashboard-quick"><Zap size={16} />Ações rápidas<ChevronDown size={15} /></PopoverTrigger>
      <PopoverContent className="quick-links" aria-label="Ações rápidas">
        {actions.map(({ key, icon: Icon, label }) => (
          <PopoverClose asChild key={key}>
            <Link href={`/${key}`}><Icon size={18} />{label}<ChevronRight size={15} /></Link>
          </PopoverClose>
        ))}
      </PopoverContent>
    </Popover>
  );
}

function BalancePattern() {
  return (
    <svg className="balance-pattern" viewBox="0 0 300 140" preserveAspectRatio="none" aria-hidden="true">
      {Array.from({ length: 23 }, (_, i) => (
        <path key={i} d={`M-10 ${125 + i * 3} C100 ${55 + i * 5}, 175 ${247 - i * 2}, 325 ${-32 + i * 6}`} />
      ))}
    </svg>
  );
}

function plural(count: number, singular: string, pluralForm: string) {
  return `${count} ${count === 1 ? singular : pluralForm}`;
}

export default function DashboardPage() {
  const { getParam, setParams } = useUrlFilters();
  const { isModuleVisible } = useApp();
  const today = new Date();
  const yearParam = Number(getParam('year'));
  const year = Number.isInteger(yearParam) && yearParam >= 2000 && yearParam <= 2100
    ? yearParam : today.getFullYear();
  const monthParam = getParam('month');
  const parsedMonth = monthParam === null ? today.getMonth() : Number(monthParam);
  const month = monthParam === 'all' ? 'all'
    : Number.isInteger(parsedMonth) && parsedMonth >= 0 && parsedMonth <= 11 ? parsedMonth : today.getMonth();
  const { rawData, isLoading, isError, hasPartialData, retry } = useDashboardStatistics(year, String(month));
  const dashboard = buildDashboard(rawData, year, month);
  const years = Array.from(new Set([year, ...Array.from({ length: Math.max(3, today.getFullYear() - 2023) }, (_, i) => today.getFullYear() - i)]))
    .sort((a, b) => b - a);

  const metrics = [
    { label: 'Saldo do período', value: dashboard.saldo, icon: Wallet, kind: 'balance' },
    { label: 'Faturamento', value: dashboard.faturamento, icon: ArrowDownLeft, kind: 'revenue' },
    { label: 'Despesas', value: dashboard.despesas, icon: ArrowUpRight, kind: 'expenses' },
    { label: 'A receber', value: dashboard.aReceber, icon: Clock3, kind: 'receivable' },
  ];

  return (
    <div className="dashboard-page">
      <header className="dashboard-heading">
        <h1>Visão geral</h1>
        <div className="dashboard-tools">
          <div className="dashboard-period" role="group" aria-label="Filtrar período">
            <CalendarDays size={17} />
            <select aria-label="Mês" id="dashboard-month" value={String(month)} onChange={event => setParams({ month: event.target.value })}>
              <option value="all">Todo o ano</option>
              {Array.from({ length: 12 }, (_, index) => (
                <option value={String(index)} key={index}>
                  {new Date(year, index, 1).toLocaleDateString('pt-BR', { month: 'long' })}
                </option>
              ))}
            </select>
            <select aria-label="Ano" id="dashboard-year" value={year} onChange={event => setParams({ year: event.target.value })}>
              {years.map(option => <option value={option} key={option}>{option}</option>)}
            </select>
          </div>
          <QuickActions />
        </div>
      </header>

      {isLoading ? (
        <div className="dashboard-message" role="status"><span className="dashboard-loading-dot" />Carregando os dados do painel...</div>
      ) : isError ? (
        <div className="dashboard-message dashboard-error" role="alert">
          <TriangleAlert aria-hidden="true" />
          <div><strong>Não foi possível carregar o painel.</strong><p>Verifique a conexão e tente novamente.</p></div>
          <button type="button" onClick={() => void retry()}><RefreshCw aria-hidden="true" /> Tentar novamente</button>
        </div>
      ) : (
        <>
          {hasPartialData && <div className="dashboard-notice" role="status"><TriangleAlert aria-hidden="true" /> Alguns registros excedem o limite de carregamento. Os totais podem estar incompletos.</div>}
          <section className="dashboard-metrics" aria-label="Resumo financeiro">
            {metrics.map(({ label, value, icon: Icon, kind }) => (
              <div key={kind} className={`dashboard-metric ${kind}`}>
                {kind === 'balance' && <BalancePattern />}
                <span>
                  <Icon size={18} aria-hidden="true" />{label}
                  {kind === 'receivable' && (
                    <Popover>
                      <PopoverTrigger className="chart-info" aria-label="O que entra no valor a receber?"><Info size={15} /></PopoverTrigger>
                      <PopoverContent aria-label="Valor a receber"><p>Convênios pendentes ou vencidos.</p></PopoverContent>
                    </Popover>
                  )}
                </span>
                <strong className={Math.abs(value) >= 1_000_000 ? 'large-amount' : undefined}>{currency.format(value)}</strong>
              </div>
            ))}
          </section>

          <div className="dashboard-grid">
            <FinancialChart chart={dashboard.chart} />
            <PendingChart dashboard={dashboard} />
            <section className="dashboard-panel dashboard-recent" aria-labelledby="recent-title">
              <h2 id="recent-title">Últimos lançamentos</h2>
              {dashboard.activities.length ? (
                <div className="dashboard-table-wrap">
                  <table className="dashboard-table">
                    <thead><tr><th>Descrição</th><th>Categoria</th><th>Data</th><th>Valor</th></tr></thead>
                    <tbody>{dashboard.activities.map(item => (
                      <tr key={item.id}>
                        <td>{item.description}</td>
                        <td><span className="dashboard-category">{item.category}</span></td>
                        <td>{new Date(item.date).toLocaleDateString('pt-BR')}</td>
                        <td className={item.value < 0 ? 'dashboard-negative' : 'dashboard-positive'}>
                          {item.value < 0 ? '− ' : ''}{currency.format(Math.abs(item.value))}
                        </td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              ) : <div className="dashboard-empty">Nenhum lançamento encontrado neste período.</div>}
            </section>

            <div className="dashboard-aside">
              <section className="dashboard-panel dashboard-today" aria-labelledby="today-title">
                <div className="dashboard-panel-heading">
                  <h2 id="today-title">Caixa de hoje</h2>
                  {isModuleVisible('caixa') && <Link href="/caixa">Abrir caixa <ArrowUpRight size={15} /></Link>}
                </div>
                {(dashboard.todayCount > 0 || dashboard.todayPixBBCount > 0) && <strong>{currency.format(dashboard.caixaHoje)}</strong>}
                {!dashboard.todayIncluded ? <p>O período selecionado não inclui hoje.</p>
                  : dashboard.todayCount ? <p>{plural(dashboard.todayCount, 'fechamento registrado', 'fechamentos registrados')}</p>
                    : <p>Nenhum fechamento registrado hoje.</p>}
                {dashboard.todayPixBBCount > 0 && <p>{plural(dashboard.todayPixBBCount, 'Pix BB incluído', 'Pix BB incluídos')}</p>}
              </section>

              <section className="dashboard-panel dashboard-operational" aria-labelledby="operational-title">
                <h2 id="operational-title">Resumo operacional</h2>
                <div><Utensils size={16} />Marmitas vendidas<strong>{dashboard.marmitasVendidas}</strong></div>
                <div><Barcode size={16} />Boletos em aberto<strong>{dashboard.boletosPendentes}</strong></div>
                <div><Handshake size={16} />Convênios em aberto<strong>{dashboard.conveniosPendentes}</strong></div>
              </section>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
