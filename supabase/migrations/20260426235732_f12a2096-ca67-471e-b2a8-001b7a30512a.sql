-- Audit columns
ALTER TABLE public.project
  ADD COLUMN IF NOT EXISTS status_updated_at timestamptz,
  ADD COLUMN IF NOT EXISTS status_updated_by uuid;

-- Trigger: stamp status change + lock fields for non-admin editors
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

    -- Non-admin: only allow changing status / notes / status_updated_* / updated_at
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
        RAISE EXCEPTION 'Staff can only update status or notes on their projects';
      END IF;
    END IF;

    -- Auto-stamp on status change
    IF NEW.status IS DISTINCT FROM OLD.status THEN
      NEW.status_updated_at := now();
      NEW.status_updated_by := auth.uid();
    END IF;

    NEW.updated_at := now();
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_project_guard_and_stamp ON public.project;
CREATE TRIGGER trg_project_guard_and_stamp
BEFORE UPDATE ON public.project
FOR EACH ROW EXECUTE FUNCTION public.project_guard_and_stamp();

-- Allow assigned staff to UPDATE their project rows (trigger restricts which fields)
DROP POLICY IF EXISTS project_self_update ON public.project;
CREATE POLICY project_self_update
ON public.project
FOR UPDATE
TO authenticated
USING (
  EXISTS (SELECT 1 FROM public.staff s WHERE s.id = project.staff_id AND s.user_id = auth.uid())
)
WITH CHECK (
  EXISTS (SELECT 1 FROM public.staff s WHERE s.id = project.staff_id AND s.user_id = auth.uid())
);
