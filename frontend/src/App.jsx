import { Navigate, Route, Routes } from 'react-router-dom'
import Landing from './pages/Landing'
import Layout from './components/Layout'
import ProtectedRoute from './components/ProtectedRoute'
import Dashboard from './pages/Dashboard'
import Farmers from './pages/Farmers'
import AuditTrail from './pages/AuditTrail'
import Inquiries from './pages/Inquiries'
import Inventory from './pages/Inventory'
import Listings from './pages/Listings'
import Login from './pages/Login'
import NotFound from './pages/NotFound'
import Nodes from './pages/Nodes'
import AccessRequests from './pages/AccessRequests'
import RejectedReadings from './pages/RejectedReadings'
import Reports from './pages/Reports'
import Register from './pages/Register'
import Rules from './pages/Rules'
import SmsLog from './pages/SmsLog'

const STAFF = ['OPERATOR', 'ADMIN']

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/" element={<Landing />} />
      <Route element={<ProtectedRoute />}>
        <Route path="/app" element={<Layout />}>
          <Route path="inquiries" element={<Inquiries />} />
          <Route element={<ProtectedRoute roles={STAFF} />}>
            <Route index element={<Dashboard />} />
            <Route path="farmers" element={<Farmers />} />
            <Route path="nodes" element={<Nodes />} />
            <Route path="rules" element={<Rules />} />
            <Route path="listings" element={<Listings />} />
            <Route path="sms" element={<SmsLog />} />
            <Route path="reports" element={<Reports />} />
          </Route>
          <Route element={<ProtectedRoute roles={['BUYER']} />}>
            <Route path="inventory" element={<Inventory />} />
          </Route>
          <Route element={<ProtectedRoute roles={['ADMIN']} />}>
            <Route path="access" element={<AccessRequests />} />
            <Route path="rejections" element={<RejectedReadings />} />
            <Route path="audit" element={<AuditTrail />} />
          </Route>
          <Route path="*" element={<NotFound />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
