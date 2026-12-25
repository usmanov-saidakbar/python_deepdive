-- Runs once, when the "meta" server starts with an empty volume. The database "dwh" already exists.
CREATE DATABASE airflow;
CREATE DATABASE iceberg;
-- Marquez always signs in as this user.
CREATE USER marquez PASSWORD 'marquez';
CREATE DATABASE marquez OWNER marquez;
