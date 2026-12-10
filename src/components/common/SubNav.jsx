// The switcher that sits just above the bottom bar, in easy reach of a thumb.
export default function SubNav({ tabs, active, onChange }) {
  return (
    <div className="flex gap-1 px-2 pt-2 pb-1 border-b border-gray-800/60">
      {tabs.map(t => {
        const on = t.id === active
        return (
          <button
            key={t.id}
            onClick={() => onChange(t.id)}
            aria-label={t.label}
            aria-current={on ? 'page' : undefined}
            className={`${t.compact ? 'w-11 shrink-0' : 'flex-1 min-w-0'} flex items-center justify-center gap-1.5 py-2 rounded-xl text-sm font-medium transition-colors ${
              on ? 'bg-indigo-600 text-white' : 'bg-gray-800/80 text-gray-400 active:bg-gray-700'
            }`}
          >
            <span className="text-base leading-none">{t.icon}</span>
            {!t.compact && <span className="truncate">{t.label}</span>}
          </button>
        )
      })}
    </div>
  )
}
