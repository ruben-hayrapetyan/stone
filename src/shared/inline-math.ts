/**
 * `$…$` inline maths as Pandoc and Obsidian read it, shared by the editor and the exporter so a note prints as it
 * was written (decision 240). The opening `$` stands before a non-space and is not escaped or doubled; the closing
 * one stands after a non-space and before no digit and no `$`. Any two dollars on a line had made an equation, so
 * "$5 and $10" read as the maths "5 and". A new pattern each call, as it is global.
 */
export function inlineMathPattern(): RegExp {
  return /(?<![\\$])\$(?=[^\s$])([^$\n]*?[^\s\\$])\$(?![$\d])/g
}
