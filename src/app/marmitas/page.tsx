'use client';

import { AppModal } from '@/components/ui/AppModal';
import { useConfirmDelete } from '@/components/ui/DeleteConfirmation';

import { useState, useMemo } from 'react';
import { useAuth } from '@/context/AuthContext';
import { isAdminUser } from '@/lib/admin';
import { Marmita } from '@/types';
import {
    useMarmitasList,
    useCreateMarmitasLote,
    useUpdateMarmita,
    useDeleteMarmita
} from '@/hooks/financeiro/useMarmitas';
import { useClientesDropdown } from '@/hooks/cadastros/useDropdown';
import { TableSkeleton } from '@/components/ui/Skeleton';
import { toast } from 'react-hot-toast';
import {
    LuPlus,
    LuUtensils,
    LuPencil,
    LuTrash2,
    LuShoppingBag,
} from 'react-icons/lu';
import '../shared-modern.css';
import './vendas.css';

type MarmitaSize = 'P' | 'M' | 'G' | 'PF';
type MarmitaCalcField = 'qtd' | 'unit' | 'total';
type MarmitaFormKey = `${MarmitaCalcField}${MarmitaSize}`;
type MarmitaFormData = {
    cliente: string;
    dataEntrega: string;
} & Record<MarmitaFormKey, string>;

const marmitaTypes: { key: MarmitaSize; label: string }[] = [
    { key: 'P', label: 'Pequena' },
    { key: 'M', label: 'Média' },
    { key: 'G', label: 'Grande' },
    { key: 'PF', label: 'Prato Feito' },
];

export default function MarmitasPage() {
    const confirmDelete = useConfirmDelete();
    const { user } = useAuth();
    const isAdmin = isAdminUser(user);

    // Hooks de React Query
    // Filter States
    const [selectedMonth, setSelectedMonth] = useState(() => {
        const now = new Date();
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    });

    const createLoteMutation = useCreateMarmitasLote();
    const updateMutation = useUpdateMarmita();
    const deleteMutation = useDeleteMarmita();

    // Clientes dropdown for selecting cliente
    const { data: clientesDD } = useClientesDropdown();
    const clientes = clientesDD ?? [];

    // Fetch Marmitas via React Query
    const lastDay = new Date(Number(selectedMonth.split('-')[0]), Number(selectedMonth.split('-')[1]), 0).getDate().toString().padStart(2, '0');
    const { data: marmitasData, isLoading, isError, error } = useMarmitasList({
        pageSize: 200, // ~30 dias * 4 tamanhos = max ~120 registros/mês
        startDate: `${selectedMonth}-01`,
        endDate: `${selectedMonth}-${lastDay}`
    });

    // Meses para seleção
    const monthOptions = useMemo(() => {
        const months = [];
        const now = new Date();
        for (let i = 0; i < 24; i++) { // Go back 2 years
            const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
            months.push({
                value: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
                label: d.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
            });
        }
        return months;
    }, []);

    const marmitas = useMemo(() => marmitasData?.data ?? [], [marmitasData?.data]);

    const [showModal, setShowModal] = useState(false);

    // Detalhes do Dia
    const [selectedDateDetails, setSelectedDateDetails] = useState<string | null>(null);

    // Edição Individual
    const [showEditModal, setShowEditModal] = useState(false);
    const [editingItem, setEditingItem] = useState<Marmita | null>(null);
    const [editData, setEditData] = useState({ cliente: '', qtd: '', valorUnitario: '', valorTotal: '', dataEntrega: '' });

    // Form State (Lançamento Diário)
    const [formData, setFormData] = useState<MarmitaFormData>({
        cliente: '',
        dataEntrega: new Date().toISOString().split('T')[0],
        qtdP: '', unitP: '', totalP: '',
        qtdM: '', unitM: '', totalM: '',
        qtdG: '', unitG: '', totalG: '',
        qtdPF: '', unitPF: '', totalPF: ''
    });

    const resetForm = () => {
        setFormData(prev => ({
            ...prev,
            cliente: '',
            qtdP: '', unitP: '', totalP: '',
            qtdM: '', unitM: '', totalM: '',
            qtdG: '', unitG: '', totalG: '',
            qtdPF: '', unitPF: '', totalPF: ''
        }));
        setShowModal(false);
    };

    const calcTotal = (qtd: string, unit: string) => {
        const q = parseFloat(qtd);
        const u = parseFloat(unit);
        if (!isNaN(q) && !isNaN(u)) return (q * u).toFixed(2);
        return '';
    };

    const handleCalcChange = (field: Exclude<MarmitaCalcField, 'total'>, value: string, type: MarmitaSize) => {
        const prev = { ...formData };
        prev[`${field}${type}`] = value;
        const qKey: MarmitaFormKey = `qtd${type}`;
        const uKey: MarmitaFormKey = `unit${type}`;
        const tKey: MarmitaFormKey = `total${type}`;
        const q = prev[qKey];
        const u = prev[uKey];
        prev[tKey] = calcTotal(q, u);
        setFormData(prev);
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const [y, m, d] = formData.dataEntrega.split('-').map(Number);
        const dataRef = new Date(y, m - 1, d, 12, 0, 0);

        const sizes = [
            { key: 'P' as const, label: 'Pequena', qtd: formData.qtdP, unit: formData.unitP, total: formData.totalP },
            { key: 'M' as const, label: 'Média', qtd: formData.qtdM, unit: formData.unitM, total: formData.totalM },
            { key: 'G' as const, label: 'Grande', qtd: formData.qtdG, unit: formData.unitG, total: formData.totalG },
            { key: 'PF' as const, label: 'Prato Feito', qtd: formData.qtdPF, unit: formData.unitPF, total: formData.totalPF },
        ];

        const marmitasParaInserir = sizes
            .filter(size => (parseInt(size.qtd) || 0) > 0)
            .map(size => ({
                tamanho: size.key,
                quantidade: parseInt(size.qtd),
                valorUnitario: parseFloat(size.unit) || 0,
                valorTotal: parseFloat(size.total) || 0,
            }));

        if (!formData.cliente) {
            toast.error('Selecione um cliente');
            return;
        }
        if (marmitasParaInserir.length === 0) {
            toast.error('Preencha ao menos uma quantidade.');
            return;
        }

        try {
            await createLoteMutation.mutateAsync({
                dataEntrega: dataRef,
                cliente: formData.cliente || '',
                marmitas: marmitasParaInserir
            });
            toast.success('Lançamento realizado com sucesso!');
            resetForm();
        } catch (err) {
            console.error(err);
            toast.error(err instanceof Error ? err.message : 'Erro ao salvar lançamento.');
        }
    };

    const handleDelete = async (id: string, e?: React.MouseEvent) => {
        e?.stopPropagation();
        if (await confirmDelete('Excluir este lançamento permanentemente?')) {
            try {
                await deleteMutation.mutateAsync(id);
                toast.success('Lançamento excluído!');
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Erro ao excluir lançamento.');
        }
        }
    };

    const dailySummary = useMemo(() => {
        const summary: Record<string, { dateObj: Date, P: number, M: number, G: number, PF: number, totalFin: number, items: Marmita[] }> = {};
        marmitas.forEach(m => {
            const d = new Date(m.dataEntrega);
            const dateKey = d.toLocaleDateString('pt-BR');
            if (!summary[dateKey]) {
                summary[dateKey] = { dateObj: d, P: 0, M: 0, G: 0, PF: 0, totalFin: 0, items: [] };
            }
            summary[dateKey].items.push(m);
            summary[dateKey].totalFin += m.valorTotal;
            const qtd = m.quantidade || 1;
            const t = m.tamanho;
            if (['P', 'Pequena'].includes(t)) summary[dateKey].P += qtd;
            else if (['M', 'Media', 'Média'].includes(t)) summary[dateKey].M += qtd;
            else if (['G', 'Grande'].includes(t)) summary[dateKey].G += qtd;
            else if (['PF', 'Prato Feito'].includes(t)) summary[dateKey].PF += qtd;
        });
        return summary;
    }, [marmitas]);

    const handleDeleteGroup = async (dateString: string, e?: React.MouseEvent) => {
        e?.stopPropagation();
        if (await confirmDelete(`Tem certeza que deseja excluir TODOS os lançamentos do dia ${dateString}? Esta ação não pode ser desfeita.`)) {
            const itemsToDelete = dailySummary[dateString]?.items || [];
            try {
                await Promise.all(itemsToDelete.map(item => deleteMutation.mutateAsync(item.id)));
                toast.success('Lançamentos do dia excluídos!');
                setSelectedDateDetails(null);
            } catch (err) {
                toast.error(err instanceof Error ? err.message : 'Erro ao excluir lançamentos do dia.');
            }
        }
    };

    const openEditModal = (item: Marmita) => {
        setEditingItem(item);
        setEditData({
            cliente: item.cliente || '',
            qtd: item.quantidade ? item.quantidade.toString() : '1',
            valorUnitario: item.valorUnitario ? item.valorUnitario.toString() : '',
            valorTotal: item.valorTotal.toString(),
            dataEntrega: new Date(item.dataEntrega).toISOString().split('T')[0]
        });
        setShowEditModal(true);
    };

    const handleUpdate = async (e: React.FormEvent) => {
        e.preventDefault();
        if (editingItem) {
            try {
                const [y, m, d] = editData.dataEntrega.split('-').map(Number);
                const newData = new Date(y, m - 1, d, 12, 0, 0);

                await updateMutation.mutateAsync({
                    id: editingItem.id,
                    updates: {
                        cliente: editData.cliente,
                        quantidade: parseInt(editData.qtd),
                        valorUnitario: parseFloat(editData.valorUnitario),
                        valorTotal: parseFloat(editData.valorTotal),
                        dataEntrega: newData
                    }
                });
                toast.success('Lançamento atualizado!');
                setShowEditModal(false);
                setEditingItem(null);
                setSelectedDateDetails(null);
            } catch (err) {
                toast.error(err instanceof Error ? err.message : 'Erro ao atualizar lançamento.');
            }
        }
    };

    const sortedDays = useMemo(() => Object.entries(dailySummary).sort(([, a], [, b]) => b.dateObj.getTime() - a.dateObj.getTime()), [dailySummary]);

    const totalGeral = sortedDays.reduce((sum, [, d]) => sum + d.totalFin, 0);
    const totalQtd = sortedDays.reduce((sum, [, d]) => sum + d.P + d.M + d.G + d.PF, 0);

    return (
        <div className="modern-page">
            <div className="modern-header marmitas-page">
                <div className="modern-header-info">
                    <div className="modern-header-subtitle">Controle de Marmitas</div>
                    <div className="modern-header-title">
                        {totalGeral.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                    </div>
                    <div className="modern-header-badges">
                        <div className="modern-badge-summary info">
                            <span><LuUtensils size={16} /></span> {totalQtd} totais no período
                        </div>
                    </div>
                </div>
                <button className="btn-lancar-vendas" onClick={() => setShowModal(true)}>
                    <span className="btn-lancar-icon"><LuShoppingBag size={20} /></span>
                    <span className="btn-lancar-text">
                        <span className="btn-lancar-label">Lançar Vendas</span>
                        <span className="btn-lancar-sublabel">do Dia</span>
                    </span>
                    <span className="btn-lancar-badge"><LuPlus size={14} /></span>
                </button>
            </div>

            <div className="modern-filters-container">
                <div className="modern-filter-group">
                    <label>Mês de Referência:</label>
                    <select value={selectedMonth} onChange={e => setSelectedMonth(e.target.value)}>
                        {monthOptions.map(m => (
                            <option key={m.value} value={m.value}>{m.label}</option>
                        ))}
                    </select>
                </div>
            </div>

            <div className="modern-table-container card" style={{ padding: 0 }}>
                {isLoading ? (
                    <div style={{ padding: '2rem' }}>
                        <TableSkeleton rows={8} cols={7} />
                    </div>
                ) : isError ? (
                    <div style={{ padding: '2rem', textAlign: 'center', color: '#201ea3' }}>
                        Erro ao carregar marmitas: {error instanceof Error ? error.message : 'Erro desconhecido'}
                    </div>
                ) : (
                    <table className="modern-table">
                        <thead>
                            <tr>
                                <th>DATA</th>
                                <th style={{ textAlign: 'center' }}>P</th>
                                <th style={{ textAlign: 'center' }}>M</th>
                                <th style={{ textAlign: 'center' }}>G</th>
                                <th style={{ textAlign: 'center' }}>PF</th>
                                <th style={{ textAlign: 'center' }}>TOTAL DO DIA</th>
                                <th style={{ textAlign: 'right' }}>AÇÕES</th>
                            </tr>
                        </thead>
                        <tbody>
                            {sortedDays.length === 0 ? (
                                <tr><td colSpan={7} style={{ textAlign: 'center', padding: '3rem', color: '#94a3b8' }}>Nenhuma venda registrada.</td></tr>
                            ) : (
                                sortedDays.map(([dateString, data]) => (
                                    <tr key={dateString} onClick={() => setSelectedDateDetails(dateString)} style={{ cursor: 'pointer' }}>
                                        <td className="col-highlight">{dateString}</td>
                                        <td style={{ textAlign: 'center' }}><span className="modern-status-badge neutral">{data.P}</span></td>
                                        <td style={{ textAlign: 'center' }}><span className="modern-status-badge neutral">{data.M}</span></td>
                                        <td style={{ textAlign: 'center' }}><span className="modern-status-badge neutral">{data.G}</span></td>
                                        <td style={{ textAlign: 'center' }}><span className="modern-status-badge neutral">{data.PF}</span></td>
                                        <td style={{ textAlign: 'center' }} className="col-money">
                                            {data.totalFin.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                                        </td>
                                        <td style={{ textAlign: 'right' }}>
                                            <button
                                                className="btn-modern-icon"
                                                title="Excluir dia inteiro"
                                                onClick={(e) => handleDeleteGroup(dateString, e)}
                                                style={{ color: '#201ea3' }}
                                            >
                                                <LuTrash2 size={16} />
                                            </button>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                )}
            </div>

            {selectedDateDetails && dailySummary[selectedDateDetails] && (
                <AppModal
                    title={`Vendas de ${selectedDateDetails}`}
                    description={`Detalhamento por tamanho • Total do dia ${dailySummary[selectedDateDetails].totalFin.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`}
                    size="wide"
                    onClose={() => setSelectedDateDetails(null)}
                    actions={<button type="button" onClick={() => setSelectedDateDetails(null)}>Fechar</button>}
                >
                    <div className="vendas-tabela">
                        <table className="modern-table">
                            <thead>
                                <tr>
                                    <th>Cliente</th>
                                    <th>Tamanho</th>
                                    <th style={{ textAlign: 'center' }}>Qtd</th>
                                    <th style={{ textAlign: 'center' }}>Unit.</th>
                                    <th style={{ textAlign: 'center' }}>Total</th>
                                    <th style={{ textAlign: 'right' }}>Ações</th>
                                </tr>
                            </thead>
                            <tbody>
                                {dailySummary[selectedDateDetails].items.map(item => (
                                    <tr key={item.id}>
                                        <td data-label="Cliente">{item.cliente || '-'}</td>
                                        <td data-label="Tamanho" className="col-highlight">{item.tamanho}</td>
                                        <td data-label="Quantidade" style={{ textAlign: 'center' }}>{item.quantidade || 1}</td>
                                        <td data-label="Valor unitário" style={{ textAlign: 'center' }}>
                                            {item.valorUnitario ? item.valorUnitario.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : '-'}
                                        </td>
                                        <td data-label="Total" style={{ textAlign: 'center' }} className="col-money">
                                            {item.valorTotal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                                        </td>
                                        <td data-label="Ações" style={{ textAlign: 'right', display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                                            <button className="btn-modern-icon" aria-label="Editar venda" onClick={() => openEditModal(item)}><LuPencil size={16} /></button>
                                            {isAdmin && (
                                                <button className="btn-modern-icon" aria-label="Excluir venda" onClick={(e) => handleDelete(item.id, e)} style={{ color: '#ef4444' }}><LuTrash2 size={16} /></button>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </AppModal>
            )}

            {showModal && (() => {
                const grandTotal = marmitaTypes.reduce((sum, t) => {
                    return sum + (parseFloat(formData[`total${t.key}`]) || 0);
                }, 0);

                const totalQtdModal = marmitaTypes.reduce((sum, t) => {
                    return sum + (parseInt(formData[`qtd${t.key}`]) || 0);
                }, 0);

                return (
                    <AppModal
                        title="Lançar Vendas do Dia"
                        description="Informe as quantidades e valores por tamanho de marmita"
                        onClose={resetForm}
                        onSubmit={handleSubmit}
                        busy={createLoteMutation.isPending}
                        confirmLabel={createLoteMutation.isPending ? 'Salvando...' : 'Salvar Lançamento'}
                    >
                        <div className="modal-row">
                            <div className="form-group">
                                <label htmlFor="vendas-cliente">Cliente *</label>
                                <select id="vendas-cliente" required value={formData.cliente}
                                    onChange={e => setFormData({ ...formData, cliente: e.target.value })}>
                                    <option value="">Selecione...</option>
                                    {clientes.map(c => <option key={c.id} value={c.nome}>{c.nome}</option>)}
                                </select>
                            </div>
                            <div className="form-group">
                                <label htmlFor="vendas-data">Data da venda *</label>
                                <input id="vendas-data" type="date" required value={formData.dataEntrega}
                                    onChange={e => setFormData({ ...formData, dataEntrega: e.target.value })} />
                            </div>
                        </div>
                        <div className="modal-section">
                            <h3>Vendas por tamanho <span>(R$)</span></h3>
                        </div>
                        {marmitaTypes.map(({ key, label }) => (
                            <div key={key} className="venda-tamanho">
                                <strong>{label} ({key})</strong>
                                <div className="form-group">
                                    <label htmlFor={`qtd-${key}`}>Quantidade</label>
                                    <input id={`qtd-${key}`} type="number" min="0" placeholder="0"
                                        value={formData[`qtd${key}`]} onChange={e => handleCalcChange('qtd', e.target.value, key)} />
                                </div>
                                <div className="form-group">
                                    <label htmlFor={`unit-${key}`}>Valor unitário</label>
                                    <input id={`unit-${key}`} type="number" step="0.01" placeholder="0,00"
                                        value={formData[`unit${key}`]} onChange={e => handleCalcChange('unit', e.target.value, key)} />
                                </div>
                                <output aria-label={`Total ${label}`}>
                                    {Number(formData[`total${key}`] || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                                </output>
                            </div>
                        ))}
                        <div className="modal-section venda-total">
                            <span>Total de {totalQtdModal} marmita{totalQtdModal !== 1 ? 's' : ''}</span>
                            <strong>{grandTotal.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</strong>
                        </div>
                    </AppModal>
                );
            })()}

            {showEditModal && editingItem && (
                <AppModal
                    title={`Editar venda — ${editingItem.tamanho}`}
                    description="Ajuste os valores do lançamento"
                    onClose={() => setShowEditModal(false)}
                    onSubmit={handleUpdate}
                    busy={updateMutation.isPending}
                    confirmLabel={updateMutation.isPending ? 'Salvando...' : 'Salvar Alterações'}
                >
                    <div className="form-group">
                        <label htmlFor="venda-cliente">Cliente</label>
                        <select id="venda-cliente"
                            required
                            value={editData.cliente}
                            onChange={e => setEditData({ ...editData, cliente: e.target.value })}
                        >
                            <option value="">Selecione...</option>
                            {clientes.map(c => <option key={c.id} value={c.nome}>{c.nome}</option>)}
                        </select>
                    </div>
                    <div className="form-group">
                        <label htmlFor="venda-dataEntrega">Data da Entrega</label>
                        <input id="venda-dataEntrega"
                            type="date"
                            required
                            value={editData.dataEntrega}
                            onChange={e => setEditData({ ...editData, dataEntrega: e.target.value })}
                        />
                    </div>
                    <div className="form-group">
                        <label htmlFor="venda-qtd">Quantidade</label>
                        <input id="venda-qtd" type="number" required value={editData.qtd} onChange={e => {
                            const q = e.target.value;
                            const total = calcTotal(q, editData.valorUnitario);
                            setEditData({ ...editData, qtd: q, valorTotal: total });
                        }}
                        />
                    </div>
                    <div className="form-group">
                        <label htmlFor="venda-valorUnitario">Valor Unitário (R$)</label>
                        <input id="venda-valorUnitario" type="number" step="0.01" required value={editData.valorUnitario} onChange={e => {
                            const u = e.target.value;
                            const total = calcTotal(editData.qtd, u);
                            setEditData({ ...editData, valorUnitario: u, valorTotal: total });
                        }}
                        />
                    </div>
                    <div className="form-group">
                        <label htmlFor="venda-valorTotal">Valor Total</label>
                        <input id="venda-valorTotal" type="number" step="0.01" value={editData.valorTotal} readOnly />
                    </div>
                </AppModal>
            )}
            {/* page-specific styling for more professional look */}
            <style jsx>{`
                /* neutralize header badge color */
                .marmitas-page .modern-header-badges .modern-badge-summary.info {
                    background: var(--neutral-100);
                    color: var(--text-secondary);
                }
                /* tone down launch button */
                .btn-lancar-vendas {
                    background: var(--surface);
                    color: var(--text-primary);
                    box-shadow: var(--shadow-soft);
                    border: 1px solid var(--border);
                }
                .btn-lancar-vendas:hover {
                    transform: none;
                    box-shadow: var(--shadow-soft);
                }

            `}</style>
        </div>
    );
}
