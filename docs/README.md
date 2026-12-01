# Hedging Sheet Docs

**[Manual](MANUAL.md)**: the Guide, also the Guide page and the Guide PDF on the Logic Atlas and the help behind every "i" on the Inputs page. Structured products in plain words, your first product in five steps, every Inputs field in page order with an example and its limits, Payoff Terms to option positions in a picture, stories and worked examples, a glossary, the questions people ask, common mistakes, and what can and cannot be replicated; the desk's detail in For The Desk boxes.

| Doc | What it covers |
|---|---|
| [01 Architecture](01-architecture.md) | Stack, layers, state and the Run Simulation flow, the database design, the caching policy, design system, copy rules |
| [02 Calculation Logic](02-calculation-logic.md) | Every sheet formula mapped to the engine function, with cell references |
| [03 Pricer Logic](03-pricer-logic.md) | The Pricer tab: layout, legs, volatility overrides, Bid or Offer |
| [04 Input Files](04-input-files.md) | The vol surface upload layout and the surface parameters |
| [05 MongoDB and Seed](05-mongodb-and-seed.md) | What is stored, the shared surface and every Market Data parameter, the seed fallback and the database scripts |
| [06 Routes and UI](06-routes-and-ui.md) | Shell, tabs, Inputs sections, popups, output tabs and API routes |
| [07 Testing and Debug](07-testing-debug.md) | Test commands, reports, CI, the edge case tests and the pipeline trace |
| [08 Changelog](08-changelog.md) | Every round's changes, newest first |
| [09 Deploy on Vercel](09-vercel-deploy.md) | Environment variables, deploy steps, clearing every cache, and checks |
| [10 Edge Cases](10-edge-cases.md) | Every validation code, its popup and its fix |
| [11 Workbook Mapping](11-workbook-mapping.md) | Every formula cell of the reference workbook, its meaning, the code and the test |
| [12 Pipeline](12-pipeline.md) | Input to engine to tables and Excel, where every default comes from, and what happens when a source fails |
| [13 Bug Log](13-bug-log.md) | Every defect found this round, its fix and its regression test |
| [14 Sign Off](14-sign-off.md) | The release: commit, deployment, test counts, before and after |
