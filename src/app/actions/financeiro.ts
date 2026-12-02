'use server';

import { createClient } from '@/lib/supabase/server';
import { revalidatePath } from 'next/cache';
import {
    createConvenioSchema, updateConvenioSchema, CreateConvenioInput, UpdateConvenioInput
} from '@/lib/validations/convenios';
import {
    createSaidaSchema, updateSaidaSchema, CreateSaidaInput, UpdateSaidaInput
} from '@/lib/validations/saidas';
import {
    createCaixaSchema, CreateCaixaInput
} from '@/lib/validations/caixa';
import { ActionResult, getAuthenticatedUser, formatDateForDB, formatDatabaseError, validateId } from './shared';

// ===========================================
// CONVÊNIOS
// ===========================================

export async function createConvenioAction(input: CreateConvenioInput): Promise<ActionResult<{ id: string }>> {
    try {
        const user = await getAuthenticatedUser();
        const parsed = createConvenioSchema.safeParse(input);
        if (!parsed.success) {
            const errorMessages = parsed.error.issues.map(e => e.message).join(', ');
            console.error('[createConvenioAction] Validation Error:', parsed.error.issues);
            console.error('[createConvenioAction] Input recebido:', JSON.stringify(input, null, 2));
            return { success: false, error: errorMessages || 'Dados inválidos', errors: parsed.error.format() };
        }

        const supabase = await createClient();
        const id = crypto.randomUUID();
        const { error } = await supabase.from('convenios').insert({
            id,
            user_id: user.id,
            empresa_cliente: parsed.data.empresa,
            tipo_fechamento: parsed.data.tipoFechamento,
            valor_boleto: parsed.data.valor,
            banco: parsed.data.banco,
            periodo_referencia: parsed.data.periodoReferencia,
            data_fechamento: formatDateForDB(parsed.data.dataFechamento),
            data_vencimento: formatDateForDB(parsed.data.dataVencimento),
            data_pagamento: formatDateForDB(
                parsed.data.dataPagamento ?? (parsed.data.statusPagamento === 'pago' ? new Date() : null)
            ),
            status_pagamento: parsed.data.statusPagamento,
            observacoes: parsed.data.observacoes,
        });

        if (error) {
            console.error('[createConvenioAction] DB Error:', error);
            return { success: false, error: formatDatabaseError(error, 'Erro ao criar convênio') };
        }
        revalidatePath('/convenios');
        return { success: true, data: { id } };
    } catch (err) {
        return { success: false, error: err instanceof Error ? err.message : 'Erro desconhecido' };
    }
}

export async function updateConvenioAction(id: string, input: UpdateConvenioInput): Promise<ActionResult<{ id: string }>> {
    try {
        const user = await getAuthenticatedUser();
        const idError = validateId(id);
        if (idError) return idError;
        const parsed = updateConvenioSchema.safeParse(input);
        if (!parsed.success) {
            const errorMessages = parsed.error.issues.map(e => e.message).join(', ');
            return { success: false, error: errorMessages || 'Dados inválidos', errors: parsed.error.format() };
        }

        const supabase = await createClient();
        const updateConvenioData: Record<string, unknown> = {
            updated_at: new Date().toISOString()
        };
        if (parsed.data.empresa !== undefined) updateConvenioData.empresa_cliente = parsed.data.empresa;
        if (parsed.data.tipoFechamento !== undefined) updateConvenioData.tipo_fechamento = parsed.data.tipoFechamento;
        if (parsed.data.valor !== undefined) updateConvenioData.valor_boleto = parsed.data.valor;
        if (parsed.data.banco !== undefined) updateConvenioData.banco = parsed.data.banco;
        if (parsed.data.periodoReferencia !== undefined) updateConvenioData.periodo_referencia = parsed.data.periodoReferencia;
        if (parsed.data.dataFechamento !== undefined) updateConvenioData.data_fechamento = formatDateForDB(parsed.data.dataFechamento);
        if (parsed.data.dataVencimento !== undefined) updateConvenioData.data_vencimento = formatDateForDB(parsed.data.dataVencimento);
        if (parsed.data.statusPagamento !== undefined) updateConvenioData.status_pagamento = parsed.data.statusPagamento;
        if (parsed.data.dataPagamento !== undefined) {
            updateConvenioData.data_pagamento = formatDateForDB(parsed.data.dataPagamento);
        } else if (parsed.data.statusPagamento === 'pago') {
            updateConvenioData.data_pagamento = formatDateForDB(new Date());
        } else if (parsed.data.statusPagamento !== undefined) {
            updateConvenioData.data_pagamento = null;
        }
        if (parsed.data.observacoes !== undefined) updateConvenioData.observacoes = parsed.data.observacoes;

        const { count, error } = await supabase.from('convenios')
            .update(updateConvenioData, { count: 'exact' })
            .eq('id', id)
            .eq('user_id', user.id);

        if (error) {
            console.error('[updateConvenioAction] DB Error:', error);
            return { success: false, error: formatDatabaseError(error, 'Erro ao atualizar convênio') };
        }
        if (count !== 1) {
            return { success: false, error: 'Convênio não encontrado ou não pertence ao usuário atual.' };
        }
        revalidatePath('/convenios');
        return { success: true, data: { id } };
    } catch (err) {
        return { success: false, error: err instanceof Error ? err.message : 'Erro desconhecido' };
    }
}

export async function deleteConvenioAction(id: string): Promise<ActionResult<void>> {
    try {
        const user = await getAuthenticatedUser();
        const idError = validateId(id);
        if (idError) return idError;
        const supabase = await createClient();
        const { count, error } = await supabase.from('convenios')
            .delete({ count: 'exact' })
            .eq('id', id)
            .eq('user_id', user.id);
        if (error) {
            console.error('[deleteConvenioAction] DB Error:', error);
            return { success: false, error: formatDatabaseError(error, 'Erro ao excluir convênio') };
        }
        if (count !== 1) return { success: false, error: 'Convênio não encontrado ou não pertence ao usuário atual.' };
        revalidatePath('/convenios');
        return { success: true, data: undefined };
    } catch (err) {
        return { success: false, error: err instanceof Error ? err.message : 'Erro desconhecido' };
    }
}

// ===========================================
// SAÍDAS
// ===========================================

export async function createSaidaAction(input: CreateSaidaInput): Promise<ActionResult<{ id: string }>> {
    try {
        const user = await getAuthenticatedUser();
        const parsed = createSaidaSchema.safeParse(input);
        if (!parsed.success) {
            const errorMessages = parsed.error.issues.map(e => e.message).join(', ');
            console.error('[createSaidaAction] Validation Error:', parsed.error.issues);
            console.error('[createSaidaAction] Input recebido:', JSON.stringify(input, null, 2));
            return { success: false, error: errorMessages || 'Dados inválidos', errors: parsed.error.format() };
        }

        const supabase = await createClient();
        const { data, error } = await supabase.from('saidas').insert({
            user_id: user.id,
            descricao: parsed.data.descricao,
            valor: parsed.data.valor,
            data: formatDateForDB(parsed.data.data),
            categoria: parsed.data.categoria,
            fornecedor: parsed.data.fornecedor,
            forma_pagamento: parsed.data.formaPagamento, // column name matches service
            observacoes: parsed.data.observacoes,
        }).select('id').single();

        if (error) {
            console.error('[createSaidaAction] DB Error:', error);
            return { success: false, error: formatDatabaseError(error, 'Erro ao criar saída') };
        }
        revalidatePath('/saidas');
        revalidatePath('/dashboard');
        return { success: true, data: { id: data.id } };
    } catch (err) {
        return { success: false, error: err instanceof Error ? err.message : 'Erro desconhecido' };
    }
}

export async function updateSaidaAction(id: string, input: UpdateSaidaInput): Promise<ActionResult<{ id: string }>> {
    try {
        const user = await getAuthenticatedUser();
        const idError = validateId(id);
        if (idError) return idError;
        const parsed = updateSaidaSchema.safeParse(input);
        if (!parsed.success) {
            const errorMessages = parsed.error.issues.map(e => e.message).join(', ');
            console.error('[updateSaidaAction] Validation Error:', parsed.error.issues);
            console.error('[updateSaidaAction] Input recebido:', JSON.stringify(input, null, 2));
            return { success: false, error: errorMessages || 'Dados inválidos', errors: parsed.error.format() };
        }

        const supabase = await createClient();
        const { data, error } = await supabase.from('saidas').update({
            descricao: parsed.data.descricao,
            valor: parsed.data.valor,
            data: formatDateForDB(parsed.data.data),
            categoria: parsed.data.categoria,
            fornecedor: parsed.data.fornecedor,
            forma_pagamento: parsed.data.formaPagamento, // keep consistent
            observacoes: parsed.data.observacoes,
        }).eq('id', id).eq('user_id', user.id).select('id').single();

        if (error) {
            console.error('[updateSaidaAction] DB Error:', error);
            return { success: false, error: formatDatabaseError(error, 'Erro ao atualizar saída') };
        }
        revalidatePath('/saidas');
        revalidatePath('/dashboard');
        return { success: true, data: { id: data.id } };
    } catch (err) {
        return { success: false, error: err instanceof Error ? err.message : 'Erro desconhecido' };
    }
}

export async function deleteSaidaAction(id: string): Promise<ActionResult<void>> {
    try {
        const user = await getAuthenticatedUser();
        const idError = validateId(id);
        if (idError) return idError;
        const supabase = await createClient();
        const { data, error } = await supabase.from('saidas')
            .delete()
            .eq('id', id)
            .eq('user_id', user.id)
            .select('id')
            .single();
        if (error) {
            console.error('[deleteSaidaAction] DB Error:', error);
            return { success: false, error: formatDatabaseError(error, 'Erro ao excluir saída') };
        }
        if (!data) return { success: false, error: 'Saída não encontrada ou não pertence ao usuário atual.' };
        revalidatePath('/saidas');
        revalidatePath('/dashboard');
        return { success: true, data: undefined };
    } catch (err) {
        return { success: false, error: err instanceof Error ? err.message : 'Erro desconhecido' };
    }
}

// ===========================================
// CAIXA
// ===========================================

export async function createCaixaAction(input: CreateCaixaInput): Promise<ActionResult<{ id: string }>> {
    try {
        const user = await getAuthenticatedUser();
        const parsed = createCaixaSchema.safeParse(input);
        if (!parsed.success) {
            console.error('CreateCaixa Validation Error:', parsed.error.issues);
            console.error('Received Input:', input);
            const errorMessages = parsed.error.issues.map(e => e.message).join(', ');
            return { success: false, error: errorMessages || 'Dados inválidos', errors: parsed.error.format() };
        }

        const supabase = await createClient();
        const saidaDescricao = parsed.data.saidaDescricao?.trim() || null;
        const dataFechamento = formatDateForDB(parsed.data.data);
        const entradas = { ...parsed.data.entradas };

        // No caixa da tarde, cartões e Pix são os acumulados do dia.
        // Grave somente o movimento do turno para não contar a manhã duas vezes.
        if (parsed.data.turno === 'tarde') {
            const { data: fechamentosManha, error: manhaError } = await supabase
                .from('fechamentos_caixa')
                .select('entrada_pix, entrada_credito, entrada_debito, entrada_alimentacao')
                .eq('user_id', user.id)
                .eq('data', dataFechamento)
                .eq('turno', 'manha');

            if (manhaError) {
                return { success: false, error: formatDatabaseError(manhaError, 'Erro ao consultar o fechamento da manhã') };
            }
            if (!fechamentosManha?.length) {
                return { success: false, error: 'Registre o fechamento da manhã desta data antes de fechar o caixa da tarde.' };
            }

            const meiosAcumulados = [
                ['pix', 'entrada_pix', 'Pix'],
                ['credito', 'entrada_credito', 'Crédito'],
                ['debito', 'entrada_debito', 'Débito'],
                ['alimentacao', 'entrada_alimentacao', 'Alimentação'],
            ] as const;

            for (const [campo, coluna, nome] of meiosAcumulados) {
                // Calcule em centavos para evitar diferenças de ponto flutuante.
                const totalDia = Math.round(entradas[campo] * 100);
                const totalManha = fechamentosManha.reduce(
                    (total, fechamento) => total + Math.round(Number(fechamento[coluna] ?? 0) * 100), 0
                );
                if (totalDia < totalManha) {
                    const valorManha = (totalManha / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
                    return { success: false, error: `${nome}: o total do dia não pode ser menor que o valor da manhã (${valorManha}). Confira o total informado.` };
                }
                entradas[campo] = (totalDia - totalManha) / 100;
            }
        }

        const fechamentoObservacoes = [
            parsed.data.observacoes,
            parsed.data.saidas > 0 && saidaDescricao ? `Saida lancada: ${saidaDescricao}` : null,
        ].filter(Boolean).join(' | ') || null;

        const { data, error } = await supabase.from('fechamentos_caixa').insert({
            user_id: user.id,
            data: dataFechamento,
            funcionario: parsed.data.funcionario,
            turno: parsed.data.turno,
            entrada_dinheiro: entradas.dinheiro,
            entrada_pix: entradas.pix,
            entrada_credito: entradas.credito,
            entrada_debito: entradas.debito,
            entrada_alimentacao: entradas.alimentacao,
            saidas: parsed.data.saidas,
            observacoes: fechamentoObservacoes,
        }).select('id').single();

        if (error) {
            console.error('[createCaixaAction] DB Error Full:', JSON.stringify(error, null, 2));
            return { success: false, error: formatDatabaseError(error, 'Erro ao criar fechamento') };
        }

        if (parsed.data.saidas > 0 && saidaDescricao) {
            const { error: saidaError } = await supabase.from('saidas').insert({
                user_id: user.id,
                descricao: saidaDescricao,
                valor: parsed.data.saidas,
                data: formatDateForDB(parsed.data.data),
                categoria: 'outros',
                fornecedor: null,
                forma_pagamento: 'dinheiro',
                observacoes: `Lancada automaticamente pelo fechamento de caixa ${data.id} (${parsed.data.turno} - ${parsed.data.funcionario})`,
            });

            if (saidaError) {
                console.error('[createCaixaAction] Saida DB Error Full:', JSON.stringify(saidaError, null, 2));
                await supabase.from('fechamentos_caixa').delete().eq('id', data.id).eq('user_id', user.id);
                return {
                    success: false,
                    error: formatDatabaseError(saidaError, 'Erro ao criar saída vinculada ao fechamento')
                };
            }
        }

        revalidatePath('/caixa');
        revalidatePath('/saidas');
        revalidatePath('/dashboard');
        return { success: true, data: { id: data.id } };
    } catch (err) {
        return { success: false, error: err instanceof Error ? err.message : 'Erro desconhecido' };
    }
}

export async function deleteCaixaAction(id: string): Promise<ActionResult<void>> {
    try {
        const user = await getAuthenticatedUser();
        const idError = validateId(id);
        if (idError) return idError;
        const supabase = await createClient();
        const { data, error } = await supabase.from('fechamentos_caixa')
            .delete()
            .eq('id', id)
            .eq('user_id', user.id)
            .select('id')
            .single();
        if (error) {
            console.error('[deleteCaixaAction] DB Error:', error);
            return { success: false, error: formatDatabaseError(error, 'Erro ao excluir fechamento') };
        }
        if (!data) return { success: false, error: 'Fechamento não encontrado ou não pertence ao usuário atual.' };
        revalidatePath('/caixa');
        revalidatePath('/dashboard');
        return { success: true, data: undefined };
    } catch (err) {
        return { success: false, error: err instanceof Error ? err.message : 'Erro desconhecido' };
    }
}
