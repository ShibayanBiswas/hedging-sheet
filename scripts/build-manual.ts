/** Writes docs/MANUAL.md from lib/manual/content.ts, the one source the Guide PDF also renders. Usage: npm run docs:manual */
import fs from "node:fs";

import { manualMarkdown } from "../lib/manual/markdown";

fs.writeFileSync("docs/MANUAL.md", manualMarkdown());
console.log("Wrote docs/MANUAL.md");
