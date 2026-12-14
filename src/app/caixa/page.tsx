'use client';

import { AppModal } from '@/components/ui/AppModal';
import { useConfirmDelete } from '@/components/ui/DeleteConfirmation';

import { useState, useMemo } from 'react';
import { FechamentoCaixa } from '@/types';
import {
    useCaixaList,
    useCreateCaixa,
    useDeleteCaixa,
    useCaixaSummary
} from '@/hooks/financeiro/useCaixa';
import { useFuncionariosDropdown } from '@/hooks/cadastros/useDropdown';
import { MoneyInput } from '@/components/MoneyInput';
import PixBBPanel from '@/components/PixBBPanel';
import { usePixBB } from '@/hooks/financeiro/usePixBB';
import { sumPixBB } from '@/lib/pix/import';
import { TableSkeleton } from '@/components/ui/Skeleton';
import { Pagination } from '@/components/ui/Pagination';
import { toast } from 'react-hot-toast';
import {
    LuPlus,
    LuSun,
    LuMoon,
    LuPencil,
    LuTrash2,
} from 'react-icons/lu';
import '../shared-modern.css';
import './fechamento.css';

function getTodayInputDate() {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, '0');
    const day = String(today.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

type CaixaFormErrors = {
    data?: string;
    funcionario?: string;
    saidas?: string;
    saidaDescricao?: string;
};

/**
 * CaixaPage - Fase 4 (Performance & UX)
 * 
 * Migrada para React Query com Skeletons e Toast.
 */
export default function CaixaPage() {
    const confirmDelete = useConfirmDelete();
    // Hooks do Caixa
    const createCaixaMutation = useCreateCaixa();
    const deleteCaixaMutation = useDeleteCaixa();

    // Filter States
    const [selectedMonth, setSelectedMonth] = useState(() => {
        const now = new Date();
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    });
    const [searchTerm, setSearchTerm] = useState('');
    const [filterTurno, setFilterTurno] = useState<'manha' | 'tarde' | 'all'>('all');
    const [page, setPage] = useState(1);

    // Fetch Caixa via React Query
    const lastDay = new Date(Number(selectedMonth.split('-')[0]), Number(selectedMonth.split('-')[1]), 0).getDate().toString().padStart(2, '0');

    const { data: caixaData, isLoading: isLoadingCaixa } = useCaixaList({
        page,
        search: searchTerm,
        startDate: `${selectedMonth}-01`,
        endDate: `${selectedMonth}-${lastDay}`,
        turno: filterTurno
    });

    const entries = caixaData?.data ?? [];
    const totalPages = caixaData?.totalPages ?? 1;

    // Fetch Totais do período
    const { data: summary } = useCaixaSummary(`${selectedMonth}-01`, `${selectedMonth}-${lastDay}`);
    const pixBB = usePixBB(`${selectedMonth}-01`, `${selectedMonth}-${lastDay}`);

    // Fetch Funcionários
    const {
        data: funcionariosDD,
        isLoading: isLoadingFuncionarios,
        isError: isFuncionariosError,
    } = useFuncionariosDropdown();
    const employees = funcionariosDD ?? [];

    const [showModal, setShowModal] = useState(false);
    const [editingItem, setEditingItem] = useState<FechamentoCaixa | null>(null);
    const [formErrors, setFormErrors] = useState<CaixaFormErrors>({});

    const [formData, setFormData] = useState({
        data: getTodayInputDate(),
        funcionario: '',
        turno: 'manha' as 'manha' | 'tarde',
        saidas: '',
        saidaDescricao: '',
        dinheiro: '',
        pix: '',
        credito: '',
        debito: '',
        alimentacao: '',
        observacoes: ''
    });

    const resetForm = () => {
        setFormData({
            data: getTodayInputDate(),
            funcionario: '',
            turno: 'manha',
            saidas: '',
            saidaDescricao: '',
            dinheiro: '',
            pix: '',
            credito: '',
            debito: '',
            alimentacao: '',
            observacoes: ''
        });
        setEditingItem(null);
        setFormErrors({});
        setShowModal(false);
    };

    const clearFormError = (field: keyof CaixaFormErrors) => {
        setFormErrors(current => {
            if (!current[field]) return current;
            const next = { ...current };
            delete next[field];
            return next;
        });
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();

        const saidas = Number(formData.saidas) || 0;
        const nextErrors: CaixaFormErrors = {};

        if (!formData.data) {
            nextErrors.data = 'Informe a data do fechamento.';
        }

        if (!formData.funcionario) {
            nextErrors.funcionario = isFuncionariosError
                ? 'Não foi possível carregar os funcionários. Atualize a página e tente novamente.'
                : employees.length === 0
                    ? 'Cadastre pelo menos um funcionário ativo antes de fechar o caixa.'
                    : 'Selecione o funcionário responsável pelo fechamento.';
        }

        if (saidas < 0 || !Number.isFinite(saidas)) {
            nextErrors.saidas = 'Informe uma saída válida.';
        }

        if (saidas > 0 && !formData.saidaDescricao.trim()) {
            nextErrors.saidaDescricao = 'Informe o nome da saída.';
        } else if (formData.saidaDescricao.length > 200) {
            nextErrors.saidaDescricao = 'O nome da saída deve ter no máximo 200 caracteres.';
        }

        if (Object.keys(nextErrors).length > 0) {
            setFormErrors(nextErrors);
            toast.error('Revise os campos destacados antes de confirmar.');
            return;
        }

        setFormErrors({});

        try {
            const payload = {
                // Envie a data como string para manter o payload da Server
                // Action totalmente simples e serializável.
                data: formData.data,
                funcionario: formData.funcionario,
                turno: formData.turno,
                entradas: {
                    dinheiro: Number(formData.dinheiro) || 0,
                    pix: Number(formData.pix) || 0,
                    credito: Number(formData.credito) || 0,
                    debito: Number(formData.debito) || 0,
                    alimentacao: Number(formData.alimentacao) || 0,
                },
                saidas,
                saidaDescricao: formData.saidaDescricao || null,
                observacoes: formData.observacoes || null
            };

            if (editingItem) {
                toast.error('Edição em breve via Server Action');
            } else {
                await createCaixaMutation.mutateAsync(payload);
                toast.success('Caixa fechado com sucesso!');
            }
            resetForm();
        } catch (err) {
            console.error('Erro ao salvar fechamento:', err);
            toast.error(err instanceof Error ? err.message : 'Erro ao salvar fechamento.');
        }
    };

    const handleDelete = async (id: string) => {
        if (await confirmDelete('Excluir este fechamento?')) {
            try {
                await deleteCaixaMutation.mutateAsync(id);
                toast.success('Fechamento excluído');
            } catch (err) {
                console.error('Erro ao excluir fechamento:', err);
                toast.error(err instanceof Error ? err.message : 'Erro ao excluir fechamento.');
            }
        }
    };

    // Meses
    const monthOptions = useMemo(() => {
        const months = [];
        const now = new Date();
        for (let i = 0; i < 12; i++) {
            const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
            months.push({
                value: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
                label: d.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
            });
        }
        return months;
    }, []);

    const saldoLiquido = (summary?.entradas || 0) - (summary?.saidas || 0) + sumPixBB(pixBB.data?.data ?? []);
    const hasSaidaValue = (Number(formData.saidas) || 0) > 0;

    return (
        <div className="modern-page">
            <div className="modern-header">
                <div>
                    <div className="modern-header-subtitle">Financeiro</div>
                    <div className="modern-header-title">Fechamento de Caixa</div>
                    <div className="modern-header-badges">
                        <div className="modern-badge-summary success">
                            Saldo: {pixBB.data && !pixBB.isError && summary ? saldoLiquido.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : '—'}
                        </div>
                    </div>
                </div>
                <button className="btn-modern-primary" onClick={() => setShowModal(true)}><LuPlus size={18} /> Novo Fechamento</button>
            </div>

            <div className="modern-filters-container">
                <div className="modern-filter-group" style={{ flex: 2 }}>
                    <label>Buscar:</label>
                    <input
                        type="text"
                        placeholder="Nome do funcionário..."
                        value={searchTerm}
                        onChange={e => setSearchTerm(e.target.value)}
                    />
                </div>
                <div className="modern-filter-group">
                    <label>Turno:</label>
                    <select value={filterTurno} onChange={e => setFilterTurno(e.target.value as 'manha' | 'tarde' | 'all')}>
                        <option value="all">Todos</option>
                        <option value="manha">Manhã</option>
                        <option value="tarde">Tarde</option>
                    </select>
                </div>
                <div className="modern-filter-group">
                    <label>Mês:</label>
                    <select value={selectedMonth} onChange={e => { setSelectedMonth(e.target.value); setPage(1); }}>
                        {monthOptions.map(m => (
                            <option key={m.value} value={m.value}>{m.label}</option>
                        ))}
                    </select>
                </div>
            </div>

            <PixBBPanel startDate={`${selectedMonth}-01`} endDate={`${selectedMonth}-${lastDay}`} />

            <div className="modern-table-container card" style={{ padding: '0' }}>
                {isLoadingCaixa ? (
                    <div style={{ padding: '2rem' }}>
                        <TableSkeleton rows={8} cols={7} />
                    </div>
                ) : (
                    <>
                        <table className="modern-table">
                            <thead>
                                <tr>
                                    <th>DATA</th>
                                    <th>TURNO</th>
                                    <th>FUNCIONÁRIO</th>
                                    <th>ENTRADAS</th>
                                    <th>SAÍDAS</th>
                                    <th>LÍQUIDO</th>
                                    <th style={{ textAlign: 'right' }}>AÇÕES</th>
                                </tr>
                            </thead>
                            <tbody>
                                {entries.length === 0 ? (
                                    <tr><td colSpan={7} style={{ textAlign: 'center', padding: '3rem' }}>Nenhum fechamento registrado no período.</td></tr>
                                ) : (
                                    entries.map(item => {
                                        const entradasTotal = Object.values(item.entradas).reduce((a, b) => a + b, 0);
                                        return (
                                            <tr key={item.id}>
                                                <td>{item.data.toLocaleDateString('pt-BR')}</td>
                                                <td>
                                                    <span className={`status-badge ${item.turno}`} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                                                        {item.turno === 'manha' ? <><LuSun size={14} /> Manhã</> : <><LuMoon size={14} /> Tarde</>}
                                                    </span>
                                                </td>
                                                <td className="col-highlight">{item.funcionario}</td>
                                                <td className="col-money">R$ {entradasTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</td>
                                                <td className="col-money-negative">R$ {item.saidas.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</td>
                                                <td className="col-highlight">R$ {(entradasTotal - item.saidas).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}</td>
                                                <td style={{ textAlign: 'right' }}>
                                                    <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
                                                        <button className="btn-modern-icon" onClick={() => setShowModal(true)} title="Editar"><LuPencil size={16} /></button>
                                                        <button className="btn-modern-icon" onClick={() => handleDelete(item.id)} title="Excluir"><LuTrash2 size={16} /></button>
                                                    </div>
                                                </td>
                                            </tr>
                                        );
                                    })
                                )}
                            </tbody>
                        </table>

                        <Pagination
                            currentPage={page}
                            totalPages={totalPages}
                            onPageChange={(p) => setPage(p)}
                        />
                    </>
                )}
            </div>

            {showModal && (
                <AppModal
                    title={editingItem ? 'Editar Fechamento' : 'Novo Fechamento'}
                    onClose={resetForm}
                    onSubmit={handleSubmit}
                    noValidate
                    busy={createCaixaMutation.isPending}
                    confirmLabel="Confirmar Fechamento"
                >
                    <div className="caixa-turno">
                        <div className="form-group">
                            <label htmlFor="caixa-data">Data *</label>
                            <input
                                id="caixa-data"
                                type="date"
                                required
                                aria-invalid={Boolean(formErrors.data)}
                                aria-describedby={formErrors.data ? 'caixa-data-error' : undefined}
                                value={formData.data}
                                onChange={e => {
                                    setFormData({ ...formData, data: e.target.value });
                                    clearFormError('data');
                                }}
                            />
                            {formErrors.data && <span id="caixa-data-error" className="field-error" role="alert">{formErrors.data}</span>}
                        </div>
                        <div className="form-group">
                            <label htmlFor="caixa-turno">Turno *</label>
                            <select id="caixa-turno" value={formData.turno} onChange={e => setFormData({ ...formData, turno: e.target.value as 'manha' | 'tarde' })}>
                                <option value="manha">Manhã</option>
                                <option value="tarde">Tarde</option>
                            </select>
                        </div>
                    </div>

                    <div className="form-group">
                        <label htmlFor="caixa-funcionario">Funcionário *</label>
                        <select
                            id="caixa-funcionario"
                            required
                            disabled={isLoadingFuncionarios || isFuncionariosError || employees.length === 0}
                            aria-invalid={Boolean(formErrors.funcionario)}
                            aria-describedby={formErrors.funcionario ? 'caixa-funcionario-error' : 'caixa-funcionario-hint'}
                            value={formData.funcionario}
                            onChange={e => {
                                setFormData({ ...formData, funcionario: e.target.value });
                                clearFormError('funcionario');
                            }}
                        >
                            <option value="">
                                {isLoadingFuncionarios
                                    ? 'Carregando funcionários...'
                                    : isFuncionariosError
                                        ? 'Não foi possível carregar'
                                        : employees.length === 0
                                            ? 'Cadastre um funcionário ativo'
                                            : 'Selecione...'}
                            </option>
                            {employees.map(f => <option key={f.id} value={f.nome}>{f.nome}</option>)}
                        </select>
                        {formErrors.funcionario ? (
                            <span id="caixa-funcionario-error" className="field-error" role="alert">{formErrors.funcionario}</span>
                        ) : (
                            <span id="caixa-funcionario-hint" className="field-hint">
                                {isFuncionariosError
                                    ? 'Atualize a página para tentar carregar a lista novamente.'
                                    : employees.length === 0 && !isLoadingFuncionarios
                                        ? 'É necessário ter um funcionário ativo cadastrado.'
                                        : 'Selecione quem está responsável pelo turno.'}
                            </span>
                        )}
                    </div>

                    <div className="modal-section">
                        <h3>Entradas e saídas <span>(R$)</span></h3>
                        {formData.turno === 'tarde' && (
                            <p className="field-hint" id="caixa-totais-dia-hint">
                                Informe o total do dia em Pix PagBank, débito, crédito e alimentação.
                                Ao salvar, o sistema desconta os valores da manhã da mesma data e registra apenas a diferença da tarde.
                                O fechamento da manhã precisa estar salvo. Dinheiro e saídas devem ser apenas do turno da tarde.
                            </p>
                        )}
                    </div>
                    <div className="caixa-valores">
                        {([
                            ['dinheiro', 'Dinheiro'],
                            ['pix', 'Pix PagBank'],
                            ['debito', 'Débito'],
                            ['credito', 'Crédito'],
                            ['alimentacao', 'Alimentação'],
                        ] as const).map(([key, label]) => {
                            const totalDoDia = formData.turno === 'tarde' && key !== 'dinheiro';
                            return (
                                <div className="form-group" key={key}>
                                    <label htmlFor={`caixa-${key}`}>
                                        {label}{totalDoDia && <span> (total do dia)</span>}
                                    </label>
                                    <MoneyInput
                                        id={`caixa-${key}`}
                                        aria-describedby={totalDoDia ? 'caixa-totais-dia-hint' : undefined}
                                        value={formData[key]}
                                        onChange={v => setFormData({ ...formData, [key]: v.toString() })}
                                    />
                                </div>
                            );
                        })}
                        <div className="form-group">
                            <label htmlFor="caixa-saidas">Saídas</label>
                            <MoneyInput
                                id="caixa-saidas"
                                value={formData.saidas}
                                aria-invalid={Boolean(formErrors.saidas)}
                                aria-describedby={formErrors.saidas ? 'caixa-saidas-error' : undefined}
                                onChange={v => {
                                    setFormData({ ...formData, saidas: v.toString() });
                                    clearFormError('saidas');
                                }}
                            />
                            {formErrors.saidas && <span id="caixa-saidas-error" className="field-error" role="alert">{formErrors.saidas}</span>}
                        </div>
                    </div>

                    {hasSaidaValue && (
                        <div className="form-group">
                            <label htmlFor="caixa-saida-descricao">Nome da saída *</label>
                            <input
                                id="caixa-saida-descricao"
                                required
                                maxLength={200}
                                aria-invalid={Boolean(formErrors.saidaDescricao)}
                                aria-describedby="caixa-saida-descricao-hint"
                                value={formData.saidaDescricao}
                                onChange={e => {
                                    setFormData({ ...formData, saidaDescricao: e.target.value });
                                    clearFormError('saidaDescricao');
                                }}
                                placeholder="Ex.: compra de gelo"
                            />
                            <span id="caixa-saida-descricao-hint" className={formErrors.saidaDescricao ? 'field-error' : 'field-hint'} role={formErrors.saidaDescricao ? 'alert' : undefined}>
                                {formErrors.saidaDescricao || 'Descreva o motivo da saída (até 200 caracteres).'}
                            </span>
                        </div>
                    )}
                </AppModal>
            )}

            <style jsx>{`
                .pagination { display: flex; align-items: center; justify-content: center; gap: 1rem; padding: 1.5rem; border-top: 1px solid #f1f5f9; }
                .status-badge { padding: 4px 8px; border-radius: 6px; font-size: 0.75rem; font-weight: 700; }
                .status-badge.manha { background: #eff6ff; color: #1e40af; }
                .status-badge.tarde { background: #fffbeb; color: #92400e; }
            `}</style>
        </div>
    );
}
