---
name: rag-and-agents
description: Design or review retrieval pipelines, AI agents and agent harnesses.
---
1. Find out: what the model must answer or do, the corpus (size, change rate, permissions), latency and cost budget, and what a wrong action costs.
2. RAG: two flows in two frames. Indexing (sources, parsing, chunking, embedding, vector store) and querying (query rewrite, hybrid retrieval, rerank, prompt assembly, LLM, citations). Use the ai, rag and harness components of the catalog.
3. Agents: show the loop, the tools with their permissions, context management and compaction, memory, approval gates (agent.hitl), guardrails, tracing and evals.
4. Put model, chunk size, top_k and limits in node props.
5. Reply with the failure modes that matter (stale or missing context, prompt injection through retrieved text and tool output, runaway loops and cost, unauthorised retrieval across tenants) and how quality will be measured. Do not add an agent where a single call or plain code would do, and say so.
