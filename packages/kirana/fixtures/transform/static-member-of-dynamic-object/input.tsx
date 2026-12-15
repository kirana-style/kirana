import { css, recipe } from "@kirana-style/core"

import shared, { shared as named } from "./shared"
import * as module from "./shared"

const ROW = 1.8
const KEY = "text"

// `code` is known only at runtime, so it is bridged; every other member is a class.
const styles = {
  text: css({ color: "red" }),
  code: css({ lineHeight: String(Date.now()) }),
  card: { title: css({ fontWeight: 600 }), width: css({ inlineSize: String(Date.now()) }) },
}
const list = [css({ margin: 0 }), css({ padding: String(Date.now()) })]
const plain = { text: css({ color: "blue" }) }
const runtime = css({ blockSize: String(Date.now()) })
const palette = { red: "crimson", later: String(Date.now()) }

// A static object spread into one with a runtime member: what it brought is still known.
const extended = { ...plain, extra: css({ inlineSize: String(Date.now()) }) }
// An object that is not static as a whole, spread: a member known at runtime has no expression
// here to stand for it, so the new object is read at runtime.
const respread = { ...styles, more: css({ color: "green" }) }

const kit = {
  button: recipe({ base: { display: "inline-flex" }, variants: { tone: { loud: { fontWeight: 700 } } } }),
  code: css({ letterSpacing: String(Date.now()) }),
}

const { text, code } = styles
const pick = (loud: boolean) => (loud ? styles.text : plain.text)

// Held to the test a static object is: a `let` never assigned again is read, one that is, or a
// function's result, is not.
let settled = { text: css({ color: "navy" }), code: css({ lineHeight: String(Date.now()) }) }
let reassigned = { text: css({ color: "olive" }), code: css({ lineHeight: String(Date.now()) }) }
reassigned = { text: css({ color: "lime" }), code: css({ lineHeight: String(Date.now()) }) }
const made = () => ({ text: css({ color: "plum" }), code: css({ lineHeight: String(Date.now()) }) })

export function Card({ tone }: { tone: string }) {
  return (
    <article>
      <span sx={styles.text}>static member</span>
      <code sx={styles.code}>dynamic member</code>
      <h2 sx={styles.card.title}>nested</h2>
      <p sx={styles.card.width}>nested dynamic</p>
      <p sx={styles[KEY]}>computed key</p>
      <p sx={styles["text"]}>string key</p>
      <p sx={styles[tone]}>key known at runtime</p>
      <p sx={styles?.text}>optional chain</p>
      <p sx={(styles as typeof styles).text}>wrapped</p>
      <p sx={css({ color: palette.red })}>a value read in a style</p>
      <ul sx={list[0]}>array item</ul>
      <ul sx={list[1]}>dynamic array item</ul>
      <b sx={extended.text}>spread of a static object</b>
      <b sx={extended.extra}>its runtime member</b>
      <b sx={respread.more}>spread of an object with a runtime member</b>
      <button sx={kit.button({ tone: "loud" })}>recipe beside a dynamic style</button>
      <i sx={text}>destructured</i>
      <i sx={code}>destructured dynamic</i>
      <i sx={pick(true)}>read in a helper</i>
      <em sx={[styles.text, styles.code]}>static and dynamic members</em>
      <em sx={[plain.text, runtime]}>static and dynamic bindings</em>
      <small sx={named.text}>imported</small>
      <small sx={named.code}>imported dynamic</small>
      <small sx={shared.text}>default import</small>
      <small sx={module.shared.text}>namespace import</small>
      <s sx={settled.text}>let</s>
      <s sx={reassigned.text}>reassigned let</s>
      <s sx={made().text}>a function's result</s>
    </article>
  )
}
