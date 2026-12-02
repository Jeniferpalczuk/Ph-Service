import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getPixBB } from '@/services/financeiro/pix-bb';

export function usePixBB(startDate: string, endDate: string) {
    return useQuery({ queryKey: ['pix-bb', startDate, endDate], queryFn: () => getPixBB(startDate, endDate) });
}

async function requestPix(method: 'POST' | 'PATCH', payload?: unknown) {
    const response = await fetch(method === 'POST' ? '/api/pix-bb/sync' : '/api/pix-bb', {
        method, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    });
    const result = await response.json().catch(() => { throw new Error('O servidor não respondeu. Tente novamente.'); });
    if (!response.ok) throw new Error(result.error || 'Não foi possível salvar os Pix.');
    return result;
}

export function useSyncPixBB() {
    const client = useQueryClient();
    return useMutation({
        mutationFn: (): Promise<{ imported: number; repeated: number; total: number }> => requestPix('POST'),
        onSuccess: () => client.invalidateQueries({ queryKey: ['pix-bb'] }),
    });
}

export function useClassifyPixBB() {
    const client = useQueryClient();
    return useMutation({
        mutationFn: (payload: { id: string; incluir: boolean }) => requestPix('PATCH', payload),
        onSuccess: () => client.invalidateQueries({ queryKey: ['pix-bb'] }),
    });
}
