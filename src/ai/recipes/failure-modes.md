---
name: failure-modes
description: Walk through what fails, how it is noticed, and what keeps working.
---
1. Read with describe_document.
2. For each component and each important arrow ask: down, slow, partitioned, duplicated, overloaded, bad data, expired credential.
3. Reply with a table of the failures that matter: Component, Failure, Effect on users, Detection, Mitigation. Order by likelihood times damage. Slow dependencies and retry storms usually matter more than clean crashes.
4. Name what has no degraded mode and what could lose data.
5. Offer to add the mitigations to the diagram (dead-letter queue msg.dlq, harness.retry, replicas, fallbacks) or pink notes beside the weak spots.
