// A `.ts` module: the angle-bracket assertion is not JSX here.
export const asserted = (value: unknown) => <string>value
export const objectAsserted = (value: string) => <{ color: string }>{ color: value }
export const width = <string>"2px"
export const unfoldedAsserted = (value: number) => <undefined>void value
