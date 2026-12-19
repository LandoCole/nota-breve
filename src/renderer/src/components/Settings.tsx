import { useEffect, useState } from 'react'
import type { DownloadProgress, ModelInfo, Settings as S, Skill } from '@shared/types'
import { listMicrophones } from '../audio'
import { CloseIcon, GlobeIcon } from './Icons'

export type SettingsTab = 'general' | 'models' | 'skills'

interface Props {
  tab: SettingsTab
  settings: S
  models: ModelInfo[]
  downloads: Record<string, DownloadProgress>
  skills: Skill[]
  onTab(tab: SettingsTab): void
  onClose(): void
  onChange(patch: Partial<S>): void
  onSettings(s: S): void
  onSkillsChanged(): void
}

export function Settings(p: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && p.onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [p.onClose])

  return (
    <>
      <div className="sheet-backdrop" onClick={p.onClose} />
      <aside className="sheet" role="dialog" aria-label="Settings">
        <div className="sheet-head">
          <div className="tabs" role="tablist">
            {(
              [
                ['general', 'General'],
                ['models', 'Models'],
                ['skills', 'Skills']
              ] as const
            ).map(([id, label]) => (
              <button key={id} className="tab" role="tab" aria-selected={p.tab === id} onClick={() => p.onTab(id)}>
                {label}
              </button>
            ))}
          </div>
          <button className="icon-btn" onClick={p.onClose} aria-label="Close settings">
            <CloseIcon />
          </button>
        </div>
        <div className="sheet-body">
          {p.tab === 'general' && <General {...p} />}
          {p.tab === 'models' && <Models {...p} />}
          {p.tab === 'skills' && <Skills {...p} />}
        </div>
      </aside>
    </>
  )
}

function Segmented<T extends string>(props: {
  value: T
  options: [T, string][]
  onChange(v: T): void
  label: string
}) {
  return (
    <div className="segmented" role="group" aria-label={props.label}>
      {props.options.map(([v, l]) => (
        <button key={v} aria-pressed={props.value === v} onClick={() => props.onChange(v)}>
          {l}
        </button>
      ))}
    </div>
  )
}

function General({ settings, onChange, onSettings }: Props) {
  const [mics, setMics] = useState<MediaDeviceInfo[]>([])
  useEffect(() => {
    void listMicrophones().then(setMics)
  }, [])

  return (
    <>
      <div className="section">
        <h3>Appearance</h3>
        <p className="sub">System follows your computer's light or dark setting.</p>
        <Segmented
          label="Appearance"
          value={settings.theme}
          options={[
            ['system', 'System'],
            ['light', 'Light'],
            ['dark', 'Dark']
          ]}
          onChange={(theme) => onChange({ theme })}
        />
      </div>
      <div className="section">
        <h3>Microphone</h3>
        <p className="sub">Audio never leaves this computer.</p>
        <select
          className="select"
          value={settings.micDeviceId}
          onChange={(e) => onChange({ micDeviceId: e.target.value })}
          aria-label="Microphone"
        >
          <option value="default">System default</option>
          {mics
            .filter((m) => m.deviceId && m.deviceId !== 'default')
            .map((m) => (
              <option key={m.deviceId} value={m.deviceId}>
                {m.label || 'Microphone'}
              </option>
            ))}
        </select>
      </div>
      <div className="section">
        <h3>Notes folder</h3>
        <p className="sub">Each note is a plain file here, so you can open, sync or back them up with any tool.</p>
        <div className="row">
          <span className="path" title={settings.notesDir}>
            {settings.notesDir}
          </span>
          <button
            className="btn"
            onClick={async () => {
              const s = await window.vote.settings.chooseNotesDir()
              if (s) onSettings(s)
            }}
          >
            Change
          </button>
        </div>
      </div>
      <div className="section">
        <h3>New notes</h3>
        <p className="sub">Skills always write Markdown, and switch a note to .md when they run.</p>
        <Segmented
          label="File type for new notes"
          value={settings.defaultFormat}
          options={[
            ['md', 'Markdown (.md)'],
            ['txt', 'Plain text (.txt)']
          ]}
          onChange={(defaultFormat) => onChange({ defaultFormat })}
        />
      </div>
    </>
  )
}

function ModelRow(props: {
  m: ModelInfo
  selected: boolean
  progress?: DownloadProgress
  onSelect(): void
}) {
  const { m, selected, progress } = props
  const busy = progress && !progress.done
  const pct = busy && progress.total ? Math.round((progress.received / progress.total) * 100) : 0
  return (
    <div className="model">
      <input
        className="radio"
        type="radio"
        name={`model-${m.kind}`}
        checked={selected}
        onChange={props.onSelect}
        aria-label={`Use ${m.name}`}
      />
      <div>
        <div className="n">{m.name}</div>
        {m.speed && m.accuracy ? (
          <>
            <div className="ratings">
              <Meter label="Speed" value={m.speed} />
              <Meter label="Accuracy" value={m.accuracy} />
            </div>
            <div className="d">
              <span className="langs" title={m.languageList?.join(', ')}>
                <GlobeIcon width={13} height={13} />
                {m.languages}
              </span>
              <span className="size">{m.sizeMB} MB</span>
            </div>
          </>
        ) : (
          <div className="d">
            {m.detail} <span className="size">{m.sizeMB} MB</span>
          </div>
        )}
      </div>
      <div>
        {busy ? (
          <button className="btn ghost" onClick={() => window.vote.models.cancel(m.id)}>
            Cancel
          </button>
        ) : m.installed ? (
          <button className="btn ghost" onClick={() => window.vote.models.remove(m.id).then(() => props.onSelect())}>
            Remove
          </button>
        ) : (
          <button className="btn" onClick={() => window.vote.models.download(m.id)}>
            Download
          </button>
        )}
      </div>
      {busy && (
        <div className="bar" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
          <div style={{ width: `${pct}%` }} />
        </div>
      )}
      {progress?.error && progress.error !== 'Cancelled' && (
        <div className="error-text">Download failed: {progress.error}. Check your connection and try again.</div>
      )}
    </div>
  )
}

/** Five pips, filled up to `value`. */
function Meter(p: { label: string; value: number }) {
  return (
    <span className="meter" role="img" aria-label={`${p.label}: ${p.value} out of 5`}>
      <span className="label">{p.label}</span>
      <span className="pips" aria-hidden>
        {[1, 2, 3, 4, 5].map((i) => (
          <i key={i} className={i <= p.value ? 'on' : undefined} />
        ))}
      </span>
    </span>
  )
}

function Models({ settings, models, downloads, onChange, onSettings }: Props) {
  const stt = models.filter((m) => m.kind === 'stt')
  const llm = models.filter((m) => m.kind === 'llm')
  const customName = settings.customLlmPath.split(/[\\/]/).pop()
  return (
    <>
      <div className="section">
        <h3>Speech to text</h3>
        <p className="sub">
          Turns your voice into text as you speak. Runs on this computer. Listed from fastest to most accurate.
        </p>
        {stt.map((m) => (
          <ModelRow
            key={m.id}
            m={m}
            selected={settings.sttModel === m.id}
            progress={downloads[m.id]}
            onSelect={() => onChange({ sttModel: m.id })}
          />
        ))}
      </div>
      <div className="section">
        <h3>Language model for skills</h3>
        <p className="sub">Rewrites notes into structured Markdown when you run a skill. Runs on this computer.</p>
        {llm.map((m) => (
          <ModelRow
            key={m.id}
            m={m}
            selected={settings.llmModel === m.id}
            progress={downloads[m.id]}
            onSelect={() => onChange({ llmModel: m.id })}
          />
        ))}
        <div className="model">
          <input
            className="radio"
            type="radio"
            name="model-llm"
            checked={settings.llmModel === 'custom'}
            disabled={!settings.customLlmPath}
            onChange={() => onChange({ llmModel: 'custom' })}
            aria-label="Use your own GGUF model"
          />
          <div>
            <div className="n">Your own model</div>
            <div className="d">{customName ? customName : 'Any instruction-tuned GGUF file.'}</div>
          </div>
          <button
            className="btn"
            onClick={async () => {
              const s = await window.vote.settings.chooseCustomModel()
              if (s) onSettings(s)
            }}
          >
            Choose file
          </button>
        </div>
      </div>
    </>
  )
}

const EMPTY = { id: '', name: '', description: '', instructions: '' }

function Skills({ skills, settings, onChange, onSkillsChanged }: Props) {
  const [editing, setEditing] = useState<typeof EMPTY | null>(null)
  const [error, setError] = useState('')

  if (editing) {
    const original = skills.find((s) => s.id === editing.id)
    return (
      <div className="section">
        <h3>{editing.id ? `Edit ${original?.name ?? 'skill'}` : 'New skill'}</h3>
        <p className="sub">
          Tell the model how to rewrite a note, in plain words. Short, specific steps work best with small models.
        </p>
        <label className="field">
          <span>Name</span>
          <input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
        </label>
        <label className="field">
          <span>What it does</span>
          <input
            value={editing.description}
            onChange={(e) => setEditing({ ...editing, description: e.target.value })}
          />
        </label>
        <label className="field">
          <span>Instructions</span>
          <textarea
            value={editing.instructions}
            placeholder={'Rewrite the transcript as a to-do list.\n- Start with a "# " title.\n- One "- [ ] " item per task.'}
            onChange={(e) => setEditing({ ...editing, instructions: e.target.value })}
          />
        </label>
        {error && <p className="error-text">{error}</p>}
        <div className="row">
          <button
            className="btn primary"
            onClick={async () => {
              try {
                await window.vote.skills.save({ ...editing, id: editing.id || undefined } as never)
                setEditing(null)
                setError('')
                onSkillsChanged()
              } catch (err) {
                setError((err as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
              }
            }}
          >
            Save skill
          </button>
          <button className="btn ghost" onClick={() => setEditing(null)}>
            Cancel
          </button>
        </div>
      </div>
    )
  }

  return (
    <>
      <div className="section">
        <div className="row" style={{ marginBottom: 6 }}>
          <div style={{ flex: 1 }}>
            <h3>Skills</h3>
          </div>
          <button className="btn" onClick={() => window.vote.skills.openFolder()}>
            Open folder
          </button>
          <button className="btn primary" onClick={() => setEditing({ ...EMPTY })}>
            New skill
          </button>
        </div>
        <p className="sub">
          A skill tells the language model how to restructure a note. Skills are Markdown files, so you can share
          them.
        </p>
        {skills.map((s) => (
          <div className="skill-row" key={s.id}>
            <div className="meta">
              <div className="n">
                {s.name}
                {settings.defaultSkill === s.id && <span className="tag">default</span>}
              </div>
              <div className="d">{s.description}</div>
            </div>
            {settings.defaultSkill !== s.id && (
              <button className="btn ghost" onClick={() => onChange({ defaultSkill: s.id })}>
                Make default
              </button>
            )}
            <button
              className="btn ghost"
              onClick={() =>
                setEditing({ id: s.id, name: s.name, description: s.description, instructions: s.instructions })
              }
            >
              Edit
            </button>
            {!s.builtIn && (
              <button
                className="btn ghost"
                onClick={async () => {
                  await window.vote.skills.remove(s.id)
                  onSkillsChanged()
                }}
              >
                {s.edited ? 'Restore original' : 'Delete'}
              </button>
            )}
          </div>
        ))}
      </div>
    </>
  )
}
