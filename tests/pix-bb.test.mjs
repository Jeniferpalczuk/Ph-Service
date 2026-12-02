import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { createHash } from 'node:crypto';
import ts from 'typescript';
import { z } from 'zod';
import { fetchEticaPix } from '../src/lib/pix/etica.ts';
import { sumPixBB } from '../src/lib/pix/import.ts';
import { buildDashboard } from '../src/lib/dashboard.ts';

function loadTs(path, modules, env = {}) {
    const compiled = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const exports = {};
    runInNewContext(compiled, { exports, Date, Error, console: { error() {} }, process: { env }, require(name) {
        assert.ok(Object.hasOwn(modules, name), 'Unexpected dependency: ' + name);
        return modules[name];
    } });
    return exports;
}
const config = { username: 'test-user', password: 'test-secret', postoId: 7 };
const receipt = (n, patch = {}) => ({
    id: n, id_posto: 7, endToEndId: 'E' + String(n).padStart(31, '0'), nome: 'Teste',
    cpf_cnpj: '00000000000', valor: '37.15', horario: '2026-12-01T01:28:00.000Z', ...patch,
});
const page = (n, pix, total = 3, size = 2) => ({
    pix, paginacao: { paginaAtual: n, itensPorPagina: size, quantidadeDePaginas: Math.ceil(total / size), quantidadeTotalDeItens: total },
});
function source({ pages = [page(1, [receipt(1), receipt(2)]), page(2, [receipt(3)])], company = 'PH Service', accountId = 7, failPage = 0, status = 200 } = {}) {
    const calls = [];
    const fetcher = async (url, init) => {
        const parsed = new URL(url);
        calls.push({ path: parsed.pathname, params: parsed.searchParams, init });
        assert.equal(parsed.origin, 'https://vps55350.publiccloud.com.br');
        assert.equal(init.redirect, 'error');
        if (parsed.pathname === '/session') {
            assert.equal(init.method, 'POST');
            assert.deepEqual(JSON.parse(init.body), { user_name: config.username, password: config.password });
            return new Response(JSON.stringify({ token: 'secret-token' }), { status });
        }
        assert.equal(init.headers.Authorization, 'Bearer secret-token');
        assert.equal(init.method, 'GET');
        if (parsed.pathname === '/user-postos') return Response.json([
            { id_posto: -1, posto: { nome: 'Todos', cnpj: '' } },
            { id_posto: accountId, posto: { nome: company, cnpj: '00000000000000' } },
        ]);
        assert.equal(parsed.pathname, '/pix');
        assert.equal(parsed.searchParams.get('idPosto'), '7');
        assert.equal(parsed.searchParams.has('inicio'), false);
        assert.equal(parsed.searchParams.has('fim'), false);
        assert.equal(parsed.searchParams.has('forceSync'), false);
        const n = Number(parsed.searchParams.get('paginaAtual'));
        if (n === failPage) throw new Error('Network failure containing secret-token');
        return Response.json(pages[n - 1]);
    };
    return { calls, fetcher };
}

test('direct client fetches all pages with no date filter and converts UTC into Sao Paulo dates', async () => {
    const h = source();
    const rows = await fetchEticaPix(config, h.fetcher);
    assert.equal(rows.length, 3);
    assert.equal(rows[0].recebidoEm, '2026-11-30T22:28:00');
    assert.equal(rows[0].valorCentavos, 3715);
    assert.equal(rows[0].incluir, true);
    assert.equal(h.calls.length, 4);
    assert.equal(rows.some(row => Object.hasOwn(row, 'cpf_cnpj') || Object.hasOwn(row, 'token')), false);
});

test('same name, amount and minute with different bank IDs are all preserved; own transfers are excluded', async () => {
    const h = source({ pages: [page(1, [receipt(1), receipt(2, { cpf_cnpj: '00.000.000/0000-00' })], 2)] });
    const rows = await fetchEticaPix(config, h.fetcher);
    assert.equal(rows.length, 2);
    assert.equal(rows[1].incluir, false);
    assert.notEqual(rows[0].endToEndId, rows[1].endToEndId);
    assert.equal(sumPixBB(rows), 37.15);
});

test('empty history is a successful complete read', async () => {
    assert.deepEqual(await fetchEticaPix(config, source({ pages: [page(1, [], 0)] }).fetcher), []);
});

test('rejects wrong companies, missing authorization, malformed data and invalid values', async () => {
    for (const options of [
        { company: 'Outra empresa' }, { accountId: 8 }, { status: 401 },
        { pages: [page(1, [receipt(1, { id_posto: 9 })], 1)] },
        { pages: [page(1, [receipt(1, { valor: '-1.00' })], 1)] },
        { pages: [page(1, [receipt(1, { endToEndId: '' })], 1)] },
        { pages: [page(1, [receipt(1, { horario: 'invalid' })], 1)] },
    ]) await assert.rejects(fetchEticaPix(config, source(options).fetcher));
});

test('fails closed on incomplete/changed/repeated pages and never exposes secrets', async () => {
    for (const options of [
        { failPage: 2 },
        { pages: [page(1, [receipt(1)], 3)] },
        { pages: [page(1, [receipt(1), receipt(2)]), page(2, [receipt(3)], 4)] },
        { pages: [page(1, [receipt(1), receipt(2)]), page(2, [receipt(2)])] },
        { pages: [page(1, [receipt(1), receipt(2)]), page(1, [receipt(3)])] },
    ]) await assert.rejects(fetchEticaPix(config, source(options).fetcher), error => {
        assert.doesNotMatch(error.message, /secret-token|test-secret/);
        return true;
    });
});

const bankRows = [
    { postoId: 7, endToEndId: receipt(1).endToEndId, pagador: 'Teste', recebidoEm: '2026-11-30T22:28:00', valorCentavos: 3715, incluir: true },
    { postoId: 7, endToEndId: receipt(2).endToEndId, pagador: 'PH Service', recebidoEm: '2026-11-30T22:29:00', valorCentavos: 10000, incluir: false },
];
function harness({ userId = 'owner', configuredOwner = 'owner', legacy = 0, schemaError = null, fetchError = false, writeError = null } = {}) {
    const stored = new Map();
    const writes = [];
    const filters = [];
    let fetched = 0;
    const client = {
        auth: { getUser: async () => ({ data: { user: userId ? { id: userId } : null }, error: null }) },
        from() {
            let rows;
            const query = {
                select() { return query; },
                eq(key, value) { filters.push([key, value]); return query; },
                is(key, value) { filters.push([key, value]); return query; },
                update() { rows = []; return query; },
                upsert(values, options) {
                    assert.equal(options.onConflict, 'user_id,id_posto,end_to_end_id');
                    assert.equal(options.ignoreDuplicates, true);
                    rows = values; writes.push(...values); return query;
                },
                then(resolve) {
                    if (!rows) return Promise.resolve({ count: legacy, error: schemaError }).then(resolve);
                    if (writeError) return Promise.resolve({ error: writeError }).then(resolve);
                    const inserted = [];
                    for (const row of rows) {
                        const key = row.user_id + row.id_posto + row.end_to_end_id;
                        if (!stored.has(key)) { stored.set(key, row); inserted.push({ id: key }); }
                    }
                    return Promise.resolve({ data: inserted, error: null }).then(resolve);
                },
            };
            return query;
        },
    };
    const modules = {
        'next/server': { NextResponse: { json: (body, options) => ({ body, status: options?.status ?? 200 }) } },
        'node:crypto': { createHash }, zod: { z },
        '@/lib/supabase/server': { createClient: async () => client },
        '@/lib/pix/etica': { fetchEticaPix: async () => { fetched++; if (fetchError) throw new Error('Consulta incompleta'); return bankRows; } },
    };
    const env = { PIX_OWNER_USER_ID: configuredOwner, PIX_USER: 'test-user', PIX_PASS: 'test-secret', PIX_POSTO_ID: '7' };
    return {
        routes: loadTs('../src/app/api/pix-bb/sync/route.ts', modules, env),
        classification: loadTs('../src/app/api/pix-bb/route.ts', modules, env),
        stored, writes, filters, fetched: () => fetched,
    };
}

test('one-click sync saves bank identities once and preserves user classification on retries and concurrent requests', async () => {
    const h = harness();
    const first = await h.routes.POST();
    assert.equal(first.body.imported, 2);
    assert.equal(first.body.total, 2);
    const storedRow = [...h.stored.values()][0];
    storedRow.incluir_no_caixa = false;
    const [again, concurrent] = await Promise.all([h.routes.POST(), h.routes.POST()]);
    assert.equal(again.body.imported, 0);
    assert.equal(concurrent.body.repeated, 2);
    assert.equal(h.stored.size, 2);
    assert.equal(storedRow.incluir_no_caixa, false);
    assert.ok(h.writes.every(row => row.user_id === 'owner' && !Object.hasOwn(row, 'cpf_cnpj')));
});

test('anonymous or wrong owners cannot use the shared upstream connection', async () => {
    for (const [options, status] of [[{ userId: null }, 401], [{ userId: 'other' }, 403], [{ configuredOwner: '' }, 503]]) {
        const h = harness(options);
        assert.equal((await h.routes.POST()).status, status);
        assert.equal(h.fetched(), 0);
        assert.equal(h.writes.length, 0);
    }
});

test('schema failures, legacy file imports and incomplete upstream fetches never save receipts', async () => {
    for (const [options, status] of [[{ schemaError: { code: '42P01' } }, 503], [{ legacy: 1 }, 409], [{ fetchError: true }, 502]]) {
        const h = harness(options);
        assert.equal((await h.routes.POST()).status, status);
        assert.equal(h.writes.length, 0);
    }
    assert.equal((await harness({ writeError: {} }).routes.POST()).status, 500);
});

test('old file endpoint is disabled and classification remains scoped to its owner', async () => {
    const h = harness();
    assert.equal((await h.classification.POST()).status, 410);
    const result = await h.classification.PATCH(new Request('http://localhost', {
        method: 'PATCH', body: JSON.stringify({ id: '11111111-1111-4111-8111-111111111111', incluir: false }),
    }));
    assert.equal(result.status, 404);
    assert.ok(h.filters.some(([key, value]) => key === 'user_id' && value === 'owner'));
});

test('dashboard adds BB receipts once alongside PagBank and excludes own transfers', () => {
    const records = {
        boletos: [], convenios: [], saidas: [], vales: [], marmitas: [], folha: [],
        caixa: [{ id: 'morning', data: new Date(2026, 11, 1), funcionario: 'Teste', entradas: { pix: 100 }, saidas: 0 },
            { id: 'afternoon', data: new Date(2026, 11, 1), funcionario: 'Teste', entradas: { pix: 250 }, saidas: 0 }],
        pixBB: [
            { id: 'bb1', pagador: 'Teste', recebidoEm: '2026-12-01T10:28:00', valorCentavos: 3700, incluir: true },
            { id: 'bb2', pagador: 'PH SERVICE', recebidoEm: '2026-12-01T11:00:00', valorCentavos: 10000, incluir: false },
        ],
    };
    const result = buildDashboard(records, 2026, 11, new Date(2026, 11, 1));
    assert.equal(result.faturamento, 387);
    assert.equal(result.caixaHoje, 387);
    assert.equal(result.todayPixBBCount, 1);
    assert.equal(result.activities.filter(row => row.category === 'Pix Banco do Brasil').length, 1);
    records.pixBB[0].incluir = false;
    assert.equal(buildDashboard(records, 2026, 11).faturamento, 350);
});

test('BB queries load every batch and propagate failures instead of presenting partial totals', async () => {
    const ranges = [];
    let failSecondPage = false;
    const service = loadTs('../src/services/financeiro/pix-bb.ts', {
        '@/lib/supabase/client': { createClient: () => ({
            from() {
                const query = {
                    select() { return query; }, gte() { return query; }, lte() { return query; }, order() { return query; },
                    range(from, to) {
                        ranges.push([from, to]);
                        if (from && failSecondPage) return Promise.resolve({ data: null, error: { code: 'offline' } });
                        return Promise.resolve({ error: null, data: Array.from({ length: from ? 1 : 500 }, (_, index) => ({
                            id: String(from + index), pagador: 'Teste', recebido_em: '2026-12-01T10:00:00', valor_centavos: 100, incluir_no_caixa: true,
                        })) });
                    },
                };
                return query;
            },
        }) },
    });
    const result = await service.getPixBB('2026-12-01', '2026-12-31');
    assert.equal(result.count, 501);
    assert.equal(sumPixBB(result.data), 501);
    assert.deepEqual(ranges, [[0, 499], [500, 999]]);
    failSecondPage = true;
    await assert.rejects(service.getPixBB('2026-12-01', '2026-12-31'), /carregar os Pix/);
});
