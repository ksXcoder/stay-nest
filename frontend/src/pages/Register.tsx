import { useState } from 'react'
import type { FormEvent } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import { getErrorMessage, getFieldErrors } from '../api'
import { TextField } from '../components/forms'
import { ErrorBanner, Spinner } from '../components/ui'
import { useAuth } from '../context/AuthContext'
import { useDocumentTitle } from '../hooks'
import { dashboardPath, isValidEmail, isValidPhone, passwordProblem } from '../utils'

type AccountRole = 'student' | 'owner'

export default function Register() {
  useDocumentTitle('Create account')
  const { user, register } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()

  const [role, setRole] = useState<AccountRole>(params.get('role') === 'owner' ? 'owner' : 'student')
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (user) return <Navigate to={dashboardPath(user.role)} replace />

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const next: Record<string, string> = {}
    if (fullName.trim().length < 2) next.full_name = 'Enter your full name'
    if (!isValidEmail(email.trim())) next.email = 'Enter a valid email address'
    if (!isValidPhone(phone)) next.phone = 'Enter a valid phone number (10 to 13 digits)'
    const pwProblem = passwordProblem(password)
    if (pwProblem) next.password = pwProblem
    setErrors(next)
    setFormError(null)
    if (Object.keys(next).length > 0) return

    setBusy(true)
    try {
      const created = await register({ full_name: fullName.trim(), email: email.trim(), phone: phone.trim(), password, role })
      navigate(dashboardPath(created.role), { replace: true })
    } catch (err) {
      const fieldErrors = getFieldErrors(err)
      if (Object.keys(fieldErrors).length > 0) setErrors(fieldErrors)
      else setFormError(getErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const roleButton = (value: AccountRole, title: string, text: string) => (
    <button
      type="button"
      onClick={() => setRole(value)}
      aria-pressed={role === value}
      className={`rounded-lg border-2 p-3 text-left transition-colors ${
        role === value ? 'border-brand-600 bg-brand-50' : 'border-slate-200 hover:bg-mist'
      }`}
    >
      <span className="block text-sm font-semibold">{title}</span>
      <span className="block text-xs text-slate-600">{text}</span>
    </button>
  )

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <h1 className="text-3xl font-bold">Create your account</h1>
      <p className="mt-1 text-sm text-slate-600">It takes a minute. No payment needed.</p>
      <form onSubmit={submit} noValidate className="mt-6 space-y-4">
        {formError && <ErrorBanner message={formError} />}
        <fieldset>
          <legend className="label">I am a</legend>
          <div className="grid grid-cols-2 gap-3">
            {roleButton('student', 'Student or tenant', 'Looking for a hostel or PG')}
            {roleButton('owner', 'Property owner', 'I want to list my property')}
          </div>
        </fieldset>
        <TextField label="Full name" autoComplete="name" value={fullName} onChange={(e) => setFullName(e.target.value)} error={errors.full_name} />
        <TextField label="Email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} />
        <TextField label="Phone number" type="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} error={errors.phone} hint="Owners and students use this to reach each other after approval." />
        <TextField label="Password" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} error={errors.password} hint="At least 8 characters, with a letter and a number." />
        <button type="submit" className="btn-primary w-full" disabled={busy}>
          {busy && <Spinner className="h-4 w-4 text-white" />}
          Create account
        </button>
      </form>
      <p className="mt-6 text-sm text-slate-600">
        Already registered?{' '}
        <Link to="/login" className="link">
          Sign in
        </Link>
      </p>
    </div>
  )
}
