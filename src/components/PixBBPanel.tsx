'use client';

import { useState } from 'react';
import { LuRefreshCw } from 'react-icons/lu';
import { useClassifyPixBB, usePixBB, useSyncPixBB } from '@/hooks/financeiro/usePixBB';
import { sumPixBB } from '@/lib/pix/import';
import { Pagination } from '@/components/ui/Pagination';
import './PixBBPanel.css';

const money = (value: number) => value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const dateLabel = (value: string) => `${value.slice(8, 10)}/${value.slice(5, 7)}/${value.slice(0, 4)} ${value.slice(11, 16)}`;

export default function PixBBPanel({ startDate, endDate }: { startDate: string; endDate: string }) {
    const receipts = usePixBB(startDate, endDate);
    const sync = useSyncPixBB();
    const classify = useClassifyPixBB();
    const [open, setOpen] = useState(false);
    const [error, setError] = useState('');
    const [message, setMessage] = useState('');
    const [page, setPage] = useState(1);
    const rows = receipts.data?.data ?? [];
    const pages = Math.max(1, Math.ceil(rows.length / 20));
    const currentPage = Math.min(page, pages);

    async function synchronize() {
        if (sync.isPending) return;
        setError('');
        setMessage('');
        try {
            const result = await sync.mutateAsync();
            setMessage(`${result.total} Pix consultados: ${result.imported} novos e ${result.repeated} já registrados. A lista abaixo mostra o mês selecionado.`);
            setOpen(true);
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Não foi possível sincronizar os Pix.');
        }
    }

    return (
        <section className="pix-bb-panel" aria-labelledby="pix-bb-title">
            <div className="pix-bb-heading">
                <div>
                    <h2 id="pix-bb-title">Pix Banco do Brasil</h2>
                    <p>{receipts.isLoading ? 'Carregando recebimentos…' : receipts.isError ? 'Total indisponível' : `${money(sumPixBB(rows))} incluídos no caixa neste mês`}</p>
                </div>
                <button type="button" className="btn-modern-primary" disabled={sync.isPending || classify.isPending} onClick={() => void synchronize()}>
                    <LuRefreshCw aria-hidden="true" size={18} /> {sync.isPending ? 'Sincronizando Pix…' : 'Sincronizar Pix BB'}
                </button>
            </div>
            <p>Busca todos os Pix disponíveis na Ética e salva os novos recebimentos. O Pix do PagBank continua no fechamento manual.</p>
            {sync.isPending && <p role="status">Consultando o histórico completo e verificando recebimentos já salvos…</p>}
            {message && <p role="status">{message}</p>}
            {error && <p className="pix-bb-error" role="alert">{error}</p>}
            {receipts.isError && !error && <div role="alert"><p>{receipts.error.message}</p><button type="button" className="btn-secondary" onClick={() => void receipts.refetch()}>Tentar carregar novamente</button></div>}
            <button type="button" className="btn-secondary" onClick={() => setOpen(!open)} aria-expanded={open} aria-controls="pix-bb-content">
                {open ? 'Recolher recebimentos' : 'Ver recebimentos do mês'}
            </button>
            {open && <div id="pix-bb-content">
                <p>Transferências identificadas entre contas da própria empresa ficam fora do faturamento. Você pode ajustar a coluna “Incluir no caixa” para valores já contabilizados em outros módulos.</p>
                {!receipts.isLoading && !receipts.isError && !rows.length && <p>Nenhum Pix BB salvo neste mês.</p>}
                {!!rows.length && <>
                    <div className="pix-bb-table-wrap"><table className="modern-table">
                        <thead><tr><th>Recebido em</th><th>Pagador</th><th>Valor</th><th>Incluir no caixa</th></tr></thead>
                        <tbody>{rows.slice((currentPage - 1) * 20, currentPage * 20).map(row => <tr key={row.id}>
                            <td>{dateLabel(row.recebidoEm)}</td><td>{row.pagador}</td><td>{money(row.valorCentavos / 100)}</td>
                            <td><input type="checkbox" checked={row.incluir} disabled={classify.isPending || sync.isPending} aria-label={`Incluir ${row.pagador}, ${dateLabel(row.recebidoEm)} no caixa`} onChange={async event => {
                                setError('');
                                try { await classify.mutateAsync({ id: row.id, incluir: event.target.checked }); }
                                catch (err) { setError(err instanceof Error ? err.message : 'Não foi possível alterar o Pix.'); }
                            }} /></td>
                        </tr>)}</tbody>
                    </table></div>
                    <Pagination currentPage={currentPage} totalPages={pages} onPageChange={setPage} />
                </>}
            </div>}
        </section>
    );
}
