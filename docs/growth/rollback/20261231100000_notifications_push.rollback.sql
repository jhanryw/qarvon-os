-- ROLLBACK manual de 20261231100000_notifications_push.sql. NÃO é uma migration: executar somente à mão, após backup.
-- Volte o CÓDIGO para a versão anterior antes de executar.
-- Apaga: notificações, histórico de entrega, aparelhos inscritos e preferências. Alertas e eventos ficam intactos.
begin;
drop function public.register_push_subscription(text, text, text, text);
drop table public.push_deliveries;
drop table public.push_subscriptions;
drop table public.notifications;
drop table public.notification_preferences;
commit;
