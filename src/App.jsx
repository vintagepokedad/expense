import { useEffect, useState } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import { supabase } from './lib/supabase'
import { processQueue } from './lib/queue'
import Login from './pages/Login.jsx'
import Home from './pages/Home.jsx'
import Capture from './pages/Capture.jsx'
import ExpenseDetail from './pages/ExpenseDetail.jsx'
import Mileage from './pages/Mileage.jsx'
import Trips from './pages/Trips.jsx'
import TripDetail from './pages/TripDetail.jsx'
import Reports from './pages/Reports.jsx'

export default function App() {
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setLoading(false)
    })
    const { data: listener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession)
      if (newSession) processQueue()
    })
    return () => listener.subscription.unsubscribe()
  }, [])

  if (loading) {
    return <div className="center-screen">Loading…</div>
  }

  const authed = (el) => (session ? el : <Navigate to="/login" replace />)

  return (
    <Routes>
      <Route path="/login" element={session ? <Navigate to="/" replace /> : <Login />} />
      <Route path="/" element={authed(<Home session={session} />)} />
      <Route path="/capture" element={authed(<Capture />)} />
      <Route path="/expense/:id" element={authed(<ExpenseDetail />)} />
      <Route path="/reports" element={authed(<Reports session={session} />)} />
      <Route path="/mileage" element={authed(<Mileage />)} />
      <Route path="/trips" element={authed(<Trips session={session} />)} />
      <Route path="/trips/:id" element={authed(<TripDetail />)} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
