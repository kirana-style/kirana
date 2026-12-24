/**
 * The two actions every brand file offers: copy its SVG source, or download it.
 */
import Download04Icon from "@hugeicons/core-free-icons/Download04Icon"

import { Button } from "@workspace/ui/components/button"
import { CopyMark, useCopied } from "@workspace/docs-ui/kit/copy-mark.tsx"
import { Icon } from "@workspace/docs-ui/kit/icon"

export function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, copy] = useCopied(1500)
  return (
    <Button
      variant="outline"
      size="sm"
      aria-label={copied ? "Copied" : label}
      onClick={() => copy(text)}
    >
      <CopyMark copied={copied} size="1rem" />
      Copy SVG
    </Button>
  )
}

export function DownloadButton({
  href,
  name,
  label = "Download",
}: {
  /** A file under `public/`, or a `data:` URL built in the page. */
  href: string
  name: string
  label?: string
}) {
  return (
    <Button
      variant="outline"
      size="sm"
      nativeButton={false}
      render={
        <a href={href} download={name}>
          <Icon icon={Download04Icon} />
          {label}
        </a>
      }
    />
  )
}

/** An SVG file's source as a `data:` URL, for a download link with no file on the server. */
export function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}
