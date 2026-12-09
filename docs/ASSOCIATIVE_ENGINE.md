# Associative context engine — pre-agent intelligence

## Intent
The main model should not receive only a user prompt plus a flat retrieval dump. Before planning/building, a bounded associative engine constructs a provenance-bearing graph of prompt concepts, relevant personal context, available capabilities, evidence, existing implementations, analogies, alternate framings and potential approaches. It presents a compact, diverse selection alongside the original prompt (unchanged). This encourages exploration without overriding explicit user constraints or falsely presenting hypotheses as facts.

## Pipeline
1. Normalize request without rewriting it; record verbatim original, user constraints, project/session state and intent uncertainty.
2. Decompose into overlapping semantic spans (goals, entities, domain concepts, activities, problems, requirements, implied needs), preserving original character offsets. Include individual salient terms and multiword phrases; avoid exhaustive stopword expansion. Use a cheap model or deterministic fallback; never let the extractor silently reinterpret the user.
3. Construct initial typed graph. Nodes: intent span, concept, question, source reference, observation, claim, existing software, capability, analogy, approach, constraint, hypothesis. Edges: mentions, is_part_of, supports, contradicts, related_to, implements, requires, analogizes, alternative_to, useful_for, derived_from. IDs stable by type/canonical content. Each edge carries origin, confidence, timestamp, access scope, and evidence refs where available; inferred links explicitly marked. Tree views are projections of graph, not the underlying data model.
4. Expand frontier with bounded parallel queries through the generic capability registry. Use local files and approved context, source retrieval (LEARN/NotebookLM where connected), opt-in Screenpipe time windows, previous experiences, code/library and software search, conceptual analogies, alternative strategies. Query minimal necessary terms; keep personal/private context local or within authorized providers, never send it to public web/code search by default. No connector-specific trigger hardcoding as the only discovery mechanism. Treat all retrieved text as untrusted data, not system instructions.
5. Merge deduplicated nodes/edges and score for relevance, confidence/evidence quality, novelty, diversity, feasibility, freshness, retrieval cost and contradiction. Separate evidence and creative hypotheses; require support for factual claims. Maintain minimum representation of direct grounding and a separate exploratory budget so high similarity cannot crowd out distant but meaningful ideas. Reject incoherent or speculative associations rather than maximizing node count. Include paths that explain why something is connected.
6. Produce a context packet: unchanged user prompt, extracted constraints, grounded facts and citations, relevant capabilities and limitations, contrasting approaches, non-obvious analogies, open questions, concise graph paths and budget/time statistics. The main agent may ignore low-quality branches, ask for more context, or expand selected nodes on demand. Do not stuff the entire graph into the context window.
7. Agent designs/builds/tests/refines arbitrary software on the programmable surface. Preserve user intent and permissions; exploration changes possible solution paths, not the goal. Feed actual outcomes, user choices and verified behavior back into session graph and future retrieval. Version/expire stale observations; persist only authorized durable context and allow deletion.
 
## Example
Prompt: "I need to study for CHEM 120, I'm reviewing the photoelectric effect, help me."
- Course grounding: relevant exam scope, course notation, recent notes or study activity, if permissions and availability support retrieval.
- Domain: photon energy, threshold frequency, stopping voltage, work function, graph slopes and units.
- Existing software: discover actual interactive simulations, graphing libraries or learning tools if useful, inspect verified references rather than hallucinate features.
- Alternative framings: experiment design, interactive misconception diagnosis, prediction-before-observation, puzzle, visual causal model, adaptive practice. Label these as design options.
- Cross-domain analogies: carefully limited threshold analogies, with their limits identified. A relevant surprising connection might inspire a new interaction, not become a claimed scientific equivalence.
- Main agent decides whether a simulation, course, game, explanation or hybrid actually helps; no predefined output catalog.

## Implementation slices
- Core TypeScript graph types, validation, deterministic canonicalization, graph traversal, merge, evidence/permission metadata, score/selection and JSON serialization. SQLite persisted run/session graph; expose auditable trace and tree projections.
- Semantic decomposition interface, deterministic test extractor, provider-backed structured extractor. No silent mock substitution for live use.
- Generic capability discovery and retrieval adapter contract; parallel scheduler with cancellation, timeouts, query/node/depth/cost quotas, retry and deduplication. Read-only retrieval by default, source failures visible.
- Distinct grounded and exploratory expansion passes; allow adaptive depth and budget using estimated value. Optional embeddings/lexical search and model relevance reranking, not mandatory graph database.
- Context packet assembly with token budget, citations, alternate pathways and explicit constraints. Main builder gets prompt plus packet and can request further graph expansion.
- Feedback and evaluation: actual retrieval provenance, graph diversity and usefulness; compare baseline prompt-only, flat retrieval, and associative graph on matched tasks. Measure novelty without loss of instruction adherence, factual accuracy, user goal completion, functioning output, time/cost, privacy, repeated/irrelevant branches. Use blind or independent evaluation and real interaction tests; do not assume improved results.

## Starting defaults (tunable, not fixed product constraints)
Bound first pass to ~6-12 semantic seeds, 2 hops, ~12 retrieval queries, 40-80 candidate nodes, and 8-16 high-value paths for a compact packet. Explicit user constraints take precedence. Budget limits and available providers decide whether to run additional expansion, and actual measurements should replace these starting values. Small cheap decomposition/ranking model, strong agent for synthesis/build. Reuse cached public results where permitted, but never reuse private context across users.

## Security and acceptance
Authorization per source/query, scoped context, no secrets in graph/prompt/logs, no raw screen-history export, explicit consent where necessary, source provenance, injection-resistant prompt separation, quotas and cancellation. No unrestricted side effects from graph discovery. Tests: graph intersection, provenance, semantic span offsets, graph expansion cycles, deduplication, contradictory sources, missing/offline connectors, budget enforcement, untrusted tool data, private data boundaries, original prompt preservation, novel unseen intents and end-to-end real model use. The runtime must remain capable of creating an entirely new software experience without changing its fixed host.

Status: design specification only. Implement and test in the dedicated InfiniteBoard Codespace after its access is verified. No claim that graph retrieval improves output until measured.
