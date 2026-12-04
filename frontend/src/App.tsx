import { Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import ProtectedRoute from './components/ProtectedRoute'
import AdminDashboard from './pages/AdminDashboard'
import Landing from './pages/Landing'
import Login from './pages/Login'
import NotFound from './pages/NotFound'
import OwnerBookings from './pages/OwnerBookings'
import OwnerDashboard from './pages/OwnerDashboard'
import Profile from './pages/Profile'
import PropertyDetail from './pages/PropertyDetail'
import PropertyForm from './pages/PropertyForm'
import PropertyList from './pages/PropertyList'
import Register from './pages/Register'
import StudentDashboard from './pages/StudentDashboard'

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Landing />} />
        <Route path="login" element={<Login />} />
        <Route path="register" element={<Register />} />
        <Route path="properties" element={<PropertyList />} />
        <Route path="properties/:id" element={<PropertyDetail />} />

        <Route element={<ProtectedRoute />}>
          <Route path="profile" element={<Profile />} />
        </Route>

        <Route element={<ProtectedRoute roles={['student']} />}>
          <Route path="student" element={<StudentDashboard />} />
        </Route>

        <Route element={<ProtectedRoute roles={['owner']} />}>
          <Route path="owner" element={<OwnerDashboard />} />
          <Route path="owner/bookings" element={<OwnerBookings />} />
          <Route path="owner/properties/new" element={<PropertyForm />} />
          <Route path="owner/properties/:id/edit" element={<PropertyForm />} />
        </Route>

        <Route element={<ProtectedRoute roles={['admin']} />}>
          <Route path="admin" element={<AdminDashboard />} />
        </Route>

        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}
