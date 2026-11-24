import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it } from 'vitest'
import { PasswordInput } from './password-input'

it('oculta por defecto y alterna mostrar/ocultar', async () => {
  const user = userEvent.setup()
  render(<PasswordInput aria-label="Contraseña" defaultValue="secreta123" />)
  const campo = screen.getByLabelText('Contraseña')
  expect(campo).toHaveAttribute('type', 'password')
  await user.click(screen.getByRole('button', { name: 'Mostrar contraseña' }))
  expect(campo).toHaveAttribute('type', 'text')
  await user.click(screen.getByRole('button', { name: 'Ocultar contraseña' }))
  expect(campo).toHaveAttribute('type', 'password')
})
