# Open core: what is open, what is closed

`Status: ✅ approved by the founder, 18 Dec 2026 (all eight recommendations) · not legal advice`

Schools and organisations want to run Rupok's cloud parts themselves with
Docker: sign-in, sync, sharing and live rooms. Today the server
(`rupok-cloud`) is private and `UNLICENSED`. This plan decides its licence,
what stays closed, and when the Docker image can go public.

Where a lawyer should check, it says **⚖️ lawyer**.

## The business model (founder, Dec 2026)

We sell **convenience**, not lock-in. Three ways to use Rupok:

| Path | Who | What they pay |
|---|---|---|
| **Rupok Cloud** | Teachers who want zero setup | Subscription or pay-as-you-go credits. Storage, sync, sharing and AI included. |
| **Rupok Cloud for organisations** | Schools, coaching centres, companies | Per seat. An admin invites members; we charge by member count (the "org-teams" work). |
| **Do it yourself** | Anyone | Nothing. Free app, own AI key for any provider (OpenAI, Gemini, Grok, Claude, OpenRouter, local Ollama…), and the cloud self-hosted with Docker. |

So the licence must never block the third path. Money comes from the first
two, plus support for self-hosters who want help.

## Where we are

- **App:** AGPL-3.0-or-later. **Spec, `rupok-format`, SDKs, skills:**
  Apache-2.0 ([COPYING.md](../../COPYING.md)).
- **CLA** ([CLA.md](../../CLA.md)): contributors grant Shaitrish the right to
  relicense, including commercially. Section 4 promises every contribution
  stays published under an **OSI-approved** licence. Still marked "draft,
  pending legal review".
- **Mismatch:** COPYING.md says contributions are "inbound = outbound" with a
  DCO sign-off; CLA.md and `.github/workflows/cla.yml` say CLA. Pick one.
- **Cloud server:** Hono on Cloudflare Workers, D1, R2, Durable Objects.
  Billing is in `src/billing/`, but five open-looking files import it:
  `app.ts`, `auth/google.ts`, `routes/me.ts`, `services/shares.ts`,
  `services/maintenance.ts`.
- [rupok-cloud.md](./rupok-cloud.md) already promises an open API spec so
  "anyone can build a compatible share server", and
  [live-broadcast.md](./live-broadcast.md) a self-hostable AGPL live server.

## The four options

### 1. Whole server AGPL, billing included

- ✅ Simplest. No split. "100% open source" is true.
- ✅ Most trust from schools, NGOs, government and grant funders.
- ❌ Plan logic, Paddle and SSLCommerz code public. Small loss: billing glue
  is not the moat.
- ❌ Abuse and fraud heuristics become public, so they stop working.
- ❌ A local platform can run a full paid clone, billing and all, as long as
  it publishes its changes.

### 2. Source-available (FSL or BSL, turns Apache/AGPL after 2 years)

- ✅ Blocks a competing hosted service for 2 years. Schools may still
  self-host for their own use.
- ❌ **Not open source.** You can no longer say "open source" about the
  server, and some funders and tenders ask for an OSI licence.
- ❌ Clashes with CLA section 4 (OSI licence promise) for any contribution
  that lands in the server. ⚖️ lawyer
- ❌ Weak protection where it matters: the likely copier is a local platform,
  and enforcing a licence in Bangladesh is slow and costly.
- ❌ Three licences in one product confuses teachers and contributors.

### 3. Open server (AGPL) + closed hosted-only modules ⭐

- ✅ Everything a school runs is open source, truthfully.
- ✅ AGPL section 13: anyone who hosts a modified Rupok server for others must
  publish their changes.
- ✅ Billing, AI credits, abuse tooling and ops stay private.
- ✅ Through the CLA, you can still sell a non-AGPL commercial licence later.
- ❌ One small refactor: a seam so the five files above stop importing
  billing (about 1–2 days).
- ❌ Two codebases to keep in step (open server + private overlay).
- ❌ A competitor can still host it and write its own billing. The name and
  brand protect you here, not the licence (see Trademark).

### 4. Closed, with a paid self-host licence

- ✅ Most control; a licence fee per school.
- ❌ Breaks "free and open source" for the product as a whole.
- ❌ Licence keys, contracts and enforcement: heavy for one person.
- ❌ Bangladeshi schools have small budgets; piracy is likely.
- ❌ Breaks the promises in rupok-cloud.md and live-broadcast.md.

## Recommendation

**Option 3.** AGPL-3.0-or-later for the server core; billing, AI and ops
stay closed and run only on Rupok Cloud. Add a **commercial licence** (dual
licensing) for platforms that won't accept AGPL. Protect the name with a
trademark, not with the licence. Skip FSL/BSL: it costs the open-source story
and protects little in this market.

This fits the business model: a school can do everything itself for free,
and pays us only to skip the work (hosting, AI, billing, support).

## Which directories go where

Paths are in `~/Shaitrish/rupok-cloud`.

### Open: AGPL-3.0-or-later (self-hostable)

| Area | Paths |
|---|---|
| Entry, router, config | `src/index.ts`, `src/app.ts`, `src/env.ts` (minus Paddle/SSLCommerz vars), `src/loro.ts`, `src/wasm.d.ts` |
| Sign-in | `src/auth/` (Google, native PKCE, sessions) |
| Sync, lessons, files, trash | `src/routes/{files,lessons,trash,me,auth,common}.ts`, `src/services/{sync,lessons,storage,tree,copy,access,account}.ts` |
| Sharing | `src/routes/shares.ts`, `src/services/shares.ts` |
| Live rooms | `src/live/room.ts` |
| Organisations | members, invites, roles, admin page, classes (from the org-teams work) |
| Quotas (limits only, no prices) | `src/services/plans.ts`, plus `planFeatures` and `checkLinkLimit` moved here from `billing/entitlements.ts` |
| Maintenance | `src/services/maintenance.ts`, with the billing step as an optional hook |
| Helpers | `src/lib/`, `wasm/blake3/` |
| Database | `migrations/0001`, `0002`, `0004`; the plan-limits half of `0003` |
| Self-host kit | `Dockerfile`, `compose.yaml`, self-host docs (from the Docker session) |
| Tests | `test/` for the open parts |

### Open: Apache-2.0 (so anyone can build clients)

- `openapi.yaml` (becomes `spec/cloud-api` as rupok-cloud.md planned)
- `client/` (the TypeScript client the app uses)

### Closed: hosted-only, proprietary

| Area | Paths |
|---|---|
| Billing | `src/billing/` (catalog, credits, grants, Paddle, SSLCommerz, billing maintenance, `syncPlan`) |
| Billing API | `src/routes/billing.ts` |
| Seat billing | counting members for invoices, Paddle seat quantity, SSLCommerz org invoices |
| Payments data | the payments/credits half of `migrations/0003_billing.sql` |
| Paddle setup | `scripts/paddle-seed.mjs` |
| Pricing reasoning | `docs/business/` |
| Production config | `wrangler.jsonc` routes, IDs, secrets |
| Later | Rupok AI proxy and credits, abuse/fraud heuristics, admin dashboard, bKash |

**The seam:** the open server gets a tiny `Entitlements` hook with a default
for self-hosters ("every user gets the org plan; limits from config"). The
closed overlay swaps in the paid version. No billing import in open code.

**Self-host gap (product, not licence):** sign-in is Google-only today.
Many schools have no Google Workspace, so self-hosting likely needs email or
OIDC sign-in too.

## Saying "free and open source", truthfully

Rule of thumb: **if a school can't download it and run it, don't call it open
source.**

Say:
- "The Rupok app is free and open source (AGPL)."
- "Rupok's sync and sharing server is open source too. Schools can host it
  themselves for free."
- "Rupok Cloud is our hosted service. Paid plans pay for storage, AI and
  support."
- "Bring your own AI key from any provider, or use ours with no setup."
- "Every feature works when you host it yourself. We charge for doing it
  for you." (True only if the "all open" recommendation below holds.)

Don't say:
- "100% open source" or "everything is open source".
- That AI credits, billing or the hosted service are open source.
- "Source available" things are "open source" (matters only if you ever pick
  option 2).

Add one short "What's open, what's ours" table to COPYING.md and the website,
listing the closed parts by name. Being upfront is the protection.

## Trademark and name policy

The AGPL gives rights to the code, **not the name** (AGPL section 7(e) lets
us refuse trademark rights).

1. **Register** "Rupok", "রূপক" and the logo in Bangladesh (Department of
   Patents, Designs and Trademarks), classes 9 (software) and 42 (SaaS);
   consider 41 (education). "Rupok" is a common Bangla word and a personal
   name, so the word mark may be hard to register; the logo or "Rupok Board"
   may be easier. ⚖️ lawyer
2. **Publish `TRADEMARKS.md`** in the app repo:
   - ✅ Allowed: "based on Rupok", "compatible with Rupok"; passing on
     unmodified official builds; a school calling its own server "Rupok at
     ABC School" when it runs unmodified Rupok.
   - ❌ Not allowed: a modified app or server named Rupok or রূপক; the logo on
     modified builds; app-store listings named Rupok; domains or services
     like "rupok-cloud.xyz" that look official; selling hosting as "Rupok
     Cloud".
   - Forks must rename and change the logo before shipping.
3. **Make rebranding easy:** the app name, logo, update URL and default cloud
   URL come from one config, so forks have no excuse.
4. **Official image name:** `ghcr.io/shaitrish/rupok-server`, marked
   official in the docs.

## Enterprise features: open, or paid for self-hosters?

**Recommendation: every feature a self-hosted server runs is open. Pay for
hosting, AI and support, never for a feature switch.**

Why not an "enterprise edition" with SSO, audit log and so on behind a key:

- A closed module inside a self-hosted image means licence keys, a second
  build, key checks and piracy chasing. That is option 4's workload, for one
  person.
- Bangladeshi schools and coaching centres rarely ask for SAML or SCIM.
  Locking basic security (the "SSO tax") hurts trust more than it earns.
- It breaks "convenience is what we sell". Self-hosters already do the
  hardest work themselves.

Feature by feature:

| Feature | Self-hosted | Rupok Cloud |
|---|---|---|
| Members, invites, roles, admin page, classes | Open, free | Included in seats |
| SSO: Google, Microsoft 365, any OIDC | Open, free | Included |
| SAML, SCIM auto-provisioning | Open when built; build only when a paying customer asks | Included |
| Audit log (who did what) | Open, free | Included |
| Bring your own AI key, any provider | Open, free | Also allowed |
| **Managed AI credits** (no key needed) | Paid: the server connects to Rupok AI with an org key | Included in plans, top-ups paid |
| **Central billing**: one invoice, seat counting, bKash/cards | Not needed (no bill to pay) | Hosted-only |
| **Priority support, SLA, setup help** | Paid (below) | Included at org tier |
| **Managed backups, uptime, upgrades** | Their job | Included: this is the product |
| White-label, no AGPL duties | Commercial licence | Custom |

Revisit only if a large customer (university, company, platform) will pay
for something specific. Then sell it as a support-contract deliverable, not
a locked feature.

## Per-seat pricing for self-hosted orgs

You can't enforce seats on open code, so **don't charge seats for the
software**. Charge for **support**, priced by size band, on trust:

- The admin page shows a member count. The org reports its band once a
  year in the support contract. No phone-home, no key.
- A **seat** = a staff member who signs in to make or share lessons.
  Students who open links or join live rooms are free (same rule as hosted,
  once org-teams settles it).
- Self-host support costs about **half the hosted per-seat price**, because
  they pay for their own servers and do their own upgrades.

Prices are a **shape to decide**, anchored to the hosted Enterprise price
(৳1,999 / $36 per teacher per year):

| Offer | What you get | Price shape |
|---|---|---|
| **Community** | AGPL server, Docker image, docs, GitHub issues | Free |
| **Setup** (one-time) | We install it on their server or VPS, set up backups and sign-in, train staff (online; Dhaka on-site extra) | ৳15,000–30,000 · $300–600 |
| **Support, up to 25 seats** | Update help, 1-business-day replies (email/WhatsApp), security notices, upgrade checks | ৳25,000 / yr · $500 / yr |
| **Support, up to 100 seats** | Same | ৳75,000 / yr · $1,500 / yr |
| **Support, up to 300 seats** | Same, plus a quarterly upgrade call | ৳1,80,000 / yr · $3,600 / yr |
| **Over 300 seats** | Custom | Quote |
| **Rupok AI credits** | Hosted AI from a self-hosted server with an org key | Same credit packs as hosted |
| **Commercial licence** | Use or embed without AGPL duties (white-label, platforms) | Custom quote, with a floor |

Solo-founder guards: cap the number of support customers, business hours
only, no 24/7 promise, written scope in every contract. ⚖️ lawyer (contract
template, limitation of liability, data protection).

## Steps

1. **Decide** (founder): the decisions at the end of this doc.
2. **Fix contribution terms:** make COPYING.md, CONTRIBUTING.md and CLA.md
   agree (CLA is the one that allows relicensing). Get the CLA reviewed. The
   CLA already covers "any Rupok repository owned by Shaitrish", so it covers
   the server too once the CLA bot runs there. ⚖️ lawyer
3. **Pick the layout.** Recommended: the open server goes into the public
   `rupok` monorepo as `server/` (one CLA, one CI, one issue tracker, one star
   count). The private `rupok-cloud` repo shrinks to an overlay: closed
   modules + production config, depending on `server/`. Alternative: a
   separate public `rupok-server` repo.
4. **Cut the seam** (private, first): the `Entitlements` hook; move
   `planFeatures` and `checkLinkLimit` into `services/plans.ts`; split
   `0003_billing.sql`.
5. **Licence files:** `LICENSE` (AGPL) in `server/`; Apache-2.0 `LICENSE` for
   `client/` and the API spec; `package.json` `license` fields; update
   COPYING.md's table.
6. **Headers** on every open file:
   `// SPDX-License-Identifier: AGPL-3.0-or-later` and
   `// Copyright (c) Shaitrish and Rupok contributors`.
   Closed files: `// SPDX-License-Identifier: LicenseRef-Rupok-Proprietary`.
7. **Clean history:** publish a **fresh** history (one first commit), not the
   private one; it holds billing commits and business docs. Run a secrets
   scan first. Rotate any key ever committed.
8. **Trademark:** file the application; add `TRADEMARKS.md`.
9. **Pilot:** one school self-hosts from a **private** image under a short
   written pilot agreement.
10. **Publish the image** to `ghcr.io/shaitrish/rupok-server`.

### When the Docker image can go public

Only when all of these are true:

- [ ] Licence decided, `LICENSE` and headers in place.
- [ ] The image holds **no closed code** (no `src/billing/`, no Paddle or
      SSLCommerz).
- [ ] Source is public at the same version (AGPL needs the source available).
- [ ] Secrets scan clean; fresh history published.
- [ ] `TRADEMARKS.md` published; image name final.
- [ ] CLA bot active on the repo that holds `server/`.
- [ ] Self-host docs cover backups and upgrades.

Until then, the Docker session can keep building and testing privately.

## Decisions for the founder

**Approved 18 Dec 2026:** every recommendation below. Option 3; open server
as `server/` in the `rupok` monorepo; CLA after legal review; email/OIDC
sign-in for self-hosters; all features open; support by size band; a seat is
staff who sign in to create; hire a lawyer now for the trademark and CLA.

1. Approve **option 3** (AGPL server core, closed billing/AI/ops), or pick
   another.
2. Where the open server lives: `server/` in the `rupok` monorepo
   (recommended) or a separate public repo.
3. CLA or DCO for contributions (recommended: CLA, after legal review).
4. Self-host sign-in: Google only, or add email/OIDC.
5. All features open for self-hosters (recommended), or a paid enterprise
   pack (SAML, SCIM, audit export) behind a key.
6. Self-host support: size bands (recommended) or exact per seat; the
   prices; and the maximum number of support customers.
7. What a seat is: staff who sign in to create (recommended), or every
   member including students.
8. Whether to pay a lawyer now for the trademark filing and CLA review.

## Related

[rupok-cloud.md](./rupok-cloud.md) (its "open-core boundary" table needs
updating once this is decided) · [live-broadcast.md](./live-broadcast.md) ·
[COPYING.md](../../COPYING.md) · [CLA.md](../../CLA.md)
