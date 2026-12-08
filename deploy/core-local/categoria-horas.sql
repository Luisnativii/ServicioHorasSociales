-- Migración aditiva del core. La categoría de los movimientos históricos permanece desconocida.
BEGIN;
ALTER TABLE public.hour_movements ADD COLUMN IF NOT EXISTS categoria_horas text;
DO $check$
BEGIN
    IF NOT EXISTS (
        SELECT FROM pg_constraint
        WHERE conrelid='public.hour_movements'::regclass AND conname='ck_hour_movements_categoria'
    ) THEN
        ALTER TABLE public.hour_movements ADD CONSTRAINT ck_hour_movements_categoria
            CHECK (categoria_horas IN ('HABILIDADES_BLANDAS','TERRITORIO','PROFESIONALIZANTES'));
    END IF;
END
$check$;
COMMIT;
