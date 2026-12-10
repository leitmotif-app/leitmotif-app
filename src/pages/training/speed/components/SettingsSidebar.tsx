import { Switch } from '@/components'
import { Clef } from '@/types'
import { SpeedTrainingConfig } from '../page'

type SidebarProps = {
  open: boolean
  onChange: (settings: SpeedTrainingConfig) => void
  config: SpeedTrainingConfig
}
type Generator = 'random' | 'excerpts'

export default function SettingsSidebar(props: SidebarProps) {
  const { clef, displayLetter, generator } = props.config

  const handleGenerator = (generator: Generator) => {
    props.onChange({ ...props.config, generator })
  }
  const handleClef = (clef: Clef) => {
    props.onChange({ ...props.config, clef })
  }
  function handleDisplayLetter() {
    props.onChange({ ...props.config, displayLetter: !displayLetter })
  }

  return (
    <div className="flex h-full w-full flex-col gap-6 border-l border-white/10 bg-[#141418] p-6 text-zinc-100">
      <h2 className="text-lg font-semibold tracking-tight text-white">Settings</h2>

      <div className="flex flex-col gap-2.5">
        <span className="font-mono text-[11px] font-medium tracking-wider text-zinc-400 uppercase">
          Generator
        </span>
        <label className="flex cursor-pointer items-center justify-between rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-zinc-200">
          <span>Random</span>
          <input
            type="radio"
            name="generator"
            checked={generator === 'random'}
            onChange={() => handleGenerator('random')}
            className="accent-violet-400"
          />
        </label>
        <label className="flex cursor-pointer items-center justify-between rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-zinc-200">
          <span>Sheet</span>
          <input
            type="radio"
            name="generator"
            checked={generator === 'excerpts'}
            onChange={() => handleGenerator('excerpts')}
            className="accent-violet-400"
          />
        </label>
      </div>

      <div className="flex flex-col gap-2.5">
        <span className="font-mono text-[11px] font-medium tracking-wider text-zinc-400 uppercase">
          Clef
        </span>
        <label className="flex cursor-pointer items-center justify-between rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-zinc-200">
          <span>Treble</span>
          <input
            type="radio"
            name="clef"
            checked={clef === 'treble'}
            onChange={() => handleClef('treble')}
            className="accent-violet-400"
          />
        </label>
        <label className="flex cursor-pointer items-center justify-between rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-zinc-200">
          <span>Bass</span>
          <input
            type="radio"
            name="clef"
            checked={clef === 'bass'}
            onChange={() => handleClef('bass')}
            className="accent-violet-400"
          />
        </label>
      </div>

      <div className="flex items-center justify-between rounded-lg border border-white/10 bg-white/5 px-3 py-2.5">
        <span className="text-sm text-zinc-200">Display Note Letter</span>
        <Switch isSelected={displayLetter} onChange={handleDisplayLetter}>
          {null}
        </Switch>
      </div>
    </div>
  )
}
