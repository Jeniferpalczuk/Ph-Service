BEGIN;

CREATE TABLE public.pix_recebidos_bb (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    origem text NOT NULL DEFAULT 'etica' CHECK (origem = 'etica'),
    fingerprint text NOT NULL CHECK (fingerprint ~ '^[a-f0-9]{64}$'),
    pagador text NOT NULL CHECK (char_length(pagador) BETWEEN 1 AND 250),
    recebido_em timestamp without time zone NOT NULL,
    valor_centavos integer NOT NULL CHECK (valor_centavos > 0 AND valor_centavos <= 100000000),
    incluir_no_caixa boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (user_id, fingerprint)
);
CREATE INDEX pix_recebidos_bb_owner_date ON public.pix_recebidos_bb(user_id, recebido_em);
ALTER TABLE public.pix_recebidos_bb ENABLE ROW LEVEL SECURITY;
CREATE POLICY pix_bb_owner ON public.pix_recebidos_bb
    FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pix_recebidos_bb TO authenticated;

COMMIT;
