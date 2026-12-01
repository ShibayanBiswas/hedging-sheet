"use client";

import { useState } from "react";
import { FileDown, Loader2 } from "lucide-react";

import { useDeskDialog } from "@/lib/context/desk-dialog-provider";
import { formatDate, istTodayYmd } from "@/lib/engine/dates";

/** The file the Guide downloads as. */
const GUIDE_FILE = "Hedging-Sheet-Guide.pdf";

/** Downloads the Guide as a PDF, built in the browser from lib/manual/content.ts as the other PDF exports are. */
export function GuideButton({ label = "Guide PDF" }: { label?: string }) {
  const { toast } = useDeskDialog();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      data-testid="download-guide"
      disabled={busy}
      title="Download The Guide As A PDF"
      className="btn-animated btn-motion btn-ghost btn-compact tab-action"
      onClick={async () => {
        setBusy(true);
        try {
          const [{ pdf }, { GuidePdfDocument }, { fetchBrandLogoBase64 }] = await Promise.all([import("@react-pdf/renderer"), import("@/lib/pdf/guide-pdf"), import("@/lib/excel/export-branding")]);
          const logo = await fetchBrandLogoBase64();
          // The Document element itself, as pdf() takes it.
          const blob = await pdf(GuidePdfDocument({ footer: `Hedging Sheet Guide · ${formatDate(istTodayYmd())}`, logo })).toBlob();
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = GUIDE_FILE;
          document.body.appendChild(a);
          a.click();
          a.remove();
          window.setTimeout(() => URL.revokeObjectURL(url), 2_000);
        } catch {
          toast("The Guide Could Not Be Built", { variant: "error" });
        } finally {
          setBusy(false);
        }
      }}
    >
      <span className="relative z-10 inline-flex items-center gap-2">
        {busy ? <Loader2 className="icon-sm animate-spin" aria-hidden /> : <FileDown className="icon-sm" aria-hidden />}
        {busy ? "Building" : label}
      </span>
    </button>
  );
}
