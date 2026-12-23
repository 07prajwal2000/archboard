---
name: rest-api
description: Design or review a REST API as endpoint blocks.
---
1. Establish the resources, who calls them and how they authenticate.
2. Draw one api element per service or resource group: name, baseUrl ("/v1/orders"), endpoints with method, path, a short summary, and request and response as compact JSON shapes.
3. Conventions: plural nouns, nesting one level deep at most, correct methods and status codes, cursor pagination on lists, an Idempotency-Key on non-idempotent POSTs, one error shape, versioned base path.
4. Put api blocks in one column, 420 apart if side by side. Connect the services or tables behind them with arrows from the endpoint ('METHOD /path') where it helps.
5. Note the open decisions (auth, rate limits, long-running operations) in a note.
