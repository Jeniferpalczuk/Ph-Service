import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { z } from 'zod';

export const dynamic = 'force-dynamic';
const classification = z.object({ id: z.uuid(), incluir: z.boolean() });

// Prevent cached clients from mixing approximate file keys with bank identifiers.
export async function POST() {
    return NextResponse.json({ error: 'A importação por arquivo foi substituída pela sincronização direta. Atualize a página e clique em Sincronizar Pix BB.' }, { status: 410 });
}

export async function PATCH(request: Request) {
    const supabase = await createClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return NextResponse.json({ error: 'Entre no PH Service para alterar este Pix.' }, { status: 401 });
    try {
        const parsed = classification.safeParse(await request.json());
        if (!parsed.success) return NextResponse.json({ error: 'Recebimento inválido.' }, { status: 422 });
        const { data, error } = await supabase.from('pix_recebidos_bb').update({ incluir_no_caixa: parsed.data.incluir })
            .eq('id', parsed.data.id).eq('user_id', user.id).select('id');
        if (error) return NextResponse.json({ error: 'Não foi possível alterar este Pix. Tente novamente.' }, { status: 500 });
        if (data?.length !== 1) return NextResponse.json({ error: 'Pix não encontrado.' }, { status: 404 });
        return NextResponse.json({ success: true });
    } catch {
        return NextResponse.json({ error: 'Não foi possível alterar este Pix.' }, { status: 422 });
    }
}
