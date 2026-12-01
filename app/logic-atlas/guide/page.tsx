import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

import { GuideReader } from "@/components/guide/guide-reader";
import { GuideButton } from "@/components/ui/guide-button";
import { MANUAL_SUBTITLE, MANUAL_TITLE } from "@/lib/manual/content";

export const metadata: Metadata = { title: `${MANUAL_TITLE} | Anand Rathi Wealth` };

/** The Guide, read in the app: the same sections as the Guide PDF, which downloads from here and from the Logic Atlas. */
export default function GuidePage() {
  return (
    <div className="intel-page flex w-full flex-col gap-4" data-testid="guide-page">
      <header className="intel-hero">
        <div className="tab-heading relative z-10">
          <div className="tab-heading-title">
            <p className="intel-hero-kicker">Anand Rathi Wealth · Desk Guide</p>
            <h1 className="intel-hero-title">{MANUAL_TITLE}</h1>
          </div>
          <div className="tab-actions" role="group" aria-label="Guide Actions">
            <Link href="/logic-atlas" className="btn-animated btn-motion btn-ghost btn-compact tab-action" data-testid="guide-back">
              <span className="relative z-10 inline-flex items-center gap-2">
                <ArrowLeft className="icon-sm" aria-hidden />
                Logic Atlas
              </span>
            </Link>
            <GuideButton label="Download PDF" />
          </div>
        </div>
        <p className="intel-hero-sub relative z-10">{MANUAL_SUBTITLE}. Plain words first; the desk&apos;s detail sits in the For The Desk boxes.</p>
      </header>
      <GuideReader />
    </div>
  );
}
