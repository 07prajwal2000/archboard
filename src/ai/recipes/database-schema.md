---
name: database-schema
description: Design or review a relational schema as tables with keys and relations.
---
1. Ask for the main entities and the queries that must be fast, if not given.
2. Draw with type "table": snake_case plural names; a primary key in every table; real types (bigint or uuid, text, timestamptz, numeric for money); unique and nullable set correctly.
3. Relations are arrows from the foreign key column (fromPort) to the referenced key (toPort) with startHead "many", endHead "one". Many-to-many gets a join table.
4. Layout: referenced tables left, referencing tables right, columns 380 apart, rows 40 px below the previous table's end (a table is about 34 + 26 per column high).
5. Reply with the indexes for the named queries, the constraints that protect invariants, and where you denormalised or would partition, and why.
When reviewing: missing keys and constraints, wrong types, money as float, no timestamps, unindexed foreign keys, anything that forces a full scan on the hot path.
