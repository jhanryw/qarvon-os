create schema if not exists tap; grant usage on schema tap to public;
create or replace function public.plan(n int) returns void language sql as $$ select 1 $$;
create or replace function public.finish() returns text language sql as $$ select 'done' $$;
create or replace function public.is(a anyelement, b anyelement, d text) returns text language plpgsql as $$
begin if a is not distinct from b then raise notice 'ok - %', d; else raise warning 'NOT OK - % (got %, want %)', d, a, b; end if; return d; end $$;
create or replace function public.throws_ok(q text, code text, d text) returns text language plpgsql as $$
begin execute q; raise warning 'NOT OK - % (no error)', d; return d;
exception when others then
  if sqlstate = code or sqlerrm like '%'||code||'%' then raise notice 'ok - %', d; else raise warning 'NOT OK - % (got % %)', d, sqlstate, sqlerrm; end if; return d; end $$;
create or replace function public.lives_ok(q text, d text) returns text language plpgsql as $$
begin execute q; raise notice 'ok - %', d; return d;
exception when others then raise warning 'NOT OK - % (%)', d, sqlerrm; return d; end $$;
grant execute on all functions in schema public to public;
create or replace function public.ok(a boolean, d text) returns text language plpgsql as $$
begin if a then raise notice 'ok - %', d; else raise warning 'NOT OK - %', d; end if; return d; end $$;
create or replace function public.isnt(a anyelement, b anyelement, d text) returns text language plpgsql as $$
begin if a is distinct from b then raise notice 'ok - %', d; else raise warning 'NOT OK - % (got %)', d, a; end if; return d; end $$;
grant execute on all functions in schema public to public;
create or replace function public.throws_ok(q text, code text, msg text, d text) returns text language plpgsql as $$
begin execute q; raise warning 'NOT OK - % (no error)', d; return d;
exception when others then
  if (code is null or sqlstate = code) and (msg is null or sqlerrm = msg) then raise notice 'ok - %', d;
  else raise warning 'NOT OK - % (got % %)', d, sqlstate, sqlerrm; end if; return d; end $$;
grant execute on all functions in schema public to public;
