# AI learning map and evidence boundary

The AI checklist has 20 requested concepts. The prior catalog did not provide an end-to-end AI lesson. Adjacent application courses supply prerequisites, not AI coverage. These targets are mapped individually to the new guide. “Local” below means the specific deterministic check ran, not that an AI product was deployed.

| Requested concept | Target lesson | Prior material and current evidence |
| --- | --- | --- |
| Machine learning basics | [Generalization](./ai-engineering.html#ml) | Dedicated gap; worked classifier baseline and split example |
| Neural networks | [Neural networks](./ai-engineering.html#neural) | Dedicated gap; worked scalar forward pass |
| Transformers and attention | [Attention](./ai-engineering.html#attention) | Dedicated gap; local masked scalar attention |
| Tokens and embeddings | [Tokens and embeddings](./ai-engineering.html#tokens) | [MongoDB vector mention](./mongodb.html#atlas) was not tokenizer or embedding instruction; and [equal-width version cutover lab](./ai-engineering.html#embedding-cutover-lab) |
| LLM pretraining and next-token prediction | [LLM training](./ai-engineering.html#llm-training) | Dedicated gap; local negative log likelihood calculation, not model training |
| Prompt engineering | [Output contracts](./ai-engineering.html#prompting) | [External data contracts](./python-backend-foundations.html#boundary) prerequisite; worked output schema and abstention example |
| Context window | [Budgeting](./ai-engineering.html#context) | Dedicated gap; numerical allocation exercise |
| RAG | [Grounded answers](./ai-engineering.html#rag) | [MongoDB vector mention](./mongodb.html#atlas) only; local eligibility/abstention model |
| Vector databases | [Similarity and indexes](./ai-engineering.html#vector-db) | [MongoDB indexing](./mongodb.html#indexes) prerequisite; local exact cosine and version-pair checks, no database |
| Fine-tuning | [Adaptation choices](./ai-engineering.html#fine-tuning) | Dedicated gap; worked fit-vs-retrieval decision, no optimizer or hosted tuning run |
| AI agents | [Agent versus pipeline](./ai-engineering.html#agents) | Dedicated gap; comparison scenario |
| Tool calling | [Tool validation](./ai-engineering.html#tool-calls) | [HTTP contracts](./restapi.html) prerequisite; simple local proposal boundary, no tool execution |
| MCP | [Protocol roles](./ai-engineering.html#mcp) | Dedicated gap; host/client/server model, no MCP interoperability run |
| Agentic workflows | [Bounded orchestration](./ai-engineering.html#agentic-workflows) | [Backend design](./backend-system-design.html) prerequisite; decision flow, no autonomous execution |
| Evals | [Metrics and regression](./ai-engineering.html#evals) | [DSA testing](./dsa-testing.html) and [SRE measurement](./observability-sre.html#lesson-2) analogs; worked denominator and release comparison |
| Hallucinations | [Unsupported claims](./ai-engineering.html#hallucinations) | Dedicated gap; worked debugging sequence, no generative model exercised |
| Guardrails | [Control boundaries](./ai-engineering.html#guardrails) | [Identity/authorization](./application-security-privacy.html#lesson-2) prerequisite; local scope/shape and abstention checks |
| Multimodal AI | [Multimodal handling](./ai-engineering.html#multimodal) | Dedicated gap; worked OCR confirmation example, no multimodal inference |
| AI security | [Defensive controls](./ai-engineering.html#ai-security) | [Trust boundaries](./application-security-privacy.html#lesson-1) and [tenant controls](./multitenant-saas.html#request) prerequisites; local benign cases only |
| Responsible AI | [Lifecycle decisions](./ai-engineering.html#responsible-ai) | [Incident response](./observability-sre.html#lesson-4) prerequisite; worked slice and recourse discussion, no fairness audit |

Professional follow-up: add a labeled, versioned evaluation set, test an authorized model and connector against the same rubrics under an explicit budget and data policy, and record integration, keyboard and mobile evidence separately. No hosted model, vector database, MCP server, or production traffic is represented by the local examples.
