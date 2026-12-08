/**
 * Frontmatter that does not parse has no properties to show, and the panel used
 * to say so as though there were none (decision 125). Adding one to it would
 * only bury the fault, so the panel says what broke and where instead.
 */
export function FrontmatterFault({ message, line, onShow }: { message: string; line: number; onShow: () => void }) {
  return (
    <>
      <div className="panel__section eyebrow">Properties</div>
      <div className="props__fault" role="alert">
        <p>
          This note’s frontmatter can’t be read: {message} (line {line + 1}).
        </p>
        <button type="button" className="btn btn--sm" onClick={onShow}>
          Show in note
        </button>
      </div>
    </>
  )
}
