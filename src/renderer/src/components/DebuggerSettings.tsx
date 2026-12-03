import { CODE_LANGUAGES } from '@shared/code-langs'
import { adapterCommand } from '@shared/debug-lines'
import { useStone } from '../store'
import { SettingField } from './SettingField'

/** The command that starts each language's debug adapter. */
export function DebuggerSettings() {
  const settings = useStone((s) => s.settings)
  const updateSettings = useStone((s) => s.updateSettings)
  if (!settings) return null
  const adapters = settings.debugAdapters

  const setAdapter = (id: string, value: string): void => {
    const next = { ...adapters }
    if (value.trim()) next[id] = value.trim()
    else delete next[id]
    void updateSettings({ debugAdapters: next })
  }

  return (
    <section>
      <div className="row" style={{ marginTop: 'var(--sp-4)', alignItems: 'flex-start' }}>
        <div className="row__label">
          <b>Debuggers</b>
          <span>
            The command that starts a Debug Adapter Protocol adapter for each language, speaking on stdin and
            stdout. Python uses debugpy, installed with <code>pip install debugpy</code>. F9 puts a breakpoint on
            a line of a block and F5 debugs the block; F10, F11 and Shift+F11 step, and Shift+F5 stops.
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
              placeholder={adapterCommand(language.id, {}) ?? 'None'}
              value={adapters[language.id] ?? ''}
              aria-label={`Command that starts the ${language.label} debugger`}
              onSave={(text) => setAdapter(language.id, text)}
            />
          </label>
        ))}
      </div>
    </section>
  )
}
