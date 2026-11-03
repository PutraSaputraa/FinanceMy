import { forwardRef } from 'react'

const formatThousand = (value) => String(value ?? '').replace(/\B(?=(\d{3})+(?!\d))/g, '.')

const AmountInput = forwardRef(function AmountInput({ value, onChange, onBlur, name, placeholder = '0', ...rest }, ref) {
  const handleChange = (event) => {
    const input = event.currentTarget
    const digitsBeforeCaret = input.value.slice(0, input.selectionStart).replace(/\D/g, '').length
    const raw = input.value.replace(/\D/g, '')
    onChange(raw)
    const formatted = formatThousand(raw)
    let caret = 0
    let digits = 0
    while (caret < formatted.length && digits < digitsBeforeCaret) {
      if (/\d/.test(formatted[caret])) digits += 1
      caret += 1
    }
    requestAnimationFrame(() => input.setSelectionRange(caret, caret))
  }

  return <input
    {...rest}
    ref={ref}
    type="text"
    inputMode="numeric"
    name={name}
    value={formatThousand(value)}
    placeholder={placeholder}
    onChange={handleChange}
    onBlur={onBlur}
    autoComplete="off"
  />
})

export default AmountInput
