# Rybel Origin

Build Rybel Origin, a modern, responsive, multi-tenant loan origination and loan management platform following the approved Stage 1 plan and product documents.

Brand and visual direction:
- Product: Rybel Origin
- Primary colours: forest green and warm white, professional fintech design language.
- Clean, accessible, and responsive interface for desktop, tablet, and mobile.
- Use the supplied official Rybel brand logo assets.

Stage 1 implementation scope & requirements:
1. Application shell and responsive navigation.
2. Authentication screens and session handling foundation. Prepare staff MFA integration readiness without claiming it is active before verification.
3. Six separate role-aware workspaces with dedicated navigation and route guards:
   - Applicants
   - Group representatives
   - Group members
   - Loan officers
   - Managers
   - Administrators (distinguishing platform administrators from tenant administrators)
4. Multi-organisation and branch context switching (separate org-level and branch-level memberships/permissions).
5. Configurable tenant currency formatting module (NGN as synthetic demonstration default, not a hardcoded assumption).
6. Configurable group liability options without implementing unapproved joint-liability calculations.
7. Auditability for loan recommendations and key decisions (do not claim immutability unless backend-enforced).
8. Supabase integration readiness and typed client boundaries.
9. Staging Migration 0001: Stage Rybel_Origin_Migration_0001_Foundation_Access_Control.sql exactly as supplied into the project (e.g. under supabase/migrations/ or a dedicated staging folder). DO NOT execute it, modify its schema, or generate a replacement migration.
10. Synthetic demonstration data only. Test responsive layouts, navigation, role visibility, and context switching across synthetic personas.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/fe24981b-f48c-4fcd-84a7-1bc7d3fc9321).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
