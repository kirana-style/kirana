import { css, defineTheme, defineTokens, media, mode } from "@kirana-style/core"

const t = defineTokens("t", {
  // A pair is declared again by each mode marker, below any theme.
  blend: { light: "multiply", dark: "screen" },
  // No theme and no style states this one: its markers read nothing first.
  veil: { light: "0.1", dark: "0.4" },
  ink: { value: "black", variable: true },
  // A pair built from another token: a theme on `ink` declares it again.
  filter: { light: "drop-shadow(0 0 1px black)", dark: "drop-shadow(0 0 1px white)" },
})
const built = defineTokens("built", {
  halo: { light: `drop-shadow(0 0 1px ${t.ink})`, dark: `drop-shadow(0 0 4px ${t.ink})` },
})

const one = defineTheme(t, { blend: "overlay" })
const pair = defineTheme(t, { blend: { light: "darken", dark: "lighten" } })
const ink = defineTheme(t, { ink: "navy" })
const halo = defineTheme(built, { halo: "none" })

const read = css({ mixBlendMode: t.blend, opacity: t.veil, color: t.ink, filter: built.halo, backdropFilter: t.filter })
const keyed = css({ [t.filter]: { base: "blur(1px)", [media("(min-width: 40rem)")]: "blur(2px)" } })

export const Page = () => (
  <main>
    <div sx={one}>
      <section sx={mode.dark}>
        <p sx={read} />
        <div sx={pair}>
          <section sx={mode.light}>
            <p sx={read} />
          </section>
        </div>
      </section>
    </div>
    <div sx={halo}>
      <div sx={ink}>
        <section sx={mode.dark}>
          <p sx={read} />
        </section>
      </div>
    </div>
    <div sx={keyed}>
      <section sx={mode.dark}>
        <p sx={read} />
      </section>
    </div>
  </main>
)
