ALTER TABLE public.project
  ADD COLUMN IF NOT EXISTS progress integer NOT NULL DEFAULT 0
    CHECK (progress >= 0 AND progress <= 100);

ALTER TABLE public.expense
  ADD COLUMN IF NOT EXISTS project_id uuid;

CREATE INDEX IF NOT EXISTS expense_project_id_idx ON public.expense(project_id);

CREATE OR REPLACE FUNCTION public.sync_project_expense()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_staff_name text;
  v_amount numeric;
  v_date date;
  v_title text;
BEGIN
  IF (TG_OP = 'DELETE') THEN
    DELETE FROM public.expense WHERE project_id = OLD.id;
    RETURN OLD;
  END IF;

  v_amount := COALESCE(NEW.staff_salary, 0);
  v_date   := COALESCE(NEW.end_date, CURRENT_DATE);

  IF NEW.staff_id IS NOT NULL THEN
    SELECT name INTO v_staff_name FROM public.staff WHERE id = NEW.staff_id;
  END IF;

  v_title := 'Project salary - ' || COALESCE(v_staff_name, 'Staff') || ' (' || NEW.name || ')';

  IF NEW.status = 'completed' AND v_amount > 0 THEN
    IF EXISTS (SELECT 1 FROM public.expense WHERE project_id = NEW.id) THEN
      UPDATE public.expense
         SET title = v_title, amount = v_amount, category = 'salary',
             date = v_date, staff_id = NEW.staff_id, notes = NEW.notes
       WHERE project_id = NEW.id;
    ELSE
      INSERT INTO public.expense (title, amount, category, date, staff_id, notes, project_id)
      VALUES (v_title, v_amount, 'salary', v_date, NEW.staff_id, NEW.notes, NEW.id);
    END IF;
  ELSE
    DELETE FROM public.expense WHERE project_id = NEW.id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_project_sync_expense ON public.project;
CREATE TRIGGER trg_project_sync_expense
AFTER INSERT OR UPDATE OR DELETE ON public.project
FOR EACH ROW EXECUTE FUNCTION public.sync_project_expense();

CREATE OR REPLACE FUNCTION public.project_guard_and_stamp()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  is_adm boolean;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    is_adm := public.is_admin(auth.uid());

    IF NOT is_adm THEN
      IF NEW.name IS DISTINCT FROM OLD.name
         OR NEW.customer_name IS DISTINCT FROM OLD.customer_name
         OR NEW.customer_phone IS DISTINCT FROM OLD.customer_phone
         OR NEW.description IS DISTINCT FROM OLD.description
         OR NEW.staff_id IS DISTINCT FROM OLD.staff_id
         OR NEW.total_cost IS DISTINCT FROM OLD.total_cost
         OR NEW.staff_salary IS DISTINCT FROM OLD.staff_salary
         OR NEW.start_date IS DISTINCT FROM OLD.start_date
         OR NEW.end_date IS DISTINCT FROM OLD.end_date
      THEN
        RAISE EXCEPTION 'Staff can only update status, progress or notes on their projects';
      END IF;
    END IF;

    IF NEW.status IS DISTINCT FROM OLD.status THEN
      NEW.status_updated_at := now();
      NEW.status_updated_by := auth.uid();
    END IF;

    IF NEW.status = 'completed' AND OLD.status <> 'completed' THEN
      NEW.progress := 100;
    END IF;

    NEW.updated_at := now();
  END IF;

  RETURN NEW;
END;
$$;

INSERT INTO public.expense (title, amount, category, date, staff_id, notes, project_id)
SELECT
  'Project salary - ' || COALESCE(s.name, 'Staff') || ' (' || p.name || ')',
  p.staff_salary, 'salary',
  COALESCE(p.end_date, CURRENT_DATE),
  p.staff_id, p.notes, p.id
FROM public.project p
LEFT JOIN public.staff s ON s.id = p.staff_id
WHERE p.status = 'completed'
  AND p.staff_salary > 0
  AND NOT EXISTS (SELECT 1 FROM public.expense e WHERE e.project_id = p.id);