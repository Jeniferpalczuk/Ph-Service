import { createClient } from '@/lib/supabase/client';
import type { PixBB } from '@/lib/pix/import';

type PixBBRow = { id: string; pagador: string; recebido_em: string; valor_centavos: number; incluir_no_caixa: boolean };

export async function getPixBB(startDate: string, endDate: string): Promise<{ data: PixBB[]; count: number }> {
    const supabase = createClient();
    const result: PixBB[] = [];
    const batchSize = 500;
    for (let offset = 0; ; offset += batchSize) {
        const { data, error } = await supabase.from('pix_recebidos_bb')
            .select('id, pagador, recebido_em, valor_centavos, incluir_no_caixa')
            .gte('recebido_em', `${startDate}T00:00:00`).lte('recebido_em', `${endDate}T23:59:59`)
            .order('recebido_em', { ascending: false }).order('id', { ascending: false })
            .range(offset, offset + batchSize - 1);
        if (error) throw new Error(error.code === 'PGRST205' || error.code === '42P01'
            ? 'A importação Pix BB ainda precisa ser habilitada no banco do PH Service.'
            : 'Não foi possível carregar os Pix BB. Tente novamente.');
        const rows = (data ?? []) as PixBBRow[];
        result.push(...rows.map(row => ({
            id: row.id, pagador: row.pagador, recebidoEm: row.recebido_em,
            valorCentavos: row.valor_centavos, incluir: row.incluir_no_caixa,
        })));
        if (rows.length < batchSize) break;
    }
    return { data: result, count: result.length };
}
