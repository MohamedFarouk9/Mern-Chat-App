# Quick Guide 04: Modular Monolith Architecture

> **الخلاصة بالعربي:** المعمارية اللي حولنا ليها المشروع (`backend/src/modules/` + `infra/` + `shared/` + `gateway/`) اسمها **Modular Monolith**. دي نفس المعمارية اللي شركات زي Shopify و StackOverflow بتفضلها في الأول لأنها بتديك نظافة وفصل كامل زي الـ Microservices من غير تعقيد الشبكة والـ Distributed Transactions، وتقدر تفصل أي موديول لخدمة مستقلة في أي وقت!

---

## 1. Flat MVC vs Premature Microservices vs Modular Monolith

| Architecture | Pros | Cons | Verdict for PulseMesh |
| :--- | :--- | :--- | :--- |
| **Flat MVC** (`controllers/`, `models/`) | Fast for tiny 5-file demos | Turns into tightly coupled spaghetti; models import everything | Rejected (migrated away in Phase 2) |
| **Microservices (Day 1)** | Independent deploys | Network latency, distributed debugging, multiple DBs, high DevOps tax | Overkill for a single team |
| **Modular Monolith** | Strict domain boundaries (`modules/auth`, `modules/messaging`), zero network overhead, easy extraction later | Requires discipline not to cross-import internals | **Ideal Senior Choice** |

---

## 2. PulseMesh Dependency Direction

```mermaid
flowchart TB
    Entry["src/server.js & src/app.js"] --> Modules["modules/* (auth, users, friends, messaging, notifications)"]
    Entry --> Gateway["gateway/ (socketGateway, presenceService)"]
    Modules --> Shared["shared/ (authMiddleware, rateLimiter, validator, tokenUtil)"]
    Modules --> Infra["infra/ (mongo, redis, cache, metrics, logger, email, upload)"]
    Gateway --> Infra
    Gateway --> Shared
    Shared --> Infra
```

### Core Rules
1. **Thin Controllers, Fat Services:** Controllers parse HTTP inputs (`req.body`, `req.validatedQuery`, `req.user`) and return JSON. All business invariants, cache invalidation, and socket emissions live in `*.service.js`.
2. **Infrastructure Abstraction:** Business modules call `cache.getOrSet()` or `presenceService.registerConnection()` — they never craft raw `ioredis` connections or hardcode fallback `Map`s.
3. **App Factory (`createApp()`):** Separates Express wiring ([`src/app.js`](../../backend/src/app.js)) from port binding ([`src/server.js`](../../backend/src/server.js)) so integration & load tests can mount the app cleanly.

---

## 3. Quick Interview Q&A

1. **Q: When would you split a module out of PulseMesh's Modular Monolith into a microservice?**  
   *A:* Only when a specific domain has genuinely different scaling/runtime needs — for example, a CPU-heavy AI transcription/moderation worker or a Go/Rust media signaling service — using the strangler pattern over Redis Streams/BullMQ or gRPC.
2. **Q: Why separate `createApp()` from `server.listen()`?**  
   *A:* It allows test runners (Supertest/Vitest) and isolated benchmarks to instantiate the full middleware/routing pipeline on ephemeral ports (`listen(0)`) without triggering production bootstrap side effects.
