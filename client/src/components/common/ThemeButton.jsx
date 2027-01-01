import { Moon, Sun } from 'lucide-react'
import { useUiStore } from '../../stores/uiStore.js'

export default function ThemeButton() {
  const theme = useUiStore((state) => state.theme)
  const toggleTheme = useUiStore((state) => state.toggleTheme)
  const label = theme === 'dark' ? 'Use light mode' : 'Use dark mode'
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={toggleTheme}
      className="grid size-10 shrink-0 place-items-center rounded-full border border-[var(--border)] bg-[var(--card)] hover:bg-[var(--hover)]"
    >
      {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
    </button>
  )
}
