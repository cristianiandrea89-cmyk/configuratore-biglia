-- Servizi a prezzo sull'offerta (trasporto e installazione), facoltativi. Non vengono scontati e non
-- entrano in `totale` (che resta macchina + accessori). Eseguire una volta nell'SQL Editor di Supabase (idempotente).
alter table offerte add column if not exists costo_trasporto numeric(12,2);
alter table offerte add column if not exists costo_installazione numeric(12,2);
