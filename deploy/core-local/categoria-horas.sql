-- Migración aditiva del core. La categoría de los movimientos históricos permanece desconocida.
BEGIN;
ALTER TABLE public.hour_movements ADD COLUMN IF NOT EXISTS categoria_horas text;
ALTER TABLE public.hour_movements ADD COLUMN IF NOT EXISTS aplicativo_origen text;
DO $check$
BEGIN
    IF NOT EXISTS (
        SELECT FROM pg_constraint
        WHERE conrelid='public.hour_movements'::regclass AND conname='ck_hour_movements_categoria'
    ) THEN
        ALTER TABLE public.hour_movements ADD CONSTRAINT ck_hour_movements_categoria
            CHECK (categoria_horas IN ('HABILIDADES_BLANDAS','TERRITORIO','PROFESIONALIZANTES'));
    END IF;
    IF NOT EXISTS (
        SELECT FROM pg_constraint
        WHERE conrelid='public.hour_movements'::regclass AND conname='ck_hour_movements_aplicativo_origen'
    ) THEN
        ALTER TABLE public.hour_movements ADD CONSTRAINT ck_hour_movements_aplicativo_origen
            CHECK (aplicativo_origen IN ('CORE','SERVICIO'));
    END IF;
END
$check$;
COMMIT;
