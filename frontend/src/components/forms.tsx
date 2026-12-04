import { useId } from 'react'
import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react'

interface FieldShellProps {
  label: string
  error?: string
  hint?: string
  children: (props: { id: string; describedBy: string | undefined; invalid: boolean }) => ReactNode
}

function FieldShell({ label, error, hint, children }: FieldShellProps) {
  const id = useId()
  const messageId = error || hint ? `${id}-msg` : undefined
  return (
    <div>
      <label htmlFor={id} className="label">
        {label}
      </label>
      {children({ id, describedBy: messageId, invalid: Boolean(error) })}
      {error ? (
        <p id={messageId} className="mt-1 text-xs text-red-600" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p id={messageId} className="mt-1 text-xs text-slate-500">
          {hint}
        </p>
      ) : null}
    </div>
  )
}

type CommonProps = { label: string; error?: string; hint?: string }

export function TextField({ label, error, hint, className = '', ...rest }: CommonProps & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <FieldShell label={label} error={error} hint={hint}>
      {({ id, describedBy, invalid }) => (
        <input id={id} aria-describedby={describedBy} aria-invalid={invalid} className={`input ${invalid ? 'input-error' : ''} ${className}`} {...rest} />
      )}
    </FieldShell>
  )
}

export function TextArea({ label, error, hint, className = '', ...rest }: CommonProps & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <FieldShell label={label} error={error} hint={hint}>
      {({ id, describedBy, invalid }) => (
        <textarea id={id} aria-describedby={describedBy} aria-invalid={invalid} className={`input ${invalid ? 'input-error' : ''} ${className}`} {...rest} />
      )}
    </FieldShell>
  )
}

export function SelectField({
  label,
  error,
  hint,
  className = '',
  children,
  ...rest
}: CommonProps & SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <FieldShell label={label} error={error} hint={hint}>
      {({ id, describedBy, invalid }) => (
        <select id={id} aria-describedby={describedBy} aria-invalid={invalid} className={`input ${invalid ? 'input-error' : ''} ${className}`} {...rest}>
          {children}
        </select>
      )}
    </FieldShell>
  )
}
