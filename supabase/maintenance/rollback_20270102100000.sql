alter table public.service_types
  drop constraint if exists service_types_default_price_nonneg,
  drop constraint if exists service_types_billing_type_check,
  drop column if exists description, drop column if exists default_price, drop column if exists billing_type;
