import { useEffect, useState } from 'react'

// Loading fallback for the content area. Shows nothing for the first 300ms, so a page that
// arrives quickly never flashes a spinner.
export function DelayedSpinner({ delay = 300 }: { delay?: number }) {
  const [show, setShow] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setShow(true), delay)
    return () => clearTimeout(t)
  }, [delay])
  if (!show) return null
  return (
    <div className="page-loader" role="status" aria-label="Loading">
      <div className="loading-spinner" />
    </div>
  )
}
