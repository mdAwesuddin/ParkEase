import { useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { OtpCodeInput } from '../OtpCodeInput'

function ControlledOtp({ disabled = false }: { disabled?: boolean }) {
  const [code, setCode] = useState('')
  return (
    <div>
      <OtpCodeInput value={code} onChange={setCode} disabled={disabled} />
      <output data-testid="otp-value">{code}</output>
    </div>
  )
}

describe('OtpCodeInput', () => {
  it('accepts numeric typing, advances focus across 6 boxes, and supports Backspace', async () => {
    const user = userEvent.setup()
    render(<ControlledOtp />)

    const digit1 = screen.getByLabelText('Digit 1 of 6')
    const digit2 = screen.getByLabelText('Digit 2 of 6')

    await user.click(digit1)
    await user.keyboard('482910')

    expect(screen.getByTestId('otp-value')).toHaveTextContent('482910')
    expect(digit1).toHaveValue('4')
    expect(digit2).toHaveValue('8')

    await user.keyboard('{Backspace}')
    expect(screen.getByTestId('otp-value')).toHaveTextContent('48291')
  })

  it('strips non-numeric characters on clipboard paste and fills all 6 digits', () => {
    render(<ControlledOtp />)
    const digit1 = screen.getByLabelText('Digit 1 of 6')

    fireEvent.paste(digit1, {
      clipboardData: {
        getData: () => 'OTP: 91-32-04',
      },
    })

    expect(screen.getByTestId('otp-value')).toHaveTextContent('913204')
  })

  it('disables all 6 inputs when locked out', () => {
    render(<ControlledOtp disabled />)
    for (let i = 1; i <= 6; i++) {
      expect(screen.getByLabelText(`Digit ${i} of 6`)).toBeDisabled()
    }
  })
})
