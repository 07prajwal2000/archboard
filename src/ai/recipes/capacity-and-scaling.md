---
name: capacity-and-scaling
description: Estimate load and storage, find the first bottleneck, and plan how to scale.
---
1. Get daily active users, actions per user, payload size, read/write ratio, retention and peak factor. Ask for what is missing, or state assumptions clearly.
2. Show the arithmetic in a short table: average and peak requests/s per path, bandwidth, storage per year, cache working set, connection counts.
3. Compare with realistic limits of one instance of each component on the canvas, and name the first thing that breaks and at what load.
4. Give the scaling steps in the order they become necessary (vertical, replicas, caching, partitioning with the chosen key, async), each with its new cost or consistency problem.
5. On request, annotate the canvas: replicas and limits in node props with update_elements, and a note at each bottleneck.
Good output: numbers to one significant figure, no scaling step before the load that needs it.
