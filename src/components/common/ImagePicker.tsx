import { ImagePlus, X } from 'lucide-react'
import { useEffect, useId, useMemo } from 'react'
import { cn } from '@/lib/utils'

/** Photo field with a preview. `value` is a newly chosen file; `current` is the saved image. */
export function ImagePicker({ label, value, current, onChange, onRemove, className }: { label: string; value: Blob | null; current?: string | null; onChange: (file: Blob) => void; onRemove?: () => void; className?: string }) {
  const id = useId()
  const preview = useMemo(() => (value ? URL.createObjectURL(value) : null), [value])
  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview])
  const src = preview ?? current
  return (
    <div className={cn('relative h-32 overflow-hidden rounded-2xl', className)}>
      <input id={id} type="file" accept="image/*" className="peer sr-only" onChange={(e) => {
        const file = e.target.files?.[0]
        if (file) onChange(file)
        e.target.value = ''
      }} />
      <label htmlFor={id} className={cn('flex h-full cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl text-sm font-medium text-muted-foreground peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50', !src && 'border border-dashed border-input bg-card hover:bg-accent')}>
        {src ? <img src={src} alt={label} className="size-full object-cover" /> : <><ImagePlus className="size-5" aria-hidden />{label}</>}
      </label>
      {src && onRemove && (
        <button type="button" onClick={onRemove} aria-label="Remove photo" className="absolute top-2 right-2 grid size-9 place-items-center rounded-full bg-black/60 text-white"><X className="size-4" /></button>
      )}
    </div>
  )
}
