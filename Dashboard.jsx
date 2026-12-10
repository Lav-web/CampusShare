
import { useEffect, useState } from 'react';
import campusShareApi from '../api/campusShareApi';
import Header from '../components/Header';
import KitCard from '../components/KitCard';

function Dashboard() {
  const [kits, setKits] = useState([]);
  const [componentCount, setComponentCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const groupedKits = Object.values(
    kits.reduce((groups, item) => {
      if (!groups[item.kit_id]) {
        groups[item.kit_id] = {
          id: item.kit_id,
          name: item.kit_name,
          description: item.description,
          components: [],
        };
      }

      if (item.component_id !== null) {
        groups[item.kit_id].components.push({
          id: item.component_id,
          name: item.component_name,
          serialNumber: item.serial_number,
          status: item.status,
          quantity: item.quantity,
        });
      }

      return groups;
    }, {})
  );

  useEffect(() => {
    Promise.all([
      campusShareApi.get('/kits'),
      campusShareApi.get('/components'),
    ])
      .then(([kitsResponse, componentsResponse]) => {
        setKits(kitsResponse.data.kits);
        setComponentCount(componentsResponse.data.count);
        setLoading(false);
      })
      .catch((err) => {
        console.error('Failed to load dashboard data:', err);
        setError(
          'Could not load dashboard data. Make sure the backend is running.'
        );
        setLoading(false);
      });
  }, []);

  return (
    <>
      <Header />

      <section className="welcome">
        <div>
          <p className="eyebrow">YOUR CAMPUS, CONNECTED</p>
          <h2>Build something amazing.</h2>
          <p>
            Find the equipment you need and keep your projects moving.
          </p>
          <a className="primary-button" href="/kits">
            Explore project kits <span>→</span>
          </a>
        </div>

        <div className="welcome-art" aria-hidden="true">
          <div className="art-circle">
            <span className="art-symbol">⌘</span>
            <span className="art-chip">KIT</span>
            <span className="art-spark">✳</span>
          </div>
        </div>
      </section>

      <section className="stats-grid">
        <article className="stat-card">
          <div className="stat-top">
            <span>Project kits</span>
            <span className="stat-icon purple">▣</span>
          </div>
          <h3>{loading ? '—' : groupedKits.length}</h3>
          <p>Available in catalogue</p>
        </article>

        <article className="stat-card">
          <div className="stat-top">
            <span>Components</span>
            <span className="stat-icon blue">⌘</span>
          </div>
          <h3>{loading ? '—' : componentCount}</h3>
          <p>Tracked in inventory</p>
        </article>

        <article className="stat-card">
          <div className="stat-top">
            <span>My reservations</span>
            <span className="stat-icon orange">◷</span>
          </div>
          <h3>—</h3>
          <p>Your borrowing activity</p>
        </article>
      </section>

      <section className="kits-section" id="kits">
        <div className="section-heading">
          <div>
            <p className="eyebrow">FIND YOUR NEXT BUILD</p>
            <h2>Project kits</h2>
            <p>Explore kits and the components they contain.</p>
          </div>
          <span className="catalogue-tag">
            {loading ? 'Loading catalogue...' : `${groupedKits.length} kits`}
          </span>
        </div>

        {loading && (
          <div className="empty-state">
            <h3>Loading project kits...</h3>
            <p>Fetching the latest inventory from CampusShare.</p>
          </div>
        )}

        {!loading && error && (
          <div className="empty-state">
            <h3>Could not load project kits</h3>
            <p>{error}</p>
            <button
              className="primary-button"
              onClick={() => window.location.reload()}
            >
              Try again
            </button>
          </div>
        )}

        {!loading && !error && groupedKits.length === 0 && (
          <div className="empty-state">
            <h3>No project kits found</h3>
            <p>There are currently no kits in the catalogue.</p>
          </div>
        )}

        {!loading && !error && groupedKits.length > 0 && (
          <div className="kits-grid">
            {groupedKits.map((kit) => (
              <KitCard key={kit.id} kit={kit} />
            ))}
          </div>
        )}
      </section>

      <footer>
        <span>CampusShare</span>
        <span>Smart Project Kit Allocation &amp; Tracking</span>
      </footer>
    </>
  );
}

export default Dashboard;
