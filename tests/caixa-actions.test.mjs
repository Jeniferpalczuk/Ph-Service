import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import * as convenios from '../src/lib/validations/convenios.ts';
import * as saidas from '../src/lib/validations/saidas.ts';
import * as caixa from '../src/lib/validations/caixa.ts';
import * as security from '../src/lib/security.ts';

function loadTs(path, modules) {
    const compiled = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const exports = {};
    runInNewContext(compiled, {
        exports, Date, Error, crypto, console: { error() {} },
        require(name) {
            assert.ok(Object.hasOwn(modules, name), `Unexpected dependency: ${name}`);
            return modules[name];
        },
    });
    return exports;
}

const morning = {
    user_id: 'test-owner', data: '2026-12-01', turno: 'manha',
    entrada_pix: 100.10, entrada_credito: 200.20, entrada_debito: 300.30, entrada_alimentacao: 40.40,
};
const input = {
    data: '2026-12-01', funcionario: 'Funcionário da tarde', turno: 'tarde',
    entradas: { dinheiro: 75, pix: 350.35, credito: 450.45, debito: 550.55, alimentacao: 90.90 },
    saidas: 20, saidaDescricao: 'Compra de gelo',
};

function harness({ rows = [morning], readError = null, authenticated = true } = {}) {
    const writes = [];
    const reads = [];
    const revalidated = [];
    const client = {
        auth: { getUser: async () => ({ data: { user: authenticated ? { id: 'test-owner' } : null }, error: null }) },
        from(table) {
            const filters = [];
            let inserted = false;
            const query = {
                select() { return query; },
                eq(key, value) { filters.push([key, value]); return query; },
                insert(data) { writes.push({ table, data }); inserted = true; return query; },
                single() { return Promise.resolve({ data: { id: 'created-id' }, error: null }); },
                then(resolve) {
                    if (inserted) return Promise.resolve({ error: null }).then(resolve);
                    reads.push({ table, filters });
                    return Promise.resolve({
                        data: rows.filter(row => filters.every(([key, value]) => row[key] === value)),
                        error: readError,
                    }).then(resolve);
                },
            };
            return query;
        },
    };
    const modules = {
        '@/lib/supabase/server': { createClient: async () => client },
        '@/lib/security': security,
        'next/cache': { revalidatePath(path) { revalidated.push(path); } },
        '@/lib/validations/convenios': convenios,
        '@/lib/validations/saidas': saidas,
        '@/lib/validations/caixa': caixa,
    };
    modules['./shared'] = loadTs('../src/app/actions/shared.ts', modules);
    return { actions: loadTs('../src/app/actions/financeiro.ts', modules), writes, reads, revalidated };
}

test('afternoon saves daily card and Pix totals minus the morning, preserving cash and expenses', async () => {
    const h = harness({ rows: [
        morning,
        { ...morning, user_id: 'another-owner' },
        { ...morning, data: '2026-11-30' },
        { ...morning, turno: 'tarde' },
    ] });
    assert.equal((await h.actions.createCaixaAction(input)).success, true);
    assert.equal(h.reads.length, 1);
    assert.equal(h.reads[0].table, 'fechamentos_caixa');
    assert.equal(h.writes.length, 2);
    const row = h.writes[0].data;
    assert.equal(row.entrada_pix, 250.25);
    assert.equal(row.entrada_credito, 250.25);
    assert.equal(row.entrada_debito, 250.25);
    assert.equal(row.entrada_alimentacao, 50.50);
    assert.equal(row.entrada_dinheiro, 75);
    assert.equal(row.saidas, 20);
    assert.equal(row.data, '2026-12-01');
    assert.equal(row.user_id, 'test-owner');
    assert.equal(h.writes[1].table, 'saidas');
    assert.equal(h.writes[1].data.valor, 20);
    assert.equal(h.writes[1].data.descricao, 'Compra de gelo');
    for (const field of ['pix', 'credito', 'debito', 'alimentacao']) {
        const column = `entrada_${field}`;
        assert.equal(Math.round((morning[column] + row[column]) * 100), Math.round(input.entradas[field] * 100));
    }
    assert.ok(h.revalidated.includes('/caixa'));
});

test('morning saves the entered values without looking up or subtracting other closings', async () => {
    const h = harness({ readError: { message: 'Unavailable' } });
    assert.equal((await h.actions.createCaixaAction({ ...input, turno: 'manha' })).success, true);
    assert.equal(h.reads.length, 0);
    for (const [field, value] of Object.entries(input.entradas)) {
        assert.equal(h.writes[0].data[`entrada_${field}`], value);
    }
});

test('sums all morning closings for the same day in cents', async () => {
    const h = harness({ rows: [morning, { ...morning, entrada_pix: 0.20, entrada_credito: null, entrada_debito: 0, entrada_alimentacao: null }] });
    assert.equal((await h.actions.createCaixaAction(input)).success, true);
    assert.equal(h.writes[0].data.entrada_pix, 250.05);
    assert.equal(h.writes[0].data.entrada_credito, 250.25);
});

test('equal daily and morning totals save zero afternoon receipts', async () => {
    const h = harness();
    const entradas = { dinheiro: 15, pix: 100.10, credito: 200.20, debito: 300.30, alimentacao: 40.40 };
    assert.equal((await h.actions.createCaixaAction({ ...input, entradas })).success, true);
    for (const field of ['pix', 'credito', 'debito', 'alimentacao']) {
        assert.equal(h.writes[0].data[`entrada_${field}`], 0);
    }
});

for (const [field, label] of [['pix', 'Pix'], ['credito', 'Crédito'], ['debito', 'Débito'], ['alimentacao', 'Alimentação']]) {
    test(`${field}: rejects a daily total below the morning before creating a closing or expense`, async () => {
        const h = harness();
        const result = await h.actions.createCaixaAction({ ...input, entradas: { ...input.entradas, [field]: morning[`entrada_${field}`] - 0.01 } });
        assert.equal(result.success, false);
        assert.ok(result.error.startsWith(`${label}:`));
        assert.match(result.error, /total do dia não pode ser menor/);
        assert.equal(h.writes.length, 0);
    });
}

test('requires a morning closing for this owner and date, and does not treat read failures as zero', async () => {
    for (const options of [
        { rows: [] },
        { rows: [{ ...morning, user_id: 'another-owner' }] },
        { rows: [{ ...morning, data: '2026-11-30' }] },
        { readError: { message: 'Database unavailable' } },
        { authenticated: false },
    ]) {
        const h = harness(options);
        assert.equal((await h.actions.createCaixaAction(input)).success, false);
        assert.equal(h.writes.length, 0);
    }
});
