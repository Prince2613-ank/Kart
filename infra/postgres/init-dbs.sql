SELECT 'CREATE DATABASE kart_identity_db'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'kart_identity_db')\gexec

SELECT 'CREATE DATABASE kart_inventory_db'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'kart_inventory_db')\gexec

SELECT 'CREATE DATABASE kart_orders_db'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'kart_orders_db')\gexec
