import { cn } from '@/utils/cn'

// Hour / minute / am-pm dropdowns that read and write a 24-hour "HH:MM" string ('' = no time).
// Replaces <input type="time">: some browsers (Safari especially) show greyed placeholder
// digits that look filled in but aren't, and the form then fails with "invalid value".
// Dropdowns behave the same everywhere and can't hold a half-entered time.

const HOURS = ['12', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11']
const MINUTES = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0'))

export function parseTime(value: string): { hour: string; minute: string; ampm: 'am' | 'pm' } | null {
  const m = /^(\d{1,2}):(\d{2})/.exec(value || '')
  if (!m) return null
  const h24 = Number(m[1])
  if (h24 > 23 || Number(m[2]) > 59) return null
  return { hour: String(h24 % 12 === 0 ? 12 : h24 % 12), minute: m[2], ampm: h24 < 12 ? 'am' : 'pm' }
}

export function toTime(hour: string, minute: string, ampm: 'am' | 'pm'): string {
  let h = Number(hour) % 12
  if (ampm === 'pm') h += 12
  return `${String(h).padStart(2, '0')}:${minute}`
}

// Most church things are mornings 7-11 and afternoons/evenings 12-6; a fresh hour picks
// the likelier half, and the am/pm dropdown is right there to change it.
function guessAmPm(hour: string): 'am' | 'pm' {
  const h = Number(hour)
  return h >= 7 && h <= 11 ? 'am' : 'pm'
}

interface TimeSelectProps {
  id: string
  value: string
  onChange: (value: string) => void
  onBlur?: () => void
  invalid?: boolean
  describedBy?: string
  label: string
  /** Show a blank hour choice so the time can be cleared (optional fields). */
  allowEmpty?: boolean
}

const selectBase = 'px-2 py-3 border border-sage-light rounded-md font-body text-base bg-white transition-colors focus:outline-none focus:border-forest'

export function TimeSelect({ id, value, onChange, onBlur, invalid, describedBy, label, allowEmpty }: TimeSelectProps) {
  const parsed = parseTime(value)
  const minutes = parsed && !MINUTES.includes(parsed.minute) ? [...MINUTES, parsed.minute].sort() : MINUTES
  const cls = cn(selectBase, invalid && 'border-red-500')

  return (
    <div className="flex items-center gap-1.5" role="group" aria-label={label}>
      <select
        id={id}
        aria-label={`${label} hour`}
        aria-describedby={describedBy}
        className={cn(cls, 'flex-1 min-w-0')}
        value={parsed?.hour ?? ''}
        onBlur={onBlur}
        onChange={(e) => {
          const hour = e.target.value
          if (!hour) return onChange('')
          onChange(toTime(hour, parsed?.minute ?? '00', parsed?.ampm ?? guessAmPm(hour)))
        }}
      >
        <option value="">{allowEmpty ? 'None' : 'Hour'}</option>
        {HOURS.map((h) => <option key={h} value={h}>{h}</option>)}
      </select>
      <span aria-hidden="true" className="font-semibold">:</span>
      <select
        aria-label={`${label} minutes`}
        className={cn(cls, 'flex-1 min-w-0')}
        value={parsed?.minute ?? '00'}
        disabled={!parsed}
        onBlur={onBlur}
        onChange={(e) => parsed && onChange(toTime(parsed.hour, e.target.value, parsed.ampm))}
      >
        {minutes.map((m) => <option key={m} value={m}>{m}</option>)}
      </select>
      <select
        aria-label={`${label} am or pm`}
        className={cn(cls, 'flex-1 min-w-0')}
        value={parsed?.ampm ?? 'am'}
        disabled={!parsed}
        onBlur={onBlur}
        onChange={(e) => parsed && onChange(toTime(parsed.hour, parsed.minute, e.target.value as 'am' | 'pm'))}
      >
        <option value="am">am</option>
        <option value="pm">pm</option>
      </select>
    </div>
  )
}
