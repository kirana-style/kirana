import { kClassName as __k } from "@kirana-style/core/internal";


const color = ({"accent": "var(--kvoSCd)", "ink": "var(--kv2WY3)"})

// A starter theme with every override left out: no class, no rule.
const starter = ""
const brand = "ktnjt9"

const styles = {
  text: "k50_AkHM",
}

export const Alone = () => <p >a</p>
export const Beside = () => <p className="k50_AkHM">b</p>
export const Set = () => <p className="ktnjt9 k50_AkHM">c</p>
export const Chosen = ({ on }: { on: boolean }) => <p {...__k.sx([(on) ? "" : "", "k50_AkHM"])}>d</p>
export { brand, starter }
