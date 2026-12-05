-- Creates both microservice databases on first PostgreSQL container initialization.
SELECT 'CREATE DATABASE laptop_recommender_catalog'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'laptop_recommender_catalog')\gexec

SELECT 'CREATE DATABASE "users-service-database"'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'users-service-database')\gexec
