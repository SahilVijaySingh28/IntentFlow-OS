import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import IntentCommandBar from './IntentCommandBar.jsx'
import { useAuthStore } from '../../stores/authStore.js'
import { useUiStore } from '../../stores/uiStore.js'
import { MemoryRouter } from 'react-router-dom'
import { useIntentStore } from '../../stores/intentStore.js'

beforeEach(() => {
  useAuthStore.setState({ permissions: ['intents:execute'] })
  useUiStore.setState({ intentPaletteOpen: false })
  useIntentStore.getState().clear()
})

describe('intent command palette', () => {
  it('opens and closes with Escape', () => {
    useUiStore.getState().setIntentPaletteOpen(true)
    render(<MemoryRouter initialEntries={['/dashboard']}><IntentCommandBar /></MemoryRouter>)
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('exposes interpretation instead of workflow execution', () => {
    useUiStore.getState().setIntentPaletteOpen(true)
    render(<MemoryRouter initialEntries={['/dashboard']}><IntentCommandBar /></MemoryRouter>)
    expect(screen.getByRole('button', { name:'Interpret intent' })).toBeDisabled()
    expect(screen.queryByText('Execution becomes available in a later step')).not.toBeInTheDocument()
  })
})
