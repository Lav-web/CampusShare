import { useEffect, useState } from 'react';
import Header from '../components/Header';
import KitCard from '../components/KitCard';
import campusShareApi from '../api/campusShareApi';

function Kits() {
  const [kits, setKits] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    async function fetchKits() {
      try {
        setLoading(true);
        setError('');

        const response = await campusShareApi.get('/kits');
        const kitRows = response.data.kits;

        if (!Array.isArray(kitRows)) {
          throw new Error('Unexpected response from the server.');
        }

        const groupedKits = kitRows.reduce((result, row) => {
          const kitId = row.kit_id ?? row.id;

          if (kitId == null) return result;

          if (!result[kitId]) {
            result[kitId] = {
              id: kitId,
              name: row.kit_name ?? row.name ?? 'Unnamed Kit',
              description: row.description ?? '',
              components: [],
            };
          }

          const componentId = row.component_id ?? row.componentId;

          if (
            componentId != null &&
            !result[kitId].components.some(
              (component) => String(component.id) === String(componentId)
            )
          ) {
            result[kitId].components.push({
              id: componentId,
              name: row.component_name ?? row.componentName ?? 'Component',
              serialNumber:
                row.serial_number ?? row.serialNumber ?? 'No serial number',
              status: row.component_status ?? row.status ?? 'unknown',
            });
          }

          return result;
        }, {});

        setKits(Object.values(groupedKits));
      } catch (err) {
        console.error('Failed to load kits:', err);
        setError(
          'Could not load project kits. Please check that the backend is running and try again.'
        );
      } finally {
        setLoading(false);
      }
    }

    fetchKits();
  }, []);

  return (
    <>
      <Header />

      <section className="page-section">
        <div className="section-heading">
          <div>
            <p className="eyebrow">INVENTORY</p>
            <h2>Project Kits</h2>
            <p>Explore kits and check the availability of their components.</p>
          </div>
          <span className="result-count">
            {kits.length} {kits.length === 1 ? 'kit' : 'kits'}
          </span>
        </div>

        {loading ? (
          <p>Loading project kits...</p>
        ) : error ? (
          <div>
            <p>{error}</p>
            <button onClick={() => window.location.reload()}>
              Try again
            </button>
          </div>
        ) : kits.length === 0 ? (
          <p>No project kits were found.</p>
        ) : (
          <div className="kits-grid">
            {kits.map((kit) => (
              <KitCard key={kit.id} kit={kit} />
            ))}
          </div>
        )}
      </section>
    </>
  );
}

export default Kits;