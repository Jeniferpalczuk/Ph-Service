import { z } from 'zod';

// Observed in the Ética dashboard's own public client on 2026-12-01.
// Fixed origin: credentials must never be sent to a URL supplied by the browser.
const ETICA_ORIGIN = 'https://vps55350.publiccloud.com.br';
const MAX_PAGES = 200;
const MAX_RECEIPTS = 10_000;
const id = z.number().int().positive();
const accountSchema = z.array(z.object({
    // The upstream account selector includes a negative "all companies" sentinel.
    id_posto: z.number().int(),
    posto: z.object({ nome: z.string(), cnpj: z.string() }),
}));
const receiptSchema = z.object({
    id: id,
    id_posto: id,
    endToEndId: z.string().regex(/^[A-Za-z0-9]{16,64}$/),
    nome: z.string().trim().min(1).max(250),
    cpf_cnpj: z.string(),
    valor: z.string().regex(/^\d+(?:\.\d{1,2})?$/),
    horario: z.iso.datetime({ offset: true }),
});
const pageSchema = z.object({
    pix: z.array(receiptSchema),
    paginacao: z.object({
        paginaAtual: id,
        itensPorPagina: id,
        quantidadeDePaginas: z.number().int().nonnegative(),
        quantidadeTotalDeItens: z.number().int().nonnegative(),
    }),
});

export type EticaConfig = { username: string; password: string; postoId: number };
export type EticaReceipt = {
    endToEndId: string;
    postoId: number;
    pagador: string;
    recebidoEm: string;
    valorCentavos: number;
    incluir: boolean;
};

function localDate(iso: string) {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date(iso));
    const get = (name: string) => parts.find(part => part.type === name)!.value;
    return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}:${get('second')}`;
}

export async function fetchEticaPix(config: EticaConfig, fetcher: typeof fetch = fetch): Promise<EticaReceipt[]> {
    if (!config.username || !config.password || !Number.isSafeInteger(config.postoId) || config.postoId <= 0) {
        throw new Error('O acesso à Ética ainda precisa ser configurado no servidor.');
    }
    const signal = AbortSignal.timeout(50_000);
    async function request(path: string, token?: string, login?: object): Promise<unknown> {
        try {
            const response = await fetcher(`${ETICA_ORIGIN}${path}`, {
                method: login ? 'POST' : 'GET', redirect: 'error', cache: 'no-store', signal,
                headers: login ? { 'Content-Type': 'application/json' } : { Authorization: `Bearer ${token}` },
                ...(login ? { body: JSON.stringify(login) } : {}),
            });
            if (!response.ok) {
                if (response.status === 401 || response.status === 403) throw new Error('Não foi possível autenticar na Ética. Confira o acesso configurado.');
                throw new Error('A Ética não respondeu à consulta. Tente sincronizar novamente.');
            }
            return await response.json();
        } catch (error) {
            if (signal.aborted) throw new Error('A consulta à Ética demorou demais. Nenhum Pix desta tentativa foi salvo; tente novamente.');
            // Never return upstream response bodies, URLs, tokens or credential-bearing errors.
            if (error instanceof Error && /^(Não foi possível autenticar|A Ética não respondeu)/.test(error.message)) throw error;
            throw new Error('Não foi possível conectar à Ética. Tente novamente.');
        }
    }
    const session = z.object({ token: z.string().min(1) }).safeParse(await request('/session', undefined, {
        user_name: config.username, password: config.password,
    }));
    if (!session.success) throw new Error('A resposta de autenticação da Ética mudou. A conexão precisa ser revisada.');
    const token = session.data.token;
    const accounts = accountSchema.safeParse(await request('/user-postos', token));
    if (!accounts.success) throw new Error('Não foi possível verificar as empresas autorizadas na Ética.');
    const account = accounts.data.find(item => item.id_posto === config.postoId);
    if (!account || account.posto.nome.trim().toLowerCase() !== 'ph service') {
        throw new Error('A conta configurada não corresponde à PH Service autorizada na Ética.');
    }
    const ownDocument = account.posto.cnpj.replace(/\D/g, '');
    const result: EticaReceipt[] = [];
    const seen = new Set<string>();
    let expectedTotal: number | undefined;
    let expectedPages: number | undefined;
    let expectedPageSize: number | undefined;
    for (let page = 1; page <= MAX_PAGES; page++) {
        // No date/name/observation filters: fetch all history available for this company.
        const query = new URLSearchParams({ paginaAtual: String(page), idPosto: String(config.postoId), filtro: 'nome', pesquisa: '', obs: '0' });
        const parsed = pageSchema.safeParse(await request(`/pix?${query}`, token));
        if (!parsed.success) throw new Error('A lista de Pix da Ética mudou de formato. Nenhum recebimento foi importado.');
        const { pix, paginacao: pagination } = parsed.data;
        if (expectedTotal === undefined) {
            expectedTotal = pagination.quantidadeTotalDeItens;
            expectedPages = Math.max(1, Math.ceil(expectedTotal / pagination.itensPorPagina));
            expectedPageSize = pagination.itensPorPagina;
            if (expectedTotal > MAX_RECEIPTS || expectedPages > MAX_PAGES) throw new Error('O histórico excede o limite de uma sincronização. A integração precisa ser ampliada.');
        }
        if (pagination.paginaAtual !== page || pagination.quantidadeTotalDeItens !== expectedTotal || pagination.itensPorPagina !== expectedPageSize
            || Math.max(1, pagination.quantidadeDePaginas) !== expectedPages) {
            throw new Error('A lista de Pix mudou durante a consulta. Clique em sincronizar novamente para obter o histórico completo.');
        }
        for (const receipt of pix) {
            if (receipt.id_posto !== config.postoId || seen.has(receipt.endToEndId)) {
                throw new Error('A Ética retornou páginas inconsistentes. Nenhum recebimento desta tentativa foi salvo.');
            }
            seen.add(receipt.endToEndId);
            const [reais, centavos = ''] = receipt.valor.split('.');
            const valorCentavos = Number(reais) * 100 + Number(centavos.padEnd(2, '0'));
            if (!Number.isSafeInteger(valorCentavos) || valorCentavos <= 0 || valorCentavos > 100_000_000) throw new Error('A Ética retornou um valor inválido. Nenhum recebimento foi importado.');
            const sameCompany = ownDocument.length === 14 && receipt.cpf_cnpj.replace(/\D/g, '') === ownDocument;
            result.push({
                endToEndId: receipt.endToEndId, postoId: receipt.id_posto, pagador: receipt.nome,
                recebidoEm: localDate(receipt.horario), valorCentavos, incluir: !sameCompany,
            });
        }
        const expectedOnPage = Math.min(expectedPageSize!, expectedTotal - (page - 1) * expectedPageSize!);
        if (pix.length !== expectedOnPage) throw new Error('A Ética retornou uma página incompleta. Tente sincronizar novamente.');
        if (page === expectedPages) {
            if (result.length !== expectedTotal) throw new Error('Não foi possível obter todos os Pix. Tente novamente.');
            return result;
        }
    }
    throw new Error('Não foi possível concluir a consulta de todas as páginas.');
}
