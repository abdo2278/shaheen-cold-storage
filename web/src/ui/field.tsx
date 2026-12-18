/**
 * Form fields, on the classes the app already has: `.field` is the label above
 * the control, `.inline-note` the hint under it, `.form-error` the refusal.
 *
 * `Field` is what wires a control to its own words: it owns the ids, so the hint
 * and the error are what a screen reader reads out with the input, and an
 * invalid field says `aria-invalid` as well as showing the message.
 */
import { forwardRef, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react'
import { toLatinDigits } from './digits'

export interface FieldControlProps {
  id: string
  'aria-describedby'?: string
  'aria-invalid'?: true
  'aria-required'?: true
}

export interface FieldProps {
  id: string
  label: string
  hint?: string
  /** The message under the field. Its presence is what makes the field invalid. */
  error?: string | null
  required?: boolean
  children: ReactNode | ((control: FieldControlProps) => ReactNode)
}

export function Field({ id, label, hint, error, required = false, children }: FieldProps) {
  const hintId = hint === undefined ? undefined : `${id}-hint`
  const errorId = error === null || error === undefined || error === '' ? undefined : `${id}-error`
  const describedBy = [errorId, hintId].filter((value) => value !== undefined).join(' ')
  const control =
    typeof children === 'function'
      ? children({
          id,
          ...(describedBy === '' ? {} : { 'aria-describedby': describedBy }),
          ...(errorId === undefined ? {} : { 'aria-invalid': true as const }),
          ...(required ? { 'aria-required': true as const } : {}),
        })
      : children
  return (
    <label className="field" htmlFor={id}>
      <span>
        {label}
        {required && (
          <span className="field-required" aria-hidden="true">
            {' *'}
          </span>
        )}
      </span>
      {control}
      {hintId !== undefined && (
        <span className="inline-note" id={hintId}>
          {hint}
        </span>
      )}
      {errorId !== undefined && (
        <span className="form-error" id={errorId}>
          {error}
        </span>
      )}
    </label>
  )
}

export const TextInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function TextInput(
  { type = 'text', ...rest },
  ref,
) {
  return <input {...rest} ref={ref} type={type} />
})

export interface NumberInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'onChange' | 'value' | 'type'> {
  value: string
  /** The value as Latin digits, whatever keyboard the number came from. */
  onChange: (value: string) => void
}

export const NumberInput = forwardRef<HTMLInputElement, NumberInputProps>(function NumberInput(
  { value, onChange, inputMode = 'decimal', dir = 'ltr', ...rest },
  ref,
) {
  return (
    <input
      {...rest}
      ref={ref}
      type="text"
      inputMode={inputMode}
      dir={dir}
      value={value}
      onChange={(event) => onChange(toLatinDigits(event.target.value))}
    />
  )
})

export interface SelectOption {
  value: string
  label: string
}

export interface SelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  options: SelectOption[]
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select({ options, ...rest }, ref) {
  return (
    <select {...rest} ref={ref}>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  )
})

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea(
  { rows = 3, ...rest },
  ref,
) {
  return <textarea {...rest} ref={ref} rows={rows} />
})

export interface CheckboxProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label: string
}

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(function Checkbox({ label, ...rest }, ref) {
  return (
    <label className="field">
      <input {...rest} ref={ref} type="checkbox" />
      <span>{label}</span>
    </label>
  )
})

export interface SegmentedOption {
  value: string
  label: string
}

/** The segment control the screens already use (`.seg` / `.seg-btn`). */
export function Segmented({
  value,
  options,
  onChange,
  label,
}: {
  value: string
  options: SegmentedOption[]
  onChange: (value: string) => void
  /** What the group of buttons is for; read out before the choices. */
  label: string
}) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          className="seg-btn"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}
