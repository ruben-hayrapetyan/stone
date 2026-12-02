import { CODE_LANGUAGES } from '@shared/code-langs'
import { useStone } from '../store'
import { SettingField } from './SettingField'

/** Examples, not defaults: a formatter has to be installed before it can be named. */
const EXAMPLES: Record<string, string> = {
  python: 'black -q -',
  javascript: 'prettier --stdin-filepath x.js',
  typescript: 'prettier --stdin-filepath x.ts',
  go: 'gofmt',
  rust: 'rustfmt --emit stdout',
  c: 'clang-format',
  cpp: 'clang-format',
  java: 'google-java-format -'
}

/** A command per language that formats a block's code: in on stdin, out on stdout. */
export function FormatterSettings() {
  const settings = useStone((s) => s.settings)
  const updateSettings = useStone((s) => s.updateSettings)
  if (!settings) return null
  const formatters = settings.codeFormatters

  const setFormatter = (id: string, value: string): void => {
    const next = { ...formatters }
    if (value.trim()) next[id] = value.trim()
    else delete next[id]
    void updateSettings({ codeFormatters: next })
  }

  return (
    <section>
      <div className="row" style={{ marginTop: 'var(--sp-4)', alignItems: 'flex-start' }}>
        <div className="row__label">
          <b>Formatters</b>
          <span>
            The command that formats a block in each language: it is given the code on stdin and prints it
            formatted. Shift+Alt+F formats the block the caret is in. Leave one blank for none.
          </span>
        </div>
      </div>
      <div className="run-commands">
        {CODE_LANGUAGES.map((language) => (
          <label className="run-commands__row" key={language.id}>
            <span className="run-commands__name">{language.label}</span>
            <SettingField
              className="field"
              spellCheck={false}
              placeholder={EXAMPLES[language.id] ?? ''}
              value={formatters[language.id] ?? ''}
              aria-label={`Command that formats a ${language.label} block`}
              onSave={(text) => setFormatter(language.id, text)}
            />
          </label>
        ))}
      </div>
    </section>
  )
}
