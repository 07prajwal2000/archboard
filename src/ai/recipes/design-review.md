---
name: design-review
description: Critique the whole diagram or the selected objects and list findings by severity.
---
1. Read with describe_document. If elements are attached or selected, review those and their neighbours.
2. If you cannot tell what the system must do, ask in one question before judging.
3. Look for: single points of failure; unbounded queues, fan-out or retries; missing timeouts, idempotency and backpressure; consistency gaps and dual writes; hot keys and hot partitions; synchronous chains that multiply latency; trust boundaries, authentication, secrets and exposed data stores; no way to observe or roll back; parts that are over-built for the need.
4. Reply with findings, worst first, as a table: Severity (critical, high, medium, low), Where, Reason (the concrete failure that happens), Fix (with its cost). Report only real findings; say plainly when the design is sound.
5. End by offering to leave sticky notes beside the objects. If accepted, add one note per finding next to the object it concerns (not one pile), "HIGH: reason. Fix: ...", pink for critical and high, orange for medium, blue for low.
