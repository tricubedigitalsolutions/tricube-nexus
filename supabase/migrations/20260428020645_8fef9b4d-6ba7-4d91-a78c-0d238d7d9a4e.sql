-- Update handle_new_user to auto-create a staff row for every new signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_name text;
BEGIN
  v_name := COALESCE(NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1));

  INSERT INTO public.profiles (id, full_name, email)
  VALUES (NEW.id, v_name, NEW.email)
  ON CONFLICT (id) DO NOTHING;

  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'staff')
  ON CONFLICT (user_id, role) DO NOTHING;

  -- Auto-create a staff record so admin sees the user immediately
  IF NOT EXISTS (SELECT 1 FROM public.staff WHERE user_id = NEW.id) THEN
    INSERT INTO public.staff (name, role, salary_type, salary_amount, email, user_id)
    VALUES (v_name, 'Staff', 'fixed', 0, NEW.email, NEW.id);
  END IF;

  RETURN NEW;
END;
$function$;

-- Make sure the trigger exists
DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Backfill: create staff rows for existing registered users who don't have one
INSERT INTO public.staff (name, role, salary_type, salary_amount, email, user_id)
SELECT 
  COALESCE(p.full_name, split_part(p.email, '@', 1)),
  'Staff',
  'fixed',
  0,
  p.email,
  p.id
FROM public.profiles p
INNER JOIN public.user_roles ur ON ur.user_id = p.id AND ur.role = 'staff'
WHERE NOT EXISTS (SELECT 1 FROM public.staff s WHERE s.user_id = p.id)
  AND NOT EXISTS (SELECT 1 FROM public.user_roles ur2 WHERE ur2.user_id = p.id AND ur2.role = 'admin');