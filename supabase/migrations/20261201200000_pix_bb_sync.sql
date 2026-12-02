BEGIN;
ALTER TABLE public.pix_recebidos_bb
    ADD COLUMN end_to_end_id text,
    ADD COLUMN id_posto integer,
    ADD CONSTRAINT pix_bb_bank_id_valid CHECK (end_to_end_id IS NULL OR end_to_end_id ~ '^[A-Za-z0-9]{16,64}$'),
    ADD CONSTRAINT pix_bb_account_valid CHECK (id_posto IS NULL OR id_posto > 0),
    ADD CONSTRAINT pix_bb_bank_receipt_unique UNIQUE (user_id, id_posto, end_to_end_id);
COMMIT;
