-- Поиск клиентов по части имени и названия компании (change add-admin-clients): GIN-индексы gin_trgm_ops в следующей миграции.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
