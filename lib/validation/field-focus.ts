import { fieldSection, fieldTestId, INPUT_SECTIONS } from "@/lib/validation/inputRules";

/** Scroll to and focus the input of a field; a field not on the page yet, such as a row of an unpicked count, goes to its group. */
export function focusField(field: string) {
  const el =
    document.querySelector<HTMLElement>(`[data-testid="${fieldTestId(field)}"]`) ??
    document.querySelector<HTMLElement>(`#group-${1 + INPUT_SECTIONS.indexOf(fieldSection(field))}`);
  if (!el) return;
  // A locked group is collapsed to its header, so the link lands there.
  const target = el.closest<HTMLElement>("[data-locked]") ?? el;
  target.scrollIntoView({ behavior: "smooth", block: "center" });
  target.focus({ preventScroll: true });
}
