# Master requirements (with IDs)

This file lists the owner's master requirements brief (2026-12-30), condensed, with a stable ID for each requirement. The brief itself is the full reference; this list is for traceability. Status is tracked in [REQUIREMENTS-TRACEABILITY.md](REQUIREMENTS-TRACEABILITY.md).

ID format: `FR-<AREA>-<NNN>` (functional) and `NFR-<AREA>-<NNN>` (non-functional). IDs are never reused.

## Phase 0: safety (master §29)

| ID | Requirement |
|---|---|
| FR-PAY-001 | Payment success is accepted only on a verified gateway signature that is bound to the order's own gateway order id. Never on a client flag. |
| FR-PAY-002 | Only the order's owner can submit payment verification for it. A failed or forged attempt does not change the order's payment state. |
| FR-PAY-003 | Simulated (sandbox) payments are possible only when explicitly enabled outside production, and are labelled as test payments. |
| FR-PAY-004 | The storefront collects real payments with the gateway's checkout when the gateway is live. |
| FR-PAY-005 | Listed prices include GST: the customer pays the listed price; discounts come off first and GST is worked out backwards per line (decision B2). |
| FR-INV-010 | An unpaid order releases its stock reservation after a configurable window and is cancelled with a history entry. |
| FR-ORD-001 | Admin order status changes follow an explicit transition table. Invalid moves are rejected with a clear message. |
| FR-ORD-002 | Fulfilment statuses (packed and later) require a paid order. |
| FR-ORD-003 | Public order tracking shows no customer personal data. The order's owner sees the full order. |
| FR-ORD-004 | Order numbers are generated from a cryptographic random source. |
| FR-CUS-001 | Customers cannot create gift-card value without paying. Self-issue is disabled until a paid purchase flow exists. |
| NFR-OPS-001 | Liveness and readiness endpoints exist; readiness checks the database. |

## Phase 1 and later (master §5–§28), to be detailed per phase

| ID | Requirement (master section) |
|---|---|
| FR-BIZ-001 | Business vertical selection drives navigation, landing pages and product creation (§5). Decided (B3): the five existing root categories are the verticals; one settings row holds which are on; hiding never deletes data. |
| FR-CAT-001 | Category-specific attribute definitions with types text, number, boolean, single and multi select, measurement (§6). |
| FR-CAT-002 | Only the attributes of the chosen category appear when creating a product (§6). |
| FR-CAT-003 | Attribute-based storefront filtering without per-vertical tables (§6). |
| FR-SKU-001 | Generate variant combinations from options, preview them, and disable the ones not sold (§7). |
| FR-SKU-002 | Reject duplicate variant combinations within a product (§7). |
| FR-SKU-003 | Per-SKU MRP, price, barcode, weight overrides (§7). |
| FR-MER-001 | Manual and automatic collections (§8). |
| FR-STF-001 | Landing pages built from predefined sections; a section renders only with eligible content (§9). |
| FR-STF-002 | Campaigns with display dates that stop showing when they expire (§9). |
| FR-PRC-001 | Central pricing: MRP ≥ selling price, no negative prices, scheduled prices, snapshot at order (§10). |
| FR-PRM-001 | Promotions with deterministic priority and stacking rules (§11). |
| FR-WHS-001 | Warehouse GST registration, hours, working days and cutoff (§12). |
| FR-INV-001 | Damaged, quarantined and in-transit stock buckets (§13). |
| FR-INV-002 | Idempotent stock movements (§13). |
| FR-INV-003 | Inter-warehouse stock transfers with receipt and discrepancies (§24). |
| FR-SRV-001 | Configurable serviceability rules per origin and destination (§14). |
| FR-FUL-001 | Selectable allocation strategies with deterministic fallback (§15). |
| FR-LOG-001 | Logistics provider interface, manual mode, encrypted credentials (§16). |
| FR-DEL-001 | Calendar-aware delivery estimates with stored source (§17). |
| FR-TAX-001 | GST registrations, HSN master, versioned rules, CGST/SGST/IGST, snapshots (§18). |
| FR-CHK-001 | Server checkout quote with expiry and idempotency key (§19). |
| FR-PAY-010 | Verified payment webhooks, idempotent processing, reconciliation (§21). |
| FR-INVC-001 | GST invoices with transaction-safe numbering and PDF (§22). |
| FR-WMS-001 | SKU scan check, labels and returns receipt in the WMS (§23). |
| FR-RET-001 | Returns, refunds and credit notes from the original snapshots (§25). |
| FR-ONB-001 | Guided onboarding with a launch-readiness checklist (§26). |
| NFR-SEC-001 | Rate limiting on authentication and other abuse-prone endpoints (§28). |
| NFR-OPS-002 | Request IDs and structured logs (§32). |
| NFR-DB-001 | Versioned migrations replace `synchronize` (§30). |
