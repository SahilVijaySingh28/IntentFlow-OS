import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import IntentCommandBar from './IntentCommandBar.jsx'
import { useAuthStore } from '../../stores/authStore.js'
import { useUiStore } from '../../stores/uiStore.js'

beforeEach(() => {
  useAuthStore.setState({ permissions: ['intents:execute'] })
  useUiStore.setState({ intentPaletteOpen: false })
})

describe('intent command palette', () => {
  it('opens and closes with Escape', () => {
    useUiStore.getState().setIntentPaletteOpen(true)
    render(<IntentCommandBar />)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('does not expose execution controls for unsupported execution', () => {
    useUiStore.getState().setIntentPaletteOpen(true)
    render(<IntentCommandBar />)
    expect(screen.getByText('Execution becomes available in a later step')).toBeInTheDocument()
  })
})
