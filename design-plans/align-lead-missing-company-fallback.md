# Implementation Plan: Align Lead Detail Missing-Company Fallback Copy

**Status:** `Implemented`

## Overview
Standardize the fallback text for unpopulated company names on the Lead Detail profile header (`/leads/[id]`) to `"Not provided"`, eliminating an internal copy contradiction with the adjacent "Customer details" metadata card.

---

## 1. Context & Problem Statement
On the customer profile surface (`/leads/[id]`), when a lead record does not have a company specified (`company === ""`), two adjacent sections of the primary profile view present conflicting copy:
1. **Profile Subtitle** ([`src/app/leads/[id]/page.tsx#L51`](file:///c:/Users/Asif/Documents/Codex/2026-11-20/product-proposal-lightweight-customer-relationship-management/src/app/leads/[id]/page.tsx#L51)):
   ```tsx
   <div className="profile-subtitle">
     {lead.company || "No company added"}<span>·</span>{lead.source}<span>·</span>...
   </div>
   ```
2. **Customer Details Grid** ([`src/app/leads/[id]/page.tsx#L54`](file:///c:/Users/Asif/Documents/Codex/2026-11-20/product-proposal-lightweight-customer-relationship-management/src/app/leads/[id]/page.tsx#L54)):
   ```tsx
   <div><label>Company</label><span>{lead.company || "Not provided"}</span></div>
   ```

Within the same viewport, the user is told both `"No company added"` and `"Not provided"` for the exact same data property on the exact same lead record.

---

## 2. Governing Design Contract
Across the metadata card in [`src/app/leads/[id]/page.tsx#L54`](file:///c:/Users/Asif/Documents/Codex/2026-11-20/product-proposal-lightweight-customer-relationship-management/src/app/leads/[id]/page.tsx#L54), the canonical empty-state copy for all unpopulated contact attributes is `"Not provided"`:
- **Email address**: `{lead.email ? ... : "Not provided"}`
- **Phone number**: `{lead.phone ? ... : "Not provided"}`
- **Company**: `{lead.company || "Not provided"}`
- **Website**: `{lead.website ? ... : "Not provided"}`
- **Lead source**: `{lead.source || "Not provided"}`

Aligning the header subtitle to `"Not provided"` establishes consistency across the surface and adheres to the established design contract.

---

## 3. Scope of Changes

### Target File
- [`src/app/leads/[id]/page.tsx`](file:///c:/Users/Asif/Documents/Codex/2026-11-20/product-proposal-lightweight-customer-relationship-management/src/app/leads/[id]/page.tsx)

### Exact Replacement
In [`src/app/leads/[id]/page.tsx`](file:///c:/Users/Asif/Documents/Codex/2026-11-20/product-proposal-lightweight-customer-relationship-management/src/app/leads/[id]/page.tsx) around line 51:

**Target:**
```tsx
<div className="profile-subtitle">{lead.company || "No company added"}<span>·</span>{lead.source}<span>·</span><span className={`stage-pill ${stageClass[lead.stage]}`}><i className="stage-dot" />{lead.stage}</span></div>
```

**Replacement:**
```tsx
<div className="profile-subtitle">{lead.company || "Not provided"}<span>·</span>{lead.source || "Not provided"}<span>·</span><span className={`stage-pill ${stageClass[lead.stage]}`}><i className="stage-dot" />{lead.stage}</span></div>
```

*(Note: Adding `lead.source || "Not provided"` also prevents orphan middle-dot separators when a lead has no source defined.)*

---

## 4. Verification & Testing

1. **Typecheck & Build**:
   ```bash
   npm run typecheck
   npm run build
   ```
2. **Visual Inspection**:
   - Open a lead profile without a company assigned (or create a new test lead with only `Customer name` filled).
   - Verify that `.profile-subtitle` displays `"Not provided"` in the header.
   - Verify that the "Customer details" metadata section also displays `"Not provided"`.
   - Confirm that when a lead *does* have a company, the actual company name continues to display in both locations.
