import { Link } from 'react-router-dom'
import { useDocumentTitle } from '../hooks'

export default function NotFound() {
  useDocumentTitle('Page not found')
  return (
    <div className="mx-auto max-w-xl px-4 py-24 text-center">
      <p className="font-display text-7xl font-bold text-brand-200">404</p>
      <h1 className="mt-4 text-3xl font-bold">This page doesn’t exist</h1>
      <p className="mt-2 text-slate-600">The link may be broken, or the page may have been moved or removed.</p>
      <div className="mt-6 flex justify-center gap-3">
        <Link to="/" className="btn-primary">
          Go to home
        </Link>
        <Link to="/properties" className="btn-secondary">
          Browse stays
        </Link>
      </div>
    </div>
  )
}
