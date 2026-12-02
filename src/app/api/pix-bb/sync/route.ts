import { NextResponse } from 'next/server';
import { createHash } from 'node:crypto';
import { createClient } from '@/lib/supabase/server';
import { fetchEticaPix } from '@/lib/pix/etica';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';
export const maxDuration = 60;

export async function GET() {
    const supabase = await createClient();
    const { data: { user }, error } = await supabase.auth.getUser();
    if (error || !user) return NextResponse.json({ error: 'Entre no PH Service.' }, { status: 401 });
    return NextResponse.json({
        configured: Boolean(process.env.PIX_USER && process.env.PIX_PASS && process.env.PIX_POSTO_ID && process.env.PIX_OWNER_USER_ID),
        allowed: user.id === process.env.PIX_OWNER_USER_ID,
        ...(process.env.NODE_ENV === 'development' ? { currentUserId: user.id } : {}),
    }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST() {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: 'Entre no PH Service para sincronizar os Pix.' }, { status: 401 });
    // Global upstream credentials belong to a single explicit local owner, never any logged-in user.
    if (!process.env.PIX_OWNER_USER_ID) return NextResponse.json({ error: 'Falta vincular a conexão Pix à sua conta do PH Service.' }, { status: 503 });
    if (user.id !== process.env.PIX_OWNER_USER_ID) return NextResponse.json({ error: 'A conexão Pix BB não está vinculada a esta conta.' }, { status: 403 });
    try {
        const { count, error: schemaError } = await supabase.from('pix_recebidos_bb')
            .select('id', { count: 'exact', head: true }).eq('user_id', user.id).is('end_to_end_id', null);
        if (schemaError) return NextResponse.json({ error: 'A sincronização Pix BB ainda precisa ser habilitada no banco do PH Service.' }, { status: 503 });
        if (count) return NextResponse.json({ error: 'Existem importações antigas sem identificador bancário. Elas precisam ser conciliadas antes de ativar a sincronização direta.' }, { status: 409 });

        const receipts = await fetchEticaPix({
            username: process.env.PIX_USER ?? '', password: process.env.PIX_PASS ?? '', postoId: Number(process.env.PIX_POSTO_ID),
        });
        if (!receipts.length) return NextResponse.json({ imported: 0, repeated: 0, total: 0 });
        const rows = receipts.map(row => ({
            user_id: user.id,
            fingerprint: createHash('sha256').update(`etica-api|${row.postoId}|${row.endToEndId}`).digest('hex'),
            end_to_end_id: row.endToEndId, id_posto: row.postoId,
            pagador: row.pagador, recebido_em: row.recebidoEm, valor_centavos: row.valorCentavos, incluir_no_caixa: row.incluir,
        }));
        // Fetch all pages before a single atomic write. Unique constraints protect parallel/retried clicks.
        const { data, error } = await supabase.from('pix_recebidos_bb')
            .upsert(rows, { onConflict: 'user_id,id_posto,end_to_end_id', ignoreDuplicates: true }).select('id');
        if (error) {
            console.error('[PixBB sync] Falha ao salvar:', error.code);
            const setupRequired = ['PGRST204', 'PGRST205', '42P01', '42703', '42P10'].includes(error.code ?? '');
            return NextResponse.json({ error: setupRequired
                ? 'A sincronização Pix BB ainda precisa ser habilitada no banco do PH Service.'
                : 'Não foi possível salvar a sincronização. Tente novamente; os Pix já salvos serão preservados.' }, { status: setupRequired ? 503 : 500 });
        }
        return NextResponse.json({ imported: data?.length ?? 0, repeated: rows.length - (data?.length ?? 0), total: rows.length });
    } catch (error) {
        return NextResponse.json({ error: error instanceof Error ? error.message : 'Não foi possível sincronizar os Pix.' }, { status: 502 });
    }
}
