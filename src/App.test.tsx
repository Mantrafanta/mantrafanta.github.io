import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import { App } from './App'

test("l'app si apre e mostra il suo nome", () => {
  render(<App />)
  expect(screen.getByRole('heading', { name: 'Mantrafanta' })).toBeTruthy()
})
