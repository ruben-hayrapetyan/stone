import { CODE_LANGUAGES } from '@shared/code-langs'
import { serverCommand } from '@shared/lsp-docs'
import { useStone } from '../store'
import { SettingField } from './SettingField'

/** Whether code blocks have language servers, and the command that starts each language's. */
export function LanguageServerSettings() {
  const settings = useStone((s) => s.settings)
  const updateSettings = useStone((s) => s.updateSettings)
  if (!settings) return null
  const commands = settings.languageServerCommands

  const setCommand = (id: string, value: string): void => {
    const next = { ...commands }
    if (value.trim()) next[id] = value.trim()
    else delete next[id]
    void updateSettings({ languageServerCommands: next })
  }

  return (
    <section>
      <div className="row" style={{ marginTop: 'var(--sp-4)' }}>
        <div className="row__label">
          <b>Language servers</b>
          <span>
            Completion, hover, the signature of a call and problems underlined in code blocks, from the same
            servers VS Code uses. A server has to be installed; Stone starts it the first time a block in its
            language is edited. Off until turned on: some servers run a project’s own build scripts.
          </span>
        </div>
        <button
          type="button"
          className="btn"
          role="switch"
          aria-checked={settings.languageServers}
          aria-label="Language servers"
          onClick={() => void updateSettings({ languageServers: !settings.languageServers })}
        >
          {settings.languageServers ? 'On' : 'Off'}
        </button>
      </div>
      {settings.languageServers && (
        <div className="run-commands">
          {CODE_LANGUAGES.map((language) => (
            <label className="run-commands__row" key={language.id}>
              <span className="run-commands__name">{language.label}</span>
              <SettingField
                className="field"
                spellCheck={false}
                placeholder={serverCommand(language.id, {}) ?? 'None'}
                value={commands[language.id] ?? ''}
                aria-label={`Command that starts the ${language.label} language server`}
                onSave={(text) => setCommand(language.id, text)}
              />
            </label>
          ))}
        </div>
      )}
    </section>
  )
}
