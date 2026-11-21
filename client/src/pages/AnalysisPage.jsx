import { useParams } from 'react-router-dom';
import PageHeader from '../components/ui/PageHeader';
import ComingSoon from '../components/ui/ComingSoon';

// Route: /datasets/:id/analysis   (FR-03 to FR-06)
export default function AnalysisPage() {
  const { id } = useParams();

  return (
    <>
      <PageHeader
        title="Analysis"
        description={`Dataset ID: ${id}`}
        backTo={{ to: `/datasets/${encodeURIComponent(id)}`, label: 'Back to Dataset' }}
      />
      <ComingSoon
        title="Automatic analysis"
        planned="Planned: Days 5 to 7"
        items={[
          'Statistics for numeric, categorical and date columns',
          'Missing values, duplicate rows and outliers',
          'Patterns, trends, correlations and interactive charts',
        ]}
      />
    </>
  );
}