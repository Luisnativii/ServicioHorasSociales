package horas

import (
	"context"
	"errors"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgtype"
)

func (r *Repository) Revoke(ctx context.Context, student, movement, actor pgtype.UUID, reason string) error {
	tx, err := r.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	var project, request pgtype.UUID
	err = tx.QueryRow(ctx, `SELECT e.project_id,h.solicitud_id
		FROM public.hour_movements h JOIN public.project_enrollments e ON e.id=h.enrollment_id
		JOIN horas_sociales.autor_movimiento a ON a.movimiento_id=h.id
		WHERE h.id=$1 AND e.student_id=$2 AND h.aplicativo_origen='SERVICIO'`, movement, student).Scan(&project, &request)
	if errors.Is(err, pgx.ErrNoRows) {
		var revoked bool
		if err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT FROM horas_sociales.hora_revocada
			WHERE movimiento_id=$1 AND estudiante_id=$2)`, movement, student).Scan(&revoked); err != nil {
			return err
		}
		if revoked {
			return nil
		}
		return pgx.ErrNoRows
	}
	if err != nil {
		return err
	}

	var state string
	if err = tx.QueryRow(ctx, `SELECT estado FROM public.projects WHERE id=$1 FOR UPDATE`, project).Scan(&state); err != nil {
		return err
	}
	if state != "ACTIVO" {
		return ErrClosed
	}
	if err = lockRequest(ctx, tx, request); err != nil {
		return err
	}
	if _, err = tx.Exec(ctx, `SELECT set_config('app.actor',$1,true)`, "admin:"+actor.String()); err != nil {
		return err
	}
	var deleted pgtype.UUID
	if err = tx.QueryRow(ctx, `SELECT public.fn_servicio_revocar_hora($1,$2)`, movement, student).Scan(&deleted); err != nil {
		return err
	}
	if !deleted.Valid {
		var revoked bool
		if err = tx.QueryRow(ctx, `SELECT EXISTS(SELECT FROM horas_sociales.hora_revocada WHERE movimiento_id=$1)`, movement).Scan(&revoked); err != nil {
			return err
		}
		if revoked {
			return nil
		}
		return ErrClosed
	}
	if _, err = tx.Exec(ctx, `INSERT INTO horas_sociales.hora_revocada
		(movimiento_id,solicitud_id,estudiante_id,revocada_por,motivo) VALUES ($1,$2,$3,$4,$5)`,
		movement, request, student, actor, reason); err != nil {
		return err
	}
	return tx.Commit(ctx)
}
