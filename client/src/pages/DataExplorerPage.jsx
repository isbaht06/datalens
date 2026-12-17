//entry component. It reads the dataset ID and uses DatasetScope 
// to load and validate the dataset before rendering the Explorer interface.
import { useParams } from "react-router-dom";
import DatasetScope from "../features/datasets/DatasetScope";
import ExplorerPanel from "../features/explorer/ExplorerPanel";

// Route: /datasets/:id/explorer   (Data Explorer: records, columns, row details)
export default function DataExplorerPage() {
  const { id } = useParams();

  return (
    <DatasetScope id={id} title="Data Explorer">
      {(dataset) => <ExplorerPanel datasetId={id} dataset={dataset} />}
    </DatasetScope>
  );
}
