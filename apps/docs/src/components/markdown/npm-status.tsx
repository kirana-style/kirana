/**
 * `<!-- ::npm-status -->`: the pre-release install note, from `data/npm-status.ts`. It renders
 * nothing once `PUBLISHED` is true; the embed stays so a page can carry it again.
 */
import { Paragraph, ProseLink } from "@workspace/ui/components/docs/prose"

import { PUBLISHED } from "@/data/release"
import { TARBALLS, npmNote } from "@/data/npm-status"

import { SiteCallout } from "./callout"

export function NpmStatus({ kind }: { kind?: string }) {
  if (PUBLISHED) return null
  const note = npmNote(kind)
  return (
    <SiteCallout kind="note" title={note.title}>
      <Paragraph>
        {note.before}{" "}
        <ProseLink href={TARBALLS.href}>{TARBALLS.text}</ProseLink> {note.after}
      </Paragraph>
    </SiteCallout>
  )
}
