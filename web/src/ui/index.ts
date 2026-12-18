/**
 * The shared component library.
 *
 * Screens import from './ui' (the old path, which still works and re-exports
 * this) or from './ui/index'. Nothing here adds a style of its own: every
 * component renders the token classes the app already has, so moving a screen
 * onto it is a change of spelling, not of look.
 */
export { Button, IconButton, type ButtonProps, type ButtonSize, type ButtonVariant, type IconButtonProps } from './button'
export {
  Checkbox,
  Field,
  NumberInput,
  Segmented,
  Select,
  Textarea,
  TextInput,
  type CheckboxProps,
  type FieldControlProps,
  type FieldProps,
  type NumberInputProps,
  type SegmentedOption,
  type SelectOption,
  type SelectProps,
} from './field'
export { ConfirmDialog, Dialog, type ConfirmDialogProps, type DialogProps } from './dialog'
export { TOAST_MS, ToastProvider, addToast, expireToasts, removeToast, useToast, type ToastAction, type ToastItem, type ToastTone } from './toast'
export { DataTable, ScrollBox, type ColumnPriority, type DataTableColumn, type DataTableProps } from './data-table'
export {
  Badge,
  Card,
  EmptyState,
  ErrorState,
  ErrorSummary,
  FormSection,
  PageHeader,
  Pill,
  Tabs,
  readableError,
  type ErrorSummaryItem,
  type TabOption,
  type Tone,
} from './surfaces'
export { normaliseQuantity, toLatinDigits } from './digits'
