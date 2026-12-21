import { Compass } from 'lucide-react'
import { Link } from 'react-router-dom'
import { EmptyState } from '@/components/common/States'
import { Page } from '@/components/common/Page'
import { Button } from '@/components/ui/button'

export default function NotFoundPage() {
  return <Page title="Page not found" narrow><EmptyState icon={Compass} title="There is nothing here" action={<Button asChild><Link to="/">Go to dashboard</Link></Button>}>The link may be old or mistyped.</EmptyState></Page>
}
