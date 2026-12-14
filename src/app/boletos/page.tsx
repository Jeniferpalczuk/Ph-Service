'use client';

import { AppModal } from '@/components/ui/AppModal';
import { useConfirmDelete } from '@/components/ui/DeleteConfirmation';

import { useState, useMemo } from 'react';
import { MoneyInput } from '@/components/MoneyInput';
import { PaymentStatus, Boleto } from '@/types';
import {
    useBoletosList,
    useCreateBoleto,
    useUpdateBoleto,
    useDeleteBoleto,
    useMarcarBoletoPago,
    useBoletosStats,
    useAnalisarBoletoPdf,
    useImportarBoletosPdf
} from '@/hooks/financeiro/useBoletos';
import type { BoletoPdfPreview } from '@/lib/boletos/pdf-import';
import type { ImportBoletoInput } from '@/lib/validations/boletos';
import { useFornecedoresDropdown } from '@/hooks/cadastros/useDropdown';
import { TableSkeleton } from '@/components/ui/Skeleton';
import { Pagination } from '@/components/ui/Pagination';
import { toast } from 'react-hot-toast';
import {
    LuPlus,
    LuCheck,
    LuClock,
    LuTriangleAlert,
    LuPencil,
    LuTrash2,
    LuX,
    LuUpload,
    LuFileText
} from 'react-icons/lu';
import '../shared-modern.css';
import './importacao.css';

/**
 * BoletosPage - Fase 4 (Performance & UX)
 * 
 * Migrada para React Query com Skeletons e Toast.
 */
export default function BoletosPage() {
    const confirmDelete = useConfirmDelete();
    // Filter States
    const [selectedMonth, setSelectedMonth] = useState(() => {
        const now = new Date();
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    });
    const [searchTerm, setSearchTerm] = useState('');
    const [page, setPage] = useState(1);

    // Stats parameters matching the selected month
    const statsParams = useMemo(() => {
        const lastDay = new Date(Number(selectedMonth.split('-')[0]), Number(selectedMonth.split('-')[1]), 0).getDate().toString().padStart(2, '0');
        return {
            startDate: `${selectedMonth}-01`,
            endDate: `${selectedMonth}-${lastDay}`,
        };
    }, [selectedMonth]);

    // Hooks do Financeiro (Migrados)
    const createBoletoMutation = useCreateBoleto();
    const updateBoletoMutation = useUpdateBoleto();
    const deleteBoletoMutation = useDeleteBoleto();
    const marcarPagoMutation = useMarcarBoletoPago();
    const analisarPdfMutation = useAnalisarBoletoPdf();
    const importarPdfMutation = useImportarBoletosPdf();
    const { data: statsData } = useBoletosStats(statsParams);

    // Hooks de Cadastros (Migrados)
    const { data: fornecedoresDD } = useFornecedoresDropdown();
    const fornecedores = fornecedoresDD ?? [];

    const [showModal, setShowModal] = useState(false);
    const [editingBoleto, setEditingBoleto] = useState<Boleto | null>(null);
    const [showNotification, setShowNotification] = useState(true);
    const [showImportModal, setShowImportModal] = useState(false);
    const [importFileName, setImportFileName] = useState('');
    const [importPreview, setImportPreview] = useState<BoletoPdfPreview[]>([]);
    const [selectedImportIds, setSelectedImportIds] = useState<string[]>([]);

    // Fetch Boletos via React Query
    const { data: boletosData, isLoading: isLoadingBoletos, isError: isErrorBoletos, error: errorBoletos } = useBoletosList({
        page,
        search: searchTerm,
        startDate: `${selectedMonth}-01`,
        endDate: `${selectedMonth}-${new Date(Number(selectedMonth.split('-')[0]), Number(selectedMonth.split('-')[1]), 0).getDate().toString().padStart(2, '0')}`,
    });

    const boletos = useMemo(() => boletosData?.data ?? [], [boletosData?.data]);
    const totalPages = boletosData?.totalPages ?? 1;

    // Parcelamento state
    const [isParcelado, setIsParcelado] = useState(false);
    const [numeroParcelas, setNumeroParcelas] = useState(2);
    const [formData, setFormData] = useState({
        cliente: '',
        valor: '',
        banco: '',
        dataVencimento: '',
        dataPagamento: '',
        statusPagamento: 'pendente' as PaymentStatus,
        observacoes: '',
    });

    const [parcelasDates, setParcelasDates] = useState<string[]>([]);

    const resetImport = () => {
        setShowImportModal(false);
        setImportFileName('');
        setImportPreview([]);
        setSelectedImportIds([]);
    };

    const handlePdfUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        event.target.value = '';

        if (!file) return;

        try {
            const result = await analisarPdfMutation.mutateAsync(file);
            setImportFileName(result.fileName);
            setImportPreview(result.boletos);
            setSelectedImportIds(result.boletos.map((boleto) => boleto.tempId));
            setShowImportModal(true);
            toast.success(`${result.boletos.length} boleto(s) encontrado(s) no PDF`);
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Erro ao analisar PDF');
        }
    };

    const updateImportPreview = (
        tempId: string,
        field: keyof Pick<BoletoPdfPreview, 'cliente' | 'valor' | 'banco' | 'dataVencimento' | 'dataPagamento' | 'statusPagamento' | 'observacoes'>,
        value: string
    ) => {
        setImportPreview((current) => current.map((boleto) => {
            if (boleto.tempId !== tempId) return boleto;

            if (field === 'valor') {
                return { ...boleto, valor: Number.parseFloat(value) || 0 };
            }

            if (field === 'dataPagamento' || field === 'observacoes') {
                return { ...boleto, [field]: value || null };
            }

            if (field === 'statusPagamento') {
                return { ...boleto, statusPagamento: value === 'pago' ? 'pago' : 'pendente' };
            }

            return { ...boleto, [field]: value };
        }));
    };

    const toggleImportSelection = (tempId: string) => {
        setSelectedImportIds((current) =>
            current.includes(tempId)
                ? current.filter((id) => id !== tempId)
                : [...current, tempId]
        );
    };

    const handleConfirmImport = async () => {
        const selectedBoletos = importPreview.filter((boleto) => selectedImportIds.includes(boleto.tempId));

        if (selectedBoletos.length === 0) {
            toast.error('Selecione pelo menos um boleto para importar');
            return;
        }

        const payload: ImportBoletoInput[] = selectedBoletos.map((boleto) => ({
            cliente: boleto.cliente.trim(),
            valor: boleto.valor,
            banco: boleto.banco.trim(),
            dataVencimento: boleto.dataVencimento,
            dataPagamento: boleto.dataPagamento || null,
            statusPagamento: boleto.statusPagamento,
            observacoes: boleto.observacoes?.trim() || null,
        }));

        try {
            const result = await importarPdfMutation.mutateAsync(payload);
            toast.success(`${result.created} boleto(s) importado(s)`);
            resetImport();
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Erro ao importar boletos');
        }
    };

    const buildParcelasDates = (baseDate: string, total: number) => {
        if (!baseDate) return [];

        return Array.from({ length: total }, (_, index) => {
            const date = new Date(`${baseDate}T12:00:00`);
            date.setMonth(date.getMonth() + index);
            return date.toISOString().split('T')[0];
        });
    };

    const handleParcelaDateChange = (index: number, newDate: string) => {
        const newDates = [...parcelasDates];
        newDates[index] = newDate;
        setParcelasDates(newDates);
    };

    // Alertas de vencimento baseados nos dados atuais
    const boletosProximosVencimento = useMemo(() => {
        const hoje = new Date();
        hoje.setHours(0, 0, 0, 0);
        const tresDias = new Date(hoje);
        tresDias.setDate(tresDias.getDate() + 3);

        return boletos.filter(b => {
            if (b.statusPagamento === 'pago') return false;
            const venc = new Date(b.dataVencimento);
            venc.setHours(0, 0, 0, 0);
            return venc >= hoje && venc <= tresDias;
        });
    }, [boletos]);

    const boletosVencidos = useMemo(() => {
        const hoje = new Date();
        hoje.setHours(0, 0, 0, 0);

        return boletos.filter(b => {
            if (b.statusPagamento === 'pago') return false;
            const venc = new Date(b.dataVencimento);
            venc.setHours(0, 0, 0, 0);
            return venc < hoje;
        });
    }, [boletos]);

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();

        try {
            if (isParcelado && !editingBoleto) {
                const valorTotal = parseFloat(formData.valor);
                const valorParcela = valorTotal / numeroParcelas;

                // Process installment creation
                for (let i = 0; i < parcelasDates.length; i++) {
                    const dateStr = parcelasDates[i];
                    await createBoletoMutation.mutateAsync({
                        cliente: formData.cliente,
                        valor: valorParcela,
                        banco: formData.banco,
                        dataVencimento: new Date(dateStr + 'T12:00:00'),
                        dataPagamento: null,
                        statusPagamento: 'pendente',
                        observacoes: `Parcela ${i + 1}/${numeroParcelas}${formData.observacoes ? ' - ' + formData.observacoes : ''}`,
                    });
                }
                toast.success(`${numeroParcelas} parcelas criadas com sucesso!`);
            } else {
                if (!formData.dataVencimento) {
                    toast.error('Data de vencimento é obrigatória');
                    return;
                }

                const [yV, mV, dV] = formData.dataVencimento.split('-').map(Number);
                const vencAjustada = new Date(yV, mV - 1, dV, 12, 0, 0);

                let pagAjustada = null;
                if (formData.dataPagamento) {
                    const [yP, mP, dP] = formData.dataPagamento.split('-').map(Number);
                    pagAjustada = new Date(yP, mP - 1, dP, 12, 0, 0);
                }

                const payload = {
                    cliente: formData.cliente,
                    valor: parseFloat(formData.valor),
                    banco: formData.banco,
                    dataVencimento: vencAjustada,
                    dataPagamento: pagAjustada,
                    statusPagamento: formData.statusPagamento,
                    observacoes: formData.observacoes || null,
                };

                if (editingBoleto) {
                    await updateBoletoMutation.mutateAsync({ id: editingBoleto.id, updates: payload });
                    toast.success('Boleto atualizado!');
                } else {
                    await createBoletoMutation.mutateAsync(payload);
                    toast.success('Boleto criado com sucesso!');
                }
            }
            resetForm();
        } catch (err) {
            console.error('Erro ao salvar boleto:', err); // Log full error
            toast.error(err instanceof Error ? err.message : 'Erro ao salvar boleto.');
        }
    };

    const resetForm = () => {
        setFormData({
            cliente: '',
            valor: '',
            banco: '',
            dataVencimento: '',
            dataPagamento: '',
            statusPagamento: 'pendente',
            observacoes: '',
        });
        setEditingBoleto(null);
        setShowModal(false);
        setIsParcelado(false);
        setNumeroParcelas(2);
        setParcelasDates([]);
    };

    const handleEdit = (boleto: Boleto) => {
        setEditingBoleto(boleto);
        setFormData({
            cliente: boleto.cliente,
            valor: boleto.valor.toString(),
            banco: boleto.banco,
            dataVencimento: new Date(boleto.dataVencimento).toISOString().split('T')[0],
            dataPagamento: boleto.dataPagamento ? new Date(boleto.dataPagamento).toISOString().split('T')[0] : '',
            statusPagamento: boleto.statusPagamento,
            observacoes: boleto.observacoes || '',
        });
        setIsParcelado(false);
        setShowModal(true);
    };

    const handleDelete = async (id: string) => {
        if (await confirmDelete('Tem certeza que deseja excluir este boleto?')) {
            try {
                await deleteBoletoMutation.mutateAsync(id);
                toast.success('Boleto excluído');
            } catch (err) {
                toast.error(err instanceof Error ? err.message : 'Erro ao excluir boleto');
            }
        }
    };

    const handleMarkAsPaid = async (boleto: Boleto) => {
        if (await confirmDelete(`Confirmar pagamento do boleto de ${boleto.cliente}?`)) {
            try {
                await marcarPagoMutation.mutateAsync({ id: boleto.id });
                toast.success('Boleto marcado como pago!');
            } catch (err) {
                toast.error(err instanceof Error ? err.message : 'Erro ao processar pagamento.');
            }
        }
    };

    // Month Generator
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

    const diasAteVencimento = (data: Date | string) => {
        const hoje = new Date();
        hoje.setHours(0, 0, 0, 0);
        const venc = new Date(data);
        venc.setHours(0, 0, 0, 0);
        const diff = Math.ceil((venc.getTime() - hoje.getTime()) / (1000 * 60 * 60 * 24));
        return diff;
    };

    return (
        <div className="modern-page">
            {/* Notificações no topo */}
            {showNotification && (boletosProximosVencimento.length > 0 || boletosVencidos.length > 0) && (
                <div style={{ marginBottom: '1.5rem', borderRadius: '12px', overflow: 'hidden' }}>
                    {boletosVencidos.length > 0 && (
                        <div style={{ background: '#fef2f2', border: '1px solid #fecaca', padding: '1rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                            <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
                                <LuTriangleAlert size={20} color="#dc2626" />
                                <span style={{ fontWeight: 700, color: '#dc2626' }}>{boletosVencidos.length} boleto(s) VENCIDO(S)!</span>
                            </div>
                            <button onClick={() => setShowNotification(false)} style={{ border: 'none', background: 'none', color: '#dc2626', cursor: 'pointer', display: 'flex' }}><LuX size={18} /></button>
                        </div>
                    )}
                </div>
            )}

            <div className="modern-header">
                <div>
                    <div className="modern-header-subtitle">Financeiro</div>
                    <div className="modern-header-title">Gestão de Boletos</div>
                    <div className="modern-header-badges">
                        <div className="modern-badge-summary success">
                            <LuCheck size={16} /> {statsData?.quantidadePago ?? 0} pago(s) — {statsData?.totalPago.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                        </div>
                        <div className="modern-badge-summary warning">
                            <LuClock size={16} /> {statsData?.quantidadePendente ?? 0} pendente(s) — {statsData?.totalPendente.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                        </div>
                    </div>
                </div>
                <div className="boletos-header-actions">
                    <label className="btn-modern-secondary import-pdf-button">
                        <LuUpload size={18} /> Importar PDF
                        <input
                            type="file"
                            accept="application/pdf,.pdf"
                            onChange={handlePdfUpload}
                            disabled={analisarPdfMutation.isPending}
                        />
                    </label>
                    <button className="btn-modern-primary" onClick={() => setShowModal(true)}><LuPlus size={18} /> Novo Boleto</button>
                </div>
            </div>

            <div className="modern-filters-container">
                <div className="modern-filter-group" style={{ flex: 2 }}>
                    <label>Buscar:</label>
                    <input
                        type="text"
                        placeholder="Buscar por cliente ou banco..."
                        value={searchTerm}
                        onChange={(e) => setSearchTerm(e.target.value)}
                    />
                </div>
                <div className="modern-filter-group">
                    <label>Mês:</label>
                    <select value={selectedMonth} onChange={(e) => { setSelectedMonth(e.target.value); setPage(1); }}>
                        {monthOptions.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                    </select>
                </div>
            </div>

            <div className="modern-table-container card" style={{ padding: '0' }}>
                {isLoadingBoletos ? (
                    <div style={{ padding: '2rem' }}>
                        <TableSkeleton rows={10} cols={7} />
                    </div>
                ) : isErrorBoletos ? (
                    <div className="error-state">
                        <p>Erro ao carregar boletos: {(errorBoletos as Error).message}</p>
                    </div>
                ) : (
                    <>
                        <table className="modern-table">
                            <thead>
                                <tr>
                                    <th>CLIENTE</th>
                                    <th>BANCO</th>
                                    <th>VALOR</th>
                                    <th>VENCIMENTO</th>
                                    <th>PAGAMENTO</th>
                                    <th>STATUS</th>
                                    <th style={{ textAlign: 'right' }}>AÇÕES</th>
                                </tr>
                            </thead>
                            <tbody>
                                {boletos.length === 0 ? (
                                    <tr><td colSpan={7} style={{ textAlign: 'center', padding: '3rem' }}>Nenhum boleto encontrado.</td></tr>
                                ) : (
                                    boletos.map((boleto) => {
                                        const dias = diasAteVencimento(boleto.dataVencimento);
                                        const isVencido = dias < 0 && boleto.statusPagamento !== 'pago';
                                        return (
                                            <tr key={boleto.id} className={isVencido ? 'vencido-row' : ''}>
                                                <td className="col-highlight">{boleto.cliente}</td>
                                                <td>{boleto.banco}</td>
                                                <td className="col-money">{boleto.valor.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}</td>
                                                <td>{new Date(boleto.dataVencimento).toLocaleDateString('pt-BR')}</td>
                                                <td>{boleto.dataPagamento ? new Date(boleto.dataPagamento).toLocaleDateString('pt-BR') : '-'}</td>
                                                <td>
                                                    <span className={`status-badge ${boleto.statusPagamento}`}>
                                                        {boleto.statusPagamento}
                                                    </span>
                                                </td>
                                                <td style={{ textAlign: 'right' }}>
                                                    <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
                                                        {boleto.statusPagamento !== 'pago' && (
                                                            <button className="btn-modern-icon success" onClick={() => handleMarkAsPaid(boleto)} title="Marcar como Pago"><LuCheck size={16} /></button>
                                                        )}
                                                        <button className="btn-modern-icon" onClick={() => handleEdit(boleto)} title="Editar"><LuPencil size={16} /></button>
                                                        <button className="btn-modern-icon" onClick={() => handleDelete(boleto.id)} title="Excluir"><LuTrash2 size={16} /></button>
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

            {/* Modal de Cadastro (Standardized) */}
            {showModal && (
                <AppModal
                    title={editingBoleto ? 'Editar Boleto' : 'Novo Boleto'}
                    description="Configure os dados do título financeiro"
                    onClose={resetForm}
                    onSubmit={handleSubmit}
                    busy={createBoletoMutation.isPending || updateBoletoMutation.isPending}
                    confirmLabel={editingBoleto ? 'Salvar Alterações' : 'Criar Boleto(s)'}
                >
                    <div className="modal-row">
                        <div className="form-group">
                            <label htmlFor="boleto-cliente">Cliente (Fornecedor)</label>
                            <select id="boleto-cliente"
                                required
                                value={formData.cliente}
                                onChange={e => setFormData({ ...formData, cliente: e.target.value })}
                            >
                                <option value="">Selecione...</option>
                                {fornecedores.map(f => <option key={f.id} value={f.nome}>{f.nome}</option>)}
                            </select>
                        </div>
                        <div className="form-group">
                            <label htmlFor="boleto-banco">Banco</label>
                            <input id="boleto-banco" required value={formData.banco} onChange={e => setFormData({ ...formData, banco: e.target.value })} placeholder="Ex: Itaú" />
                        </div>
                        <div className="form-group">
                            <label htmlFor="boleto-valor">Valor</label>
                            <MoneyInput id="boleto-valor" required value={formData.valor} onChange={val => setFormData({ ...formData, valor: val.toString() })} />
                        </div>
                        <div className="form-group">
                            <label htmlFor="boleto-dataVencimento">Vencimento</label>
                            <input id="boleto-dataVencimento" type="date" required value={formData.dataVencimento} onChange={e => {
                                const dataVencimento = e.target.value;
                                setFormData({ ...formData, dataVencimento });
                                if (isParcelado) setParcelasDates(buildParcelasDates(dataVencimento, numeroParcelas));
                            }} />
                        </div>
                    </div>

                    {!editingBoleto && (
                        <div className="modal-section modal-fields">
                            <label className="installment-toggle">
                                <input type="checkbox" checked={isParcelado} onChange={e => {
                                    const checked = e.target.checked;
                                    setIsParcelado(checked);
                                    setParcelasDates(checked ? buildParcelasDates(formData.dataVencimento, numeroParcelas) : []);
                                }} />
                                Parcelar Título?
                            </label>
                            {isParcelado && (
                                <div className="modal-fields">
                                    <div className="modal-row">
                                        <div className="form-group">
                                            <label htmlFor="boleto-numeroParcelas">Número de Parcelas</label>
                                            <select id="boleto-numeroParcelas" value={numeroParcelas} onChange={e => {
                                                const total = parseInt(e.target.value);
                                                setNumeroParcelas(total);
                                                setParcelasDates(buildParcelasDates(formData.dataVencimento, total));
                                            }}>
                                                {[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(n => <option key={n} value={n}>{n}x</option>)}
                                            </select>
                                        </div>
                                        <div className="form-group">
                                            <span>Valor da Parcela</span>
                                            <div className="static-val">
                                                {(parseFloat(formData.valor || '0') / numeroParcelas).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                                            </div>
                                        </div>
                                    </div>

                                    <div className="modal-fields">
                                        <strong>Datas de vencimento das parcelas</strong>
                                        <div className="modal-row">
                                            {parcelasDates.map((date, index) => (
                                                <div key={index} className="form-group">
                                                    <label htmlFor={`parcela-${index}`}>Parcela {index + 1}</label>
                                                    <input
                                                        type="date"
                                                        value={date}
                                                        onChange={(e) => handleParcelaDateChange(index, e.target.value)}
                                                        id={`parcela-${index}`}
                                                    />
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                    )}

                    <div className="form-group">
                        <label htmlFor="boleto-observacoes">Observações</label>
                        <textarea id="boleto-observacoes" value={formData.observacoes} onChange={e => setFormData({ ...formData, observacoes: e.target.value })} rows={2} />
                    </div>
                </AppModal>
            )}

            {showImportModal && (
                <AppModal
                    title="Importar Boletos"
                    description={importFileName}
                    size="table"
                    onClose={resetImport}
                    onConfirm={handleConfirmImport}
                    busy={importarPdfMutation.isPending}
                    confirmLabel={importarPdfMutation.isPending ? 'Importando...' : 'Confirmar Importação'}
                >
                    <div className="import-summary">
                        <div className="import-summary-icon"><LuFileText size={20} /></div>
                        <div>
                            <strong>{importPreview.length} boleto(s) na prévia</strong>
                            <span>{selectedImportIds.length} selecionado(s)</span>
                        </div>
                    </div>

                    <div className="import-table-wrapper">
                        <table className="modern-table import-table">
                            <thead>
                                <tr>
                                    <th></th>
                                    <th>Fornecedor</th>
                                    <th>Banco</th>
                                    <th>Valor</th>
                                    <th>Data</th>
                                    <th>Status</th>
                                    <th>Avisos</th>
                                </tr>
                            </thead>
                            <tbody>
                                {importPreview.map((boleto) => (
                                    <tr key={boleto.tempId}>
                                        <td data-label="Selecionar">
                                            <input
                                                type="checkbox"
                                                checked={selectedImportIds.includes(boleto.tempId)}
                                                onChange={() => toggleImportSelection(boleto.tempId)}
                                                aria-label={`Selecionar boleto de ${boleto.cliente}`}
                                            />
                                        </td>
                                        <td data-label="Fornecedor">
                                            <input aria-label="Fornecedor"
                                                value={boleto.cliente}
                                                onChange={(e) => updateImportPreview(boleto.tempId, 'cliente', e.target.value)}
                                            />
                                        </td>
                                        <td data-label="Banco">
                                            <input aria-label="Banco"
                                                value={boleto.banco}
                                                onChange={(e) => updateImportPreview(boleto.tempId, 'banco', e.target.value)}
                                            />
                                        </td>
                                        <td data-label="Valor">
                                            <input aria-label="Valor"
                                                type="number"
                                                min="0.01"
                                                step="0.01"
                                                value={boleto.valor || ''}
                                                onChange={(e) => updateImportPreview(boleto.tempId, 'valor', e.target.value)}
                                            />
                                        </td>
                                        <td data-label="Data">
                                            <input aria-label="Data"
                                                type="date"
                                                value={boleto.dataVencimento}
                                                onChange={(e) => updateImportPreview(boleto.tempId, 'dataVencimento', e.target.value)}
                                            />
                                        </td>
                                        <td data-label="Status">
                                            <select aria-label="Status"
                                                value={boleto.statusPagamento}
                                                onChange={(e) => updateImportPreview(boleto.tempId, 'statusPagamento', e.target.value)}
                                            >
                                                <option value="pendente">pendente</option>
                                                <option value="pago">pago</option>
                                            </select>
                                        </td>
                                        <td data-label="Avisos">
                                            <div className="import-warnings">
                                                <span className={`confidence-badge ${boleto.confidence >= 75 ? 'high' : boleto.confidence >= 45 ? 'medium' : 'low'}`}>
                                                    {boleto.confidence}%
                                                </span>
                                                {boleto.warnings.length > 0 && (
                                                    <span>{boleto.warnings.join(', ')}</span>
                                                )}
                                            </div>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </AppModal>
            )}


            <style jsx>{`
                .boletos-header-actions { display: flex; gap: 0.75rem; flex-wrap: wrap; justify-content: flex-end; }
                .btn-modern-secondary { background: var(--surface); color: var(--text-primary); padding: 0.6rem 1.2rem; border-radius: 12px; font-size: 0.9rem; font-weight: 700; display: flex; align-items: center; gap: 0.5rem; border: 1px solid var(--border); cursor: pointer; transition: all 0.2s; }
                .btn-modern-secondary:hover { background: var(--surface-hover); transform: translateY(-2px); }
                .import-pdf-button input { display: none; }
                .import-summary { display: flex; align-items: center; gap: 0.75rem; padding: 1rem; border: 1px solid var(--border); border-radius: 12px; background: var(--background); }
                .import-summary-icon { width: 40px; height: 40px; border-radius: 10px; background: rgba(79, 70, 229, 0.1); color: var(--primary); display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
                .import-summary strong { display: block; color: var(--text-primary); }
                .import-summary span { display: block; color: var(--text-secondary); font-size: 0.85rem; }
                .import-warnings { display: flex; flex-direction: column; gap: 0.35rem; font-size: 0.76rem; color: var(--text-secondary); }
                .confidence-badge { width: max-content; padding: 0.2rem 0.45rem; border-radius: 6px; font-weight: 800; font-size: 0.72rem; }
                .confidence-badge.high { background: #d1fae5; color: #065f46; }
                .confidence-badge.medium { background: #fef3c7; color: #92400e; }
                .confidence-badge.low { background: #fee2e2; color: #991b1b; }
                .pagination { display: flex; align-items: center; justify-content: center; gap: 1rem; padding: 1.5rem; border-top: 1px solid #f1f5f9; }
                .pagination button { padding: 0.5rem 1rem; border-radius: 8px; border: 1px solid #e2e8f0; background: white; cursor: pointer; }
                .pagination button:disabled { opacity: 0.5; cursor: not-allowed; }
                .vencido-row { background-color: #fff1f2; }
                .status-badge { padding: 4px 8px; border-radius: 6px; font-size: 0.75rem; font-weight: 700; text-transform: uppercase; }
                .status-badge.pago { background: #d1fae5; color: #065f46; }
                .status-badge.pendente { background: #fffbeb; color: #92400e; }
                .status-badge.vencido { background: #fee2e2; color: #b91c1c; }
                .static-val { display: flex; align-items: center; min-height: 46px; color: var(--shell-link); font-weight: 650; }
                .installment-toggle { display: flex; align-items: center; gap: 10px; cursor: pointer; }
                @media (max-width: 768px) {
                    .boletos-header-actions { width: 100%; justify-content: stretch; }
                    .boletos-header-actions button, .boletos-header-actions label { flex: 1; justify-content: center; }

                }
            `}</style>
        </div>
    );
}
