import {display,isStream,typed} from "./numbers.mjs";

// A glyph device visits individual positions. Only a text sink joins them.
export function deviceSymbols(value) {
  return Object.values(value.data).map(ch=>
    typed(ch) && ch.domain==="CHAR" ? ch.value : "?");
}

export function deviceText(value) {
  return isStream(value) ? deviceSymbols(value).join("") : display(value);
}
