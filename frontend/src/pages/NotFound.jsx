import { Link } from 'react-router-dom'
import PageHeader from '../components/PageHeader'

export default function NotFound() {
  return (
    <>
      <PageHeader title="Page not found">That address does not exist in KilimoSmart.</PageHeader>
      <Link to="/app" className="btn-primary">Go to your home page</Link>
    </>
  )
}
