-- private.process_responses() exactly as deployed at the end of Part 3.5A (read from the database on 18 Dec 2026).
-- Used only by supabase/provider_layer_rollback.sql.
CREATE OR REPLACE FUNCTION private.process_responses()
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public', 'private'
AS $function$
declare q record; n int; body jsonb;
begin
  for q in select f.*, h.status_code, h.content, h.timed_out, h.error_msg
           from private.fetch_queue f left join net._http_response h on h.id = f.request_id
           order by f.created_at loop
    if q.status_code is null and q.error_msg is null and coalesce(q.timed_out, false) = false then
      if q.created_at < now() - interval '15 minutes' then
        insert into private.fetch_log(kind, day, status, error) values (q.kind, q.day, null, 'no response');
        update private.backfill_days set status = 'todo', updated_at = now() where day = q.day and status = 'queued';
        delete from private.fetch_queue where request_id = q.request_id;
      end if;
      continue;
    end if;
    n := 0;
    begin
      if q.status_code = 200 and q.kind = 'discover' then
        n := private.ingest_discovery(q.content::jsonb);
        insert into private.fetch_log(kind, day, status, rows) values (q.kind, current_date, 200, n);
      elsif q.status_code = 200 then
        body := q.content::jsonb;
        insert into public.mandi_prices as m (arrival_date, district, market, commodity, commodity_code, variety, grade,
                                              min_price, max_price, modal_price, crop, fetched_at)
        select distinct on (d, mk, cm, va, gr) d, di, mk, cm, cc, va, gr, mn, mx, md, public.crop_of(cm, cc), now()
        from (
          select to_date(coalesce(x->>'arrival_date', x->>'Arrival_Date'), 'DD/MM/YYYY') as d,
                 trim(coalesce(x->>'district', x->>'District')) as di,
                 trim(regexp_replace(coalesce(x->>'market', x->>'Market'), '\s+', ' ', 'g')) as mk,
                 trim(coalesce(x->>'commodity', x->>'Commodity')) as cm,
                 nullif(coalesce(x->>'commodity_code', x->>'Commodity_Code'), '')::int as cc,
                 coalesce(trim(coalesce(x->>'variety', x->>'Variety')), '') as va,
                 coalesce(trim(coalesce(x->>'grade', x->>'Grade')), '') as gr,
                 nullif(coalesce(x->>'min_price', x->>'Min_Price'), '')::numeric as mn,
                 nullif(coalesce(x->>'max_price', x->>'Max_Price'), '')::numeric as mx,
                 nullif(coalesce(x->>'modal_price', x->>'Modal_Price'), '')::numeric as md
          from jsonb_array_elements(coalesce(body->'records', '[]'::jsonb)) x
        ) t
        where d is not null and mk is not null and cm is not null and md is not null and md > 0
        on conflict (arrival_date, market, commodity, variety, grade) do update
          set min_price = excluded.min_price, max_price = excluded.max_price, modal_price = excluded.modal_price,
              district = excluded.district, crop = excluded.crop, fetched_at = now();
        get diagnostics n = row_count;
        insert into private.fetch_log(kind, day, status, rows) values (q.kind, q.day, 200, n);
        update private.backfill_days set status = 'done', rows = n, updated_at = now() where day = q.day;
        insert into public.discovered_names as t (kind, state, commodity, variety, crop, first_seen, last_seen, n)
        select 'variety', 'Andhra Pradesh', m.commodity, m.variety, m.crop, min(m.arrival_date), max(m.arrival_date), count(*)
        from public.mandi_prices m where m.fetched_at > now() - interval '5 minutes' and m.crop is not null
          and public.variety_key(m.crop, m.variety) like 'raw:%' group by m.commodity, m.variety, m.crop
        on conflict (kind, state, commodity, variety) do update set last_seen = greatest(t.last_seen, excluded.last_seen), n = t.n + excluded.n;
      else
        insert into private.fetch_log(kind, day, status, error)
          values (q.kind, q.day, q.status_code, left(coalesce(q.error_msg, q.content, 'timed out'), 300));
        update private.backfill_days set status = 'todo', updated_at = now() where day = q.day and status = 'queued';
      end if;
    exception when others then
      insert into private.fetch_log(kind, day, status, error) values (q.kind, q.day, q.status_code, left(sqlerrm, 300));
      update private.backfill_days set status = 'todo', updated_at = now() where day = q.day and status = 'queued';
    end;
    delete from private.fetch_queue where request_id = q.request_id;
  end loop;
end $function$;
