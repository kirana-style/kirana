import { css, relation } from "@kirana-style/core"

// A card's padding reaches its own parts, not the content slotted into it: a `content` anchor
// between the card and the reader ends the search, and a card inside the content starts it again.
const card = relation("card")
const content = relation("content")
const tone = relation("tone")
const aside = relation("aside")

const styles = {
  card: css(card.anchor, { borderRadius: "1rem" }),
  content: css(content.anchor),
  // A card that is also content is a card to what is inside it.
  slot: css(card.anchor, content.anchor),
  surface: css(tone.anchor),
  aside: css(aside.anchor),
  part: css({
    padding: { base: 0, [card.nearest({ outside: content })]: "1rem" },
    // A state and two limits, written in any order: one read.
    color: { [card.nearest(":hover", { outside: [aside, content] })]: "blue" },
    outlineColor: { [card.nearest(":hover", { outside: [content, aside, content] })]: "blue" },
    // Two reads in one condition set: one query, and a named size container around it.
    backgroundColor: {
      [tone.nearest('[data-tone="dark"]')]: { [card.nearest({ outside: content })]: "black" },
      "@container panel (width >= 20rem)": { [tone.nearest('[data-tone="dark"]')]: "gray" },
    },
  }),
}

export const Page = () => (
  <div sx={styles.surface} data-tone="dark">
    <article sx={styles.card}>
      <p sx={styles.part} />
      <section sx={styles.content}>
        <p sx={styles.part} />
        <article sx={styles.card}>
          <p sx={styles.part} />
        </article>
      </section>
      <div sx={styles.slot}>
        <aside sx={styles.aside}>
          <p sx={styles.part} />
        </aside>
      </div>
    </article>
  </div>
)
