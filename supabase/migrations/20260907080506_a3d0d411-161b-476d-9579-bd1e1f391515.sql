DROP POLICY IF EXISTS public_read_pnr_history ON public.pnr_history;
REVOKE SELECT, INSERT, UPDATE, DELETE ON public.pnr_history FROM anon;
REVOKE SELECT, INSERT, UPDATE, DELETE ON public.pnr_history FROM authenticated;
GRANT ALL ON public.pnr_history TO service_role;
ALTER TABLE public.pnr_history ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.pnr_confirm_index()
RETURNS TABLE (train_number text, class_code text, confirmed bigint, total bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT h.train_number,
         upper(h.class_code) AS class_code,
         count(*) FILTER (WHERE h.confirmed) AS confirmed,
         count(*) AS total
  FROM public.pnr_history h
  WHERE h.verified = true
  GROUP BY h.train_number, upper(h.class_code)
$$;

REVOKE ALL ON FUNCTION public.pnr_confirm_index() FROM public;
GRANT EXECUTE ON FUNCTION public.pnr_confirm_index() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.pnr_confirm_stats(text, text, text) TO anon, authenticated, service_role;