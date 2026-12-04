import { useState } from 'react'
import type { FormEvent } from 'react'
import { authApi, getErrorMessage, getFieldErrors } from '../api'
import { TextField } from '../components/forms'
import { ErrorBanner, Spinner } from '../components/ui'
import { useAuth } from '../context/AuthContext'
import { useToast } from '../context/ToastContext'
import { useDocumentTitle } from '../hooks'
import { formatDate, isValidPhone, passwordProblem } from '../utils'

const ROLE_LABELS = { student: 'Student', owner: 'Property owner', admin: 'Administrator' } as const

function ProfileForm() {
  const { user, setUser } = useAuth()
  const toast = useToast()
  const [fullName, setFullName] = useState(user?.full_name ?? '')
  const [phone, setPhone] = useState(user?.phone ?? '')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const next: Record<string, string> = {}
    if (fullName.trim().length < 2) next.full_name = 'Enter your full name'
    if (!isValidPhone(phone)) next.phone = 'Enter a valid phone number (10 to 13 digits)'
    setErrors(next)
    setFormError(null)
    if (Object.keys(next).length > 0) return
    setBusy(true)
    try {
      const updated = await authApi.updateProfile({ full_name: fullName.trim(), phone: phone.trim() })
      setUser(updated)
      toast.success('Profile updated')
    } catch (err) {
      const fieldErrors = getFieldErrors(err)
      if (Object.keys(fieldErrors).length > 0) setErrors(fieldErrors)
      else setFormError(getErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  if (!user) return null
  return (
    <form onSubmit={submit} noValidate className="panel space-y-4 p-5">
      <h2 className="text-xl font-bold">Your details</h2>
      {formError && <ErrorBanner message={formError} />}
      <TextField label="Full name" value={fullName} onChange={(e) => setFullName(e.target.value)} error={errors.full_name} />
      <TextField label="Phone number" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} error={errors.phone} />
      <TextField label="Email" value={user.email} disabled readOnly hint="Your email is your sign-in name and can’t be changed." />
      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-slate-500">Account type</dt>
          <dd className="font-medium">{ROLE_LABELS[user.role]}</dd>
        </div>
        <div>
          <dt className="text-slate-500">Member since</dt>
          <dd className="font-medium">{formatDate(user.created_at)}</dd>
        </div>
      </dl>
      <div className="flex justify-end">
        <button type="submit" className="btn-primary" disabled={busy}>
          {busy && <Spinner className="h-4 w-4 text-white" />}
          Save changes
        </button>
      </div>
    </form>
  )
}

function PasswordForm() {
  const toast = useToast()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const found: Record<string, string> = {}
    if (!current) found.current = 'Enter your current password'
    const problem = passwordProblem(next)
    if (problem) found.next = problem
    if (confirm !== next) found.confirm = 'Passwords do not match'
    setErrors(found)
    setFormError(null)
    if (Object.keys(found).length > 0) return
    setBusy(true)
    try {
      await authApi.changePassword({ current_password: current, new_password: next })
      toast.success('Password changed')
      setCurrent('')
      setNext('')
      setConfirm('')
    } catch (err) {
      setFormError(getErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={submit} noValidate className="panel space-y-4 p-5">
      <h2 className="text-xl font-bold">Change password</h2>
      {formError && <ErrorBanner message={formError} />}
      <TextField label="Current password" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} error={errors.current} />
      <TextField label="New password" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} error={errors.next} hint="At least 8 characters, with a letter and a number." />
      <TextField label="Confirm new password" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} error={errors.confirm} />
      <div className="flex justify-end">
        <button type="submit" className="btn-primary" disabled={busy}>
          {busy && <Spinner className="h-4 w-4 text-white" />}
          Change password
        </button>
      </div>
    </form>
  )
}

export default function Profile() {
  useDocumentTitle('Profile')
  return (
    <div className="mx-auto max-w-xl space-y-6 px-4 py-8">
      <h1 className="text-3xl font-bold">Your profile</h1>
      <ProfileForm />
      <PasswordForm />
    </div>
  )
}
