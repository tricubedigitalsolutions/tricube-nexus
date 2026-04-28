
CREATE TABLE public.event_form (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_name text NOT NULL,
  event_date date NOT NULL,
  google_form_link text NOT NULL,
  number_of_registrations integer NOT NULL DEFAULT 0,
  notes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.event_form ENABLE ROW LEVEL SECURITY;

CREATE POLICY "event_form_read_all" ON public.event_form
  FOR SELECT TO authenticated USING (true);

CREATE POLICY "event_form_insert_auth" ON public.event_form
  FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);

CREATE POLICY "event_form_update_auth" ON public.event_form
  FOR UPDATE TO authenticated USING (auth.uid() IS NOT NULL);

CREATE POLICY "event_form_delete_admin" ON public.event_form
  FOR DELETE TO authenticated USING (public.is_admin(auth.uid()));

CREATE TRIGGER trg_event_form_updated_at
  BEFORE UPDATE ON public.event_form
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
