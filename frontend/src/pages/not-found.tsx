import { Link } from 'react-router-dom';
import { buttonClasses } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/misc';

export default function NotFoundPage() {
  return (
    <EmptyState
      title="Page not found"
      description="The page you are looking for doesn't exist or you don't have access to it."
      action={
        <Link to="/" className={buttonClasses('secondary')}>
          Back to dashboard
        </Link>
      }
    />
  );
}
