---
name: design-from-scratch
description: Turn a product idea or problem statement into an architecture diagram.
---
1. If they are missing, ask for: the two or three core user actions, expected scale (users, requests/s, data size), latency and consistency needs, and constraints (cloud, team, budget). Ask at most four questions, once. If the user says "assume", state numbers and go on.
2. State the back-of-envelope numbers that drive the design: peak requests/s, read/write ratio, storage per year.
3. Draw it in one add_elements call:
   - Left to right: clients, edge (net.cdn, net.lb, net.gateway), services (compute.service, compute.worker), then data (data.postgres, data.redis, msg.queue, msg.kafka).
   - Name every node by its role ("Order service", "Orders DB"), with the technology in the subtitle.
   - Frames only for real boundaries (public edge, private network, a domain).
   - Solid arrows for synchronous calls, dashed for asynchronous ones; label each with the protocol or the data.
   - Two or three yellow notes for the decisions that matter, each as "Chose X over Y because Z".
4. Reply with the three biggest risks of this design and what would change it at 10x load.
Good output: fewer than 15 nodes, every node earns its place, no queue or cache without a stated reason, no arrow without a meaning.
