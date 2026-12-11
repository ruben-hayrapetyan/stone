import type { Snippet } from '@shared/types'
import { useStone } from '../store'
import { snippetProblems } from '../lib/snippets'
import { SettingField, SettingText } from './SettingField'
import { VaultSet } from './VaultSet'

/**
 * Your own snippets, as VS Code's user snippets: type the prefix, pick it from
 * the suggestions, and Tab moves through the places to fill.
 */
export function SnippetSettings() {
  const snippets = useStone((s) => s.settings?.snippets ?? [])
  const updateSettings = useStone((s) => s.updateSettings)
  const problems = new Map(snippetProblems(snippets).map((p) => [p.index, p.problem]))

  const save = (next: Snippet[]): void => void updateSettings({ snippets: next })
  const change = (index: number, patch: Partial<Snippet>): void =>
    save(snippets.map((one, i) => (i === index ? { ...one, ...patch } : one)))

  return (
    <section>
      <div className="eyebrow" style={{ marginBottom: 'var(--sp-3)' }}>
        Text snippets
      </div>

      <div className="row" style={{ alignItems: 'flex-start' }}>
        <div className="row__label">
          <b>Your text snippets</b>
          <span>
            Type a prefix and pick it from the suggestions. In the text, <code>$1</code>,{' '}
            <code>$2</code>… are the places Tab moves through, <code>{'${1:name}'}</code> starts
            one with a word in it, and <code>$0</code> is where the cursor ends.
          </span>
          <VaultSet setting="snippets" />
        </div>
        <button type="button" className="btn" onClick={() => save([...snippets, { prefix: '', body: '' }])}>
          Add a text snippet
        </button>
      </div>

      <div className="snippets">
        {snippets.map((one, index) => (
          <div className="snippets__item" key={index}>
            <div className="snippets__head">
              <SettingField
                className="field"
                spellCheck={false}
                placeholder="prefix"
                value={one.prefix}
                aria-label="Snippet prefix"
                onSave={(text) => change(index, { prefix: text })}
              />
              <SettingField
                className="field"
                placeholder="What it is for"
                value={one.description ?? ''}
                aria-label="Snippet description"
                onSave={(text) => change(index, { description: text || undefined })}
              />
              <button
                type="button"
                className="btn"
                aria-label={`Remove the snippet ${one.prefix}`}
                onClick={() => save(snippets.filter((_, i) => i !== index))}
              >
                Remove
              </button>
            </div>
            <SettingText
              className="field snippets__body"
              spellCheck={false}
              rows={3}
              value={one.body}
              aria-label="Snippet text"
              onSave={(text) => change(index, { body: text })}
            />
            {problems.has(index) && <p className="snippets__problem">{problems.get(index)}</p>}
          </div>
        ))}
      </div>
    </section>
  )
}
