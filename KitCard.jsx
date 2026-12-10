import { useCallback, useEffect, useState } from 'react';
import campusShareApi from '../api/campusShareApi';

function KitCard({ kit }) {
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState(false);
  const [queueStatus, setQueueStatus] = useState(null);
  const [queueLoading, setQueueLoading] = useState(true);

  const allComponentsAvailable =
    kit.components.length > 0 &&
    kit.components.every(
      (component) => component.status === 'available'
    );

  const fetchQueueStatus = useCallback(async () => {
    try {
      const response = await campusShareApi.get('/queue/mine');

      const entries = response.data.queue_entries || [];

      const currentEntry = entries.find(
        (entry) =>
          String(entry.kit_id) === String(kit.id) &&
          ['waiting', 'notified'].includes(entry.status)
      );

      setQueueStatus(currentEntry?.status || null);
    } catch (err) {
      console.error('Could not fetch waiting-list status:', err);
    } finally {
      setQueueLoading(false);
    }
  }, [kit.id]);

  useEffect(() => {
    fetchQueueStatus();
  }, [fetchQueueStatus]);

  async function handleReserve() {
    setLoading(true);
    setMessage('');
    setError(false);

    try {
      const response = await campusShareApi.post('/reservations', {
        kit_id: kit.id,
      });

      setMessage(
        response.data.message || 'Kit reserved successfully!'
      );

      setQueueStatus(null);
    } catch (err) {
      setError(true);

      if (err.response?.status === 401) {
        localStorage.removeItem('campusshare_token');
        window.location.href = '/login';
        return;
      }

      setMessage(
        err.response?.data?.message ||
          err.response?.data?.error ||
          'Could not reserve this kit. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleJoinQueue() {
    setLoading(true);
    setMessage('');
    setError(false);

    try {
      const response = await campusShareApi.post('/queue', {
        kit_id: kit.id,
      });

      setMessage(
        response.data.message ||
          'You have successfully joined the waiting list!'
      );

      await fetchQueueStatus();
    } catch (err) {
      setError(true);

      if (err.response?.status === 401) {
        localStorage.removeItem('campusshare_token');
        window.location.href = '/login';
        return;
      }

      setMessage(
        err.response?.data?.message ||
          err.response?.data?.error ||
          'Could not join the waiting list. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  }

  const hasPriority = queueStatus === 'notified';

  const canReserve =
    hasPriority || (allComponentsAvailable && !queueStatus);

  return (
    <article className="kit-card">
      <div className="kit-card-header">
        <div className="kit-card-icon">▣</div>
        <span className="kit-id">KIT-{kit.id}</span>
      </div>

      <h3>{kit.name}</h3>

      <p className="kit-description">
        {kit.description || 'No description available.'}
      </p>

      <div className="kit-components-heading">
        <strong>Included components</strong>
        <span>{kit.components.length}</span>
      </div>

      {kit.components.length > 0 ? (
        <ul className="kit-component-list">
          {kit.components.map((component) => (
            <li className="component-row" key={component.id}>
              <div>
                <span className="component-name">
                  {component.name}
                </span>
                <span className="component-serial">
                  {component.serialNumber}
                </span>
              </div>

              <span
                className={`component-status ${
                  component.status === 'available'
                    ? 'available'
                    : 'unavailable'
                }`}
              >
                {component.status}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="component-serial">
          No components have been assigned.
        </p>
      )}

      <div className="kit-card-footer">
        <span>{kit.components.length} component types</span>
        <span className="kit-view-label">
          Inventory details →
        </span>
      </div>

      {queueLoading ? (
        <button type="button" className="reserve-button" disabled>
          Checking availability...
        </button>
      ) : hasPriority ? (
        <>
          <p className="reservation-feedback feedback-success">
            Your turn! You have priority for this kit.
          </p>

          <button
            type="button"
            className="reserve-button"
            onClick={handleReserve}
            disabled={loading}
          >
            {loading ? 'Reserving...' : 'Your Turn — Reserve Kit →'}
          </button>
        </>
      ) : canReserve ? (
        <button
          type="button"
          className="reserve-button"
          onClick={handleReserve}
          disabled={loading}
        >
          {loading ? 'Reserving...' : 'Reserve Kit →'}
        </button>
      ) : queueStatus === 'waiting' ? (
        <button
          type="button"
          className="reserve-button"
          disabled
        >
          Already in Waiting List
        </button>
      ) : (
        <button
          type="button"
          className="reserve-button"
          onClick={handleJoinQueue}
          disabled={loading || kit.components.length === 0}
        >
          {loading
            ? 'Joining...'
            : kit.components.length === 0
              ? 'No Components Assigned'
              : 'Join Waiting List →'}
        </button>
      )}

      {message && (
        <p
          className={`reservation-feedback ${
            error ? 'feedback-error' : 'feedback-success'
          }`}
          role="status"
        >
          {message}
        </p>
      )}
    </article>
  );
}

export default KitCard;