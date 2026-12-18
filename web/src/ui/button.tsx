/**
 * Buttons, on the classes the app already has: `.btn` is the secondary shape,
 * `.btn-primary` the one action a section is for, `.btn-danger` the one that
 * destroys something, `.btn-ghost` everything else.
 */
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'

export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'ghost'
export type ButtonSize = 'sm' | 'md'

const VARIANT_CLASS: Record<ButtonVariant, string> = {
  primary: 'btn-primary',
  secondary: '',
  danger: 'btn-danger',
  ghost: 'btn-ghost',
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant
  size?: ButtonSize
  /** A request is running: the button is disabled and says so to a reader. */
  loading?: boolean
  leadingIcon?: ReactNode
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'secondary', size = 'md', loading = false, leadingIcon, className, children, disabled, type = 'button', ...rest },
  ref,
) {
  const classes = [
    'btn',
    VARIANT_CLASS[variant],
    size === 'sm' ? 'btn-sm' : '',
    // The app already had a busy look: the label steps aside for a progress fill.
    loading ? 'is-busy btn-loading' : '',
    className ?? '',
  ]
    .filter((value) => value !== '')
    .join(' ')
  return (
    <button
      {...rest}
      ref={ref}
      type={type}
      className={classes}
      disabled={disabled === true || loading}
      aria-busy={loading || undefined}
    >
      {leadingIcon !== undefined && (
        <span className="btn-icon" aria-hidden="true">
          {leadingIcon}
        </span>
      )}
      {children}
    </button>
  )
})

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label'> {
  /** The only name a screen reader gets: an icon has no text of its own. */
  label: string
  children: ReactNode
}

export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, className, children, type = 'button', ...rest },
  ref,
) {
  return (
    <button
      {...rest}
      ref={ref}
      type={type}
      className={className === undefined ? 'iconbtn' : `iconbtn ${className}`}
      aria-label={label}
      title={label}
    >
      {children}
    </button>
  )
})
