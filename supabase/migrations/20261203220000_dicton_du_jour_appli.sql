-- Le dicton (ou coup de gueule) du jour affiché dans l'appli, en haut d'une conversation vide.
-- Lecture seule : renvoie la phrase du jour (heure de Paris) quand elle est écrite, rien sinon.
-- À coller dans le SQL Editor. Rejouable sans risque.
create or replace function public.dicton_du_jour()
returns table (kind text, text text)
language sql
stable
security definer
set search_path = public
as $$
  select d.kind, d.text
  from public.daily_sayings d
  where d.day = (now() at time zone 'Europe/Paris')::date
    and d.text is not null
    and d.status in ('envoye', 'en_cours')
  limit 1;
$$;

revoke all on function public.dicton_du_jour() from public;
grant execute on function public.dicton_du_jour() to anon, authenticated;
