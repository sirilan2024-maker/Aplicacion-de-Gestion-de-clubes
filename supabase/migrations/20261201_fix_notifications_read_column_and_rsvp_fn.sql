-- ==============================================================================
-- Migration: 20261201_fix_notifications_read_column_and_rsvp_fn.sql
-- Description:
--   Corrige el error PostgreSQL 42703:
--     `column "read" of relation "notifications" does not exist`
--   sin añadir columnas duplicadas ni alterar datos existentes.
--
--   1. Desprograma de forma segura el job legacy `send-auto-rsvps` en pg_cron
--      (sustituido por /api/events/send-reminders con NotificationService).
--   2. Actualiza la función `public.send_scheduled_rsvps()` para que utilice
--      exclusivamente las columnas reales de `public.notifications`
--      (club_id, user_id, profile_id, type, title, content, is_read, created_at)
--      en lugar de las columnas inexistentes `read` y `match_id`.
--   3. Aplica permisos mínimos (REVOKE PUBLIC/anon/authenticated, GRANT service_role)
--      y fija `search_path = public` conforme a la normativa de seguridad.
-- ==============================================================================

-- 1. Desprogramar job legacy en pg_cron si sigue activo
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
        IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'send-auto-rsvps') THEN
            PERFORM cron.unschedule('send-auto-rsvps');
            RAISE NOTICE 'Job send-auto-rsvps desprogramado exitosamente de pg_cron.';
        END IF;
    END IF;
EXCEPTION
    WHEN OTHERS THEN
        RAISE NOTICE 'Aviso en desprogramación de pg_cron: %', SQLERRM;
END $$;

-- 2. Corregir public.send_scheduled_rsvps() para usar el esquema real de public.notifications
CREATE OR REPLACE FUNCTION public.send_scheduled_rsvps()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_event RECORD;
    v_match RECORD;
BEGIN
    -- Procesar team_events (ej. entrenamientos) excluyendo temporada cerrada 25/26
    FOR v_event IN
        SELECT te.id, te.team_id, te.title, te.start_time, t.club_id
        FROM public.team_events te
        JOIN public.teams t ON t.id = te.team_id
        WHERE te.rsvp_reminder_time <= NOW()
          AND (te.rsvp_reminder_sent IS NULL OR te.rsvp_reminder_sent = false)
          AND (t.season_id IS NULL OR t.season_id <> '584f508a-fc1a-4339-b5b2-4296ffde2f4c'::uuid)
    LOOP
        INSERT INTO public.notifications (
            club_id,
            user_id,
            profile_id,
            type,
            title,
            content,
            is_read,
            created_at
        )
        SELECT
            COALESCE(v_event.club_id, pr.club_id),
            p.tutor_id,
            p.tutor_id,
            'training_reminder',
            'Recordatorio: ' || COALESCE(v_event.title, 'Evento'),
            'Tienes un evento programado (' || COALESCE(v_event.title, 'Evento') || '). ¿Vas a asistir? Por favor, confirma asistencia.',
            false,
            NOW()
        FROM public.players p
        LEFT JOIN public.profiles pr ON pr.id = p.tutor_id
        WHERE p.team_id = v_event.team_id
          AND p.tutor_id IS NOT NULL
          AND COALESCE(v_event.club_id, pr.club_id) IS NOT NULL;

        UPDATE public.team_events
        SET rsvp_reminder_sent = true
        WHERE id = v_event.id;
    END LOOP;

    -- Procesar partidos excluyendo temporada cerrada 25/26
    FOR v_match IN
        SELECT m.id, m.equipo_id, m.rival_nombre, m.fecha_hora, COALESCE(m.club_id, t.club_id) AS club_id
        FROM public.partidos m
        LEFT JOIN public.teams t ON t.id = m.equipo_id
        WHERE m.rsvp_reminder_time <= NOW()
          AND (m.rsvp_reminder_sent IS NULL OR m.rsvp_reminder_sent = false)
          AND (t.season_id IS NULL OR t.season_id <> '584f508a-fc1a-4339-b5b2-4296ffde2f4c'::uuid)
    LOOP
        INSERT INTO public.notifications (
            club_id,
            user_id,
            profile_id,
            type,
            title,
            content,
            is_read,
            created_at
        )
        SELECT
            COALESCE(v_match.club_id, pr.club_id),
            p.tutor_id,
            p.tutor_id,
            'match_reminder',
            'Convocatoria: Partido vs ' || COALESCE(v_match.rival_nombre, 'Rival'),
            'Recordatorio de partido contra ' || COALESCE(v_match.rival_nombre, 'Rival') || '. ¿Vas a asistir? Por favor, confirma asistencia.',
            false,
            NOW()
        FROM public.convocatorias c
        JOIN public.players p ON c.player_id = p.id
        LEFT JOIN public.profiles pr ON pr.id = p.tutor_id
        WHERE c.partido_id = v_match.id
          AND c.status = 'convocado'
          AND p.tutor_id IS NOT NULL
          AND COALESCE(v_match.club_id, pr.club_id) IS NOT NULL;

        UPDATE public.partidos
        SET rsvp_reminder_sent = true
        WHERE id = v_match.id;
    END LOOP;
END;
$$;

-- 3. Permisos mínimos sobre la función RPC (Principio de mínimo privilegio - Data API)
REVOKE ALL ON FUNCTION public.send_scheduled_rsvps() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.send_scheduled_rsvps() TO service_role;
