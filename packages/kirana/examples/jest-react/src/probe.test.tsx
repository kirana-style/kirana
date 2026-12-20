import { renderToString } from "react-dom/server"

import { Probe, styles } from "./probe.tsx"

// Kirana compiled the module before Jest ran it: handles are class strings, and `sx` became the
// class names the application ships.
test("styles compile to class names", () => {
  expect(typeof styles.probe).toBe("string")
  const narrow = renderToString(<Probe wide={false} />)
  expect(narrow).toMatch(/class="k\w+_\w+( k\S+)*"/)
  // The conditional style adds the one atom of its `width`. Its name carries the property's place in
  // the table, which an update of the CSS data may move, so the test counts it rather than spell it.
  const classes = (html: string) => /class="([^"]*)"/.exec(html)![1]!.split(" ")
  const added = classes(renderToString(<Probe wide />)).filter(
    (name) => !classes(narrow).includes(name)
  )
  expect(added).toHaveLength(1)
  expect(added[0]).toMatch(/^k\w+_\w+$/)
})
